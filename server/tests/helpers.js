import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Test data lives in an isolated temporary folder. These assignments must run
// before any module reads src/config.js, so every project module is imported
// dynamically from the helpers below.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-book-test-'));
process.env.NODE_ENV = 'test';
process.env.LEDGER_BOOK_DATA = dir;
process.env.LEDGER_BOOK_DB = path.join(dir, 'ledger.db');

export const testDataDir = dir;

export async function startServer({ seedData = true } = {}) {
  const { seed } = await import('../src/db/seed.js');
  if (seedData) seed();
  const { createApp } = await import('../src/app.js');
  const app = createApp();
  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    instance.on('error', reject);
  });
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

export async function stopServer(server) {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  const { closeDb } = await import('../src/db/database.js');
  closeDb();
  fs.rmSync(testDataDir, { recursive: true, force: true });
}

/**
 * Minimal cookie-aware HTTP client. Every write carries the CSRF header, which
 * mirrors what the browser client sends.
 */
export function createClient(baseUrl) {
  let cookie = '';

  async function request(urlPath, { method = 'GET', body, headers = {} } = {}) {
    const requestHeaders = {
      'X-Requested-With': 'ledger-book',
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
      ...headers,
    };
    const response = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    for (const raw of response.headers.getSetCookie?.() || []) {
      const [pair] = raw.split(';');
      if (pair.startsWith('lb_session=')) cookie = pair;
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    const type = response.headers.get('content-type') || '';
    let data;
    if (type.includes('application/json')) {
      data = buffer.length ? JSON.parse(buffer.toString('utf8')) : null;
    } else if (type.startsWith('text/')) {
      data = buffer.toString('utf8');
    } else {
      data = buffer;
    }
    return { status: response.status, headers: response.headers, data, buffer };
  }

  return {
    request,
    get cookie() {
      return cookie;
    },
    clearCookie() {
      cookie = '';
    },
    login(username = 'admin', password = 'Admin@12345') {
      return request('/api/auth/login', { method: 'POST', body: { username, password } });
    },
  };
}

export function todayInput() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
