/**
 * Indian food intelligence — catalogue matching, meal estimation, targets, suggestions.
 * Additive service; does not alter existing plan/diet engines.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../');
const DATA_PATH = path.join(root, 'data/indian_foods.json');

let _cache = null;

export function loadFoods() {
  if (_cache) return _cache;
  const raw = fs.readFileSync(DATA_PATH, 'utf8');
  const list = JSON.parse(raw);
  if (!Array.isArray(list) || list.length < 1) {
    throw new Error('indian_foods.json is empty or invalid');
  }
  _cache = list;
  return _cache;
}

/** Normalize for fuzzy match: lower, strip plurals/common endings, collapse spaces */
function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .trim()
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/(ies)\b/g, 'y')
    .replace(/(s|es)\b/g, '')
    .replace(/panir/g, 'paneer')
    .replace(/chapathi|chappati|chapati/g, 'roti')
    .replace(/phulka/g, 'phulka')
    .replace(/dahi|yogurt|yoghurt/g, 'curd')
    .replace(/chawal|rice/g, 'rice')
    .trim();
}

function scoreMatch(queryNorm, food) {
  const nameN = normalize(food.name);
  const idN = normalize(food.id);
  if (queryNorm === nameN || queryNorm === idN) return 100;
  if (nameN.includes(queryNorm) || queryNorm.includes(nameN)) return 80;
  for (const a of food.aliases || []) {
    const aN = normalize(a);
    if (queryNorm === aN) return 95;
    if (aN.includes(queryNorm) || queryNorm.includes(aN)) return 75;
  }
  // token overlap
  const qTokens = queryNorm.split(' ').filter(Boolean);
  const fTokens = new Set([nameN, idN, ...(food.aliases || []).map(normalize)].join(' ').split(' '));
  let hits = 0;
  for (const t of qTokens) if (fTokens.has(t)) hits++;
  if (hits && hits === qTokens.length) return 70;
  if (hits >= 1 && qTokens.length <= 2) return 50;
  return 0;
}

/**
 * Match a free-text name to the best catalogue item.
 * Returns the food object or null (never invents).
 */
export function matchFood(name) {
  const foods = loadFoods();
  const q = normalize(name);
  if (!q) return null;
  let best = null;
  let bestScore = 0;
  for (const f of foods) {
    const sc = scoreMatch(q, f);
    if (sc > bestScore) {
      bestScore = sc;
      best = f;
    }
  }
  return bestScore >= 50 ? best : null;
}

/**
 * estimateMeal(items): [{ name, grams?, portions? }]
 * Returns { items: [{...nutrition}], totals, unmatched: [{name, note}] }
 */
export function estimateMeal(items) {
  const list = Array.isArray(items) ? items : [];
  const matched = [];
  const unmatched = [];
  const totals = { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0, fibre_g: 0, grams: 0 };

  for (const raw of list) {
    const name = String(raw?.name || '').trim();
    if (!name) continue;
    const food = matchFood(name);
    if (!food) {
      unmatched.push({ name, note: 'No catalogue match; not invented.' });
      continue;
    }
    let grams = Number(raw.grams);
    if (!Number.isFinite(grams) || grams <= 0) {
      const portions = Number(raw.portions);
      const p = Number.isFinite(portions) && portions > 0 ? portions : 1;
      grams = (food.portion_g || 100) * p;
    }
    const factor = grams / 100;
    const row = {
      food_id: food.id,
      name: food.name,
      grams: Math.round(grams * 10) / 10,
      kcal: Math.round(food.kcal_per_100g * factor * 10) / 10,
      protein_g: Math.round(food.protein_g_per_100g * factor * 10) / 10,
      carb_g: Math.round(food.carb_g_per_100g * factor * 10) / 10,
      fat_g: Math.round(food.fat_g_per_100g * factor * 10) / 10,
      fibre_g: Math.round(food.fibre_g_per_100g * factor * 10) / 10,
      diet: food.diet,
      portion_name: food.portion_name
    };
    matched.push(row);
    totals.kcal += row.kcal;
    totals.protein_g += row.protein_g;
    totals.carb_g += row.carb_g;
    totals.fat_g += row.fat_g;
    totals.fibre_g += row.fibre_g;
    totals.grams += row.grams;
  }

  for (const k of Object.keys(totals)) {
    totals[k] = Math.round(totals[k] * 10) / 10;
  }
  return { items: matched, totals, unmatched };
}

/**
 * macroPlanTargets(profile): protein from weight & goal; kcal from profile or Mifflin-St Jeor.
 */
