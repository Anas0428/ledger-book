import i18n from './i18n/index.js';
import { translateServerMessage, translateServerFields } from './i18n/serverErrors.js';

const BASE = '/api';

function translateMessage(message) {
  return translateServerMessage(message, i18n.t.bind(i18n));
}

function translateFields(fields) {
  return translateServerFields(fields, i18n.t.bind(i18n));
}

export class ApiError extends Error {
  constructor(message, status, fields, code = null) {
    super(message);
    this.status = status;
    this.fields = fields || null;
    this.code = code;
  }
}

const inflight = new Map();
const getCache = new Map();
const DEFAULT_TIMEOUT = 50_000;
const DEFAULT_RETRY_WINDOW = 180_000;
const RETRY_DELAYS = [500, 1000, 2000, 3000, 4000, 5000];

export function clearApiCache() {
  getCache.clear();
  inflight.clear();
}

if (typeof window !== 'undefined') {
  window.addEventListener('lb:unauthorized', clearApiCache);
}

/* --------------------------------------------------- slow request tracking */

let slowRequests = 0;

function emitSlowState() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent('lb:api-slow', { detail: { slow: slowRequests > 0, pending: slowRequests } }),
  );
}

function trackSlowRequest(delay = 1800) {
  if (typeof window === 'undefined') return () => {};
  let flagged = false;
  const timer = setTimeout(() => {
    flagged = true;
    slowRequests += 1;
    emitSlowState();
  }, delay);
  return () => {
    clearTimeout(timer);
    if (flagged) {
      flagged = false;
      slowRequests = Math.max(0, slowRequests - 1);
      emitSlowState();
    }
  };
}

function abortError(reason) {
  if (reason && reason.name === 'AbortError') return reason;
  const error = new Error(i18n.t('api.aborted'));
  error.name = 'AbortError';
  return error;
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError(signal.reason));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError(signal.reason));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/* --------------------------------------------------------------- transport */

async function request(path, { method = 'GET', body, headers = {}, raw = false, signal } = {}) {
  const options = {
    method,
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'gtex',
      ...headers,
    },
  };
  if (signal) options.signal = signal;
  if (body instanceof FormData) {
    options.body = body;
  } else if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${BASE}${path}`, options);
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError(i18n.t('api.networkError'), 0, null, 'network');
  }

  if (res.status === 401) {
    window.dispatchEvent(new CustomEvent('lb:unauthorized'));
  }

  if (raw) {
    if (!res.ok) {
      let payload = null;
      try {
        payload = await res.json();
      } catch {
        /* ignore */
      }
      throw new ApiError(
        payload?.error ? translateMessage(payload.error) : i18n.t('api.requestFailed', { status: res.status }),
        res.status,
        translateFields(payload?.fields),
        payload?.code || null,
      );
    }
    return res;
  }

  const contentType = res.headers.get('content-type') || '';
  let payload = null;
  if (contentType.includes('application/json')) {
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
  } else {
    payload = await res.text();
  }
  if (!res.ok) {
    throw new ApiError(
      payload?.error ? translateMessage(payload.error) : i18n.t('api.requestFailed', { status: res.status }),
      res.status,
      translateFields(payload?.fields),
      payload?.code || null,
    );
  }
  return payload;
}

async function requestWithTimeout(path, { timeout = DEFAULT_TIMEOUT, signal, ...options }) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);
  const onAbort = () => controller.abort(signal?.reason);
  if (signal?.aborted) onAbort();
  else signal?.addEventListener('abort', onAbort, { once: true });
  try {
    return await request(path, { ...options, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new ApiError(i18n.t('api.timeout'), 0, null, 'timeout');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function isRetryableError(error) {
  if (!error) return false;
  if (error.name === 'AbortError') return false;
  if (!error.status) return true;
  if (error.code === 'db_starting' || error.code === 'timeout' || error.code === 'network') return true;
  return error.status === 502 || error.status === 503 || error.status === 504;
}

async function requestWithRetry(
  path,
  { timeout = DEFAULT_TIMEOUT, signal, retry = false, retryWindow = DEFAULT_RETRY_WINDOW, ...options },
) {
  const method = String(options.method || 'GET').toUpperCase();
  const canRetry = method === 'GET' || retry;
  const startedAt = Date.now();
  const stopSlow = trackSlowRequest();
  let attempt = 0;

  try {
    for (;;) {
      try {
        return await requestWithTimeout(path, { timeout, signal, ...options, method });
      } catch (error) {
        if (error?.name === 'AbortError' || signal?.aborted) throw error;
        if (!canRetry || !isRetryableError(error)) throw error;

        const elapsed = Date.now() - startedAt;
        const delay = RETRY_DELAYS[Math.min(attempt, RETRY_DELAYS.length - 1)];
        if (elapsed + delay >= retryWindow) {
          throw new ApiError(
            i18n.t('api.dbTimeout'),
            0,
            null,
            'db_timeout',
          );
        }
        attempt += 1;
        await sleep(delay, signal);
      }
    }
  } finally {
    stopSlow();
  }
}

export function api(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const { ttl = 0, timeout = DEFAULT_TIMEOUT, signal, retry = false, retryWindow, ...rest } = options;

  if (method !== 'GET' || rest.raw) {
    return requestWithRetry(path, { ...rest, method, timeout, signal, retry, retryWindow }).then((result) => {
      if (method !== 'GET') clearApiCache();
      return result;
    });
  }

  const hit = getCache.get(path);
  if (hit && hit.expiresAt > Date.now()) return Promise.resolve(hit.data);

  if (!signal && inflight.has(path)) return inflight.get(path);

  const promise = requestWithRetry(path, { ...rest, method, timeout, signal, retry, retryWindow })
    .then((data) => {
      if (ttl > 0) getCache.set(path, { data, expiresAt: Date.now() + ttl });
      return data;
    })
    .finally(() => {
      if (inflight.get(path) === promise) inflight.delete(path);
    });

  if (!signal) inflight.set(path, promise);
  return promise;
}

export function apiForm(path, formData, method = 'POST') {
  return api(path, { method, body: formData, timeout: 120_000 });
}

export function queryString(params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '' || value === false) continue;
    search.set(key, value === true ? '1' : String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export async function download(path, fallbackName = 'export') {
  const language = i18n.resolvedLanguage === 'ur' ? 'ur' : 'en';
  const localizedPath = /[?&]lang=/.test(path) ? path : `${path}${path.includes('?') ? '&' : '?'}lang=${language}`;
  const res = await requestWithRetry(localizedPath, {
    raw: true,
    method: 'GET',
    timeout: 120_000,
    retry: true,
    retryWindow: 180_000,
  });
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || fallbackName;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return Number(res.headers.get('x-export-count') || 0);
}

export function fileUrl(name) {
  return name ? `${BASE}/uploads/${encodeURIComponent(name)}` : null;
}
