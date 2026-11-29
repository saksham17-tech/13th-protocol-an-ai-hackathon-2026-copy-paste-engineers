/* VYORA auth UI: log in, create account, forgot password, log out.
 * Uses window.VyoraAPI from js/api.js. All DOM is built with createElement and textContent. */
(function () {
  'use strict';

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var PHONE_RE = /^\+?[0-9]{8,15}$/;
  var CODE_RE = /^[0-9]{6}$/;
  var PASS_MIN = 8;
  var LOGIN_FAIL = 'Email or password is incorrect.';
  var RESET_SENT = 'If an account exists for that email, a code has been sent.';

  var refs = { views: {}, login: {}, register: {}, forgot: {} };
  var state = { me: null, trigger: null, resetEmail: '', armedLogout: false, armTimer: null };

  function api() { return window.VyoraAPI || null; }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function errText(err, fallback) {
    return (err && typeof err.message === 'string' && err.message) ? err.message : fallback;
  }

  function setMsg(node, text, kind) {
    node.textContent = text || '';
    node.className = 'auth-msg' + (kind ? ' is-' + kind : '');
  }

  function setFieldError(field, text) {
    field.err.textContent = text || '';
    field.input.setAttribute('aria-invalid', text ? 'true' : 'false');
  }

  function setBusy(btn, busy, label) {
    btn.disabled = !!busy;
    btn.textContent = label;
  }

  function toast(message) {
    var t = document.getElementById('toast');
    if (!t) return;
    t.textContent = message;
    t.classList.add('show');
    clearTimeout(t._authTimer);
    t._authTimer = setTimeout(function () { t.classList.remove('show'); }, 2800);
  }

  function makeField(id, labelText, type, opts) {
    opts = opts || {};
    var wrap = el('div', 'auth-field');
    var label = el('label', 'auth-label', labelText);
    label.setAttribute('for', id);
    var input = el('input', 'auth-input');
    input.id = id;
    input.name = id;
    input.type = type || 'text';
    if (opts.autocomplete) input.autocomplete = opts.autocomplete;
    if (opts.placeholder) input.placeholder = opts.placeholder;
    if (opts.maxLength) input.maxLength = opts.maxLength;
    if (opts.inputMode) input.inputMode = opts.inputMode;
    var err = el('p', 'auth-error');
    err.id = id + '-err';
    err.setAttribute('aria-live', 'polite');
    input.setAttribute('aria-describedby', err.id);
    wrap.append(label, input, err);
    return { wrap: wrap, input: input, err: err };
  }

  function makeButton(label, cls, type) {
    var b = el('button', cls || 'auth-btn', label);
    b.type = type || 'button';
    return b;
  }

  function makeLink(label, onClick) {
    var b = el('button', 'auth-link', label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function strengthText(pw) {
    if (!pw) return 'Use at least 8 characters. A mix of letters, numbers and symbols is stronger.';
    if (pw.length < PASS_MIN) return 'Too short. Use at least 8 characters.';
    var score = 0;
    if (pw.length >= 10) score++;
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    return score >= 3 ? 'Strength: strong' : 'Strength: fair. Add numbers, capitals or symbols.';
  }

  /* ---------- views ---------- */

  function buildLogin() {
    var root = el('form', 'auth-view');
    root.dataset.view = 'login';
    root.noValidate = true;
    var email = makeField('authLoginEmail', 'Email', 'email', { autocomplete: 'email', placeholder: 'you@example.com' });
    var pass = makeField('authLoginPassword', 'Password', 'password', { autocomplete: 'current-password' });
    var msg = el('p', 'auth-msg');
    msg.setAttribute('aria-live', 'polite');
    var submit = makeButton('Log in', 'auth-btn', 'submit');
    var links = el('div', 'auth-links');
    links.append(
      makeLink('Forgot password?', function () { showView('forgot'); }),
      makeLink('Create account', function () { showView('register'); })
    );
    var googleWrap = el('div', 'auth-google');
    googleWrap.id = 'authGoogleWrap';
    var divider = el('p', 'auth-divider', 'or');
    root.append(googleWrap, divider, email.wrap, pass.wrap, msg, submit, links);
    root.addEventListener('submit', function (e) { e.preventDefault(); doLogin(); });
    refs.login = { root: root, email: email, pass: pass, msg: msg, submit: submit, googleWrap: googleWrap, divider: divider };
    return root;
  }

  function buildRegister() {
    var root = el('form', 'auth-view');
    root.dataset.view = 'register';
    root.noValidate = true;
    var name = makeField('authRegName', 'Display name', 'text', { autocomplete: 'name', maxLength: 60, placeholder: 'Your name' });
    var email = makeField('authRegEmail', 'Email', 'email', { autocomplete: 'email', placeholder: 'you@example.com' });
    var pass = makeField('authRegPassword', 'Password (min 8 characters)', 'password', { autocomplete: 'new-password' });
    var hint = el('p', 'auth-hint', strengthText(''));
    hint.setAttribute('aria-live', 'polite');
    pass.input.addEventListener('input', function () { hint.textContent = strengthText(pass.input.value); });
    var confirm = makeField('authRegConfirm', 'Confirm password', 'password', { autocomplete: 'new-password' });
    var phone = makeField('authRegPhone', 'Phone (optional)', 'tel', { autocomplete: 'tel', inputMode: 'tel', placeholder: '+919876543210' });
    var msg = el('p', 'auth-msg');
    msg.setAttribute('aria-live', 'polite');
    var submit = makeButton('Create account', 'auth-btn', 'submit');
    var links = el('div', 'auth-links');
    links.append(makeLink('Already have an account? Log in', function () { showView('login'); }));
    pass.wrap.appendChild(hint);
    root.append(name.wrap, email.wrap, pass.wrap, confirm.wrap, phone.wrap, msg, submit, links);
    root.addEventListener('submit', function (e) { e.preventDefault(); doRegister(); });
    refs.register = { root: root, name: name, email: email, pass: pass, confirm: confirm, phone: phone, msg: msg, submit: submit };
    return root;
  }

  function buildForgot() {
    var root = el('form', 'auth-view');
    root.dataset.view = 'forgot';
    root.noValidate = true;

    // Step 1: request a code
    var step1 = el('div', 'auth-step');
    var email = makeField('authForgotEmail', 'Email', 'email', { autocomplete: 'email', placeholder: 'you@example.com' });
    var msg1 = el('p', 'auth-msg');
    msg1.setAttribute('aria-live', 'polite');
    var send = makeButton('Send code', 'auth-btn', 'button');
    var back1 = el('div', 'auth-links');
    back1.append(makeLink('Back to log in', function () { showView('login'); }));
    step1.append(email.wrap, msg1, send, back1);

    // Step 2: enter the code and a new password
    var step2 = el('div', 'auth-step');
    step2.hidden = true;
    var code = makeField('authResetCode', '6-digit code', 'text', { inputMode: 'numeric', maxLength: 6, autocomplete: 'one-time-code', placeholder: '123456' });
    var newPass = makeField('authResetPassword', 'New password (min 8 characters)', 'password', { autocomplete: 'new-password' });
    var confirm = makeField('authResetConfirm', 'Confirm new password', 'password', { autocomplete: 'new-password' });
    var msg2 = el('p', 'auth-msg');
    msg2.setAttribute('aria-live', 'polite');
    var submit = makeButton('Reset password', 'auth-btn', 'submit');
    var back2 = el('div', 'auth-links');
    back2.append(
      makeLink('Send a new code', function () { showResetStep(1); }),
      makeLink('Back to log in', function () { showView('login'); })
    );
    step2.append(code.wrap, newPass.wrap, confirm.wrap, msg2, submit, back2);

    root.append(step1, step2);
    root.addEventListener('submit', function (e) {
      e.preventDefault();
      if (step2.hidden) doSendCode(); else doReset();
    });
    refs.forgot = {
      root: root, step1: { wrap: step1, email: email, msg: msg1, send: send },
      step2: { wrap: step2, code: code, newPass: newPass, confirm: confirm, msg: msg2, submit: submit }
    };
    return root;
  }

  function showResetStep(n) {
    refs.forgot.step1.wrap.hidden = n !== 1;
    refs.forgot.step2.wrap.hidden = n !== 2;
    var target = n === 1 ? refs.forgot.step1.email.input : refs.forgot.step2.code.input;
    if (target) target.focus();
  }

  function showView(name) {
    ['login', 'register', 'forgot'].forEach(function (v) { refs.views[v].hidden = v !== name; });
    refs.tabLogin.setAttribute('aria-selected', String(name === 'login'));
    refs.tabRegister.setAttribute('aria-selected', String(name === 'register'));
    refs.tabs.hidden = name === 'forgot';
    refs.title.textContent = { login: 'Log in', register: 'Create account', forgot: 'Reset password' }[name];
    if (name === 'forgot') showResetStep(1);
    var first = refs.views[name].querySelector('input');
    if (first) first.focus();
  }

  function buildModal() {
    var dialog = el('div', 'auth-dialog');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'authTitle');

    var head = el('div', 'auth-head');
    refs.title = el('h2', 'auth-title', 'Log in');
    refs.title.id = 'authTitle';
    refs.close = el('button', 'auth-close', '×');
    refs.close.type = 'button';
    refs.close.setAttribute('aria-label', 'Close');
    refs.close.addEventListener('click', closeModal);
    head.append(refs.title, refs.close);

    refs.tabs = el('div', 'auth-tabs');
    refs.tabs.setAttribute('role', 'tablist');
    refs.tabLogin = el('button', 'auth-tab', 'Log in');
    refs.tabRegister = el('button', 'auth-tab', 'Create account');
    [refs.tabLogin, refs.tabRegister].forEach(function (t) { t.type = 'button'; t.setAttribute('role', 'tab'); });
    refs.tabLogin.addEventListener('click', function () { showView('login'); });
    refs.tabRegister.addEventListener('click', function () { showView('register'); });
    refs.tabs.append(refs.tabLogin, refs.tabRegister);

    refs.views.login = buildLogin();
    refs.views.register = buildRegister();
    refs.views.forgot = buildForgot();
    refs.views.forgot.hidden = true;
    refs.views.register.hidden = true;

    dialog.append(head, refs.tabs, refs.views.login, refs.views.register, refs.views.forgot);
    refs.dialog = dialog;
    refs.modal.replaceChildren(dialog);
    refs.modal.addEventListener('click', function (e) { if (e.target === refs.modal) closeModal(); });
  }

  /* ---------- modal open / close / keyboard ---------- */

  function openModal(view) {
    state.trigger = document.activeElement;
    refs.modal.hidden = false;
    showView(view || 'login');
    renderGoogleButton();
  }

  function clearSecrets() {
    [refs.login.pass, refs.register.pass, refs.register.confirm,
     refs.forgot.step2.newPass, refs.forgot.step2.confirm, refs.forgot.step2.code].forEach(function (f) {
      if (f && f.input) f.input.value = '';
    });
  }

  function closeModal() {
    if (refs.modal.hidden) return;
    refs.modal.hidden = true;
    clearSecrets();
    if (state.trigger && typeof state.trigger.focus === 'function') state.trigger.focus();
  }

  function focusables() {
    return Array.prototype.filter.call(
      refs.dialog.querySelectorAll('button, input, select, textarea, a[href]'),
      function (n) { return !n.disabled && !n.closest('[hidden]'); }
    );
  }

  function onKeydown(e) {
    if (refs.modal.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
    if (e.key !== 'Tab') return;
    var items = focusables();
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  /* ---------- actions ---------- */

  async function doLogin() {
    var r = refs.login;
    var a = api();
    setFieldError(r.email, '');
    setFieldError(r.pass, '');
    var email = r.email.input.value.trim();
    var pw = r.pass.input.value;
    var ok = true;
    if (!EMAIL_RE.test(email)) { setFieldError(r.email, 'Enter a valid email address.'); ok = false; }
    if (!pw) { setFieldError(r.pass, 'Enter your password.'); ok = false; }
    if (!ok) return;
    if (!a) { setMsg(r.msg, 'Account service is unavailable. Try again later.', 'error'); return; }
    setBusy(r.submit, true, 'Logging in…');
    setMsg(r.msg, '');
    try {
      await a.login(email, pw);
      r.pass.input.value = '';
      await refreshCard();
      closeModal();
      toast('Signed in as ' + email);
    } catch (err) {
      r.pass.input.value = '';
      setMsg(r.msg, err && err.status === 401 ? LOGIN_FAIL : errText(err, 'Could not log in. Try again.'), 'error');
    } finally {
      setBusy(r.submit, false, 'Log in');
    }
  }

  async function doRegister() {
    var r = refs.register;
    var a = api();
    [r.name, r.email, r.pass, r.confirm, r.phone].forEach(function (f) { setFieldError(f, ''); });
    var name = r.name.input.value.trim();
    var email = r.email.input.value.trim();
    var pw = r.pass.input.value;
    var confirm = r.confirm.input.value;
    var phone = r.phone.input.value.trim();
    var ok = true;
    if (!name || name.length > 60) { setFieldError(r.name, 'Enter a display name (up to 60 characters).'); ok = false; }
    if (!EMAIL_RE.test(email)) { setFieldError(r.email, 'Enter a valid email address.'); ok = false; }
    if (pw.length < PASS_MIN) { setFieldError(r.pass, 'Use at least 8 characters.'); ok = false; }
    if (confirm !== pw) { setFieldError(r.confirm, 'Passwords do not match.'); ok = false; }
    if (phone && !PHONE_RE.test(phone)) { setFieldError(r.phone, 'Use digits only, with an optional + and country code.'); ok = false; }
    if (!ok) return;
    if (!a) { setMsg(r.msg, 'Account service is unavailable. Try again later.', 'error'); return; }

    // A guest converts their existing account with link-guest, so their data stays attached.
    var keptGuestData = !!(state.me && state.me.isGuest);
    setBusy(r.submit, true, 'Creating account…');
    setMsg(r.msg, '');
    try {
      if (keptGuestData) await a.linkGuest(email, pw, name);
      else await a.register(email, pw, name, phone || undefined);
      clearSecrets();
      await refreshCard();
      closeModal();
      toast(keptGuestData ? 'Account created. Your guest data has been kept.' : 'Account created. You are signed in.');
    } catch (err) {
      setMsg(r.msg, errText(err, 'Could not create the account. Try again.'), 'error');
    } finally {
      setBusy(r.submit, false, 'Create account');
    }
  }

  async function doSendCode() {
    var f = refs.forgot.step1;
    var a = api();
    setFieldError(f.email, '');
    var email = f.email.input.value.trim();
    if (!EMAIL_RE.test(email)) { setFieldError(f.email, 'Enter a valid email address.'); return; }
    if (!a) { setMsg(f.msg, 'Account service is unavailable. Try again later.', 'error'); return; }
    setBusy(f.send, true, 'Sending…');
    setMsg(f.msg, '');
    try {
      await a.requestPasswordReset(email);
      state.resetEmail = email;
      setMsg(f.msg, RESET_SENT, 'ok');
      setMsg(refs.forgot.step2.msg, RESET_SENT, 'ok');
      showResetStep(2);
    } catch (err) {
      setMsg(f.msg, errText(err, 'Could not send the code. Try again.'), 'error');
    } finally {
      setBusy(f.send, false, 'Send code');
    }
  }

  async function doReset() {
    var f = refs.forgot.step2;
    var a = api();
    [f.code, f.newPass, f.confirm].forEach(function (x) { setFieldError(x, ''); });
    var code = f.code.input.value.trim();
    var pw = f.newPass.input.value;
    var confirm = f.confirm.input.value;
    var ok = true;
    if (!CODE_RE.test(code)) { setFieldError(f.code, 'Enter the 6-digit code from your email.'); ok = false; }
    if (pw.length < PASS_MIN) { setFieldError(f.newPass, 'Use at least 8 characters.'); ok = false; }
    if (confirm !== pw) { setFieldError(f.confirm, 'Passwords do not match.'); ok = false; }
    if (!ok) return;
    if (!api()) { setMsg(f.msg, 'Account service is unavailable. Try again later.', 'error'); return; }
    setBusy(f.submit, true, 'Resetting…');
    setMsg(f.msg, '');
    try {
      await api().confirmPasswordReset(state.resetEmail, code, pw);
      clearSecrets();
      refs.login.email.input.value = state.resetEmail;
      refs.forgot.step1.email.input.value = '';
      showResetStep(1);
      showView('login');
      setMsg(refs.login.msg, 'Password updated. Log in to continue.', 'ok');
    } catch (err) {
      setMsg(f.msg, errText(err, 'Could not reset the password. Check the code and try again.'), 'error');
    } finally {
      setBusy(f.submit, false, 'Reset password');
    }
  }

  /* ---------- Google sign-in ---------- */

  var googleReady = false;

  function readGoogleClientId() {
    var meta = document.querySelector('meta[name="vyora-google-client-id"]');
    var value = meta ? String(meta.getAttribute('content') || '').trim() : '';
    return value.indexOf('PASTE_') === 0 ? '' : value;
  }

  function hideGoogle() {
    refs.login.googleWrap.hidden = true;
    refs.login.divider.hidden = true;
  }

  async function handleGoogleCredential(response) {
    var r = refs.login;
    setMsg(r.msg, '');
    var a = api();
    if (!a || !response || !response.credential) {
      setMsg(r.msg, 'Google sign-in did not complete. Try again.', 'error');
      return;
    }
    try {
      await a.googleLogin(response.credential);
      await refreshCard();
      closeModal();
      toast('Signed in with Google');
    } catch (err) {
      setMsg(r.msg, errText(err, 'Google sign-in failed. Try again.'), 'error');
    }
  }

  function renderGoogleButton() {
    var wrap = refs.login.googleWrap;
    if (!googleReady || wrap.hidden) return;
    wrap.replaceChildren();
    window.google.accounts.id.renderButton(wrap, {
      theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', width: 320
    });
  }

  function initGoogle(attempts) {
    var clientId = readGoogleClientId();
    if (!clientId) { hideGoogle(); return; }
    if (!(window.google && window.google.accounts && window.google.accounts.id)) {
      if ((attempts || 0) < 40) setTimeout(function () { initGoogle((attempts || 0) + 1); }, 250);
      else hideGoogle();
      return;
    }
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: handleGoogleCredential
    });
    googleReady = true;
    renderGoogleButton();
  }

  /* ---------- sidebar card: name, state, logout ---------- */

  function renderLogout(signedIn) {
    var chip = refs.chip;
    if (!chip) return;
    var existing = chip.querySelector('.auth-logout');
    if (!signedIn) {
      if (existing) existing.remove();
      state.armedLogout = false;
      return;
    }
    if (existing) return;
    var btn = makeButton('Log out', 'auth-logout', 'button');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      onLogoutClick(btn);
    });
    chip.appendChild(btn);
  }

  function onLogoutClick(btn) {
    if (!state.armedLogout) {
      state.armedLogout = true;
      btn.textContent = 'Click again to log out';
      clearTimeout(state.armTimer);
      state.armTimer = setTimeout(function () {
        state.armedLogout = false;
        btn.textContent = 'Log out';
      }, 4000);
      return;
    }
    clearTimeout(state.armTimer);
    state.armedLogout = false;
    doLogout(btn);
  }

  async function doLogout(btn) {
    var a = api();
    if (!a) return;
    btn.disabled = true;
    btn.textContent = 'Logging out…';
    try {
      await a.logout();
    } catch (err) {
      // api.logout clears the local token even when the server call fails.
    }
    await refreshCard();
    toast('You have been logged out.');
  }

  async function refreshCard() {
    var a = api();
    var chip = refs.chip;
    if (!chip) return;
    if (a) {
      try { state.me = await a.me(); } catch (err) { state.me = null; }
    }
    var signedIn = !!(state.me && !state.me.isGuest);
    var name = chip.querySelector('.rail-foot-name');
    var plan = chip.querySelector('.rail-foot-plan');
    if (name) name.textContent = signedIn ? (state.me.email || 'Account') : 'Guest';
    if (plan) plan.textContent = signedIn ? 'Signed in' : 'Local session';
    chip.setAttribute('data-auth-state', signedIn ? 'signed-in' : 'guest');
    renderLogout(signedIn);
  }

  function bindTrigger(t) {
    if (!t.getAttribute('role')) t.setAttribute('role', 'button');
    if (t.tabIndex < 0 || !t.hasAttribute('tabindex')) t.tabIndex = 0;
    t.addEventListener('click', function (e) {
      if (state.me && !state.me.isGuest && t === refs.chip) return; // signed in: the Log out button handles it
      if (e.target.closest && e.target.closest('.auth-logout')) return;
      openModal('login');
    });
    t.addEventListener('keydown', function (e) {
      if (e.target !== t) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); t.click(); }
    });
  }

  function init() {
    refs.modal = document.getElementById('authModal');
    refs.chip = document.querySelector('.rail-foot-chip[data-auth-open]');
    if (!refs.modal) return;
    buildModal();
    document.querySelectorAll('[data-auth-open]').forEach(bindTrigger);
    document.addEventListener('keydown', onKeydown);
    initGoogle(0);
    refreshCard();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
