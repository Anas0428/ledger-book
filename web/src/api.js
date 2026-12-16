const BASE = '/api';

export class ApiError extends Error {
  constructor(message, status, fields) {
    super(message);
    this.status = status;
    this.fields = fields || null;
  }
}

async function request(path, { method = 'GET', body, headers = {}, raw = false, signal } = {}) {
  const options = {
    method,
    credentials: 'same-origin',
    headers: {
      'X-Requested-With': 'ledger-book',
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

export function api(path, options) {
  return request(path, options);
}

export function apiForm(path, formData, method = 'POST') {
  return request(path, { method, body: formData });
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
  const res = await request(path, { raw: true });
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
