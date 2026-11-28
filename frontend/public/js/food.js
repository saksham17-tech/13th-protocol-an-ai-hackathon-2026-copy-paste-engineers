/**
 * Calorie Check — additive page controller for #calorie.
 * No innerHTML / insertAdjacentHTML / outerHTML.
 */
(function () {
  const root = document.getElementById('foodRoot');
  if (!root) return;

  function el(tag, className, text) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function getToken() {
    try {
      return localStorage.getItem('vyoraSessionToken');
    } catch (_) {
      return null;
    }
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
    const res = await fetch(path, { method, headers, body: payload });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || data.message || ('Request failed (' + res.status + ')'));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function todayStr() {
    const d = new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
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

  // ---- state ----
  let pendingItems = [];
  let lastTotals = null;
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
  loginMsg.textContent = 'Please log in to use Calorie Check.';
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
      tabs.hidden = true;
      tabDefs.forEach((t) => {
        panels[t.id].hidden = true;
      });
      return false;
    }
    loginMsg.hidden = true;
    tabs.hidden = false;
    tabDefs.forEach((t) => {
      panels[t.id].hidden = false;
    });
    return true;
  }

  // ========== LOG TAB ==========
  const logPanel = panels.log;

  // Photo
  const photoCard = el('div', 'food-card');
  photoCard.appendChild(el('h2', '', 'Photo of your plate'));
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
  const photoBtn = el('button', 'food-btn', 'Analyse photo');
  photoBtn.type = 'button';
  photoBtn.disabled = true;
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
    try {
      const data = await api('/api/food/analyze-image', {
        method: 'POST',
        body: { imageBase64: photoBase64, mimeType: photoMime }
      });
      pendingItems = (data.items || []).map((it) => ({
        name: it.name,
        grams: it.grams,
        portions: 1,
        mealType: 'lunch'
      }));
      lastTotals = data.totals || null;
      renderPending(data.unmatched || []);
      setStatus(photoStatus, 'Photo analysed. Review items below, then add to today.');
    } catch (e) {
      setStatus(photoStatus, '');
      setError(photoErr, '');
      // Remove any previous Retry buttons before adding a new one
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

  photoCard.append(drop, fileInput, preview, photoErr, photoStatus, photoBtn);
  logPanel.appendChild(photoCard);

  // Text parse
  const textCard = el('div', 'food-card');
  textCard.appendChild(el('h2', '', 'Type what you ate'));
  const textField = el('div', 'food-field');
  textField.appendChild(el('label', '', 'Meal description'));
  const textarea = document.createElement('textarea');
  textarea.placeholder = 'I ate two rotis, paneer sabzi and curd.';
  textField.appendChild(textarea);
  const textErr = el('div', '');
  const textStatus = el('div', '');
  const analyseBtn = el('button', 'food-btn', 'Analyse');
  analyseBtn.type = 'button';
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
      pendingItems = (data.items || [])
        .filter((it) => it.matched !== false)
        .map((it) => ({
          name: it.name,
          grams: it.grams,
          portions: it.portions || 1,
          mealType: 'lunch'
        }));
      lastTotals = data.totals || null;
      const unmatched = (data.items || []).filter((it) => it.matched === false).map((it) => ({ name: it.name, note: 'Not in catalogue' }));
      renderPending(unmatched);
      setStatus(textStatus, 'Parsed. Adjust portions if needed, then add to today.');
    } catch (e) {
      setError(textErr, e.message || 'Parse failed');
    } finally {
      analyseBtn.disabled = false;
    }
  });
  textCard.append(textField, textErr, textStatus, analyseBtn);
  logPanel.appendChild(textCard);

  // Pending results
  const resultCard = el('div', 'food-card');
  resultCard.appendChild(el('h2', '', 'Review & save'));
  const pendingBox = el('div', '');
  const totalsBox = el('div', 'food-totals');
  const unmatchedBox = el('div', '');
  const saveErr = el('div', '');
  const saveBtn = el('button', 'food-btn', 'Add to today');
  saveBtn.type = 'button';
  saveBtn.disabled = true;

  function renderPending(unmatched) {
    clear(pendingBox);
    clear(totalsBox);
    clear(unmatchedBox);
    if (!pendingItems.length) {
      saveBtn.disabled = true;
      pendingBox.appendChild(el('p', 'food-status', 'No matched items yet.'));
      return;
    }
    saveBtn.disabled = false;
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
      row.append(nameIn, gramsIn, mealSel, rm);
      pendingBox.appendChild(row);
    });
    if (lastTotals) {
      [
        ['kcal', lastTotals.kcal],
        ['protein g', lastTotals.protein_g],
        ['carbs g', lastTotals.carb_g],
        ['fat g', lastTotals.fat_g]
      ].forEach(([label, val]) => {
        const card = el('div', 'food-total-card');
        card.appendChild(el('span', '', label));
        card.appendChild(el('strong', '', val != null ? String(val) : '—'));
        totalsBox.appendChild(card);
      });
    }
    if (unmatched && unmatched.length) {
      unmatchedBox.appendChild(el('p', 'food-status', 'Unmatched (not saved):'));
      unmatched.forEach((u) => {
        unmatchedBox.appendChild(el('p', 'food-error', (u.name || '') + (u.note ? ' — ' + u.note : '')));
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
      await api('/api/food/log', {
        method: 'POST',
        body: { entries, date: dateInput.value || todayStr() }
      });
      pendingItems = [];
      lastTotals = null;
      renderPending([]);
      setStatus(saveErr, 'Saved to log.');
      await loadDailyLog();
    } catch (e) {
      setError(saveErr, e.message || 'Save failed');
      saveBtn.disabled = false;
    }
  });

  resultCard.append(pendingBox, totalsBox, unmatchedBox, saveErr, saveBtn);
  logPanel.appendChild(resultCard);

  // Daily log
  const dailyCard = el('div', 'food-card');
  dailyCard.appendChild(el('h2', '', 'Daily log'));
  const dateRow = el('div', 'food-row');
  const dateField = el('div', 'food-field');
  dateField.appendChild(el('label', '', 'Date'));
  const dateInput = document.createElement('input');
  dateInput.type = 'date';
  dateInput.value = todayStr();
  dateField.appendChild(dateInput);
  const refreshBtn = el('button', 'food-btn secondary', 'Refresh');
  refreshBtn.type = 'button';
  dateRow.append(dateField, refreshBtn);
  const dailyErr = el('div', '');
  const dailyBody = el('div', '');
  const proteinBox = el('div', '');
  const suggestBox = el('div', 'food-chips');

  async function loadDailyLog() {
    if (!ensureAuth()) return;
    setError(dailyErr, '');
    setStatus(dailyBody, 'Loading…');
    clear(proteinBox);
    clear(suggestBox);
    try {
      const data = await api('/api/food/log?date=' + encodeURIComponent(dateInput.value || todayStr()));
      clear(dailyBody);
      const entries = data.entries || [];
      if (!entries.length) {
        dailyBody.appendChild(el('p', 'food-status', 'No entries for this day.'));
      } else {
        const groups = {};
        entries.forEach((e) => {
          const mt = e.meal_type || 'other';
          if (!groups[mt]) groups[mt] = [];
          groups[mt].push(e);
        });
        Object.keys(groups).forEach((mt) => {
          const g = el('div', 'food-meal-group');
          g.appendChild(el('h3', '', mt));
          groups[mt].forEach((entry) => {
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
                  (entry.kcal != null ? entry.kcal + ' kcal' : '')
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
                await loadDailyLog();
              } catch (err) {
                setError(dailyErr, err.message || 'Delete failed');
              }
            });
            row.append(left, del);
            g.appendChild(row);
          });
          dailyBody.appendChild(g);
        });
      }

      const totals = data.totals || {};
      const target = data.proteinTarget_g != null ? data.proteinTarget_g : null;
      const eaten = totals.protein_g != null ? totals.protein_g : 0;
      proteinBox.appendChild(
        el(
          'p',
          'food-status',
          'Protein: ' + eaten + (target != null ? ' / ' + target + ' g target' : ' g')
        )
      );
      const bar = el('div', 'food-progress');
      const fill = document.createElement('span');
      let pct = 0;
      if (target && target > 0) pct = Math.min(100, Math.round((eaten / target) * 100));
      fill.style.width = pct + '%';
      bar.appendChild(fill);
      proteinBox.appendChild(bar);

      const sug = (data.suggestions && data.suggestions.suggestions) || [];
      if (sug.length) {
        suggestBox.appendChild(el('p', 'food-status', 'Suggestions to close the gap:'));
        sug.forEach((s) => {
          const chip = el(
            'span',
            'food-chip',
            (s.name || '') +
              (s.protein_g != null ? ' · ' + s.protein_g + ' g protein' : '') +
              (s.kcal != null ? ' · ' + s.kcal + ' kcal' : '')
          );
          suggestBox.appendChild(chip);
        });
      }
    } catch (e) {
      clear(dailyBody);
      setError(dailyErr, e.message || 'Could not load log');
    }
  }

  refreshBtn.addEventListener('click', () => loadDailyLog());
  dateInput.addEventListener('change', () => loadDailyLog());
  dailyCard.append(dateRow, dailyErr, proteinBox, suggestBox, dailyBody);
  logPanel.appendChild(dailyCard);

  // ========== MEAL PLAN ==========
  const planPanel = panels.plan;
  const planCard = el('div', 'food-card');
  planCard.appendChild(el('h2', '', 'Meal plan'));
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
      ['west', 'West'],
      ['central', 'Central'],
      ['northeast', 'Northeast']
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
      if (!(data.plan || []).length) {
        planBody.appendChild(el('p', 'food-status', 'No plan returned.'));
      }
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
      // Resolve name → id via parse-text (no /api/food/search in backend)
      if (!/^[a-z0-9-]+$/i.test(q) || q.includes(' ')) {
        const parsed = await api('/api/food/parse-text', { method: 'POST', body: { text: q } });
        const matched = (parsed.items || []).find((it) => it.matched !== false && it.food_id);
        if (!matched) {
          throw new Error('No catalogue match for that name.');
        }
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
    el('p', 'food-status', 'Uses foods from the last generated meal plan. Generate a plan first, then select items.')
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
      if (!Object.keys(groups).length) {
        groceryBody.appendChild(el('p', 'food-status', 'Empty list.'));
      }
    } catch (e) {
      clear(groceryBody);
      setError(groceryErr, e.message || 'Grocery list failed');
    } finally {
      groceryBtn.disabled = false;
    }
  });

  // refresh checks when opening grocery tab
  root.querySelector('[data-food-tab="grocery"]')?.addEventListener('click', () => {
    renderGroceryChecks();
  });

  groceryCard.append(groceryListBox, groceryBtn, groceryErr, groceryBody);
  groceryPanel.appendChild(groceryCard);

  // Init
  if (ensureAuth()) {
    loadDailyLog();
  }

  // Re-check token when navigating to calorie
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-target="calorie"]');
    if (b) {
      if (ensureAuth()) loadDailyLog();
    }
  });
})();
