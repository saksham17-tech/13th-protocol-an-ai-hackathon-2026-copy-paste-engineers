/**
 * Gemini vision for Indian food plate analysis.
 * Key sent in x-goog-api-key header (not URL). Injectable fetch for tests.
 * Retries transient failures and falls back to a secondary model.
 */

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_BYTES = 5 * 1024 * 1024;
const RETRYABLE = new Set([429, 500, 503]);
const BUSY_MSG = 'Food analysis is busy right now. Please try again in a minute.';

const PROMPT = `Identify each visible Indian food item on the plate or in the image.
Estimate portion size in grams and approximate count/pieces where relevant.
Return ONLY valid JSON with this exact shape (no markdown, no commentary):
{"items":[{"name":"string","portion_guess_g":number,"confidence":0-1}],"notes":"string"}
Use common Indian food names (roti, dal, rice, paneer sabzi, etc.). If unsure, lower confidence and note it.`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function redact(msg) {
  return String(msg || '')
    .replace(/key=[^&\s'"]+/gi, 'key=REDACTED')
    .slice(0, 200);
}

function parseSuccessPayload(data) {
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  let parsed;
  try {
    const cleaned = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return { ok: false, status: 502, error: 'Gemini returned invalid JSON; could not parse food items.' };
  }
  if (!parsed || !Array.isArray(parsed.items)) {
    return { ok: false, status: 502, error: 'Gemini JSON missing items array.' };
  }
  const items = parsed.items
    .filter((x) => x && typeof x.name === 'string')
    .map((x) => ({
      name: String(x.name).trim().slice(0, 120),
      portion_guess_g: Number.isFinite(Number(x.portion_guess_g)) ? Number(x.portion_guess_g) : 100,
      confidence: Math.min(1, Math.max(0, Number(x.confidence) || 0.5))
    }));
  return {
    ok: true,
    data: {
      items,
      notes: String(parsed.notes || '').slice(0, 500)
    }
  };
}

/**
 * One generateContent attempt for a given model.
 * Returns { kind: 'ok', data } | { kind: 'retryable', status, error } | { kind: 'fatal', status, error }
 */
async function callModel(doFetch, model, geminiKey, body) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let response;
  let data;
  try {
    response = await doFetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': geminiKey
      },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify(body)
    });
    data = await response.json().catch(() => ({}));
  } catch {
    return { kind: 'fatal', status: 502, error: 'Gemini request failed: network or timeout.' };
  }

  if (response.ok) {
    return { kind: 'ok', data };
  }

  const msg = redact(data?.error?.message || `Gemini error (${response.status})`);
  if (RETRYABLE.has(response.status)) {
    return { kind: 'retryable', status: response.status, error: msg };
  }
  return {
    kind: 'fatal',
    status: response.status === 400 ? 400 : 502,
    error: msg
  };
}

/**
 * analyzeFoodImage({ base64, mimeType, fetchFn? })
 * Returns { ok: true, data } or { ok: false, status, error }
 */
export async function analyzeFoodImage({ base64, mimeType, fetchFn } = {}) {
  const mime = String(mimeType || '').toLowerCase().trim();
  if (!ALLOWED_MIME.has(mime)) {
    return { ok: false, status: 400, error: 'Unsupported mimeType. Use image/jpeg, image/png, or image/webp.' };
  }
  const b64 = String(base64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!b64) {
    return { ok: false, status: 400, error: 'imageBase64 is required.' };
  }
  let size;
  try {
    size = Buffer.byteLength(b64, 'base64');
  } catch {
    return { ok: false, status: 400, error: 'Invalid base64 image data.' };
  }
  if (size > MAX_BYTES) {
    return { ok: false, status: 400, error: 'Image exceeds 5 MB limit after decoding.' };
  }

  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!geminiKey) {
    return { ok: false, status: 503, error: 'Gemini is not configured (set GEMINI_API_KEY).' };
  }

  const primary = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
  const fallback = (process.env.GEMINI_FALLBACK_MODEL || 'gemini-3.6-flash').trim();
  const models = [primary];
  if (fallback && fallback !== primary) models.push(fallback);

  const body = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: PROMPT },
          { inline_data: { mime_type: mime, data: b64 } }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: 512,
      responseMimeType: 'application/json'
    }
  };

  const doFetch = fetchFn || globalThis.fetch;

  for (const model of models) {
    let result = await callModel(doFetch, model, geminiKey, body);
    if (result.kind === 'ok') {
      return parseSuccessPayload(result.data);
    }
    if (result.kind === 'fatal') {
      return { ok: false, status: result.status, error: result.error };
    }

    // Retryable (429/500/503): wait 1500 ms and retry same model once
    await sleep(1500);
    result = await callModel(doFetch, model, geminiKey, body);
    if (result.kind === 'ok') {
      return parseSuccessPayload(result.data);
    }
    if (result.kind === 'fatal') {
      return { ok: false, status: result.status, error: result.error };
    }
    // Still retryable → try next model (fallback)
  }

  return {
    ok: false,
    status: 503,
    error: BUSY_MSG
  };
}
