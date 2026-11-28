/**
 * Calorie Check frontend demo polish — static checks on food.js
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = fs.readFileSync(path.join(root, 'frontend/public/js/food.js'), 'utf8');

test('food.js has no innerHTML / insertAdjacentHTML / outerHTML assignments', () => {
  assert.doesNotMatch(src, /\.innerHTML\s*=/);
  assert.doesNotMatch(src, /\.insertAdjacentHTML\s*\(/);
  assert.doesNotMatch(src, /\.outerHTML\s*=/);
});

test('photo catch clears status with setStatus(photoStatus, \'\')', () => {
  assert.match(src, /setStatus\(\s*photoStatus\s*,\s*['"]{2}\s*\)/);
});

test('25s AbortController timeout is configured', () => {
  assert.match(src, /25000/);
  assert.match(src, /AbortController/);
});

test('Load demo meal button exists and demo is offline', () => {
  assert.match(src, /Load demo meal/);
  assert.match(src, /Demo meal: no AI call made/);
  assert.match(src, /DEMO_FOODS/);
});
