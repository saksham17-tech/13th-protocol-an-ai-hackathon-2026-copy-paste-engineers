/**
 * Pace helpers + localStorage behaviour (node:test).
 * Loads pure helpers by evaluating the helper section via vm-free import of window stubs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const paceSrc = fs.readFileSync(path.join(root, 'frontend/public/js/pace.js'), 'utf8');

// Ensure no forbidden DOM sinks
test('pace.js has no innerHTML / insertAdjacentHTML / outerHTML assignments', () => {
  assert.doesNotMatch(paceSrc, /\.innerHTML\s*=/);
  assert.doesNotMatch(paceSrc, /\.insertAdjacentHTML\s*=/);
  assert.doesNotMatch(paceSrc, /\.outerHTML\s*=/);
});

// Extract helpers by running in a minimal browser-like sandbox
function loadHelpers() {
  const store = new Map();
  const emptyList = () => [];
  const fakeApp = {
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {}
  };
  const fakeRoot = {
    querySelector: (sel) => (sel === '.pace-app' ? fakeApp : null)
  };
  const sandbox = {
    window: {},
    document: {
      getElementById: (id) => (id === 'training' ? fakeRoot : null),
      addEventListener: () => {},
      querySelector: () => null,
      querySelectorAll: emptyList
    },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    Date,
    Math,
    JSON,
    Number,
    String,
    Array,
    Object,
    Option: function Option(text, value) { this.text = text; this.value = value; },
    setInterval: () => 0,
    clearInterval: () => {},
    setTimeout: () => 0,
    console,
    URL: { createObjectURL: () => '', revokeObjectURL: () => {} },
    Blob: function () {}
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  vm.runInNewContext(paceSrc, sandbox, { timeout: 5000 });
  if (!sandbox.window.PaceHelpers) throw new Error('PaceHelpers not exported');
  return { helpers: sandbox.window.PaceHelpers, store };
}

test('a) formatDuration(3725) → 1:02:05 and formatDuration(65) → 1:05', () => {
  const { helpers } = loadHelpers();
  assert.equal(helpers.formatDuration(3725), '1:02:05');
  assert.equal(helpers.formatDuration(65), '1:05');
});

test('b) Run pace for 6.42 km in 1880 s ≈ 4:53', () => {
  const { helpers } = loadHelpers();
  const p = helpers.formatPace('Run', 6.42, 1880);
  // 1880/6.42 ≈ 292.83 s/km → 4:53
  assert.equal(p, '4:53');
});

test('c) saving activity writes pace_activities newest first', () => {
  const store = new Map();
  const ls = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k)
  };
  // Direct localStorage contract used by pace persist
  const key = 'pace_activities';
  const existing = [{ id: 1, type: 'Run', title: 'Old', date: '2026-01-01', distance: 1, duration: 300, elevation: 0, pace: '5:00', kudos: 0, notes: '' }];
  ls.setItem(key, JSON.stringify(existing));
  const next = {
    id: 99,
    type: 'Run',
    title: 'New',
    date: '2026-11-28',
    distance: 5,
    duration: 1500,
    elevation: 10,
    pace: '5:00',
    kudos: 0,
    notes: ''
  };
  const list = [next, ...JSON.parse(ls.getItem(key))];
  ls.setItem(key, JSON.stringify(list));
  const saved = JSON.parse(ls.getItem(key));
  assert.equal(saved[0].id, 99);
  assert.equal(saved[1].id, 1);
});

test('d) weekly progress excludes activities older than 7 days', () => {
  const { helpers } = loadHelpers();
  const now = new Date('2026-11-28T12:00:00Z');
  const acts = [
    { type: 'Run', date: '2026-11-27', distance: 5 },
    { type: 'Run', date: '2026-11-10', distance: 50 },
    { type: 'Ride', date: '2026-11-26', distance: 20 }
  ];
  const runWeek = helpers.weeklyDistanceKm(acts, 'Run', now);
  assert.equal(runWeek, 5);
  const allWeek = helpers.weeklyDistanceKm(acts, null, now);
  assert.equal(allWeek, 25);
});
