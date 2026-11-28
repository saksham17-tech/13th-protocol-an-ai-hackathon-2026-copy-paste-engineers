/**
 * Calorie Check — polished mentor-demo UI.
 * No innerHTML / insertAdjacentHTML / outerHTML.
 *
 * Demo meal macros are embedded (no /api/food/search catalogue endpoint).
 * Values align with backend/data/indian_foods.json (IFCT-style per-100g).
 */
(function () {
  const root = document.getElementById('foodRoot');
  if (!root) return;

  const REQUEST_TIMEOUT_MS = 25000;
  const TIMEOUT_MSG =
    'The food service is taking too long. Try the demo meal below, or retry in a moment.';
  const DEFAULT_PROTEIN_TARGET = 80;

  /** Embedded per-100g figures from indian_foods.json (no network). */
  const DEMO_FOODS = {
    roti: {
      name: 'Roti',
      portion_g: 30,
      kcal_per_100g: 297,
      protein_g_per_100g: 9.5,
      carb_g_per_100g: 55,
      fat_g_per_100g: 3.7,
      fibre_g_per_100g: 4.5
    },
    paneer_sabzi: {
      name: 'Paneer Sabzi',
      portion_g: 120,
      kcal_per_100g: 180,
      protein_g_per_100g: 12,
      carb_g_per_100g: 6,
      fat_g_per_100g: 12,
      fibre_g_per_100g: 1
    },
    curd: {
      name: 'Curd',
      portion_g: 100,
      kcal_per_100g: 60,
      protein_g_per_100g: 3.5,
      carb_g_per_100g: 4.5,
      fat_g_per_100g: 3.5,
      fibre_g_per_100g: 0
    }
  };

  const DEMO_SUGGESTIONS = [
    { name: 'Dal (1 katori)', protein_g: 9, kcal: 150 },
    { name: 'Buttermilk (1 glass)', protein_g: 3, kcal: 60 }
  ];

  function el(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function setError(box, msg) {
    clear(box);
    if (msg) box.appendChild(el('p', 'food-error', msg));
  }

  function setStatus(box, msg) {
    clear(box);
    if (msg) box.appendChild(el('p', 'food-status', msg));
  }

  function getToken() {
    try {
      return localStorage.getItem('vyoraSessionToken');
    } catch (_) {
      return null;
    }
  }

  function readDemoIds() {
    try {
      const raw = localStorage.getItem('vyora_food_demo_ids');
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function writeDemoIds(ids) {
    try {
      localStorage.setItem('vyora_food_demo_ids', JSON.stringify(ids || []));
    } catch (_) {}
  }

  function todayStr() {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function macrosFromPer100(food, grams) {
    const g = Number(grams) || 0;
    const f = g / 100;
    return {
      kcal: Math.round(food.kcal_per_100g * f * 10) / 10,
      protein_g: Math.round(food.protein_g_per_100g * f * 10) / 10,
      carb_g: Math.round(food.carb_g_per_100g * f * 10) / 10,
      fat_g: Math.round(food.fat_g_per_100g * f * 10) / 10,
      fibre_g: Math.round((food.fibre_g_per_100g || 0) * f * 10) / 10
    };
  }

  function buildDemoMeal() {
    const rotiG = DEMO_FOODS.roti.portion_g * 2;
    const items = [
      {
        name: DEMO_FOODS.roti.name,
        grams: rotiG,
        portions: 2,
        mealType: 'lunch',
        source: 'demo',
        ...macrosFromPer100(DEMO_FOODS.roti, rotiG)
      },
      {
        name: DEMO_FOODS.paneer_sabzi.name,
        grams: DEMO_FOODS.paneer_sabzi.portion_g,
        portions: 1,
        mealType: 'lunch',
        source: 'demo',
        ...macrosFromPer100(DEMO_FOODS.paneer_sabzi, DEMO_FOODS.paneer_sabzi.portion_g)
      },
      {
        name: DEMO_FOODS.curd.name,
        grams: DEMO_FOODS.curd.portion_g,
        portions: 1,
        mealType: 'lunch',
        source: 'demo',
        ...macrosFromPer100(DEMO_FOODS.curd, DEMO_FOODS.curd.portion_g)
      }
    ];
    const totals = items.reduce(
      (t, it) => {
        t.kcal += it.kcal;
        t.protein_g += it.protein_g;
        t.carb_g += it.carb_g;
        t.fat_g += it.fat_g;
        t.fibre_g += it.fibre_g;
        return t;
      },
      { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0, fibre_g: 0 }
    );
    for (const k of Object.keys(totals)) totals[k] = Math.round(totals[k] * 10) / 10;
    return { items, totals, suggestions: DEMO_SUGGESTIONS, isDemo: true };
  }

  async function api(path, { method = 'GET', body, isJson = true } = {}) {
    const token = getToken();
    if (!token) {
      const err = new Error('Please log in to use Calorie Check.');
      err.status = 401;
      throw err;
    }
    const headers = { authorization: 'Bearer ' + token };
    let payload = body;
    if (isJson && body !== undefined) {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(path, {
        method,
        headers,
        body: payload,
        signal: controller.signal
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || data.message || 'Request failed (' + res.status + ')');
        err.status = res.status;
        err.data = data;
        throw err;
      }
      return data;
    } catch (e) {
      if (e && e.name === 'AbortError') {
        const err = new Error(TIMEOUT_MSG);
        err.status = 408;
        throw err;
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  // ---- state ----
  let pendingItems = [];
  let lastTotals = null;
  let lastSuggestions = [];
  let lastIsDemo = false;
  let proteinTarget = DEFAULT_PROTEIN_TARGET;
  let planFoodIds = [];

  // ---- shell ----
  const header = el('div', 'food-header');
  header.appendChild(el('h1', '', 'Calorie Check'));
  header.appendChild(
    el(
      'p',
      'food-disclaimer',
      'Calorie values are estimates for Indian foods, not medical advice.'
    )
  );
  root.appendChild(header);

  const loginMsg = el('div', 'food-login-msg');
  loginMsg.hidden = true;
  const loginText = el('p', '', 'Please log in to use Calorie Check.');
  const loginHint = el('p', 'food-status', 'Log in');
  loginMsg.append(loginText, loginHint);
  root.appendChild(loginMsg);

  const tabs = el('div', 'food-tabs');
  const tabDefs = [
    { id: 'log', label: 'Log' },
    { id: 'plan', label: 'Meal plan' },
    { id: 'subs', label: 'Substitutions' },
    { id: 'grocery', label: 'Grocery list' }
  ];
  const panels = {};
  tabDefs.forEach((t, i) => {
    const btn = el('button', 'food-tab' + (i === 0 ? ' active' : ''), t.label);
    btn.type = 'button';
    btn.setAttribute('data-food-tab', t.id);
    btn.addEventListener('click', () => showTab(t.id));
    tabs.appendChild(btn);
    const panel = el('div', 'food-panel' + (i === 0 ? ' active' : ''));
    panel.setAttribute('data-food-panel', t.id);
    panels[t.id] = panel;
  });
  root.appendChild(tabs);
  tabDefs.forEach((t) => root.appendChild(panels[t.id]));

  function showTab(id) {
    root.querySelectorAll('[data-food-tab]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-food-tab') === id);
    });
    root.querySelectorAll('[data-food-panel]').forEach((p) => {
      p.classList.toggle('active', p.getAttribute('data-food-panel') === id);
    });
  }

  function ensureAuth() {
    if (!getToken()) {
      loginMsg.hidden = false;
      return false;
    }
    loginMsg.hidden = true;
    return true;
  }

  // ========== LOG TAB ==========
  const logPanel = panels.log;

  // Photo
  const photoCard = el('div', 'food-card');
  photoCard.appendChild(el('h2', '', 'Photo of your plate'));
  photoCard.appendChild(
    el('p', 'food-card-desc', 'Snap a meal. We estimate Indian foods and portions — not medical advice.')
  );
  const drop = el('div', 'food-drop', 'Tap or drop a photo here (JPEG, PNG, WebP · max 5 MB)');
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = 'image/*';
  fileInput.capture = 'environment';
  fileInput.hidden = true;
  const preview = document.createElement('img');
  preview.className = 'food-preview';
  preview.alt = 'Selected meal photo';
  const photoErr = el('div', '');
  const photoStatus = el('div', '');
  const photoActions = el('div', 'food-actions');
  const photoBtn = el('button', 'food-btn', 'Analyse photo');
  photoBtn.type = 'button';
  photoBtn.disabled = true;
  const demoBtnPhoto = el('button', 'food-btn secondary', 'Load demo meal');
  demoBtnPhoto.type = 'button';
  photoActions.append(photoBtn, demoBtnPhoto);

  let photoBase64 = null;
  let photoMime = null;

  function rejectFile(msg) {
    photoBase64 = null;
    photoMime = null;
    photoBtn.disabled = true;
    preview.classList.remove('show');
    preview.removeAttribute('src');
    setError(photoErr, msg);
  }

  function acceptFile(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      rejectFile('Please choose an image file (JPEG, PNG, or WebP).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      rejectFile('Image must be 5 MB or smaller.');
      return;
    }
    setError(photoErr, '');
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const m = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
      if (!m) {
        rejectFile('Could not read image data.');
        return;
      }
      photoMime = m[1];
      photoBase64 = m[2];
      preview.src = dataUrl;
      preview.classList.add('show');
      photoBtn.disabled = false;
    };
    reader.onerror = () => rejectFile('Could not read the selected file.');
    reader.readAsDataURL(file);
  }

  drop.addEventListener('click', () => fileInput.click());
  drop.addEventListener('dragover', (e) => {
    e.preventDefault();
    drop.classList.add('drag');
  });
  drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('drag');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    acceptFile(f);
  });
  fileInput.addEventListener('change', () => {
    acceptFile(fileInput.files && fileInput.files[0]);
  });

  photoBtn.addEventListener('click', async () => {
    if (!ensureAuth() || !photoBase64) return;
    photoBtn.disabled = true;
    setStatus(photoStatus, 'Analysing photo…');
    setError(photoErr, '');
    Array.from(photoErr.querySelectorAll('button')).forEach((b) => b.remove());
    try {
      const data = await api('/api/food/analyze-image', {
        method: 'POST',
        body: { imageBase64: photoBase64, mimeType: photoMime }
      });
      setStatus(photoStatus, '');
      pendingItems = (data.items || []).map((it) => ({
        name: it.name,
        grams: it.grams,
        portions: 1,
        mealType: 'lunch',
        kcal: it.kcal,
        protein_g: it.protein_g,
        carb_g: it.carb_g,
        fat_g: it.fat_g,
        fibre_g: it.fibre_g
      }));
      lastTotals = data.totals || null;
      lastSuggestions = (data.suggestions && data.suggestions.suggestions) || data.balance || [];
      lastIsDemo = false;
      if (data.proteinTarget_g) proteinTarget = data.proteinTarget_g;
      renderPending(data.unmatched || []);
    } catch (e) {
      setStatus(photoStatus, '');
      setError(photoErr, '');
      Array.from(photoErr.querySelectorAll('button')).forEach((b) => b.remove());
      setError(photoErr, e.message || 'Analysis failed');
      const retry = el('button', 'food-btn secondary', 'Retry');
      retry.type = 'button';
      retry.addEventListener('click', () => photoBtn.click());
      photoErr.appendChild(retry);
    } finally {
      photoBtn.disabled = !photoBase64;
    }
  });

  photoCard.append(drop, fileInput, preview, photoErr, photoStatus, photoActions);
  logPanel.appendChild(photoCard);

  // Text parse
  const textCard = el('div', 'food-card');
  textCard.appendChild(el('h2', '', 'Type what you ate'));
  textCard.appendChild(
    el('p', 'food-card-desc', 'Describe a meal in plain English. We match common Indian foods.')
  );
  const textField = el('div', 'food-field');
  textField.appendChild(el('label', '', 'Meal description'));
  const textarea = document.createElement('textarea');
  textarea.placeholder = 'I ate two rotis, paneer sabzi and curd.';
  textField.appendChild(textarea);
  const textErr = el('div', '');
  const textStatus = el('div', '');
  const textActions = el('div', 'food-actions');
  const analyseBtn = el('button', 'food-btn', 'Analyse');
  analyseBtn.type = 'button';
  const demoBtnText = el('button', 'food-btn secondary', 'Load demo meal');
  demoBtnText.type = 'button';
  textActions.append(analyseBtn, demoBtnText);

  analyseBtn.addEventListener('click', async () => {
    if (!ensureAuth()) return;
    const text = (textarea.value || '').trim();
    if (!text) {
      setError(textErr, 'Enter a short description of what you ate.');
      return;
    }
    analyseBtn.disabled = true;
    setStatus(textStatus, 'Parsing…');
    setError(textErr, '');
    try {
      const data = await api('/api/food/parse-text', { method: 'POST', body: { text } });
      setStatus(textStatus, '');
      pendingItems = (data.items || [])
        .filter((it) => it.matched !== false)
        .map((it) => ({
          name: it.name,
          grams: it.grams,
          portions: it.portions || 1,
          mealType: 'lunch',
          kcal: it.kcal,
          protein_g: it.protein_g,
          carb_g: it.carb_g,
          fat_g: it.fat_g,
          fibre_g: it.fibre_g
        }));
      lastTotals = data.totals || null;
      lastSuggestions = (data.suggestions && data.suggestions.suggestions) || [];
      lastIsDemo = false;
      if (data.proteinTarget_g) proteinTarget = data.proteinTarget_g;
      const unmatched = (data.items || [])
        .filter((it) => it.matched === false)
        .map((it) => ({ name: it.name, note: 'Not in our catalogue. Adjust the grams or remove it.' }));
      renderPending(unmatched);
    } catch (e) {
      setStatus(textStatus, '');
      setError(textErr, e.message || 'Parse failed');
    } finally {
      analyseBtn.disabled = false;
    }
  });

  textCard.append(textField, textErr, textStatus, textActions);
  logPanel.appendChild(textCard);

  function loadDemoMeal() {
    const demo = buildDemoMeal();
    pendingItems = demo.items.map((it) => ({
      name: it.name,
      grams: it.grams,
      portions: it.portions,
      mealType: it.mealType,
      kcal: it.kcal,
      protein_g: it.protein_g,
      carb_g: it.carb_g,
      fat_g: it.fat_g,
      fibre_g: it.fibre_g,
      source: 'demo'
    }));
    lastTotals = demo.totals;
    lastSuggestions = demo.suggestions;
    lastIsDemo = true;
    setStatus(photoStatus, 'Demo meal: no AI call made.');
    setStatus(textStatus, 'Demo meal: no AI call made.');
    setError(photoErr, '');
    setError(textErr, '');
    renderPending([]);
  }

  demoBtnPhoto.addEventListener('click', loadDemoMeal);
  demoBtnText.addEventListener('click', loadDemoMeal);

  // Review / result
  const resultCard = el('div', 'food-card');
  resultCard.appendChild(el('h2', '', 'Review & save'));
  resultCard.appendChild(
    el('p', 'food-card-desc', 'Check portions, then add the meal to today’s log.')
  );
  const heroKcal = el('div', 'food-kcal-hero');
  const pendingBox = el('div', '');
  const totalsBox = el('div', 'food-totals');
  const reviewProtein = el('div', 'food-review-protein');
  const balanceBox = el('div', 'food-balance');
  const unmatchedBox = el('div', '');
  const saveErr = el('div', '');
  const saveBtn = el('button', 'food-btn', 'Add to today');
  saveBtn.type = 'button';
  saveBtn.disabled = true;

  function renderPending(unmatched) {
    clear(pendingBox);
    clear(totalsBox);
    clear(unmatchedBox);
    clear(heroKcal);
    clear(reviewProtein);
    clear(balanceBox);

    if (!pendingItems.length) {
      saveBtn.disabled = true;
      pendingBox.appendChild(el('p', 'food-status', 'No matched items yet.'));
      return;
    }
    saveBtn.disabled = false;

    // Table header
    const table = el('div', 'food-table-wrap');
    const head = el('div', 'food-table-head');
    ['Name', 'Portion', 'kcal', 'Protein'].forEach((h) => head.appendChild(el('span', '', h)));
    table.appendChild(head);

    pendingItems.forEach((item, idx) => {
      const row = el('div', 'food-edit-row');
      const nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.value = item.name || '';
      nameIn.addEventListener('change', () => {
        pendingItems[idx].name = nameIn.value.trim();
      });
      const gramsIn = document.createElement('input');
      gramsIn.type = 'number';
      gramsIn.min = '1';
      gramsIn.step = '1';
      gramsIn.placeholder = 'grams';
      if (item.grams) gramsIn.value = String(item.grams);
      gramsIn.addEventListener('change', () => {
        const g = Number(gramsIn.value);
        pendingItems[idx].grams = Number.isFinite(g) && g > 0 ? g : undefined;
      });
      const kcalCell = el('span', 'food-cell', item.kcal != null ? String(Math.round(item.kcal)) : '—');
      const proCell = el(
        'span',
        'food-cell',
        item.protein_g != null ? String(item.protein_g) + ' g' : '—'
      );
      const mealSel = document.createElement('select');
      ['breakfast', 'lunch', 'dinner', 'snack', 'other'].forEach((m) => {
        const o = document.createElement('option');
        o.value = m;
        o.textContent = m;
        if ((item.mealType || 'lunch') === m) o.selected = true;
        mealSel.appendChild(o);
      });
      mealSel.addEventListener('change', () => {
        pendingItems[idx].mealType = mealSel.value;
      });
      const rm = el('button', 'food-btn secondary', 'Remove');
      rm.type = 'button';
      rm.addEventListener('click', () => {
        pendingItems.splice(idx, 1);
        renderPending(unmatched);
      });
      row.append(nameIn, gramsIn, kcalCell, proCell, mealSel, rm);
      pendingBox.appendChild(row);
    });

    // Hero kcal
    const kcal = lastTotals && lastTotals.kcal != null ? Math.round(lastTotals.kcal) : '—';
    heroKcal.appendChild(el('strong', 'food-kcal-num', String(kcal)));
    heroKcal.appendChild(el('span', 'food-kcal-label', 'kcal estimated'));

    // Macro cards
    const macros = [
      ['Protein', lastTotals && lastTotals.protein_g, 'g'],
      ['Carbs', lastTotals && lastTotals.carb_g, 'g'],
      ['Fat', lastTotals && lastTotals.fat_g, 'g'],
      ['Fibre', lastTotals && (lastTotals.fibre_g != null ? lastTotals.fibre_g : '—'), 'g']
    ];
    macros.forEach(([label, val, unit]) => {
      const card = el('div', 'food-total-card');
      card.appendChild(el('span', '', label));
      card.appendChild(
        el('strong', '', val != null && val !== '—' ? String(val) + ' ' + unit : '—')
      );
      totalsBox.appendChild(card);
    });

    // Protein progress vs target
    const eatenP = (lastTotals && lastTotals.protein_g) || 0;
    reviewProtein.appendChild(
      el(
        'p',
        'food-status',
        eatenP + ' g of ' + proteinTarget + ' g protein today (this meal shown)'
      )
    );
    const bar = el('div', 'food-progress');
    const fill = document.createElement('span');
    const pct = proteinTarget > 0 ? Math.min(100, Math.round((eatenP / proteinTarget) * 100)) : 0;
    fill.style.width = pct + '%';
    bar.appendChild(fill);
    reviewProtein.appendChild(bar);

    // Balance suggestions
    if (lastSuggestions && lastSuggestions.length) {
      balanceBox.appendChild(el('p', 'food-balance-title', 'Balance your plate'));
      lastSuggestions.slice(0, 2).forEach((s) => {
        balanceBox.appendChild(
          el(
            'span',
            'food-chip',
            (s.name || '') +
              (s.protein_g != null ? ' · ' + s.protein_g + ' g protein' : '') +
              (s.kcal != null ? ' · ' + s.kcal + ' kcal' : '')
          )
        );
      });
    }

    if (unmatched && unmatched.length) {
      unmatched.forEach((u) => {
        unmatchedBox.appendChild(
          el(
            'p',
            'food-error',
            (u.name || 'Item') +
              ' — ' +
              (u.note || 'Not in our catalogue. Adjust the grams or remove it.')
          )
        );
      });
    }
  }

  saveBtn.addEventListener('click', async () => {
    if (!ensureAuth() || !pendingItems.length) return;
    saveBtn.disabled = true;
    setError(saveErr, '');
    try {
      const entries = pendingItems.map((it) => ({
        name: it.name,
        grams: it.grams,
        portions: it.portions || 1,
        mealType: it.mealType || 'other'
      }));
      const data = await api('/api/food/log', {
        method: 'POST',
        body: { entries, date: dateInput.value || todayStr() }
      });
      if (lastIsDemo && data.saved) {
        const ids = readDemoIds().concat((data.saved || []).map((s) => s.id).filter(Boolean));
        writeDemoIds(ids);
      }
      pendingItems = [];
      lastTotals = null;
      lastSuggestions = [];
      lastIsDemo = false;
      renderPending([]);
      setStatus(saveErr, 'Saved to log.');
      await loadDailyLog();
    } catch (e) {
      setError(saveErr, e.message || 'Save failed');
      saveBtn.disabled = false;
    }
  });

  resultCard.append(
    heroKcal,
    pendingBox,
    totalsBox,
    reviewProtein,
    balanceBox,
    unmatchedBox,
    saveErr,
    saveBtn
  );
  logPanel.appendChild(resultCard);

  // Daily log
  const dailyCard = el('div', 'food-card');
  dailyCard.appendChild(el('h2', '', 'Daily log'));
  dailyCard.appendChild(
    el('p', 'food-card-desc', 'Today’s meals grouped by type, with running totals.')
  );
  const dateRow = el('div', 'food-row');
  const dateField = el('div', 'food-field');
  dateField.appendChild(el('label', '', 'Date'));
  const dateInput = document.createElement('input');
  dateInput.type = 'date';
  dateInput.value = todayStr();
  dateField.appendChild(dateInput);
  const refreshBtn = el('button', 'food-btn secondary', 'Refresh');
  refreshBtn.type = 'button';
  const clearDemoBtn = el('button', 'food-btn secondary', 'Clear demo entries');
  clearDemoBtn.type = 'button';
  dateRow.append(dateField, refreshBtn, clearDemoBtn);
  const dailyErr = el('div', '');
  const daySummaryBox = el('div', 'food-day-summary');
  const dailyBody = el('div', '');
  const proteinBox = el('div', '');
  const suggestBox = el('div', 'food-chips');

  async function loadDailyLog() {
    if (!ensureAuth()) {
      clear(dailyBody);
      dailyBody.appendChild(
        el(
          'p',
          'food-status',
          'No meals logged yet today. Analyse a photo or load the demo meal to start.'
        )
      );
      return;
    }
    setError(dailyErr, '');
    setStatus(dailyBody, 'Loading…');
    clear(proteinBox);
    clear(suggestBox);
    clear(daySummaryBox);
    try {
      const data = await api('/api/food/log?date=' + encodeURIComponent(dateInput.value || todayStr()));
      clear(dailyBody);
      const entries = data.entries || [];
      const totals = data.totals || {};
      if (data.proteinTarget_g) proteinTarget = data.proteinTarget_g;

      // Day summary card
      daySummaryBox.appendChild(
        el(
          'div',
          'food-summary-line',
          Math.round(totals.kcal || 0) +
            ' kcal · ' +
            (totals.protein_g != null ? totals.protein_g : 0) +
            ' g protein · ' +
            entries.length +
            ' entries'
        )
      );

      if (!entries.length) {
        dailyBody.appendChild(
          el(
            'p',
            'food-status',
            'No meals logged yet today. Analyse a photo or load the demo meal to start.'
          )
        );
      } else {
        const order = ['breakfast', 'lunch', 'dinner', 'snack', 'other'];
        const groups = {};
        entries.forEach((e) => {
          const mt = (e.meal_type || 'other').toLowerCase();
          if (!groups[mt]) groups[mt] = [];
          groups[mt].push(e);
        });
        const keys = order.filter((k) => groups[k]).concat(Object.keys(groups).filter((k) => !order.includes(k)));
        keys.forEach((mt) => {
          const g = el('div', 'food-meal-group');
          const label = mt.charAt(0).toUpperCase() + mt.slice(1);
          g.appendChild(el('h3', '', label));
          let subKcal = 0;
          let subP = 0;
          groups[mt].forEach((entry) => {
            subKcal += entry.kcal || 0;
            subP += entry.protein_g || 0;
            const row = el('div', 'food-entry');
            const left = el('div', '');
            left.appendChild(
              el(
                'div',
                '',
                entry.name +
                  ' · ' +
                  (entry.grams != null ? entry.grams + ' g' : '') +
                  ' · ' +
                  (entry.kcal != null ? Math.round(entry.kcal) + ' kcal' : '')
              )
            );
            left.appendChild(
              el(
                'div',
                'food-status',
                'P ' +
                  (entry.protein_g != null ? entry.protein_g : '—') +
                  ' · C ' +
                  (entry.carb_g != null ? entry.carb_g : '—') +
                  ' · F ' +
                  (entry.fat_g != null ? entry.fat_g : '—')
              )
            );
            const del = el('button', 'food-btn secondary', 'Delete');
            del.type = 'button';
            del.addEventListener('click', async () => {
              try {
                await api('/api/food/log/' + encodeURIComponent(entry.id), { method: 'DELETE' });
                const ids = readDemoIds().filter((id) => id !== entry.id);
                writeDemoIds(ids);
                await loadDailyLog();
              } catch (err) {
                setError(dailyErr, err.message || 'Delete failed');
              }
            });
            row.append(left, del);
            g.appendChild(row);
          });
          g.appendChild(
            el(
              'p',
              'food-subtotal',
              'Subtotal: ' + Math.round(subKcal) + ' kcal · ' + Math.round(subP * 10) / 10 + ' g protein'
            )
          );
          dailyBody.appendChild(g);
        });
      }

      const eaten = totals.protein_g != null ? totals.protein_g : 0;
      proteinBox.appendChild(
        el('p', 'food-status', 'Protein: ' + eaten + ' / ' + proteinTarget + ' g target')
      );
      const bar = el('div', 'food-progress');
      const fill = document.createElement('span');
      fill.style.width =
        proteinTarget > 0 ? Math.min(100, Math.round((eaten / proteinTarget) * 100)) + '%' : '0%';
      bar.appendChild(fill);
      proteinBox.appendChild(bar);

      const sug = (data.suggestions && data.suggestions.suggestions) || [];
      if (sug.length) {
        suggestBox.appendChild(el('p', 'food-status', 'Suggestions to close the gap:'));
        sug.forEach((s) => {
          suggestBox.appendChild(
            el(
              'span',
              'food-chip',
              (s.name || '') +
                (s.protein_g != null ? ' · ' + s.protein_g + ' g protein' : '') +
                (s.kcal != null ? ' · ' + s.kcal + ' kcal' : '')
            )
          );
        });
      }
    } catch (e) {
      clear(dailyBody);
      setError(dailyErr, e.message || 'Could not load log');
    }
  }

  clearDemoBtn.addEventListener('click', async () => {
    if (!ensureAuth()) return;
    const ids = readDemoIds();
    if (!ids.length) {
      setStatus(dailyErr, 'No demo entries to clear.');
      return;
    }
    clearDemoBtn.disabled = true;
    try {
      for (const id of ids) {
        try {
          await api('/api/food/log/' + encodeURIComponent(id), { method: 'DELETE' });
        } catch (_) {
          /* already gone */
        }
      }
      writeDemoIds([]);
      setStatus(dailyErr, 'Demo entries cleared.');
      await loadDailyLog();
    } finally {
      clearDemoBtn.disabled = false;
    }
  });

  refreshBtn.addEventListener('click', () => loadDailyLog());
  dateInput.addEventListener('change', () => loadDailyLog());
  dailyCard.append(dateRow, dailyErr, daySummaryBox, proteinBox, suggestBox, dailyBody);
  logPanel.appendChild(dailyCard);

  // ========== MEAL PLAN ==========
  const planPanel = panels.plan;
  const planCard = el('div', 'food-card');
  planCard.appendChild(el('h2', '', 'Meal plan'));
  planCard.appendChild(
    el('p', 'food-card-desc', 'Generate a simple multi-day plan from the Indian foods catalogue.')
  );
  const planControls = el('div', 'food-grid-2');

  function makeSelect(label, options, id) {
    const field = el('div', 'food-field');
    field.appendChild(el('label', '', label));
    const sel = document.createElement('select');
    sel.id = id;
    options.forEach(([v, t]) => {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = t;
      sel.appendChild(o);
    });
    field.appendChild(sel);
    return { field, sel };
  }

  const dietSel = makeSelect(
    'Diet',
    [
      ['veg', 'Vegetarian'],
      ['nonveg', 'Non-vegetarian'],
      ['egg', 'Egg']
    ],
    'foodDiet'
  );
  const daysSel = makeSelect(
    'Days',
    [1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), String(d)]),
    'foodDays'
  );
  const budgetSel = makeSelect(
    'Budget',
    [
      ['1', 'Low'],
      ['2', 'Medium'],
      ['3', 'High']
    ],
    'foodBudget'
  );
  budgetSel.sel.value = '2';
  const regionSel = makeSelect(
    'Region',
    [
      ['', 'All'],
      ['north', 'North'],
      ['south', 'South'],
      ['east', 'East'],
      ['west', 'West']
    ],
    'foodRegion'
  );
  planControls.append(dietSel.field, daysSel.field, budgetSel.field, regionSel.field);
  const planBtn = el('button', 'food-btn', 'Generate plan');
  planBtn.type = 'button';
  const planErr = el('div', '');
  const planBody = el('div', '');
  planBtn.addEventListener('click', async () => {
    if (!ensureAuth()) return;
    planBtn.disabled = true;
    setError(planErr, '');
    setStatus(planBody, 'Building plan…');
    planFoodIds = [];
    try {
      const q = new URLSearchParams({
        diet: dietSel.sel.value,
        days: daysSel.sel.value,
        budget: budgetSel.sel.value,
        region: regionSel.sel.value || '',
        proteinTarget: '80'
      });
      const data = await api('/api/food/meal-plan?' + q.toString());
      clear(planBody);
      (data.plan || []).forEach((day) => {
        const box = el('div', 'food-plan-day');
        box.appendChild(
          el(
            'h3',
            '',
            'Day ' +
              day.day +
              (day.totals
                ? ' · ' + day.totals.kcal + ' kcal · ' + day.totals.protein_g + ' g protein'
                : '')
          )
        );
        const meals = day.meals || {};
        Object.keys(meals).forEach((slot) => {
          const slotBox = el('div', 'food-plan-slot');
          slotBox.appendChild(el('strong', '', slot));
          (meals[slot] || []).forEach((item) => {
            if (item.food_id) planFoodIds.push(item.food_id);
            slotBox.appendChild(
              el(
                'div',
                '',
                (item.name || '') +
                  (item.portion_name ? ' (' + item.portion_name + ')' : '') +
                  (item.kcal != null ? ' · ' + item.kcal + ' kcal' : '')
              )
            );
          });
          box.appendChild(slotBox);
        });
        planBody.appendChild(box);
      });
      if (!(data.plan || []).length) planBody.appendChild(el('p', 'food-status', 'No plan returned.'));
    } catch (e) {
      clear(planBody);
      setError(planErr, e.message || 'Plan failed');
    } finally {
      planBtn.disabled = false;
    }
  });
  planCard.append(planControls, planBtn, planErr, planBody);
  planPanel.appendChild(planCard);

  // ========== SUBSTITUTIONS ==========
  const subsPanel = panels.subs;
  const subsCard = el('div', 'food-card');
  subsCard.appendChild(el('h2', '', 'Substitutions'));
  subsCard.appendChild(el('p', 'food-card-desc', 'Find similar foods by name under a diet filter.'));
  const subsField = el('div', 'food-field');
  subsField.appendChild(el('label', '', 'Food name or id'));
  const subsInput = document.createElement('input');
  subsInput.type = 'text';
  subsInput.placeholder = 'e.g. paneer sabzi or roti';
  subsField.appendChild(subsInput);
  const subsDiet = makeSelect(
    'Diet filter',
    [
      ['veg', 'Vegetarian'],
      ['egg', 'Egg'],
      ['nonveg', 'Non-vegetarian']
    ],
    'foodSubsDiet'
  );
  const subsBtn = el('button', 'food-btn', 'Find substitutes');
  subsBtn.type = 'button';
  const subsErr = el('div', '');
  const subsBody = el('div', '');
  subsBtn.addEventListener('click', async () => {
    if (!ensureAuth()) return;
    const q = (subsInput.value || '').trim();
    if (!q) {
      setError(subsErr, 'Enter a food name or id.');
      return;
    }
    subsBtn.disabled = true;
    setError(subsErr, '');
    setStatus(subsBody, 'Looking up…');
    try {
      let foodId = q;
      if (!/^[a-z0-9-]+$/i.test(q) || q.includes(' ')) {
        const parsed = await api('/api/food/parse-text', { method: 'POST', body: { text: q } });
        const matched = (parsed.items || []).find((it) => it.matched !== false && it.food_id);
        if (!matched) throw new Error('No catalogue match for that name.');
        foodId = matched.food_id;
      }
      const data = await api(
        '/api/food/substitutions/' +
          encodeURIComponent(foodId) +
          '?diet=' +
          encodeURIComponent(subsDiet.sel.value) +
          '&budget=3'
      );
      clear(subsBody);
      subsBody.appendChild(el('p', 'food-status', 'Substitutes for ' + (data.name || foodId) + ':'));
      const list = data.substitutes || [];
      if (!list.length) {
        subsBody.appendChild(el('p', 'food-status', 'No substitutes under this diet/budget.'));
      } else {
        list.forEach((s) => {
          subsBody.appendChild(
            el(
              'div',
              'food-chip',
              (s.name || s.food_id) +
                (s.protein_g_per_100g != null ? ' · ' + s.protein_g_per_100g + ' g protein/100g' : '')
            )
          );
        });
      }
    } catch (e) {
      clear(subsBody);
      setError(subsErr, e.message || 'Lookup failed');
    } finally {
      subsBtn.disabled = false;
    }
  });
  subsCard.append(subsField, subsDiet.field, subsBtn, subsErr, subsBody);
  subsPanel.appendChild(subsCard);

  // ========== GROCERY ==========
  const groceryPanel = panels.grocery;
  const groceryCard = el('div', 'food-card');
  groceryCard.appendChild(el('h2', '', 'Grocery list'));
  groceryCard.appendChild(
    el('p', 'food-card-desc', 'Uses foods from the last generated meal plan.')
  );
  const groceryListBox = el('div', '');
  const groceryBtn = el('button', 'food-btn', 'Build grocery list');
  groceryBtn.type = 'button';
  const groceryErr = el('div', '');
  const groceryBody = el('div', '');

  function renderGroceryChecks() {
    clear(groceryListBox);
    const unique = Array.from(new Set(planFoodIds));
    if (!unique.length) {
      groceryListBox.appendChild(el('p', 'food-status', 'No plan foods yet.'));
      return;
    }
    unique.forEach((id) => {
      const label = el('label', 'food-check');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = id;
      cb.checked = true;
      label.append(cb, document.createTextNode(' ' + id));
      groceryListBox.appendChild(label);
    });
  }

  groceryBtn.addEventListener('click', async () => {
    if (!ensureAuth()) return;
    const ids = Array.from(groceryListBox.querySelectorAll('input[type=checkbox]:checked')).map(
      (c) => c.value
    );
    if (!ids.length) {
      setError(groceryErr, 'Select at least one food.');
      return;
    }
    groceryBtn.disabled = true;
    setError(groceryErr, '');
    setStatus(groceryBody, 'Building list…');
    try {
      const data = await api('/api/food/grocery-list', { method: 'POST', body: { foodIds: ids } });
      clear(groceryBody);
      const groups = data.groups || {};
      Object.keys(groups).forEach((cat) => {
        const box = el('div', 'food-meal-group');
        box.appendChild(el('h3', '', cat));
        (groups[cat] || []).forEach((item) => {
          box.appendChild(
            el(
              'div',
              '',
              (item.name || item.food_id) +
                (item.quantity != null ? ' × ' + item.quantity : '') +
                (item.approx_g != null ? ' (~' + item.approx_g + ' g)' : '')
            )
          );
        });
        groceryBody.appendChild(box);
      });
      if (!Object.keys(groups).length) groceryBody.appendChild(el('p', 'food-status', 'Empty list.'));
    } catch (e) {
      clear(groceryBody);
      setError(groceryErr, e.message || 'Grocery list failed');
    } finally {
      groceryBtn.disabled = false;
    }
  });

  root.querySelector('[data-food-tab="grocery"]')?.addEventListener('click', () => {
    renderGroceryChecks();
  });

  groceryCard.append(groceryListBox, groceryBtn, groceryErr, groceryBody);
  groceryPanel.appendChild(groceryCard);

  // Init — always show shell; demo works without login
  ensureAuth();
  if (getToken()) loadDailyLog();
  else {
    dailyBody.appendChild(
      el(
        'p',
        'food-status',
        'No meals logged yet today. Analyse a photo or load the demo meal to start.'
      )
    );
  }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-target="calorie"]');
    if (b) {
      ensureAuth();
      if (getToken()) loadDailyLog();
    }
  });
})();