export function macroPlanTargets(profile = {}) {
  const weightKg = Number(profile.weightKg || profile.weight || 70) || 70;
  const goal = String(profile.goal || profile.goalType || 'maintain').toLowerCase();
  let proteinMult = 1.6;
  if (goal.includes('maintain') || goal === 'maintain') proteinMult = 1.2;
  else if (goal.includes('muscle') || goal.includes('gain') || goal.includes('bulk')) proteinMult = 1.8;
  else if (goal.includes('lose') || goal.includes('cut') || goal.includes('fat')) proteinMult = 1.6;

  const proteinTarget = Math.round(weightKg * proteinMult * 10) / 10;

  let kcalTarget = Number(profile.kcalTarget || profile.calorieTarget || profile.tdee);
  const assumptions = [];
  if (!Number.isFinite(kcalTarget) || kcalTarget <= 0) {
    // Mifflin-St Jeor resting estimate, then * activity 1.4 (lightly active)
    const sex = String(profile.sex || profile.gender || 'male').toLowerCase();
    const age = Number(profile.age) || 30;
    const heightCm = Number(profile.heightCm || profile.height) || 170;
    let bmr;
    if (sex.startsWith('f')) {
      bmr = 10 * weightKg + 6.25 * heightCm - 5 * age - 161;
    } else {
      bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
    }
    kcalTarget = Math.round(bmr * 1.4);
    assumptions.push(
      `kcal estimated via Mifflin-St Jeor (weight=${weightKg}kg, height=${heightCm}cm, age=${age}, sex=${sex}) × 1.4 activity`
    );
  } else {
    assumptions.push('kcal target taken from profile');
  }
  assumptions.push(`protein = ${proteinMult} g/kg body weight for goal "${goal}"`);

  return {
    proteinTarget_g: proteinTarget,
    kcalTarget,
    weightKg,
    goal,
    assumptions
  };
}

/**
 * suggestRemaining: 2–3 foods that close protein and kcal gap, respecting diet & budget.
 */
