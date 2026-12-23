'use strict';
// Registered customer pages. The server decides everything; this file only shows results.
// Session tokens live in HttpOnly cookies. Only the session-bound CSRF proof is kept, in memory.
(() => {
  const $ = id => document.getElementById(id);
  const views = ['welcome', 'signup', 'login', 'dashboard'];
  const naira = new Intl.NumberFormat('en-NG', {style: 'currency', currency: 'NGN'});
  const state = {csrf: null, hidden: false, balance: null, lastActivity: 0, pending: null, busy: false,
    limits: null, review: null, cursor: null, signup: null, generation: 0};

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

  async function call(path, {method = 'GET', body, csrf, key} = {}) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (csrf) headers['X-CSRF-Token'] = csrf;
    if (key) headers['Idempotency-Key'] = key;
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
    if (state.csrf !== me.csrfToken) state.generation++;
    state.csrf = me.csrfToken;
    state.balance = me.wallet.availableKobo;
    $('greeting').textContent = 'Welcome, ' + me.displayName;
    $('accountUsername').textContent = me.username;
    $('reference').textContent = me.wallet.reference;
    paintBalance();
    show('dashboard');
    refreshMoney();
  }

  // ---- Verify, limits, send money and activity (phase B) ------------------------------------

  const tierNames = {UNVERIFIED: 'Unverified', TIER_1: 'Tier 1 · Basic', TIER_2: 'Tier 2 · Plus', TIER_3: 'Tier 3 · Enhanced'};
  const lagosTime = new Intl.DateTimeFormat('en-NG', {timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short'});
  const money = kobo => naira.format(Number(kobo) / 100);
  const declines = {
    LIMIT_UNVERIFIED: () => 'Finish setup to start sending money.',
    LIMIT_SINGLE: () => 'That is more than your per-payment limit of ' + money(state.limits.perPaymentKobo) + '.',
    LIMIT_DAILY: () => 'That would go over your daily limit. You can still send ' + money(state.limits.remainingKobo) + ' today.',
    INSUFFICIENT_FUNDS: () => 'You do not have enough in your wallet for that payment.'
  };

  // Naira text to integer kobo without floating point: "20,000.5" becomes 2000050.
  function toKobo(text) {
    const clean = text.replace(/[,\s₦]/g, '');
    const match = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(clean);
    if (!match) return null;
    const kobo = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
    return Number.isSafeInteger(kobo) && kobo > 0 ? kobo : null;
  }

  // Each sign-in or sign-out starts a new generation. Late replies from an older one are ignored,
  // so a refresh that was still running cannot overwrite "You have signed out".
  async function refreshMoney() {
    const generation = state.generation;
    try {
      const [me, limits, verification] = await Promise.all([call('me'), call('limits'), call('verification')]);
      if (generation !== state.generation) return;
      if ([me, limits, verification].some(r => r.status === 401)) { await loadMe('Your session ended. Please log in again.'); return; }
      if (me.status === 200) { state.balance = me.data.wallet.availableKobo; paintBalance(); }
      if (limits.status === 200) paintLimits(limits.data);
      if (verification.status === 200) paintSetup(verification.data);
      await loadActivity(true);
    } catch { say('We could not refresh your wallet. Check the local server and try again.'); }
  }

  function paintLimits(limits) {
    state.limits = limits;
    const badge = $('tierBadge');
    badge.textContent = tierNames[limits.tier] || limits.tier;
    badge.classList.toggle('verified', limits.tier !== 'UNVERIFIED');
    $('perPayment').textContent = money(limits.perPaymentKobo);
    $('perDay').textContent = money(limits.dailyKobo);
    $('usedToday').textContent = money(limits.postedTodayKobo);
    $('remaining').textContent = money(limits.remainingKobo);
    $('resets').textContent = 'Daily limit resets at ' + lagosTime.format(new Date(limits.resetsAt)) + ' Lagos time.';
  }

  function paintSetup(verification) {
    const unverified = verification.tier === 'UNVERIFIED';
    $('setup').hidden = !unverified;
    if (!unverified) return;
    const box = $('fixtures');
    if (!box.childElementCount) {
      verification.fixtures.forEach((fixture, index) => {
        const label = document.createElement('label');
        label.className = 'option';
        const input = document.createElement('input');
        input.type = 'radio'; input.name = 'fixture'; input.value = fixture.code; input.checked = index === 0;
        label.append(input, ' ' + fixture.code + ' · ' + fixture.label);
        box.append(label);
      });
    }
  }

  $('setupForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('setupSubmit'), async () => {
      const chosen = document.querySelector('input[name=fixture]:checked');
      if (!chosen) { say('Please choose a sample identity.'); return; }
      let result;
      try {
        result = await call('verification-applications', {method: 'POST', csrf: state.csrf,
          body: {requestId: crypto.randomUUID(), targetTier: 'TIER_1', fixture: chosen.value}});
      } catch { result = null; }
      if (!result || result.status !== 200) { say(explain(result, 'The simulated check could not run. Please try again.')); return; }
      if (result.data.outcome === 'APPROVED') {
        say('Simulated check approved. You are now Tier 1 · Basic and can send up to ' + money(2500000) + ' per payment.', true);
      } else {
        const why = {NAME_MISMATCH: 'the sample name does not match your profile', DOCUMENT_EXPIRED: 'the sample document has expired'};
        say('Simulated check not approved: ' + (why[result.data.reason] || 'please try another sample') + '. Choose another sample identity.');
      }
      await refreshMoney();
    });
  });

  $('sendForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('reviewSubmit'), async () => {
      const reference = $('recipient').value.trim().toUpperCase();
      const amountKobo = toKobo($('amount').value);
      if (!/^ZK-[0-9A-F]{32}$/.test(reference)) { say('Enter the full wallet reference, for example ZK- followed by 32 letters and numbers.'); return; }
      if (!amountKobo) { say('Enter an amount in naira, with up to two decimal places.'); return; }
      let result;
      try { result = await call('transfer-intents', {method: 'POST', csrf: state.csrf, body: {recipientReference: reference, amountKobo}}); }
      catch { result = null; }
      if (!result || result.status !== 201) {
        const code = result && result.data && result.data.code;
        if (result && result.status === 404) say('No ZubeKobo wallet has that reference. Check it and try again.');
        else if (code === 'SELF_TRANSFER') say('That is your own wallet. Enter someone else’s reference.');
        else say(explain(result, 'We could not prepare that transfer. Please try again.'));
        return;
      }
      state.review = result.data;
      $('reviewAmount').textContent = money(result.data.amountKobo);
      $('reviewName').textContent = result.data.recipientName;
      $('reviewRef').textContent = result.data.recipientReference;
      say('');
      $('reviewDialog').showModal();
      $('reviewTitle').focus();
    });
  });

  $('cancelSend').addEventListener('click', () => { $('reviewDialog').close(); state.review = null; });

  // One key per confirmation. A lost reply is retried with the same key, so it cannot pay twice.
  async function confirmPending() {
    const pending = state.pending;
    let result;
    try {
      result = await call('transfer-intents/' + pending.intent + '/confirm', {method: 'POST', csrf: state.csrf, key: pending.key});
    } catch { result = null; }
    if (!result || result.status >= 500) {
      $('retryConfirm').hidden = false;
      say('We did not hear back about that payment. Use Retry safely. It will not pay twice.');
      return;
    }
    $('retryConfirm').hidden = true;
    state.pending = null;
    if (result.status === 201 || result.status === 200) {
      $('sendForm').reset();
      if (result.data.state === 'POSTED') showReceipt(result.data);
    } else if (result.status === 422 && result.data && result.data.state === 'DECLINED') {
      say((declines[result.data.reason] || (() => 'That payment was declined.'))());
    } else if (result.data && result.data.code === 'INTENT_EXPIRED') {
      say('That review expired. Please review the transfer again.');
    } else {
      say(explain(result, 'That payment could not be completed.'));
    }
    await refreshMoney();
  }

  $('confirmSend').addEventListener('click', () => guarded($('confirmSend'), async () => {
    $('reviewDialog').close();
    if (!state.review) return;
    state.pending = {intent: state.review.intentId, key: crypto.randomUUID()};
    state.review = null;
    await confirmPending();
  }));
  $('retryConfirm').addEventListener('click', () => guarded($('retryConfirm'), async () => {
    if (state.pending) await confirmPending();
  }));

  function showReceipt(receipt) {
    const out = receipt.direction === 'OUT';
    $('receiptTitle').textContent = receipt.state === 'POSTED' ? (out ? 'Transfer successful' : 'Money received') : 'Transfer declined';
    $('receiptAmount').textContent = money(receipt.amountKobo);
    $('receiptParties').textContent = (out ? 'To ' : 'From ') + receipt.counterparty + ' · ' + receipt.counterpartyReference;
    $('receiptWhen').textContent = lagosTime.format(new Date(receipt.at)) + ' Lagos time';
    $('receiptReference').textContent = receipt.reference;
    $('receiptDialog').showModal();
    $('receiptTitle').focus();
  }
  $('receiptDone').addEventListener('click', () => $('receiptDialog').close());
  $('receiptPrint').addEventListener('click', () => {
    document.body.classList.add('printing-receipt');
    window.print();
    document.body.classList.remove('printing-receipt');
  });
  $('printStatement').addEventListener('click', () => window.print());

  async function loadActivity(fresh) {
    const generation = state.generation;
    if (fresh) { state.cursor = null; $('entries').replaceChildren(); }
    const result = await call('payments?limit=20' + (state.cursor ? '&cursor=' + encodeURIComponent(state.cursor) : ''));
    if (generation !== state.generation || result.status !== 200) return;
    result.data.items.forEach(item => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = item.state === 'DECLINED' ? 'declined' : item.direction === 'IN' ? 'in' : 'out';
      const text = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = (item.direction === 'IN' ? 'From ' : 'To ') + item.counterparty;
      const detail = document.createElement('small');
      detail.textContent = lagosTime.format(new Date(item.at)) + (item.state === 'DECLINED' ? ' · Declined' : '');
      text.append(title, detail);
      const amount = document.createElement('strong');
      amount.textContent = (item.direction === 'IN' ? '+' : '−') + money(item.amountKobo);
      row.append(text, amount);
      row.addEventListener('click', () => {
        if (item.state === 'POSTED') showReceipt(item);
        else say((declines[item.reason] || (() => 'That payment was declined.'))());
      });
      $('entries').append(row);
    });
    state.cursor = result.data.nextCursor;
    $('more').hidden = !state.cursor;
    $('empty').hidden = $('entries').childElementCount > 0;
  }
  $('more').addEventListener('click', () => guarded($('more'), () => loadActivity(false)));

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
      state.signup = null;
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
      if (!state.signup || state.signup.fingerprint !== fingerprint) {
        state.signup = {fingerprint, id: crypto.randomUUID()};
      }
      say('Creating your account…', true);
      let result;
      try {
        result = await withProof('registrations', {requestId: state.signup.id, username, displayName,
          password, simulationAccepted: true});
      } catch { result = null; }
      if (!result || result.status !== 202) {
        if (result && result.data && result.data.code === 'PASSWORD_REJECTED') state.signup = null;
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
    state.generation++;
    try { await call('logout', {method: 'POST', csrf: state.csrf}); } catch { /* signed out locally below */ }
    state.csrf = null; state.balance = null; state.limits = null; state.pending = null;
    $('entries').replaceChildren(); $('fixtures').replaceChildren(); $('retryConfirm').hidden = true;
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
  async function activity(event) {
    if (event && event.target instanceof Element && event.target.closest('#signout')) return;
    if ($('dashboard').hidden || !state.csrf || Date.now() - state.lastActivity < 300000) return;
    state.lastActivity = Date.now();
    const generation = state.generation;
    try {
      const result = await call('activity', {method: 'POST', csrf: state.csrf});
      if (generation !== state.generation) return;
      if (result.status === 401 || result.status === 403) await loadMe('Your session ended. Please log in again.');
    } catch { /* offline: try again on the next interaction */ }
  }
  ['click', 'keydown'].forEach(type => document.addEventListener(type, activity, {passive: true}));
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !$('dashboard').hidden) loadMe('Your session ended. Please log in again.');
  });

  loadMe();
})();
