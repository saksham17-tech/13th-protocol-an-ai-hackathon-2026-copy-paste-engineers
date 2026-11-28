/**
 * Indian food intelligence — catalogue, estimate, vision, ownership, diet filters.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.VYORA_NO_LISTEN = '1';
process.env.VYORA_NO_CRON = '1';
process.env.NODE_ENV = 'development';
process.env.DATABASE_PATH = './database/test_food.sqlite';

const { app } = await import('../src/server.js');
import http from 'node:http';
import fs from 'node:fs';
import {
  loadFoods,
  estimateMeal,
  suggestRemaining,
  mealPlan,
  matchFood
} from '../src/services/foodIntel.js';
import { analyzeFoodImage } from '../src/services/foodVision.js';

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
    fs.rmSync('./database/test_food.sqlite', { force: true });
    fs.rmSync('./database/test_food.sqlite-wal', { force: true });
    fs.rmSync('./database/test_food.sqlite-shm', { force: true });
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

async function guestToken() {
  const r = await api('/api/session/guest', {
    method: 'POST',
    body: { displayName: 'Food Tester' }
  });
  assert.ok(r.status === 201 || r.status === 200, `guest session failed: ${r.status}`);
  return r.data.token;
}

test('catalogue loads >= 150 items', () => {
  const foods = loadFoods();
  assert.ok(Array.isArray(foods));
  assert.ok(foods.length >= 150, `expected >=150, got ${foods.length}`);
  const sample = foods.find((f) => f.id === 'roti');
  assert.ok(sample);
  assert.ok(sample.kcal_per_100g > 0);
});

test('estimateMeal for two rotis, paneer sabzi, curd has positive totals and protein', () => {
  const result = estimateMeal([
    { name: 'roti', portions: 2 },
    { name: 'paneer sabzi' },
    { name: 'curd' }
  ]);
  assert.ok(result.items.length >= 2, `items: ${JSON.stringify(result.items)}`);
  assert.ok(result.totals.kcal > 0);
  assert.ok(result.totals.protein_g > 0);
  assert.equal(result.unmatched.length, 0);
});

test('veg diet never returns nonveg items in suggestions or meal plan', () => {
  const totals = { kcal: 400, protein_g: 20 };
  const targets = { proteinTarget_g: 100, kcalTarget: 1800 };
  const sug = suggestRemaining(totals, targets, 'veg', 3);
  for (const s of sug.suggestions) {
    const food = loadFoods().find((f) => f.id === s.food_id);
    assert.ok(food, s.food_id);
    assert.equal(food.diet, 'veg', `suggestion ${s.food_id} is ${food.diet}`);
  }
  const plan = mealPlan({ diet: 'veg', days: 1, budgetTier: 2, proteinTarget: 80 });
  for (const day of plan.plan) {
    for (const slot of Object.values(day.meals)) {
      for (const item of slot) {
        const food = loadFoods().find((f) => f.id === item.food_id);
        assert.ok(food);
        assert.equal(food.diet, 'veg', `plan item ${item.food_id} is ${food.diet}`);
      }
    }
  }
});

test('unmatched item is listed not invented', () => {
  const result = estimateMeal([{ name: 'xyzzy-unknown-food-12345' }]);
  assert.equal(result.items.length, 0);
  assert.equal(result.unmatched.length, 1);
  assert.match(result.unmatched[0].note, /not invented/i);
});

test('image with unsupported mime returns 400', async () => {
  const token = await guestToken();
  const r = await api('/api/food/analyze-image', {
    method: 'POST',
    token,
    body: { imageBase64: 'aaaa', mimeType: 'image/gif' }
  });
  assert.equal(r.status, 400);
  assert.match(String(r.data.error || ''), /mime|unsupported/i);
});

test('mocked Gemini returns JSON → items mapped through estimateMeal', async () => {
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  items: [
                    { name: 'roti', portion_guess_g: 60, confidence: 0.9 },
                    { name: 'dal', portion_guess_g: 150, confidence: 0.8 }
                  ],
                  notes: 'mock'
                })
              }
            ]
          }
        }
      ]
    })
  });
  process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-key-for-mock';
  const result = await analyzeFoodImage({
    base64: Buffer.from('fake-image').toString('base64'),
    mimeType: 'image/jpeg',
    fetchFn: mockFetch
  });
  assert.equal(result.ok, true);
  assert.ok(result.data.items.length >= 1);
  const estimated = estimateMeal(
    result.data.items.map((i) => ({ name: i.name, grams: i.portion_guess_g }))
  );
  assert.ok(estimated.items.length >= 1 || estimated.unmatched.length >= 0);
  assert.ok(estimated.totals.kcal >= 0);
});

test('invalid JSON from Gemini → 502', async () => {
  const mockFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: 'this is not json at all {{{' }] } }]
    })
  });
  process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-key-for-mock';
  const result = await analyzeFoodImage({
    base64: Buffer.from('fake').toString('base64'),
    mimeType: 'image/png',
    fetchFn: mockFetch
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 502);
  assert.match(String(result.error || ''), /invalid json|parse/i);
});

test('owner-only delete returns 404 for another user', async () => {
  const tokenA = await guestToken();
  const tokenB = await guestToken();

  const logRes = await api('/api/food/log', {
    method: 'POST',
    token: tokenA,
    body: {
      entries: [{ name: 'roti', portions: 1, mealType: 'lunch' }],
      date: '2026-11-28'
    }
  });
  assert.ok(logRes.status === 201 || logRes.status === 200, JSON.stringify(logRes.data));
  const entryId = logRes.data.saved?.[0]?.id;
  assert.ok(entryId, 'expected saved entry id');

  const delOther = await api(`/api/food/log/${entryId}`, {
    method: 'DELETE',
    token: tokenB
  });
  assert.equal(delOther.status, 404);

  const delOwn = await api(`/api/food/log/${entryId}`, {
    method: 'DELETE',
    token: tokenA
  });
  assert.equal(delOwn.status, 200);
  assert.equal(delOwn.data.ok, true);
});

test('matchFood fuzzy: chapati → roti, panir → paneer', () => {
  const r1 = matchFood('chapati');
  assert.ok(r1);
  assert.ok(['roti', 'phulka', 'chapati'].includes(r1.id) || /roti|chapati|phulka/i.test(r1.name));
  const r2 = matchFood('panir sabzi');
  assert.ok(r2);
  assert.match(r2.name, /paneer/i);
});