export function suggestRemaining(totals, targets, diet = 'veg', budgetTier = 3) {
  const foods = loadFoods();
  const dietFilter = String(diet || 'veg').toLowerCase();
  const budget = Math.min(3, Math.max(1, Number(budgetTier) || 3));
  const needP = Math.max(0, (targets?.proteinTarget_g || 0) - (totals?.protein_g || 0));
  const needK = Math.max(0, (targets?.kcalTarget || 0) - (totals?.kcal || 0));

  const allowed = foods.filter((f) => {
    if (f.budget_tier > budget) return false;
    if (dietFilter === 'veg') return f.diet === 'veg';
    if (dietFilter === 'egg') return f.diet === 'veg' || f.diet === 'egg';
    return true; // nonveg accepts all
  });

  // Prefer high protein density, moderate kcal
  const scored = allowed
    .map((f) => {
      const p100 = f.protein_g_per_100g || 0;
      const k100 = f.kcal_per_100g || 1;
      const density = p100 / k100;
      // prefer items that can fill need with 1–2 portions
      const portP = (f.portion_g / 100) * p100;
      const portK = (f.portion_g / 100) * k100;
      let score = density * 100 + Math.min(portP, needP + 5);
      if (needP > 5 && portP < 3) score -= 20;
      if (needK < 50 && portK > 200) score -= 15;
      // deprioritize pure fats/snacks when protein needed
      if (['fat', 'condiment', 'drink'].includes(f.category) && needP > 5) score -= 30;
      return { food: f, score, portP, portK };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const picks = [];
  const used = new Set();
  for (const s of scored) {
    if (picks.length >= 3) break;
    if (used.has(s.food.id)) continue;
    used.add(s.food.id);
    picks.push({
      food_id: s.food.id,
      name: s.food.name,
      portion_name: s.food.portion_name,
      portion_g: s.food.portion_g,
      kcal: Math.round((s.food.kcal_per_100g * s.food.portion_g) / 100 * 10) / 10,
      protein_g: Math.round((s.food.protein_g_per_100g * s.food.portion_g) / 100 * 10) / 10,
      reason: needP > 5 ? 'helps close protein gap' : 'helps close calorie gap'
    });
  }
  return {
    gap: { protein_g: Math.round(needP * 10) / 10, kcal: Math.round(needK) },
    suggestions: picks
  };
}

export function substitutions(foodId, diet = 'veg', budgetTier = 3) {
  const foods = loadFoods();
  const food = foods.find((f) => f.id === foodId);
  if (!food) return { foodId, substitutes: [], error: 'unknown foodId' };
  const dietFilter = String(diet || 'veg').toLowerCase();
  const budget = Math.min(3, Math.max(1, Number(budgetTier) || 3));
  const ids = food.substitutes || [];
  const out = [];
  for (const sid of ids) {
    const s = foods.find((f) => f.id === sid);
    if (!s) continue;
    if (s.budget_tier > budget) continue;
    if (dietFilter === 'veg' && s.diet !== 'veg') continue;
    if (dietFilter === 'egg' && s.diet === 'nonveg') continue;
    out.push({
      food_id: s.id,
      name: s.name,
      diet: s.diet,
      budget_tier: s.budget_tier,
      kcal_per_100g: s.kcal_per_100g,
      protein_g_per_100g: s.protein_g_per_100g
    });
  }
  return { foodId, name: food.name, substitutes: out };
}

export function groceryList(planItems) {
  const foods = loadFoods();
  const counts = new Map();
  const ids = Array.isArray(planItems) ? planItems : [];
  for (const id of ids) {
    const fid = typeof id === 'string' ? id : id?.food_id || id?.id;
    if (!fid) continue;
    counts.set(fid, (counts.get(fid) || 0) + 1);
  }
  const groups = {};
  for (const [fid, n] of counts) {
    const f = foods.find((x) => x.id === fid);
    if (!f) continue;
    const cat = f.category || 'other';
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push({
      food_id: f.id,
      name: f.name,
      quantity: n,
      portion_name: f.portion_name,
      approx_g: Math.round(f.portion_g * n)
    });
  }
  return { groups, itemCount: counts.size };
}

/**
 * Deterministic meal plan for 1–7 days.
 */
export function mealPlan({ diet = 'veg', days = 1, budgetTier = 2, region = '', proteinTarget = 80 } = {}) {
  const foods = loadFoods();
  const d = Math.min(7, Math.max(1, Number(days) || 1));
  const budget = Math.min(3, Math.max(1, Number(budgetTier) || 2));
  const dietFilter = String(diet || 'veg').toLowerCase();
  const regionFilter = String(region || '').toLowerCase().trim();
  const pTarget = Number(proteinTarget) || 80;

  const allowed = foods.filter((f) => {
    if (f.budget_tier > budget) return false;
    if (dietFilter === 'veg') return f.diet === 'veg';
    if (dietFilter === 'egg') return f.diet === 'veg' || f.diet === 'egg';
    return true;
  }).filter((f) => {
    if (!regionFilter) return true;
    return f.region === regionFilter || f.region === 'pan-india';
  });

  const byCat = (cats) => allowed.filter((f) => cats.includes(f.category));
  const breakfastPool = byCat(['breakfast', 'bread', 'fruit', 'dairy']).concat(
    allowed.filter((f) => ['idli', 'dosa', 'poha', 'upma', 'oats', 'besan-chilla', 'paratha', 'roti'].includes(f.id))
  );
  const lunchPool = byCat(['meal', 'dal', 'curry', 'grain', 'sabzi', 'bread']);
  const dinnerPool = lunchPool;
  const snackPool = byCat(['snack', 'fruit', 'protein', 'dairy', 'salad']);

  // Stable sort by id for determinism
  const sortStable = (arr) => [...arr].sort((a, b) => a.id.localeCompare(b.id));

  const pick = (pool, dayIndex, slot, count = 2) => {
    const sorted = sortStable(pool);
    if (!sorted.length) return [];
    const start = (dayIndex * 7 + slot) % sorted.length;
    const out = [];
    for (let i = 0; i < count && i < sorted.length; i++) {
      out.push(sorted[(start + i) % sorted.length]);
    }
    return out;
  };

  const plan = [];
  for (let day = 0; day < d; day++) {
    const meals = {
      breakfast: pick(breakfastPool, day, 0, 2).map(toPlanItem),
      lunch: pick(lunchPool, day, 1, 3).map(toPlanItem),
      dinner: pick(dinnerPool, day, 2, 3).map(toPlanItem),
      snack: pick(snackPool, day, 3, 1).map(toPlanItem)
    };
    // Boost protein if short
    let dayProtein = [...meals.breakfast, ...meals.lunch, ...meals.dinner, ...meals.snack]
      .reduce((s, x) => s + x.protein_g, 0);
    if (dayProtein < pTarget * 0.7) {
      const proteinBoost = sortStable(
        allowed.filter((f) => (f.protein_g_per_100g || 0) >= 10 && !['fat', 'condiment'].includes(f.category))
      );
      if (proteinBoost.length) {
        const extra = proteinBoost[(day * 3) % proteinBoost.length];
        meals.snack.push(toPlanItem(extra));
        dayProtein += toPlanItem(extra).protein_g;
      }
    }
    const all = [...meals.breakfast, ...meals.lunch, ...meals.dinner, ...meals.snack];
    plan.push({
      day: day + 1,
      meals,
      totals: {
        kcal: Math.round(all.reduce((s, x) => s + x.kcal, 0) * 10) / 10,
        protein_g: Math.round(all.reduce((s, x) => s + x.protein_g, 0) * 10) / 10
      }
    });
  }

  return {
    diet: dietFilter,
    days: d,
    budgetTier: budget,
    region: regionFilter || null,
    proteinTarget: pTarget,
    plan
  };
}

function toPlanItem(f) {
  const g = f.portion_g || 100;
  return {
    food_id: f.id,
    name: f.name,
    portion_name: f.portion_name,
    grams: g,
    kcal: Math.round((f.kcal_per_100g * g) / 100 * 10) / 10,
    protein_g: Math.round((f.protein_g_per_100g * g) / 100 * 10) / 10
  };
}
