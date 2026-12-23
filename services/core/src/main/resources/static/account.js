'use strict';
// Registered customer pages. The server decides everything; this file only shows results.
// Session tokens live in HttpOnly cookies. Only the session-bound CSRF proof is kept, in memory.
(() => {
  const $ = id => document.getElementById(id);
  const views = ['welcome', 'signup', 'login', 'dashboard'];
  const naira = new Intl.NumberFormat('en-NG', {style: 'currency', currency: 'NGN'});
  const state = {csrf: null, hidden: false, balance: null, lastActivity: 0, pending: null, busy: false};

  const reasons = {
    TOO_SHORT: 'Your password needs at least 15 characters.',
    TOO_LONG: 'Your password is too long. Use 128 characters or fewer.',
    CONTAINS_NAME: 'Your password must not contain your username, display name or ZubeKobo.',
    COMMON: 'That password is too common. Try a few unrelated words together.',
    TOO_SIMPLE: 'That password is too simple. Avoid repeated characters and sequences like 12345.'
  };

  function say(message, ok) {
    const status = $('status');
    status.textContent = message || '';
    status.classList.toggle('ok', !!ok);
    if (message) status.focus();
  }

  function show(name) {
    views.forEach(view => { $(view).hidden = view !== name; });
    $('signout').hidden = name !== 'dashboard';
    const heading = $(name).querySelector('h1, h2');
    if (heading && name !== 'welcome') { heading.tabIndex = -1; heading.focus(); }
  }

  async function call(path, {method = 'GET', body, csrf} = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (csrf) headers['X-CSRF-Token'] = csrf;
    const response = await fetch('/api/v1/customer/' + path, {
      method, headers, credentials: 'same-origin', cache: 'no-store',
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let data = null;
    if (response.status !== 204) {
      try { data = await response.json(); } catch { data = null; }
    }
    return {status: response.status, data, retryAfter: response.headers.get('Retry-After')};
  }

  // Each sign-in or signup needs a fresh one-use proof tied to a short-lived cookie.
  async function withProof(path, body) {
    const issued = await call('preauth', {method: 'POST'});
    if (issued.status !== 201 || !issued.data) return issued;
    return call(path, {method: 'POST', body, csrf: issued.data.csrfToken});
  }

  function minutes(seconds) {
    const value = Math.max(1, Math.ceil(Number(seconds) / 60));
    return value + (value === 1 ? ' minute' : ' minutes');
  }

  function explain(result, fallback) {
    if (!result) return 'We could not reach ZubeKobo. Check that the local server is running and try again.';
    const code = result.data && result.data.code;
    if (result.status === 429) return 'Too many attempts. Please wait ' + minutes(result.retryAfter || 60) + ' and try again.';
    if (result.status === 503) return 'ZubeKobo is busy right now. Please try again in a moment.';
    if (code === 'PASSWORD_REJECTED') return reasons[result.data.reason] || 'Please choose a stronger password.';
    if (code === 'INVALID_INPUT') return 'Please check your details. Usernames use 3–32 letters, numbers or underscores, and you must accept the simulation notice.';
    if (result.status === 403) return 'This page has expired. Please try again.';
    return fallback;
  }

  function render(me) {
    state.csrf = me.csrfToken;
    state.balance = me.wallet.availableKobo;
    $('greeting').textContent = 'Welcome, ' + me.displayName;
    $('accountUsername').textContent = me.username;
    $('reference').textContent = me.wallet.reference;
    paintBalance();
    show('dashboard');
  }

  function paintBalance() {
    $('balance').textContent = state.hidden ? '₦ • • • • • •' : naira.format(state.balance / 100);
    $('toggleBalance').textContent = state.hidden ? 'Show balance' : 'Hide balance';
    $('toggleBalance').setAttribute('aria-pressed', String(state.hidden));
  }

  async function loadMe(endedMessage) {
    let result;
    try { result = await call('me'); } catch { result = null; }
    if (result && result.status === 200) { render(result.data); return true; }
    state.csrf = null;
    show('welcome');
    if (endedMessage && result && result.status === 401) say(endedMessage);
    else if (!result || result.status >= 500) say(explain(result));
    return false;
  }

  async function signIn(username, password, failureMessage) {
    let result;
    try { result = await withProof('login', {username, password}); } catch { result = null; }
    if (result && result.status === 200) {
      $('loginForm').reset(); $('signupForm').reset();
      state.pending = null;
      say('');
      return loadMe();
    }
    say(explain(result, failureMessage));
    return false;
  }

  async function guarded(button, action) {
    if (state.busy) return;
    state.busy = true; button.disabled = true;
    try { await action(); } finally { state.busy = false; button.disabled = false; }
  }

  $('signupForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('signupSubmit'), async () => {
      const displayName = $('displayName').value.trim();
      const username = $('newUsername').value.trim();
      const password = $('newPassword').value;
      if (!displayName || !/^[A-Za-z0-9_]{3,32}$/.test(username)) {
        say('Please enter a display name and a username of 3–32 letters, numbers or underscores.'); return;
      }
      if (password !== $('confirmPassword').value) { say('The two passwords do not match.'); return; }
      if (!$('accept').checked) { say('Please confirm that you understand this is a simulation.'); return; }
      // Reuse one request ID for the same details, so a retry after a lost reply cannot create twice.
      const fingerprint = username.toLowerCase() + '\n' + displayName;
      if (!state.pending || state.pending.fingerprint !== fingerprint) {
        state.pending = {fingerprint, id: crypto.randomUUID()};
      }
      say('Creating your account…', true);
      let result;
      try {
        result = await withProof('registrations', {requestId: state.pending.id, username, displayName,
          password, simulationAccepted: true});
      } catch { result = null; }
      if (!result || result.status !== 202) {
        if (result && result.data && result.data.code === 'PASSWORD_REJECTED') state.pending = null;
        say(explain(result, 'We could not create your account. Please try again.')); return;
      }
      await signIn(username, password,
        'We could not sign you in with those details. If that username was already taken, go back and choose another.');
    });
  });

  $('loginForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('loginSubmit'), async () => {
      const username = $('username').value.trim();
      const password = $('password').value;
      if (!username || !password) { say('Please enter your username and password.'); return; }
      await signIn(username, password, 'That username and password did not match. Please try again.');
    });
  });

  $('signout').addEventListener('click', () => guarded($('signout'), async () => {
    try { await call('logout', {method: 'POST', csrf: state.csrf}); } catch { /* signed out locally below */ }
    state.csrf = null; state.balance = null;
    show('welcome');
    say('You have signed out. Your wallet is saved for next time.', true);
  }));

  $('toggleBalance').addEventListener('click', () => { state.hidden = !state.hidden; paintBalance(); });
  $('copyReference').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('reference').textContent); say('Wallet reference copied.', true); }
    catch { say('Copy is not available here. Select the reference to copy it.'); }
  });
  $('showNew').addEventListener('change', e => {
    ['newPassword', 'confirmPassword'].forEach(id => { $(id).type = e.target.checked ? 'text' : 'password'; });
  });
  $('showLogin').addEventListener('change', e => { $('password').type = e.target.checked ? 'text' : 'password'; });
  $('goSignup').addEventListener('click', () => { say(''); show('signup'); });
  $('goLogin').addEventListener('click', () => { say(''); show('login'); });
  document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => { say(''); show('welcome'); }));

  // Only real interaction keeps a login alive, at most once every five minutes.
  async function activity() {
    if ($('dashboard').hidden || !state.csrf || Date.now() - state.lastActivity < 300000) return;
    state.lastActivity = Date.now();
    try {
      const result = await call('activity', {method: 'POST', csrf: state.csrf});
      if (result.status === 401 || result.status === 403) await loadMe('Your session ended. Please log in again.');
    } catch { /* offline: try again on the next interaction */ }
  }
  ['click', 'keydown'].forEach(type => document.addEventListener(type, activity, {passive: true}));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !$('dashboard').hidden) loadMe('Your session ended. Please log in again.');
  });

  loadMe();
})();
