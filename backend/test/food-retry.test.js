/**
 * foodVision retry + fallback behaviour (injected fetch).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFoodImage } from '../src/services/foodVision.js';

process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'test-key-for-retry';
process.env.GEMINI_MODEL = 'gemini-3.8-flash';
process.env.GEMINI_FALLBACK_MODEL = 'gemini-3.6-flash';

const TINY_B64 = Buffer.from('fake-image-bytes').toString('base64');

function okJson() {
  return {
    candidates: [
      {
        content: {
          parts: [
            {
              text: JSON.stringify({
                items: [{ name: 'roti', portion_guess_g: 60, confidence: 0.9 }],
                notes: 'ok'
              })
            }
          ]
        }
      }
    ]
  };
}

function mockResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body || { error: { message: `status ${status}` } }
  };
}

test('a) primary 503 then 200 → ok:true with one same-model retry', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    if (calls.length === 1) return mockResponse(503, { error: { message: 'unavailable' } });
    return mockResponse(200, okJson());
  };
  const result = await analyzeFoodImage({
    base64: TINY_B64,
    mimeType: 'image/jpeg',
    fetchFn
  });
  assert.equal(result.ok, true);
  assert.ok(result.data.items.length >= 1);
  assert.equal(calls.length, 2, 'expected one retry on primary');
  assert.ok(calls.every((u) => u.includes('gemini-3.8-flash')), 'both calls on primary model');
});

test('b) primary 429 twice → fallback succeeds', async () => {
  const calls = [];
  const fetchFn = async (url) => {
    calls.push(url);
    if (url.includes('gemini-3.8-flash')) return mockResponse(429, { error: { message: 'rate limit' } });
    return mockResponse(200, okJson());
  };
  const result = await analyzeFoodImage({
    base64: TINY_B64,
    mimeType: 'image/png',
    fetchFn
  });
  assert.equal(result.ok, true);
  assert.equal(calls.length, 3, 'primary x2 + fallback x1');
  assert.ok(calls[0].includes('gemini-3.8-flash'));
  assert.ok(calls[1].includes('gemini-3.8-flash'));
  assert.ok(calls[2].includes('gemini-3.6-flash'));
});

test('c) all attempts fail → 503 busy message', async () => {
  const fetchFn = async () => mockResponse(503, { error: { message: 'down' } });
  const result = await analyzeFoodImage({
    base64: TINY_B64,
    mimeType: 'image/webp',
    fetchFn
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
  assert.match(String(result.error || ''), /busy right now/i);
});

test('d) Gemini 400 returns immediately with no retry', async () => {
  let calls = 0;
  const fetchFn = async () => {
    calls += 1;
    return mockResponse(400, { error: { message: 'bad request key=SECRET123' } });
  };
  const result = await analyzeFoodImage({
    base64: TINY_B64,
    mimeType: 'image/jpeg',
    fetchFn
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 400);
  assert.equal(calls, 1, 'must not retry on 400');
  assert.doesNotMatch(String(result.error || ''), /SECRET123/);
});
