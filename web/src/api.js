const BASE = '/api';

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
const DEFAULT_TIMEOUT = 15_000;

export function clearApiCache() {
  getCache.clear();
  inflight.clear();
}

if (typeof window !== 'undefined') {
  window.addEventListener('lb:unauthorized', clearApiCache);
}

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
    throw new ApiError('Cannot reach the local application service.', 0);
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
      throw new ApiError(payload?.error || `Request failed (${res.status})`, res.status, payload?.fields);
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
    throw new ApiError(payload?.error || `Request failed (${res.status})`, res.status, payload?.fields);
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
      throw new ApiError('The request timed out. Check the connection and try again.', 0, null, 'timeout');
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export function api(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const { ttl = 0, timeout = DEFAULT_TIMEOUT, signal, ...rest } = options;

  if (method !== 'GET' || rest.raw) {
    return requestWithTimeout(path, { ...rest, method, timeout, signal }).then((result) => {
      if (method !== 'GET') clearApiCache();
      return result;
    });
  }

  const hit = getCache.get(path);
  if (hit && hit.expiresAt > Date.now()) return Promise.resolve(hit.data);

  if (!signal && inflight.has(path)) return inflight.get(path);

  const promise = requestWithTimeout(path, { ...rest, method, timeout, signal })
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
  return api(path, { method, body: formData, timeout: 60_000 });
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
  const res = await requestWithTimeout(path, { raw: true, timeout: 60_000 });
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
