/**
 * Indian food intelligence API — log, estimate, vision, meal plan, substitutions.
 * All routes require authOnly. Additive only.
 */
import { db, isoNow, makeId } from '../db.js';
import { str } from '../utils/helpers.js';
import { authOnly } from '../middleware/auth.js';
import { foodAnalyzeLimiter } from '../middleware/rateLimits.js';
import {
  loadFoods,
  estimateMeal,
  matchFood,
  macroPlanTargets,
  suggestRemaining,
  substitutions,
  groceryList,
  mealPlan
} from '../services/foodIntel.js';
import { analyzeFoodImage } from '../services/foodVision.js';

const MEAL_TYPES = new Set(['breakfast', 'lunch', 'dinner', 'snack', 'other']);
const DIETS = new Set(['veg', 'nonveg', 'egg']);
const DISCLAIMER = 'Estimates only — not medical or clinical advice. Values are approximate.';

function todayDate() {
  return new Date().toISOString().slice(0, 10);
}

function daySummary(userId, logDate) {
  const entries = db
    .prepare(
      `SELECT id, log_date, meal_type, food_id, name, grams, kcal, protein_g, carb_g, fat_g, source, created_at
       FROM food_log_entries WHERE user_id = ? AND log_date = ? ORDER BY created_at ASC`
    )
    .all(userId, logDate);

  const totals = entries.reduce(
    (t, e) => {
      t.kcal += e.kcal || 0;
      t.protein_g += e.protein_g || 0;
      t.carb_g += e.carb_g || 0;
      t.fat_g += e.fat_g || 0;
      t.grams += e.grams || 0;
      return t;
    },
    { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0, grams: 0 }
  );
  for (const k of Object.keys(totals)) totals[k] = Math.round(totals[k] * 10) / 10;

  // Optional profile weight/goal from users or a lightweight profile table if present
  let profile = {};
  try {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (u) {
      profile.weightKg = u.weight_kg || u.weight || undefined;
      profile.goal = u.goal || u.fitness_goal || undefined;
      profile.sex = u.sex || u.gender || undefined;
      profile.age = u.age || undefined;
      profile.heightCm = u.height_cm || u.height || undefined;
    }
  } catch {
    /* ignore missing columns */
  }

  const targets = macroPlanTargets(profile);
  const remaining = {
    protein_g: Math.round(Math.max(0, targets.proteinTarget_g - totals.protein_g) * 10) / 10,
    kcal: Math.round(Math.max(0, targets.kcalTarget - totals.kcal))
  };
  const suggestions = suggestRemaining(totals, targets, 'veg', 3);

  return {
    date: logDate,
    entries,
    totals,
    proteinTarget_g: targets.proteinTarget_g,
    kcalTarget: targets.kcalTarget,
    remaining,
    suggestions,
    assumptions: targets.assumptions,
    disclaimer: DISCLAIMER
  };
}

/** Parse natural text like "I ate two rotis, paneer sabzi and curd" */
function parseFoodText(text) {
  const raw = String(text || '').toLowerCase();
  const numberWords = {
    half: 0.5,
    one: 1,
    a: 1,
    an: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
    seven: 7,
    eight: 8,
    nine: 9,
    ten: 10
  };

  // Split on commas, "and", "with", "&"
  const chunks = raw
    .replace(/\b(i ate|i had|for breakfast|for lunch|for dinner|today|yesterday)\b/gi, '')
    .split(/,|\band\b|\bwith\b|&/)
    .map((c) => c.trim())
    .filter(Boolean);

  const items = [];
  for (const chunk of chunks) {
    let portions = 1;
    let namePart = chunk;

    // leading number or word
    const numMatch = chunk.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
    if (numMatch) {
      portions = Number(numMatch[1]);
      namePart = numMatch[2];
    } else {
      const wordMatch = chunk.match(/^(half|one|a|an|two|three|four|five|six|seven|eight|nine|ten)\s+(.+)$/i);
      if (wordMatch) {
        portions = numberWords[wordMatch[1].toLowerCase()] ?? 1;
        namePart = wordMatch[2];
      }
    }

    // strip trailing "s" already handled by matchFood normalize
    namePart = namePart.replace(/\b(pieces?|plates?|bowls?|katoris?|glasses?|cups?)\b/gi, '').trim();
    if (!namePart) continue;

    const food = matchFood(namePart);
    if (food) {
      items.push({
        name: food.name,
        food_id: food.id,
        portions,
        grams: Math.round(food.portion_g * portions * 10) / 10,
        matched: true
      });
    } else {
      items.push({ name: namePart, portions, matched: false });
    }
  }
  return items;
}

