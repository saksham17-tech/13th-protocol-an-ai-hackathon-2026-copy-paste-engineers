/**
 * Google sign-in route: input validation, configuration guard, and CSP directives.
 * Uses a real HTTP server; a fake credential must be rejected by Google verification.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.VYORA_NO_LISTEN = '1';
process.env.VYORA_NO_CRON = '1';
process.env.DATABASE_PATH = './database/test_google.sqlite';

const { app } = await import('../src/server.js');

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');

let server;
let baseUrl;

test.before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  for (const f of ['', '-wal', '-shm']) fs.rmSync(`./database/test_google.sqlite${f}`, { force: true });
});

async function postGoogle(body) {
  const res = await fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

test('returns 503 when GOOGLE_CLIENT_ID is not configured', async () => {
  const saved = process.env.GOOGLE_CLIENT_ID;
  delete process.env.GOOGLE_CLIENT_ID;
  try {
    const r = await postGoogle({ credential: 'x' });
    assert.equal(r.status, 503);
    assert.match(r.data.error, /not configured/);
  } finally {
    if (saved !== undefined) process.env.GOOGLE_CLIENT_ID = saved;
  }
});

test('returns 400 when the credential is missing', async () => {
  process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
  const r = await postGoogle({});
  assert.equal(r.status, 400);
});

test('rejects a forged credential with 401 and creates no session', async () => {
  process.env.GOOGLE_CLIENT_ID = 'test-client.apps.googleusercontent.com';
  const r = await postGoogle({ credential: 'not-a-real-google-token' });
  assert.equal(r.status, 401);
  assert.equal(r.data.token, undefined);
});

test('CSP allows Google script, frame and connect origins', async () => {
  const serverSrc = fs.readFileSync(path.join(root, 'backend', 'src', 'server.js'), 'utf8');
  assert.match(serverSrc, /'script-src': \["'self'", 'https:\/\/accounts\.google\.com'\]/);
  assert.match(serverSrc, /'frame-src': \["'self'", 'https:\/\/accounts\.google\.com'\]/);
  assert.match(serverSrc, /'connect-src': \["'self'", 'https:\/\/accounts\.google\.com', 'https:\/\/oauth2\.googleapis\.com'\]/);
});

test('index.html loads the Google script and the client-id meta tag', () => {
  const html = fs.readFileSync(path.join(root, 'frontend', 'public', 'index.html'), 'utf8');
  assert.match(html, /<script src="https:\/\/accounts\.google\.com\/gsi\/client" async defer><\/script>/);
  assert.match(html, /<meta name="vyora-google-client-id"/);
});
