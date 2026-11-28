/**
 * Admin RBAC — guest gets 403; admin role gets 200 on /api/admin/overview.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';

process.env.VYORA_NO_LISTEN = '1';
process.env.VYORA_NO_CRON = '1';
process.env.NODE_ENV = 'development';
process.env.DATABASE_PATH = './database/test_admin_rbac.sqlite';

for (const suffix of ['', '-wal', '-shm']) {
  try { fs.rmSync(`./database/test_admin_rbac.sqlite${suffix}`, { force: true }); } catch {}
}

const { app } = await import('../src/server.js');
const { db } = await import('../src/db.js');

let server;
let baseUrl;

test.before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    fs.rmSync('./database/test_admin_rbac.sqlite', { force: true });
    fs.rmSync('./database/test_admin_rbac.sqlite-wal', { force: true });
    fs.rmSync('./database/test_admin_rbac.sqlite-shm', { force: true });
  } catch {}
});

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('guest token gets 403 on GET /api/admin/overview', async () => {
  const guest = await api('/api/session/guest', {
    method: 'POST',
    body: { displayName: 'RBAC Guest' }
  });
  assert.ok(guest.status === 201 || guest.status === 200);
  const token = guest.data.token;
  const r = await api('/api/admin/overview', { token });
  assert.equal(r.status, 403);
});

test('admin-role user gets 200 on GET /api/admin/overview', async () => {
  const guest = await api('/api/session/guest', {
    method: 'POST',
    body: { displayName: 'RBAC Admin' }
  });
  assert.ok(guest.status === 201 || guest.status === 200);
  const token = guest.data.token;
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(payload.sub);
  const r = await api('/api/admin/overview', { token });
  assert.equal(r.status, 200);
  assert.ok(r.data);
});