export function registerFoodRoutes(app) {
  // Ensure catalogue loads at boot (fail fast if missing)
  loadFoods();

  app.post('/api/food/analyze-image', authOnly, foodAnalyzeLimiter, async (req, res) => {
    const imageBase64 = req.body?.imageBase64 ?? req.body?.base64;
    const mimeType = str(req.body?.mimeType || req.body?.mime || '', 40);
    const result = await analyzeFoodImage({ base64: imageBase64, mimeType });
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    const visionItems = result.data.items.map((it) => ({
      name: it.name,
      grams: it.portion_guess_g,
      confidence: it.confidence
    }));
    const estimated = estimateMeal(visionItems);
    return res.json({
      vision: result.data,
      items: estimated.items,
      totals: estimated.totals,
      unmatched: estimated.unmatched,
      disclaimer: DISCLAIMER
    });
  });

  app.post('/api/food/log', authOnly, (req, res) => {
    const userId = req.user.sub;
    const entriesIn = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (!entriesIn.length) return res.status(400).json({ error: 'entries array is required.' });
    if (entriesIn.length > 40) return res.status(400).json({ error: 'Too many entries (max 40).' });

    const logDate = str(req.body?.date || todayDate(), 12);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
      return res.status(400).json({ error: 'date must be YYYY-MM-DD.' });
    }

    const toEstimate = entriesIn.map((e) => ({
      name: str(e?.name, 120),
      grams: e?.grams,
      portions: e?.portions
    }));
    const estimated = estimateMeal(toEstimate);
    const now = isoNow();
    const insert = db.prepare(
      `INSERT INTO food_log_entries
       (id, user_id, log_date, meal_type, food_id, name, grams, kcal, protein_g, carb_g, fat_g, source, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const saved = [];
    for (let i = 0; i < estimated.items.length; i++) {
      const row = estimated.items[i];
      const mealType = str(entriesIn[i]?.mealType || 'other', 20).toLowerCase();
      const mt = MEAL_TYPES.has(mealType) ? mealType : 'other';
      const id = makeId();
      insert.run(
        id,
        userId,
        logDate,
        mt,
        row.food_id || null,
        row.name,
        row.grams,
        row.kcal,
        row.protein_g,
        row.carb_g,
        row.fat_g,
        'manual',
        now
      );
      saved.push({ id, ...row, meal_type: mt });
    }

    // Log unmatched as name-only zero-nutrition? Spec: computed nutrition — skip unmatched for save
    const summary = daySummary(userId, logDate);
    return res.status(201).json({
      saved,
      unmatched: estimated.unmatched,
      summary,
      disclaimer: DISCLAIMER
    });
  });

  app.post('/api/food/parse-text', authOnly, (req, res) => {
    const text = str(req.body?.text, 500);
    if (!text) return res.status(400).json({ error: 'text is required.' });
    const items = parseFoodText(text);
    const forEstimate = items.filter((x) => x.matched).map((x) => ({ name: x.name, portions: x.portions, grams: x.grams }));
    const estimated = estimateMeal(forEstimate);
    return res.json({
      items: items.map((x) => {
        const est = estimated.items.find((e) => e.name === x.name);
        return {
          ...x,
          ...(est
            ? { kcal: est.kcal, protein_g: est.protein_g, carb_g: est.carb_g, fat_g: est.fat_g }
            : {})
        };
      }),
      totals: estimated.totals,
      note: 'Confirmation only — nothing was saved. POST /api/food/log to persist.',
      disclaimer: DISCLAIMER
    });
  });

  app.get('/api/food/log', authOnly, (req, res) => {
    const userId = req.user.sub;
    const logDate = str(req.query?.date || todayDate(), 12);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(logDate)) {
      return res.status(400).json({ error: 'date must be YYYY-MM-DD.' });
    }
    return res.json(daySummary(userId, logDate));
  });

  app.delete('/api/food/log/:id', authOnly, (req, res) => {
    const userId = req.user.sub;
    const id = str(req.params.id, 80);
    if (!id) return res.status(400).json({ error: 'id required.' });
    const row = db.prepare('SELECT id FROM food_log_entries WHERE id = ? AND user_id = ?').get(id, userId);
    if (!row) return res.status(404).json({ error: 'Entry not found.' });
    db.prepare('DELETE FROM food_log_entries WHERE id = ? AND user_id = ?').run(id, userId);
    return res.json({ ok: true, id });
  });

  app.get('/api/food/meal-plan', authOnly, (req, res) => {
    const diet = str(req.query?.diet || 'veg', 20).toLowerCase();
    if (!DIETS.has(diet)) return res.status(400).json({ error: 'diet must be veg, nonveg, or egg.' });
    const days = Number(req.query?.days);
    if (!Number.isInteger(days) || days < 1 || days > 7) {
      return res.status(400).json({ error: 'days must be integer 1..7.' });
    }
    const budget = Number(req.query?.budget ?? 2);
    if (![1, 2, 3].includes(budget)) return res.status(400).json({ error: 'budget must be 1, 2, or 3.' });
    const region = str(req.query?.region || '', 30).toLowerCase();
    const proteinTarget = Number(req.query?.proteinTarget) || 80;
    if (proteinTarget < 20 || proteinTarget > 300) {
      return res.status(400).json({ error: 'proteinTarget out of range.' });
    }
    const plan = mealPlan({ diet, days, budgetTier: budget, region, proteinTarget });
    return res.json({ ...plan, disclaimer: DISCLAIMER });
  });

  app.get('/api/food/substitutions/:foodId', authOnly, (req, res) => {
    const foodId = str(req.params.foodId, 80);
    if (!foodId) return res.status(400).json({ error: 'foodId required.' });
    const diet = str(req.query?.diet || 'veg', 20).toLowerCase();
    const budget = Number(req.query?.budget ?? 3);
    const result = substitutions(foodId, diet, budget);
    if (result.error) return res.status(404).json(result);
    return res.json(result);
  });

  app.post('/api/food/grocery-list', authOnly, (req, res) => {
    const foodIds = Array.isArray(req.body?.foodIds) ? req.body.foodIds : [];
    if (foodIds.length > 100) return res.status(400).json({ error: 'Too many foodIds (max 100).' });
    const list = groceryList(foodIds.map((x) => str(x, 80)).filter(Boolean));
    return res.json(list);
  });
}
