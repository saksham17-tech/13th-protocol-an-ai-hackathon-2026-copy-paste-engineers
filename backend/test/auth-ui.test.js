/**
 * Login / Register / Forgot password / Logout UI checks.
 * Static checks on frontend/public/js/auth-ui.js and frontend/public/index.html.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(here, '..', '..', 'frontend', 'public');
const js = fs.readFileSync(path.join(publicDir, 'js', 'auth-ui.js'), 'utf8');
const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');

test('auth-ui.js builds DOM without innerHTML, insertAdjacentHTML, or outerHTML', () => {
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|outerHTML/);
});

test('index.html has the auth modal container and the data-auth-open trigger', () => {
  assert.match(html, /<div class="auth-modal-backdrop" id="authModal" hidden><\/div>/);
  assert.match(html, /<div class="rail-foot-chip"[^>]*data-auth-open/);
});

test('auth-ui.js script loads (defer) before interactions.js', () => {
  const authTag = html.indexOf('<script src="js/auth-ui.js" defer></script>');
  const interactionsTag = html.indexOf('<script src="js/interactions.js"></script>');
  assert.ok(authTag !== -1, 'auth-ui.js script tag is missing');
  assert.ok(interactionsTag !== -1, 'interactions.js script tag is missing');
  assert.ok(authTag < interactionsTag, 'auth-ui.js must load before interactions.js');
});

test('the three views exist: login, register, forgot', () => {
  for (const view of ['login', 'register', 'forgot']) {
    assert.match(js, new RegExp(`['"]${view}['"]`), `view "${view}" is missing`);
  }
});

test('password-reset messaging is generic and never reveals whether an account exists', () => {
  assert.match(js, /If an account exists for that email, a code has been sent\./);
  assert.doesNotMatch(js, /not found|no account|does not exist|doesn't exist/i);
});
