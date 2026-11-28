/*! Pace athlete platform — full interactive behaviour (localStorage only) */
(function () {
  'use strict';

  // ---------- pure helpers (exported for tests) ----------
  function formatDuration(s) {
    s = Math.max(0, Math.floor(Number(s) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0');
    return m + ':' + String(sec).padStart(2, '0');
  }

  function formatPace(type, distanceKm, durationSec) {
    const d = Number(distanceKm) || 0;
    const t = Number(durationSec) || 0;
    if (d <= 0 || t <= 0) return '—';
    if (type === 'Ride') {
      return (d / (t / 3600)).toFixed(1) + ' km/h';
    }
    const secPerKm = t / d;
    const mm = Math.floor(secPerKm / 60);
    const ss = Math.round(secPerKm % 60) % 60;
    return mm + ':' + String(ss).padStart(2, '0');
  }

  function isWithinLastDays(dateStr, days, now) {
    const ref = now || new Date();
    const d = new Date(String(dateStr) + 'T12:00:00');
    if (Number.isNaN(d.getTime())) return false;
    const ms = days * 24 * 60 * 60 * 1000;
    return ref.getTime() - d.getTime() <= ms && d.getTime() <= ref.getTime() + 86400000;
  }

  function weeklyDistanceKm(activities, type, now) {
    return (activities || [])
      .filter((a) => (!type || a.type === type) && isWithinLastDays(a.date, 7, now))
      .reduce((s, a) => s + (Number(a.distance) || 0), 0);
  }

  let simSeed = 42;
  function nextSim() {
    simSeed = (simSeed * 1664525 + 1013904223) >>> 0;
    return (simSeed % 10000) / 10000;
  }
  function speedForType(type) {
    const ranges = { Run: [2.3, 3.6], Ride: [5, 9], Hike: [1.0, 1.6] };
    const [lo, hi] = ranges[type] || ranges.Run;
    return lo + nextSim() * (hi - lo);
  }

  const PAGE_IDS = ['dashboard', 'record', 'activities', 'segments', 'leaderboard', 'challenges', 'community', 'profile'];
  const PAGE_TITLES = {
    dashboard: 'Dashboard',
    record: 'Record',
    activities: 'Activities',
    segments: 'Segments',
    leaderboard: 'Leaderboard',
    challenges: 'Challenges',
    community: 'Community',
    profile: 'Profile'
  };

  window.PaceHelpers = {
    formatDuration,
    formatPace,
    isWithinLastDays,
    weeklyDistanceKm,
    speedForType,
    PAGE_IDS,
    _setSimSeed(s) { simSeed = s >>> 0; }
  };

  // ---------- DOM boot (log missing, never throw) ----------
  const root = document.getElementById('training');
  if (!root) {
    console.warn('[pace] #training not found — setup skipped');
    return;
  }
  const app = root.querySelector('.pace-app');
  if (!app) {
    console.warn('[pace] .pace-app not found — setup skipped');
    return;
  }

  function warnMissing(sel, ctx) {
    console.warn('[pace] element not found:', sel, ctx ? '(' + ctx + ')' : '');
  }

  // ---------- storage ----------
  function read(key, seed) {
    try {
      const raw = localStorage.getItem('pace_' + key);
      if (raw == null) {
        return typeof seed === 'object' && seed !== null ? JSON.parse(JSON.stringify(seed)) : seed;
      }
      return JSON.parse(raw);
    } catch (_) {
      return typeof seed === 'object' && seed !== null ? JSON.parse(JSON.stringify(seed)) : seed;
    }
  }
  function persist(key, value) {
    try {
      localStorage.setItem('pace_' + key, JSON.stringify(value));
    } catch (_) {}
  }
  function hasStorageKey(key) {
    try {
      return localStorage.getItem('pace_' + key) != null;
    } catch (_) {
      return false;
    }
  }

  function daysAgo(n) {
    const d = new Date();
    d.setDate(d.getDate() - n);
    return d.toISOString().slice(0, 10);
  }

  const SAMPLE_SEED = [
    { id: 9001, type: 'Run', title: 'Morning tempo run', date: daysAgo(1), distance: 6.42, duration: 1880, elevation: 48, pace: '4:53', kudos: 18, notes: 'Strong finish.', sample: true },
    { id: 9002, type: 'Ride', title: 'City loop', date: daysAgo(3), distance: 24.8, duration: 3610, elevation: 210, pace: '24.7 km/h', kudos: 32, notes: 'Easy endurance.', sample: true },
    { id: 9003, type: 'Run', title: 'Recovery miles', date: daysAgo(5), distance: 4.1, duration: 1510, elevation: 22, pace: '6:08', kudos: 9, notes: 'Relaxed effort.', sample: true },
    { id: 9004, type: 'Hike', title: 'Weekend trail', date: daysAgo(10), distance: 8.7, duration: 6840, elevation: 380, pace: '13:06', kudos: 24, notes: 'Great views.', sample: true }
  ];

  let activities;
  if (!hasStorageKey('activities') && !hasStorageKey('seeded')) {
    activities = SAMPLE_SEED.slice();
    persist('activities', activities);
    persist('seeded', true);
  } else {
    activities = read('activities', []);
    if (!Array.isArray(activities)) activities = [];
  }

  let segments = read('segments', [
    { id: 'seg-1', name: 'Riverside 1K', distanceKm: 1.0, targetSec: 280 },
    { id: 'seg-2', name: 'Hill Climb 0.5K', distanceKm: 0.5, targetSec: 200 },
    { id: 'seg-3', name: 'Park Loop 2K', distanceKm: 2.0, targetSec: 600 }
  ]);
  if (!Array.isArray(segments) || !segments.length) {
    segments = [
      { id: 'seg-1', name: 'Riverside 1K', distanceKm: 1.0, targetSec: 280 },
      { id: 'seg-2', name: 'Hill Climb 0.5K', distanceKm: 0.5, targetSec: 200 },
      { id: 'seg-3', name: 'Park Loop 2K', distanceKm: 2.0, targetSec: 600 }
    ];
  }
  let segmentBest = read('segment_best', {}) || {};
  let goals = read('goals', { Run: 20, Ride: 60, Hike: 10 }) || { Run: 20, Ride: 60, Hike: 10 };
  let challengeJoined = !!read('challenge_joined', false);
  let posts = read('posts', []) || [];
  if (!Array.isArray(posts)) posts = [];
  let likes = read('likes', {}) || {};
  let profile = read('profile', { name: 'Athlete', units: 'km', weeklyGoal: 25 }) || { name: 'Athlete', units: 'km', weeklyGoal: 25 };
  if (!profile.units) profile.units = 'km';
  if (!profile.name) profile.name = 'Athlete';

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  // Recorder state
  let recType = 'Run';
  let recStatus = 'ready';
  let recSeconds = 0;
  let recKm = 0;
  let recTimer = null;
  let discardArmed = false;
  let recConfirmMsg = '';
  let activityFilter = 'All';
  let deleteArmedId = null;
  let segTimers = {};

  function activityTitle(type) {
    const h = new Date().getHours();
    const period = h < 11 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening';
    return period + ' ' + type;
  }
  function toDisplayKm(km) {
    return profile.units === 'mi' ? (Number(km) || 0) * 0.621371 : Number(km) || 0;
  }
  function unitLabel() {
    return profile.units === 'mi' ? 'mi' : 'km';
  }
  function activityIcon(type) {
    return type === 'Ride' ? '🚴' : type === 'Hike' ? '⛰' : '↗';
  }

  // ---------- navigation ----------
  function switchPage(id) {
    if (!PAGE_IDS.includes(id)) {
      console.warn('[pace] unknown page', id);
      return;
    }
    app.querySelectorAll('.pace-page').forEach((p) => {
      p.classList.toggle('active', p.dataset.page === id);
    });
    app.querySelectorAll('.pace-nav-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.page === id);
    });
    // Page title (browser + optional in-app label)
    try {
      document.title = (PAGE_TITLES[id] || id) + ' · PACE · VYORA';
    } catch (_) {}
    let titleEl = app.querySelector('[data-pace-page-title]');
    if (!titleEl) {
      titleEl = el('div', 'pace-page-title');
      titleEl.setAttribute('data-pace-page-title', '');
      const shell = app.querySelector('.pace-shell') || app;
      shell.insertBefore(titleEl, shell.firstChild);
    }
    titleEl.textContent = PAGE_TITLES[id] || id;
    persist('page', id);
    renderPage(id);
  }

  function renderPage(id) {
    try {
      if (id === 'dashboard') renderDashboard();
      else if (id === 'activities') renderActivities();
      else if (id === 'record') renderRecord();
      else if (id === 'challenges') renderChallenges();
      else if (id === 'leaderboard') renderLeaderboard();
      else if (id === 'segments') renderSegments();
      else if (id === 'community') renderCommunity();
      else if (id === 'profile') renderProfile();
    } catch (err) {
      console.warn('[pace] render error on', id, err);
    }
  }

  // ---------- record ----------
  function renderRecord() {
    const page = app.querySelector('.pace-page[data-page="record"]');
    if (!page) return;
    const statusEl = page.querySelector('[data-rec-status]');
    if (statusEl) {
      statusEl.textContent = '● ' + (recStatus === 'ready' ? 'Ready' : recStatus === 'paused' ? 'Paused' : 'Recording');
      statusEl.className = 'status ' + recStatus;
    }
    const kmEl = page.querySelector('[data-rec-km]');
    if (kmEl) {
      while (kmEl.firstChild) kmEl.removeChild(kmEl.firstChild);
      kmEl.appendChild(document.createTextNode(toDisplayKm(recKm).toFixed(2) + ' '));
      const i = document.createElement('i');
      i.textContent = unitLabel();
      kmEl.appendChild(i);
    }
    const timeEl = page.querySelector('[data-rec-time]');
    if (timeEl) {
      timeEl.textContent = formatDuration(recSeconds);
      timeEl.classList.add('pace-tabular');
    }
    const paceEl = page.querySelector('[data-rec-pace]');
    if (paceEl) paceEl.textContent = formatPace(recType, recKm, recSeconds);

    page.querySelectorAll('.types button').forEach((b) => {
      b.classList.toggle('chosen', b.dataset.type === recType);
      b.disabled = recStatus !== 'ready';
    });

    const startBtn = page.querySelector('[data-rec-start]');
    const finishBtn = page.querySelector('[data-rec-finish]');
    const resetBtn = page.querySelector('[data-rec-reset]');
    if (startBtn) {
      startBtn.textContent =
        recStatus === 'recording' ? '⏸ Pause' : recStatus === 'paused' ? '▶ Resume' : '▶ Start recording';
    }
    if (finishBtn) finishBtn.hidden = recStatus === 'ready';
    if (resetBtn) {
      resetBtn.hidden = recStatus === 'ready' && recSeconds === 0 && recKm === 0;
      resetBtn.textContent = discardArmed ? 'Click again to discard' : '↺ Discard';
    }

    let sim = page.querySelector('.pace-sim-label');
    if (!sim) {
      sim = el('p', 'pace-sim-label muted', 'Simulated distance — no GPS');
      const stats = page.querySelector('.record-stats');
      if (stats && stats.parentNode) stats.parentNode.insertBefore(sim, stats.nextSibling);
    }
    let msg = page.querySelector('.pace-rec-msg');
    if (!msg) {
      msg = el('p', 'pace-rec-msg');
      const controls = page.querySelector('.controls');
      if (controls && controls.parentNode) controls.parentNode.appendChild(msg);
    }
    msg.textContent = recConfirmMsg || '';
  }

  function tickRecord() {
    if (recStatus !== 'recording') return;
    recSeconds += 1;
    recKm += speedForType(recType) / 1000;
    renderRecord();
  }

  function finishRecording() {
    if (recKm < 0.01 && recSeconds < 3) {
      recConfirmMsg = 'Record a bit longer before saving.';
      renderRecord();
      return;
    }
    const a = {
      id: Date.now(),
      type: recType,
      title: activityTitle(recType),
      date: new Date().toISOString().slice(0, 10),
      distance: +recKm.toFixed(2),
      duration: recSeconds,
      elevation: Math.round(nextSim() * 50),
      pace: formatPace(recType, recKm, recSeconds),
      kudos: 0,
      notes: ''
    };
    activities = [a, ...activities];
    persist('activities', activities);
    recStatus = 'ready';
    recSeconds = 0;
    recKm = 0;
    discardArmed = false;
    clearInterval(recTimer);
    recTimer = null;
    recConfirmMsg = 'Saved to Activities.';
    renderRecord();
    setTimeout(() => {
      recConfirmMsg = '';
      if (app.querySelector('.pace-page.active[data-page="record"]')) renderRecord();
    }, 2500);
  }

  // ---------- shared activity list ----------
  function openDetail(a) {
    const bd = app.querySelector('.pace-modal-backdrop');
    const body = app.querySelector('[data-modal-body]');
    if (!bd || !body) {
      warnMissing('.pace-modal-backdrop / [data-modal-body]', 'detail');
      return;
    }
    while (body.firstChild) body.removeChild(body.firstChild);
    const title = el('h3', '', a.title);
    body.appendChild(title);
    if (a.sample) body.appendChild(el('span', 'pace-sample-badge', 'Sample'));
    body.appendChild(el('p', 'muted', a.type + ' · ' + a.date));
    const grid = el('div', 'pace-detail-grid');
    [
      ['Distance', toDisplayKm(a.distance).toFixed(2) + ' ' + unitLabel()],
      ['Duration', formatDuration(a.duration)],
      ['Pace', a.pace || '—'],
      ['Elevation', (a.elevation || 0) + ' m']
    ].forEach(([lab, val]) => {
      const cell = el('div', 'panel');
      cell.append(el('small', 'muted', lab), el('b', '', val));
      grid.appendChild(cell);
    });
    body.appendChild(grid);
    body.appendChild(el('label', 'muted', 'Notes'));
    const ta = document.createElement('textarea');
    ta.className = 'pace-notes';
    ta.rows = 3;
    ta.value = a.notes || '';
    ta.addEventListener('blur', () => {
      const idx = activities.findIndex((x) => x.id === a.id);
      if (idx >= 0) {
        activities[idx].notes = ta.value;
        persist('activities', activities);
      }
    });
    body.appendChild(ta);
    const del = el('button', 'outline full pace-del-btn', deleteArmedId === a.id ? 'Click again to delete' : 'Delete activity');
    del.type = 'button';
    del.addEventListener('click', () => {
      if (deleteArmedId !== a.id) {
        deleteArmedId = a.id;
        del.textContent = 'Click again to delete';
        return;
      }
      activities = activities.filter((x) => x.id !== a.id);
      persist('activities', activities);
      deleteArmedId = null;
      bd.classList.remove('open');
      renderActivities();
      renderDashboard();
    });
    body.appendChild(del);
    const close = el('button', 'outline full', 'Close');
    close.type = 'button';
    close.setAttribute('data-close-modal', '');
    close.style.marginTop = '8px';
    body.appendChild(close);
    bd.classList.add('open');
  }

  function renderActivityRows(list, container, onOpen) {
    if (!container) return;
    container.replaceChildren();
    if (!list.length) {
      container.appendChild(el('p', 'muted', 'No activities yet. Record one to get started.'));
      return;
    }
    list.forEach((a) => {
      const row = el('button', 'activity-row');
      row.type = 'button';
      const icon = el('span', 'activity-icon', activityIcon(a.type));
      const name = el('span', 'activity-name');
      const titleRow = el('b', '', a.title + (a.sample ? ' ' : ''));
      name.appendChild(titleRow);
      if (a.sample) name.appendChild(el('span', 'pace-sample-badge', 'Sample'));
      name.appendChild(el('small', '', a.type + ' · ' + a.date));
      const val = el('span', 'activity-value');
      val.append(
        el('b', '', toDisplayKm(a.distance).toFixed(2) + ' ' + unitLabel()),
        el('small', '', formatDuration(a.duration) + ' · ' + (a.pace || '—'))
      );
      const kudos = el('span', 'kudos', '♡ ' + (a.kudos || 0));
      row.append(icon, name, val, kudos);
      row.addEventListener('click', () => onOpen && onOpen(a));
      container.appendChild(row);
    });
  }

  function sortedActivities() {
    return activities.slice().sort((a, b) => {
      if (String(b.date) !== String(a.date)) return String(b.date).localeCompare(String(a.date));
      return (b.id || 0) - (a.id || 0);
    });
  }

  function renderActivities() {
    const page = app.querySelector('.pace-page[data-page="activities"]');
    if (!page) return;
    const q = (page.querySelector('[data-search]')?.value || '').toLowerCase();
    let list = sortedActivities();
    if (activityFilter !== 'All') list = list.filter((a) => a.type === activityFilter);
    if (q) list = list.filter((a) => (a.title + a.type + (a.notes || '')).toLowerCase().includes(q));
    renderActivityRows(list, page.querySelector('[data-list]'), openDetail);
    page.querySelectorAll('.filters button').forEach((b) => {
      b.classList.toggle('active', b.dataset.filter === activityFilter);
    });
  }

  function renderDashboard() {
    const page = app.querySelector('.pace-page[data-page="dashboard"]');
    if (!page) return;
    const now = new Date();
    const weekKm = weeklyDistanceKm(activities, null, now);
    const weekSec = activities
      .filter((a) => isWithinLastDays(a.date, 7, now))
      .reduce((s, a) => s + (Number(a.duration) || 0), 0);
    const count = activities.length;
    const weeklyGoal = Number(profile.weeklyGoal) || 25;
    const goalPct = weeklyGoal > 0 ? Math.min(100, Math.round((weekKm / weeklyGoal) * 100)) : 0;

    function setStat(sel, value, unit) {
      const node = page.querySelector(sel);
      if (!node) return;
      while (node.firstChild) node.removeChild(node.firstChild);
      node.appendChild(document.createTextNode(value));
      if (unit) {
        const sm = document.createElement('small');
        sm.textContent = unit;
        node.appendChild(sm);
      }
    }
    setStat('[data-stat="km"]', toDisplayKm(weekKm).toFixed(1), unitLabel());
    setStat('[data-stat="hours"]', (weekSec / 3600).toFixed(1), 'hrs');
    setStat('[data-stat="count"]', String(count), 'sessions');
    page.querySelectorAll('[data-stat="goal"]').forEach((node) => {
      while (node.firstChild) node.removeChild(node.firstChild);
      node.appendChild(document.createTextNode(String(goalPct)));
      const sm = document.createElement('small');
      sm.textContent = '% complete';
      node.appendChild(sm);
    });
    const goalLeft = page.querySelector('[data-goal-left]');
    if (goalLeft) {
      const left = Math.max(0, weeklyGoal - weekKm);
      goalLeft.textContent = toDisplayKm(left).toFixed(1) + ' ' + unitLabel() + ' to go';
    }
    const orbit = page.querySelector('[data-orbit]');
    if (orbit) {
      while (orbit.firstChild) orbit.removeChild(orbit.firstChild);
      orbit.appendChild(document.createTextNode(toDisplayKm(weekKm).toFixed(1)));
      const sm = document.createElement('small');
      sm.textContent = unitLabel().toUpperCase() + ' LOGGED';
      orbit.appendChild(sm);
    }
    const recent = page.querySelector('[data-recent]');
    if (recent) {
      renderActivityRows(sortedActivities().slice(0, 3), recent, (a) => {
        switchPage('activities');
        openDetail(a);
      });
    }
  }

  function renderSegments() {
    const page = app.querySelector('.pace-page[data-page="segments"]');
    if (!page) return;
    const list = page.querySelector('[data-segments]');
    if (!list) return;
    list.replaceChildren();

    let form = page.querySelector('.pace-seg-form');
    if (!form) {
      form = el('div', 'pace-seg-form panel');
      form.appendChild(el('h3', '', 'Add segment'));
      const nameIn = document.createElement('input');
      nameIn.placeholder = 'Name';
      nameIn.className = 'pace-input';
      const distIn = document.createElement('input');
      distIn.type = 'number';
      distIn.step = '0.1';
      distIn.placeholder = 'Distance km';
      distIn.className = 'pace-input';
      const tgtIn = document.createElement('input');
      tgtIn.type = 'number';
      tgtIn.placeholder = 'Target seconds';
      tgtIn.className = 'pace-input';
      const addBtn = el('button', 'primary', 'Add segment');
      addBtn.type = 'button';
      addBtn.addEventListener('click', () => {
        const name = nameIn.value.trim();
        const distanceKm = Number(distIn.value);
        const targetSec = Number(tgtIn.value);
        if (!name || !(distanceKm > 0) || !(targetSec > 0)) return;
        segments = [...segments, { id: 'seg-' + Date.now(), name, distanceKm, targetSec }];
        persist('segments', segments);
        nameIn.value = '';
        distIn.value = '';
        tgtIn.value = '';
        renderSegments();
      });
      form.append(nameIn, distIn, tgtIn, addBtn);
      if (list.parentNode) list.parentNode.insertBefore(form, list);
    }

    segments.forEach((s) => {
      const row = el('div', 'pace-seg-row');
      const left = el('div', '');
      left.appendChild(el('b', '', s.name));
      const best = segmentBest[s.id];
      left.appendChild(
        el(
          'small',
          'muted',
          s.distanceKm + ' km · target ' + formatDuration(s.targetSec) + ' · best ' + (best != null ? formatDuration(best) : '—')
        )
      );
      const st = segTimers[s.id] || { running: false, seconds: 0 };
      if (st.running) left.appendChild(el('div', 'pace-tabular', 'Timing: ' + formatDuration(st.seconds)));
      const actions = el('div', 'pace-seg-actions');
      const start = el('button', 'outline', st.running ? 'Stop' : 'Start');
      start.type = 'button';
      start.addEventListener('click', () => {
        if (st.running) {
          clearInterval(st.interval);
          const secs = st.seconds;
          const prev = segmentBest[s.id];
          const isPb = prev == null || secs < prev;
          if (isPb) {
            segmentBest[s.id] = secs;
            persist('segment_best', segmentBest);
          }
          segTimers[s.id] = {
            running: false,
            seconds: 0,
            interval: null,
            lastMsg: isPb ? 'New personal best!' : 'Done · ' + formatDuration(secs)
          };
          renderSegments();
          return;
        }
        Object.keys(segTimers).forEach((id) => {
          if (segTimers[id].interval) clearInterval(segTimers[id].interval);
        });
        const state = { running: true, seconds: 0, interval: null };
        state.interval = setInterval(() => {
          state.seconds += 1;
          renderSegments();
        }, 1000);
        segTimers = { [s.id]: state };
        renderSegments();
      });
      actions.appendChild(start);
      if (segTimers[s.id] && segTimers[s.id].lastMsg) {
        actions.appendChild(el('span', 'pace-pb muted', segTimers[s.id].lastMsg));
      }
      row.append(left, actions);
      list.appendChild(row);
    });
  }

  function renderLeaderboard() {
    const page = app.querySelector('.pace-page[data-page="leaderboard"]');
    if (!page) return;
    const list = page.querySelector('[data-leaders]');
    if (!list) return;
    list.replaceChildren();
    list.appendChild(el('p', 'local-note', 'Ranks are based on your saved activities on this device.'));
    ['Run', 'Ride', 'Hike'].forEach((type) => {
      list.appendChild(el('h3', '', type));
      const typed = activities
        .filter((a) => a.type === type && Number(a.distance) > 0 && Number(a.duration) > 0)
        .slice();
      typed.sort((a, b) => {
        if (type === 'Ride') {
          return b.distance / (b.duration / 3600) - a.distance / (a.duration / 3600);
        }
        return a.duration / a.distance - b.duration / b.distance;
      });
      const top = typed.slice(0, 5);
      if (!top.length) {
        list.appendChild(el('p', 'muted', 'No ' + type + ' activities yet.'));
        return;
      }
      top.forEach((a, i) => {
        const row = el('div', 'pace-lead-row');
        row.append(
          el('b', '', '#' + (i + 1)),
          el('span', '', a.title),
          el('strong', 'lime-text', a.pace || formatPace(type, a.distance, a.duration))
        );
        list.appendChild(row);
      });
    });
  }

  function renderChallenges() {
    const page = app.querySelector('.pace-page[data-page="challenges"]');
    if (!page) return;
    const grid = page.querySelector('[data-challenges]');
    if (!grid) return;
    grid.replaceChildren();
    const joinRow = el('div', 'pace-join-row');
    const joinBtn = el('button', challengeJoined ? 'primary' : 'outline', challengeJoined ? 'Joined ✓' : 'Join challenge');
    joinBtn.type = 'button';
    joinBtn.addEventListener('click', () => {
      challengeJoined = !challengeJoined;
      persist('challenge_joined', challengeJoined);
      renderChallenges();
    });
    joinRow.appendChild(joinBtn);
    if (challengeJoined) joinRow.appendChild(el('span', 'pace-badge', 'Joined'));
    grid.appendChild(joinRow);

    ['Run', 'Ride', 'Hike'].forEach((type) => {
      const target = Number(goals[type]) || 20;
      const done = weeklyDistanceKm(activities, type, new Date());
      const pct = target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;
      const card = el('div', 'challenge' + (pct >= 100 ? ' pace-complete' : ''));
      card.appendChild(el('h3', '', type + ' · weekly distance'));
      const between = el('div', 'between');
      between.append(el('span', '', 'Progress'), el('b', 'lime-text', pct + '%'));
      card.appendChild(between);
      const prog = el('div', 'progress');
      const bar = document.createElement('span');
      bar.style.width = pct + '%';
      prog.appendChild(bar);
      card.appendChild(prog);
      card.appendChild(
        el('small', 'muted', toDisplayKm(done).toFixed(1) + ' / ' + toDisplayKm(target).toFixed(1) + ' ' + unitLabel())
      );
      const edit = el('div', 'pace-goal-edit');
      const inp = document.createElement('input');
      inp.type = 'number';
      inp.min = '1';
      inp.value = String(target);
      inp.className = 'pace-input';
      const save = el('button', 'outline', 'Save goal');
      save.type = 'button';
      save.addEventListener('click', () => {
        const v = Number(inp.value);
        if (!(v > 0)) return;
        goals[type] = v;
        persist('goals', goals);
        renderChallenges();
      });
      edit.append(inp, save);
      card.appendChild(edit);
      grid.appendChild(card);
    });
  }

  function renderCommunity() {
    const page = app.querySelector('.pace-page[data-page="community"]');
    if (!page) return;
    const feed = page.querySelector('[data-feed]');
    if (!feed) return;
    let extra = page.querySelector('.pace-composer-extra');
    if (!extra) {
      const composer = page.querySelector('.composer');
      if (composer) {
        extra = el('div', 'pace-composer-extra');
        const counter = el('span', 'muted pace-counter', '0 / 280');
        const sel = document.createElement('select');
        sel.className = 'pace-input';
        sel.setAttribute('data-attach', '');
        extra.append(counter, sel);
        const ta = composer.querySelector('[data-composer]');
        if (ta) {
          ta.setAttribute('maxlength', '280');
          ta.addEventListener('input', () => {
            counter.textContent = (ta.value || '').length + ' / 280';
          });
        }
        const row = composer.querySelector('.between');
        if (row) composer.insertBefore(extra, row);
        else composer.appendChild(extra);
      }
    }
    const sel = page.querySelector('[data-attach]');
    if (sel) {
      const prev = sel.value;
      while (sel.firstChild) sel.removeChild(sel.firstChild);
      sel.appendChild(new Option('No activity attached', ''));
      activities.slice(0, 20).forEach((a) => {
        sel.appendChild(new Option(a.title + ' (' + a.date + ')', String(a.id)));
      });
      try { sel.value = prev; } catch (_) {}
    }
    feed.replaceChildren();
    feed.appendChild(el('p', 'local-note', 'This feed is local to this device.'));
    if (!posts.length) {
      feed.appendChild(el('p', 'muted', 'Share your first activity.'));
      return;
    }
    posts
      .slice()
      .sort((a, b) => (b.id || 0) - (a.id || 0))
      .forEach((p) => {
        const item = el('div', 'pace-post');
        item.appendChild(el('b', '', p.name || profile.name || 'Athlete'));
        item.appendChild(el('p', '', p.text || ''));
        if (p.activityTitle) item.appendChild(el('span', 'pill', p.activityTitle));
        const likeBtn = el('button', 'quiet', likes[p.id] ? '♥ Kudos ' + (p.likes || 0) : '♡ Kudos ' + (p.likes || 0));
        likeBtn.type = 'button';
        likeBtn.addEventListener('click', () => {
          if (likes[p.id]) return;
          likes[p.id] = true;
          p.likes = (p.likes || 0) + 1;
          persist('likes', likes);
          persist('posts', posts);
          renderCommunity();
        });
        item.appendChild(likeBtn);
        feed.appendChild(item);
      });
  }

  function renderProfile() {
    const page = app.querySelector('.pace-page[data-page="profile"]');
    if (!page) return;
    const nameIn = page.querySelector('[name="name"]');
    if (nameIn) nameIn.value = profile.name || 'Athlete';
    const handle = page.querySelector('[name="handle"]');
    if (handle) handle.value = profile.handle || '';
    const loc = page.querySelector('[name="location"]');
    if (loc) loc.value = profile.location || '';
    const bio = page.querySelector('[name="bio"]');
    if (bio) bio.value = profile.bio || '';
    const goal = page.querySelector('[name="goal"]');
    if (goal) goal.value = profile.goal || '';
    const wg = page.querySelector('[name="weeklyGoal"]');
    if (wg) wg.value = profile.weeklyGoal || 25;

    let unitsRow = page.querySelector('.pace-units-row');
    if (!unitsRow) {
      const form = page.querySelector('.form') || page;
      unitsRow = el('div', 'pace-units-row');
      unitsRow.appendChild(el('span', '', 'Units: '));
      const kmBtn = el('button', 'outline pace-unit-btn', 'km');
      kmBtn.type = 'button';
      kmBtn.setAttribute('data-units', 'km');
      const miBtn = el('button', 'outline pace-unit-btn', 'mi');
      miBtn.type = 'button';
      miBtn.setAttribute('data-units', 'mi');
      kmBtn.addEventListener('click', () => {
        profile.units = 'km';
        persist('profile', profile);
        renderPage(app.querySelector('.pace-page.active')?.dataset.page || 'profile');
      });
      miBtn.addEventListener('click', () => {
        profile.units = 'mi';
        persist('profile', profile);
        renderPage(app.querySelector('.pace-page.active')?.dataset.page || 'profile');
      });
      unitsRow.append(kmBtn, miBtn);
      form.appendChild(unitsRow);
      const stats = el('div', 'pace-life-stats');
      stats.setAttribute('data-life-stats', '');
      form.appendChild(stats);
    }
    unitsRow.querySelectorAll('.pace-unit-btn').forEach((b) => {
      b.classList.toggle('primary', b.getAttribute('data-units') === profile.units);
    });
    const totalDist = activities.reduce((s, a) => s + (Number(a.distance) || 0), 0);
    const totalTime = activities.reduce((s, a) => s + (Number(a.duration) || 0), 0);
    let longest = null;
    activities.forEach((a) => {
      if (!longest || (Number(a.distance) || 0) > (Number(longest.distance) || 0)) longest = a;
    });
    const statsBox = page.querySelector('[data-life-stats]');
    if (statsBox) {
      statsBox.replaceChildren();
      statsBox.appendChild(el('h3', '', 'Lifetime stats'));
      statsBox.appendChild(el('p', '', 'Distance: ' + toDisplayKm(totalDist).toFixed(1) + ' ' + unitLabel()));
      statsBox.appendChild(el('p', '', 'Time: ' + formatDuration(totalTime)));
      statsBox.appendChild(el('p', '', 'Activities: ' + activities.length));
      statsBox.appendChild(
        el(
          'p',
          '',
          'Longest: ' +
            (longest
              ? longest.title + ' · ' + toDisplayKm(longest.distance).toFixed(1) + ' ' + unitLabel()
              : '—')
        )
      );
    }
  }

  // ---------- bind controls (log missing, continue) ----------
  const bound = [];
  const unbound = [];

  function bind(sel, ctx, handler, rootEl) {
    const scope = rootEl || app;
    const node = typeof sel === 'string' ? scope.querySelector(sel) : sel;
    if (!node) {
      unbound.push(ctx + ': ' + sel);
      warnMissing(sel, ctx);
      return null;
    }
    node.addEventListener('click', handler);
    bound.push(ctx + ': ' + sel);
    return node;
  }

  // Nav items
  const navItems = app.querySelectorAll('.pace-nav-item');
  if (!navItems.length) unbound.push('nav: .pace-nav-item');
  navItems.forEach((btn) => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page));
    bound.push('nav: ' + (btn.dataset.page || '?'));
  });

  // Page jumps (Find a challenge, View all, etc.)
  app.addEventListener('click', (e) => {
    const jump = e.target.closest('[data-page-jump]');
    if (jump) {
      switchPage(jump.dataset.pageJump);
      return;
    }
    if (e.target.closest('[data-close-modal]')) {
      app.querySelector('.pace-modal-backdrop')?.classList.remove('open');
      deleteArmedId = null;
    }
    if (e.target.classList && e.target.classList.contains('pace-modal-backdrop')) {
      e.target.classList.remove('open');
      deleteArmedId = null;
    }
  });
  bound.push('jumps: [data-page-jump] delegated');

  // Record controls
  const recPage = app.querySelector('.pace-page[data-page="record"]');
  if (!recPage) {
    unbound.push('record page');
  } else {
    const chips = recPage.querySelectorAll('.types button[data-type]');
    if (!chips.length) unbound.push('record chips');
    chips.forEach((b) => {
      b.addEventListener('click', () => {
        if (recStatus !== 'ready') return;
        recType = b.dataset.type || 'Run';
        renderRecord();
      });
      bound.push('chip: ' + b.dataset.type);
    });
    bind('[data-rec-start]', 'Start/Pause/Resume', () => {
      discardArmed = false;
      recConfirmMsg = '';
      if (recStatus === 'recording') {
        recStatus = 'paused';
        clearInterval(recTimer);
        recTimer = null;
      } else {
        recStatus = 'recording';
        clearInterval(recTimer);
        recTimer = setInterval(tickRecord, 1000);
      }
      renderRecord();
    }, recPage);
    bind('[data-rec-finish]', 'Finish', () => {
      clearInterval(recTimer);
      recTimer = null;
      finishRecording();
    }, recPage);
    bind('[data-rec-reset]', 'Discard', () => {
      if (!discardArmed) {
        discardArmed = true;
        renderRecord();
        return;
      }
      recStatus = 'ready';
      recSeconds = 0;
      recKm = 0;
      discardArmed = false;
      recConfirmMsg = '';
      clearInterval(recTimer);
      recTimer = null;
      renderRecord();
    }, recPage);
  }

  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    const tag = (e.target && e.target.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/i.test(tag) || e.target.isContentEditable) return;
    if (!app.querySelector('.pace-page.active[data-page="record"]')) return;
    e.preventDefault();
    recPage?.querySelector('[data-rec-start]')?.click();
  });
  bound.push('keyboard: Space on Record');

  // Activities filters
  const actPage = app.querySelector('.pace-page[data-page="activities"]');
  if (actPage) {
    actPage.querySelectorAll('.filters button').forEach((b) => {
      b.addEventListener('click', () => {
        activityFilter = b.dataset.filter || 'All';
        renderActivities();
      });
      bound.push('filter: ' + b.dataset.filter);
    });
    actPage.querySelector('[data-search]')?.addEventListener('input', () => renderActivities());
  }

  // Community post
  const comPage = app.querySelector('.pace-page[data-page="community"]');
  if (comPage) {
    bind('[data-post]', 'Community post', () => {
      const ta = comPage.querySelector('[data-composer]');
      const text = (ta?.value || '').trim().slice(0, 280);
      if (!text) return;
      const attachId = comPage.querySelector('[data-attach]')?.value;
      const act = activities.find((x) => String(x.id) === String(attachId));
      posts = [
        {
          id: Date.now(),
          name: profile.name || 'Athlete',
          time: 'just now',
          text,
          likes: 0,
          activityTitle: act ? act.title : ''
        },
        ...posts
      ];
      persist('posts', posts);
      if (ta) ta.value = '';
      renderCommunity();
    }, comPage);
  }

  // Profile save / reset
  const profPage = app.querySelector('.pace-page[data-page="profile"]');
  if (profPage) {
    bind('[data-save-profile]', 'Save profile', () => {
      profile.name = profPage.querySelector('[name="name"]')?.value || 'Athlete';
      profile.handle = profPage.querySelector('[name="handle"]')?.value || '';
      profile.location = profPage.querySelector('[name="location"]')?.value || '';
      profile.bio = profPage.querySelector('[name="bio"]')?.value || '';
      profile.goal = profPage.querySelector('[name="goal"]')?.value || '';
      profile.weeklyGoal = Number(profPage.querySelector('[name="weeklyGoal"]')?.value) || 25;
      persist('profile', profile);
      renderProfile();
    }, profPage);
    bind('[data-reset-demo]', 'Reset demo', () => {
      activities = SAMPLE_SEED.slice();
      persist('activities', activities);
      persist('seeded', true);
      posts = [];
      persist('posts', posts);
      likes = {};
      persist('likes', likes);
      renderPage(app.querySelector('.pace-page.active')?.dataset.page || 'profile');
    }, profPage);
  }

  console.info('[pace] bound controls:', bound.length, bound);
  if (unbound.length) console.warn('[pace] unbound / missing:', unbound);

  // Restore last page or default dashboard
  const savedPage = read('page', 'dashboard');
  const startPage = PAGE_IDS.includes(savedPage) ? savedPage : 'dashboard';
  switchPage(startPage);
})();