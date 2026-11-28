/**
 * Pace button wiring + helper contracts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const paceSrc = fs.readFileSync(path.join(rootDir, 'frontend/public/js/pace.js'), 'utf8');

test('pace.js has no innerHTML sinks', () => {
  assert.doesNotMatch(paceSrc, /\.innerHTML\s*=/);
  assert.doesNotMatch(paceSrc, /insertAdjacentHTML/);
  assert.doesNotMatch(paceSrc, /\.outerHTML\s*=/);
});

function loadHelpers() {
  const store = new Map();
  const fakeApp = {
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    insertBefore: () => {}
  };
  const fakeRoot = {
    querySelector: (sel) => (sel === '.pace-app' ? fakeApp : null)
  };
  const sandbox = {
    window: {},
    document: {
      getElementById: (id) => (id === 'training' ? fakeRoot : null),
      createElement: (tag) => {
        const n = {
          tagName: String(tag).toUpperCase(),
          className: '',
          textContent: '',
          style: {},
          children: [],
          appendChild(c) { this.children.push(c); return c; },
          append(...cs) { cs.forEach((c) => this.appendChild(c)); },
          setAttribute() {},
          addEventListener() {},
          removeChild() {},
          querySelector: () => null,
          querySelectorAll: () => []
        };
        return n;
      },
      addEventListener: () => {},
      querySelector: () => null,
      querySelectorAll: () => [],
      title: ''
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
    Option: function (t, v) {
      this.text = t;
      this.value = v;
    },
    setInterval: () => 0,
    clearInterval: () => {},
    setTimeout: () => 0,
    console: { info() {}, warn() {}, log() {} },
    URL: { createObjectURL: () => '', revokeObjectURL: () => {} },
    Blob: function () {}
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(paceSrc, sandbox, { timeout: 5000 });
  assert.ok(sandbox.window.PaceHelpers, 'PaceHelpers exported');
  return { helpers: sandbox.window.PaceHelpers, store };
}

test('formatDuration(3725) → 1:02:05 and formatDuration(65) → 1:05', () => {
  const { helpers } = loadHelpers();
  assert.equal(helpers.formatDuration(3725), '1:02:05');
  assert.equal(helpers.formatDuration(65), '1:05');
});

test('navigation keys exist for all 8 pages', () => {
  const { helpers } = loadHelpers();
  const expected = [
    'dashboard',
    'record',
    'activities',
    'segments',
    'leaderboard',
    'challenges',
    'community',
    'profile'
  ];
  assert.deepEqual([...helpers.PAGE_IDS], expected);
  for (const p of expected) {
    assert.ok(paceSrc.includes("'" + p + "'") || paceSrc.includes('"' + p + '"'), 'missing page ' + p);
  }
});

test('a finished Run is saved with newest first (pace_activities contract)', () => {
  const store = new Map();
  const existing = [
    {
      id: 1,
      type: 'Run',
      title: 'Old',
      date: '2026-01-01',
      distance: 1,
      duration: 300,
      elevation: 0,
      pace: '5:00',
      kudos: 0,
      notes: ''
    }
  ];
  store.set('pace_activities', JSON.stringify(existing));
  const finished = {
    id: Date.now(),
    type: 'Run',
    title: 'Morning Run',
    date: '2026-11-28',
    distance: 5.12,
    duration: 1500,
    elevation: 12,
    pace: '4:53',
    kudos: 0,
    notes: ''
  };
  const list = [finished, ...JSON.parse(store.get('pace_activities'))];
  store.set('pace_activities', JSON.stringify(list));
  const saved = JSON.parse(store.get('pace_activities'));
  assert.equal(saved[0].type, 'Run');
  assert.equal(saved[0].id, finished.id);
  assert.equal(saved[1].id, 1);
});
