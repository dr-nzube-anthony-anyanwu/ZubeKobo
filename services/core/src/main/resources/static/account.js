'use strict';
// Registered customer pages. The server decides everything; this file only shows results.
// Session tokens live in HttpOnly cookies. Only the session-bound CSRF proof is kept, in memory.
(() => {
  const $ = id => document.getElementById(id);
  const views = ['welcome', 'signup', 'login', 'dashboard'];
  const naira = new Intl.NumberFormat('en-NG', {style: 'currency', currency: 'NGN'});
  const state = {csrf: null, hidden: false, balance: null, lastActivity: 0, pending: null,
    limits: null, review: null, cursor: null, signup: null, generation: 0,
    verification: null, fixtureSignature: null, camera: null, captured: false, reviewTimer: null,
    billCatalogue: null, billReview: null, billTimer: null, loan: null, quote: null};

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
    // Phase I: payments now need a transaction PIN, which only the main pages ask for.
    if (['APPROVAL_REQUIRED', 'PIN_SETUP_REQUIRED', 'INVALID_PIN', 'TEMPORARILY_LOCKED', 'FROZEN'].includes(code)) {
      return 'This older page is read-only. To send, pay, save or borrow, use the main ZubeKobo pages at / with your transaction PIN.';
    }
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
    refreshMoney().then(jumpToSection);
  }

  // M5: the new dashboard (/preview/dashboard) links to sections of this page, such as /#send.
  // Only these names are recognised. The first jump waits for the panels to load, once per page.
  const sections = {send: 'sendTitle', bills: 'billTitle', savings: 'savingsTitle', loans: 'loansTitle',
    statement: 'activityTitle', limits: 'limitsTitle', setup: 'setupTitle'};
  let jumped = false;
  function jumpToSection(force) {
    if ((jumped && force !== true) || $('dashboard').hidden) return;
    jumped = true;
    const name = location.hash.slice(1);
    if (name === 'inbox') { if ($('inbox').hidden) $('inboxButton').click(); return; }
    const heading = Object.hasOwn(sections, name) ? $(sections[name]) : null;
    if (!heading || heading.closest('[hidden]')) return;
    heading.tabIndex = -1;
    heading.scrollIntoView({block: 'start'});
    heading.focus({preventScroll: true});
  }
  window.addEventListener('hashchange', () => jumpToSection(true));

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
      await loadInbox();
      await loadRecipients();
      await loadHistory();
      await loadBills();
      await loadGoals();
      await loadLoans();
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
    $('holds').textContent = money(limits.activeHoldsKobo);
    $('onHold').hidden = !limits.activeHoldsKobo;
    $('onHold').textContent = money(limits.activeHoldsKobo) + ' on hold for pending bills';
    $('resets').textContent = 'Daily limit resets at ' + lagosTime.format(new Date(limits.resetsAt)) + ' Lagos time.';
  }

  // ---- Verify upgrades (phase C). Every choice is a labelled sample. The camera never uploads. ----

  const nextCopy = {
    TIER_1: ['Finish setup to start sending', 'Complete a simulated identity check with a sample identity. No real ID, BVN or NIN is used or stored. You can already receive money.'],
    TIER_2: ['Upgrade to Tier 2 · Plus', 'Raise your limits to ₦100,000 per payment and ₦200,000 per day. Take a picture with your camera, which stays on this device, or use a sample selfie. This is a simulated check and no face matching takes place.'],
    TIER_3: ['Upgrade to Tier 3 · Enhanced', 'Raise your limits to ₦500,000 per payment and ₦1,000,000 per day. Choose a fictional address and a sample electricity bill. A reviewer checks the sample documents, usually within minutes. Everything here is simulated.']
  };
  const legends = {IDENTITY: 'Choose a sample identity', SELFIE: 'Choose how to do the selfie step', ADDRESS: 'Choose a fictional address', BILL: 'Choose a sample bill'};
  const reasonText = {
    NAME_MISMATCH: 'the sample name does not match your profile', DOCUMENT_EXPIRED: 'the sample document has expired',
    POOR_QUALITY: 'the sample selfie is too dark', STALE_DOCUMENT: 'the sample bill is more than three months old',
    ADDRESS_MISMATCH: 'the bill is for a different address', STALE_APPLICATION: 'your tier changed while it was waiting'
  };
  const tierOrder = ['UNVERIFIED', 'TIER_1', 'TIER_2', 'TIER_3'];

  function stopCamera(clear) {
    if (state.camera) { state.camera.getTracks().forEach(t => t.stop()); state.camera = null; }
    const video = $('preview');
    video.srcObject = null; video.hidden = true;
    if (clear) {
      const canvas = $('snapshot');
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = 0; canvas.height = 0; canvas.hidden = true;
      state.captured = false;
    }
    $('capture').hidden = true;
    $('startCamera').hidden = !!state.captured;
    $('retake').hidden = !state.captured;
    $('cancelCamera').hidden = !state.captured;
  }

  function cameraChosen() {
    const chosen = document.querySelector('input[name=kind-SELFIE]:checked');
    return !!chosen && chosen.value === 'DEMO-SELFIE-00';
  }

  function showCameraPanel() {
    const on = cameraChosen();
    $('camera').hidden = !on;
    if (!on) stopCamera(true);
  }

  async function startCamera() {
    stopCamera(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      useSample('Your browser cannot use a camera here. A sample selfie is selected instead.'); return;
    }
    try {
      state.camera = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'user'}, audio: false});
    } catch {
      useSample('The camera is not available or permission was not given. A sample selfie is selected instead.'); return;
    }
    const video = $('preview');
    video.srcObject = state.camera; video.hidden = false;
    await video.play().catch(() => {});
    $('startCamera').hidden = true; $('capture').hidden = false; $('cancelCamera').hidden = false;
  }

  function capture() {
    const video = $('preview');
    const canvas = $('snapshot');
    canvas.width = video.videoWidth || 320; canvas.height = video.videoHeight || 240;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.hidden = false;
    state.captured = true;
    stopCamera(false);  // the camera turns off as soon as the picture is taken
  }

  function useSample(message) {
    stopCamera(true);
    const sample = document.querySelector('input[name=kind-SELFIE]:not([value="DEMO-SELFIE-00"])');
    if (sample) sample.checked = true;
    $('camera').hidden = true;
    if (message) say(message);
  }

  $('startCamera').addEventListener('click', startCamera);
  $('capture').addEventListener('click', capture);
  $('retake').addEventListener('click', startCamera);
  $('cancelCamera').addEventListener('click', () => useSample(''));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCamera(true); });
  window.addEventListener('pagehide', () => stopCamera(true));

  function paintSetup(verification) {
    state.verification = verification;
    $('setup').hidden = false;
    const tier = verification.tier;
    $('setupTier').textContent = tierNames[tier] || tier;
    $('setupTier').classList.toggle('verified', tier !== 'UNVERIFIED');
    [...$('progress').children].forEach((step, index) => {
      step.classList.toggle('done', index <= tierOrder.indexOf(tier));
      step.classList.toggle('current', index === tierOrder.indexOf(tier));
    });
    const next = verification.nextTier;
    const open = verification.openApplication;
    $('openApplication').hidden = !open;
    $('openApplication').textContent = open === 'IN_REVIEW'
      ? 'Your application is waiting for a reviewer (simulated). You keep your current limits until it is decided.'
      : open ? 'Your application is being checked.' : '';
    if (!next) {
      $('setupTitle').textContent = 'Highest tier reached';
      $('setupIntro').textContent = 'You are Tier 3 · Enhanced. All verification steps are complete.';
      $('setupForm').hidden = true;
    } else {
      $('setupTitle').textContent = nextCopy[next][0];
      $('setupIntro').textContent = nextCopy[next][1];
      $('setupForm').hidden = !!open;
      const signature = next + verification.fixtures.map(f => f.code).join();
      if (state.fixtureSignature !== signature) {
        state.fixtureSignature = signature;
        renderFixtures(verification.fixtures);
      }
    }
    if (open === 'IN_REVIEW') pollReview();
    paintNotices(verification.notices || []);
  }

  function renderFixtures(fixtures) {
    stopCamera(true);
    const box = $('fixtures');
    box.replaceChildren();
    const kinds = [...new Set(fixtures.map(f => f.kind))].sort((a, b) =>
      ['IDENTITY', 'SELFIE', 'ADDRESS', 'BILL'].indexOf(a) - ['IDENTITY', 'SELFIE', 'ADDRESS', 'BILL'].indexOf(b));
    kinds.forEach(kind => {
      const set = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = legends[kind] || kind;
      set.append(legend);
      const options = fixtures.filter(f => f.kind === kind).sort((a, b) => a.code.localeCompare(b.code));
      // Default to a sample. The camera is only used after an explicit choice and click.
      const preferred = options.find(f => f.code !== 'DEMO-SELFIE-00') || options[0];
      options.forEach(fixture => {
        const label = document.createElement('label');
        label.className = 'option';
        const input = document.createElement('input');
        input.type = 'radio'; input.name = 'kind-' + kind; input.value = fixture.code;
        input.checked = fixture === preferred;
        const text = document.createElement('span');
        text.textContent = fixture.code === 'DEMO-SELFIE-00' ? 'Use my camera · nothing leaves this device' : fixture.label;
        if (kind === 'BILL') {
          const bill = document.createElement('span');
          bill.className = 'bill';
          const mark = document.createElement('b');
          mark.textContent = 'SAMPLE · NOT A REAL BILL';
          bill.append(mark, 'ZubeKobo Power (fictional) · watermarked sample');
          text.append(bill);
        }
        label.append(input, text);
        set.append(label);
      });
      box.append(set);
    });
    box.querySelectorAll('input[name=kind-SELFIE]').forEach(i => i.addEventListener('change', showCameraPanel));
    showCameraPanel();
  }

  function paintNotices(notices) {
    const box = $('notices');
    box.replaceChildren();
    notices.forEach(notice => {
      const card = document.createElement('div');
      card.className = 'notice-card' + (notice.outcome === 'REJECTED' ? ' rejected' : '');
      card.setAttribute('role', 'status');
      const text = document.createElement('span');
      text.textContent = notice.outcome === 'APPROVED'
        ? 'Simulated check approved. You are now ' + (tierNames[notice.tier] || notice.tier) + '.'
        : 'Simulated check not approved: ' + (reasonText[notice.reason] || 'please try another sample') + '.';
      const dismiss = document.createElement('button');
      dismiss.type = 'button';
      dismiss.textContent = 'Dismiss';
      dismiss.addEventListener('click', async () => {
        dismiss.disabled = true;
        try { await call('verification/notices/' + notice.id + '/read', {method: 'POST', csrf: state.csrf}); } catch { /* retry next refresh */ }
        card.remove();
        await loadInbox();
      });
      card.append(text, dismiss);
      box.append(card);
    });
  }

  async function loadHistory() {
    const generation = state.generation;
    const result = await call('verification/history');
    if (generation !== state.generation || result.status !== 200) return;
    const words = {CREATED: 'Account created', SUBMITTED: 'Submitted', IN_REVIEW: 'In review (simulated)', APPROVED: 'Approved', REJECTED: 'Not approved'};
    $('history').replaceChildren(...result.data.items.map(item => {
      const li = document.createElement('li');
      const parts = [lagosTime.format(new Date(item.at)), words[item.kind] || item.kind];
      if (item.toTier && item.kind !== 'CREATED') parts.push('for ' + (tierNames[item.toTier] || item.toTier));
      if (item.fixture) parts.push(item.fixture);
      if (item.extraFixture) parts.push(item.extraFixture);
      if (item.reason) parts.push(reasonText[item.reason] || item.reason);
      li.textContent = parts.join(' · ');
      return li;
    }));
  }

  // While a Tier 3 application waits, check again every few seconds for up to three minutes.
  function pollReview() {
    if (state.reviewTimer) return;
    const generation = state.generation;
    const started = Date.now();
    state.reviewTimer = setInterval(async () => {
      if (generation !== state.generation || Date.now() - started > 180000) {
        clearInterval(state.reviewTimer); state.reviewTimer = null; return;
      }
      const result = await call('verification').catch(() => null);
      if (result && result.status === 200 && result.data.openApplication !== 'IN_REVIEW') {
        clearInterval(state.reviewTimer); state.reviewTimer = null;
        await refreshMoney();
      }
    }, 4000);
  }

  $('setupForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('setupSubmit'), async () => {
      const next = state.verification && state.verification.nextTier;
      if (!next) return;
      const pick = kind => { const i = document.querySelector('input[name=kind-' + kind + ']:checked'); return i && i.value; };
      let fixture; let extraFixture;
      if (next === 'TIER_1') fixture = pick('IDENTITY');
      if (next === 'TIER_2') {
        fixture = pick('SELFIE');
        if (fixture === 'DEMO-SELFIE-00' && !state.captured) { say('Start the camera and capture a picture first, or choose a sample selfie.'); return; }
      }
      if (next === 'TIER_3') { fixture = pick('ADDRESS'); extraFixture = pick('BILL'); }
      if (!fixture || (next === 'TIER_3' && !extraFixture)) { say('Please choose an option for each step.'); return; }
      // The picture never leaves the page: only the step code is sent, and the picture is erased now.
      stopCamera(true);
      const body = {requestId: crypto.randomUUID(), targetTier: next, fixture};
      if (extraFixture) body.extraFixture = extraFixture;
      let result;
      try { result = await call('verification-applications', {method: 'POST', csrf: state.csrf, body}); }
      catch { result = null; }
      if (!result || result.status !== 200) { say(explain(result, 'The simulated check could not run. Please try again.')); return; }
      const outcome = result.data.outcome;
      if (outcome === 'IN_REVIEW') {
        say('Submitted. A reviewer (simulated) will decide shortly.', true);
      } else if (outcome === 'APPROVED') {
        say('Simulated check approved. You are now ' + (tierNames[next] || next) + '.', true);
      } else if (outcome === 'REJECTED') {
        say('Simulated check not approved: ' + (reasonText[result.data.reason] || 'please try another sample') + '. Choose another option.');
      }
      // An instant decision was just shown, so its notice is already seen. Tier 3 notices stay until dismissed.
      if (outcome === 'APPROVED' || outcome === 'REJECTED') {
        const fresh = await call('verification').catch(() => null);
        if (fresh && fresh.status === 200) {
          for (const n of fresh.data.notices) {
            await call('verification/notices/' + n.id + '/read', {method: 'POST', csrf: state.csrf}).catch(() => null);
          }
        }
      }
      state.fixtureSignature = null;
      await refreshMoney();
    });
  });

  // ---- Bill payments (phase D). The server holds money while a provider decides. ----------------

  const billDeclines = {
    LIMIT_UNVERIFIED: () => 'Finish setup to start paying bills.',
    LIMIT_SINGLE: () => 'That is more than your per-payment limit of ' + money(state.limits.perPaymentKobo) + '.',
    LIMIT_DAILY: () => 'That would go over your daily limit, which includes money on hold. You can still pay ' + money(state.limits.remainingKobo) + ' today.',
    INSUFFICIENT_FUNDS: () => 'You do not have enough available in your wallet for that bill.'
  };
  const billWords = {POSTED: 'Paid', PENDING: 'Pending', FAILED: 'Failed', DECLINED: 'Declined'};

  async function loadBills() {
    const generation = state.generation;
    if (!state.billCatalogue) {
      const catalogue = await call('billers').catch(() => null);
      if (generation !== state.generation) return;
      if (!catalogue || catalogue.status !== 200) { $('billsPanel').hidden = true; $('billHistory').hidden = true; return; }
      state.billCatalogue = catalogue.data.meters;
      $('meter').replaceChildren(...state.billCatalogue.map(m => {
        const option = document.createElement('option');
        option.value = m.meterNumber;
        option.textContent = m.meterNumber + ' · ' + m.holder + ' · ' + m.billerName;
        return option;
      }));
    }
    $('billsPanel').hidden = false; $('billHistory').hidden = false;
    const result = await call('bills').catch(() => null);
    if (generation !== state.generation || !result || result.status !== 200) return;
    $('billEntries').replaceChildren(...result.data.items.map(item => {
      const row = document.createElement('button');
      row.type = 'button';
      const text = document.createElement('span');
      const title = document.createElement('strong');
      title.textContent = item.billerName;
      const badge = document.createElement('span');
      badge.className = 'badge ' + item.state;
      badge.textContent = billWords[item.state] || item.state;
      title.append(badge);
      const detail = document.createElement('small');
      detail.textContent = 'Meter ' + item.meterNumber + ' · ' + lagosTime.format(new Date(item.createdAt));
      text.append(title, detail);
      const amount = document.createElement('strong');
      amount.textContent = money(item.amountKobo);
      row.append(text, amount);
      row.addEventListener('click', () => explainBill(item));
      return row;
    }));
    $('billEmpty').hidden = result.data.items.length > 0;
    if (result.data.items.some(item => item.state === 'PENDING')) pollBills();
  }

  function explainBill(bill) {
    if (bill.state === 'POSTED') { showBillReceipt(bill); return; }
    if (bill.state === 'PENDING') say('This payment is pending. ' + money(bill.amountKobo) + ' stays on hold until the provider answers. It will never be paid twice.');
    else if (bill.state === 'FAILED') say('The provider could not complete this payment. Your hold was released and no money left your wallet.');
    else say((billDeclines[bill.reason] || (() => 'That payment was declined.'))());
  }

  // While anything is pending, check every few seconds for up to three minutes.
  function pollBills() {
    if (state.billTimer) return;
    const generation = state.generation;
    const started = Date.now();
    state.billTimer = setInterval(async () => {
      const result = generation === state.generation && Date.now() - started < 180000
        ? await call('bills').catch(() => null) : null;
      if (!result || result.status !== 200 || !result.data.items.some(item => item.state === 'PENDING')) {
        clearInterval(state.billTimer); state.billTimer = null;
        if (generation === state.generation) await refreshMoney();
      }
    }, 3000);
  }

  function showBillReceipt(bill) {
    $('billReceiptAmount').textContent = money(bill.amountKobo);
    $('billReceiptParties').textContent = bill.billerName + ' · Meter ' + bill.meterNumber + ' · ' + bill.holder;
    $('billReceiptWhen').textContent = lagosTime.format(new Date(bill.settledAt || bill.createdAt)) + ' Lagos time';
    $('billReceiptToken').textContent = bill.token;
    $('billReceipt').showModal();
    $('billReceiptTitle').focus();
  }
  $('billReceiptDone').addEventListener('click', () => $('billReceipt').close());
  $('billReceiptPrint').addEventListener('click', () => {
    document.body.classList.add('printing-bill');
    window.print();
    document.body.classList.remove('printing-bill');
  });

  $('billForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('billReview'), async () => {
      const amountKobo = toKobo($('billAmount').value);
      if (!amountKobo) { say('Enter an amount in naira, with up to two decimal places.'); return; }
      let result;
      try { result = await call('bill-intents', {method: 'POST', csrf: state.csrf, body: {meterNumber: $('meter').value, amountKobo}}); }
      catch { result = null; }
      if (!result || result.status !== 201) { say(explain(result, 'We could not prepare that bill payment. Please try again.')); return; }
      state.billReview = result.data;
      $('billDialogAmount').textContent = money(result.data.amountKobo);
      $('billDialogBiller').textContent = result.data.billerName;
      $('billDialogMeter').textContent = result.data.meterNumber;
      $('billDialogHolder').textContent = result.data.holder;
      $('billDialogAddress').textContent = result.data.address;
      say('');
      $('billDialog').showModal();
      $('billDialogTitle').focus();
    });
  });
  $('billCancel').addEventListener('click', () => { $('billDialog').close(); state.billReview = null; });

  $('billConfirm').addEventListener('click', () => guarded($('billConfirm'), async () => {
    $('billDialog').close();
    if (!state.billReview) return;
    const intent = state.billReview.intentId;
    state.billReview = null;
    // One key for this confirmation. Pressing again after a lost reply reuses it, so nothing is paid twice.
    const key = crypto.randomUUID();
    let result;
    try { result = await call('bill-intents/' + intent + '/confirm', {method: 'POST', csrf: state.csrf, key}); }
    catch { result = null; }
    if (!result || result.status >= 500) {
      try { result = await call('bill-intents/' + intent + '/confirm', {method: 'POST', csrf: state.csrf, key}); }
      catch { result = null; }
    }
    if (!result) { say('We did not hear back. Check Bills: a pending payment keeps your money on hold and is never paid twice.'); }
    else if (result.data && result.data.state === 'POSTED') { $('billForm').reset(); showBillReceipt(result.data); }
    else if (result.data && result.data.state === 'PENDING') { $('billForm').reset(); say('Payment pending. ' + money(result.data.amountKobo) + ' is on hold until the provider answers.', true); }
    else if (result.data && (result.data.state === 'FAILED' || result.data.state === 'DECLINED')) explainBill(result.data);
    else if (result.data && result.data.code === 'INTENT_EXPIRED') say('That review expired. Please review the bill again.');
    else say(explain(result, 'That bill payment could not be completed.'));
    await refreshMoney();
  }));

  // ---- Savings goals and loans (phase E) ---------------------------------------------------------

  const moneyErrors = {
    INSUFFICIENT_FUNDS: 'There is not enough available for that. Money on hold or in savings is not available to spend.',
    GOAL_NOT_EMPTY: 'Withdraw everything from the goal before closing it.',
    NOT_AVAILABLE: 'That goal or loan is already closed.',
    OVERPAYMENT: 'That is more than you owe. Enter the outstanding amount or less.',
    LOAN_OUTSTANDING: 'You already have a loan to repay first.',
    TIER_REQUIRED: 'Loans need Tier 2 · Plus or higher. Upgrade in the verification card above.'
  };
  const ineligibleText = {
    TIER_REQUIRED: 'Loans need Tier 2 · Plus or higher. Upgrade in the verification card above.',
    LOAN_OUTSTANDING: 'You already have a loan. Repay it before borrowing again.',
    AMOUNT_OUT_OF_RANGE: 'Choose an amount between ₦5,000 and ₦100,000.',
    TERM_OUT_OF_RANGE: 'Choose between 1 and 6 months.'
  };
  const lagosDate = new Intl.DateTimeFormat('en-NG', {timeZone: 'Africa/Lagos', dateStyle: 'medium'});
  const dateOnly = text => lagosDate.format(new Date(text + 'T12:00:00+01:00'));

  function moneyError(result, fallback) {
    const code = result && result.data && result.data.code;
    return moneyErrors[code] || explain(result, fallback);
  }

  async function loadGoals() {
    const generation = state.generation;
    const result = await call('savings').catch(() => null);
    if (generation !== state.generation || !result || result.status !== 200) return;
    $('goals').replaceChildren(...result.data.goals.filter(g => g.status === 'OPEN').map(goal => {
      const box = document.createElement('div');
      box.className = 'goal' + (goal.reached ? ' reached' : '');
      const head = document.createElement('div');
      head.className = 'line';
      const name = document.createElement('strong');
      name.textContent = goal.name;
      const amounts = document.createElement('small');
      amounts.textContent = money(goal.balanceKobo) + ' of ' + money(goal.targetKobo) + ' · ' + goal.progressPercent + '%';
      head.append(name, amounts);
      const bar = document.createElement('div');
      bar.className = 'bar';
      bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-label', goal.name + ' progress');
      bar.setAttribute('aria-valuenow', String(goal.progressPercent));
      bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100');
      const fill = document.createElement('span');
      fill.style.width = goal.progressPercent + '%';
      bar.append(fill);
      const actions = document.createElement('div');
      actions.className = 'goalActions';
      const input = document.createElement('input');
      input.inputMode = 'decimal'; input.placeholder = 'Amount'; input.setAttribute('aria-label', 'Amount for ' + goal.name);
      const add = document.createElement('button'); add.type = 'button'; add.textContent = 'Add';
      const take = document.createElement('button'); take.type = 'button'; take.textContent = 'Withdraw';
      const close = document.createElement('button'); close.type = 'button'; close.textContent = 'Close goal';
      add.addEventListener('click', () => guarded(add, () => moveGoal(goal, input, true)));
      take.addEventListener('click', () => guarded(take, () => moveGoal(goal, input, false)));
      close.addEventListener('click', () => guarded(close, async () => {
        const result = await call('savings/' + goal.id + '/close', {method: 'POST', csrf: state.csrf}).catch(() => null);
        if (result && result.status === 200) say('Goal closed.', true);
        else say(moneyError(result, 'We could not close that goal.'));
        await refreshMoney();
      }));
      actions.append(input, add, take, close);
      box.append(head, bar, actions);
      if (goal.reached) {
        const yay = document.createElement('p');
        yay.className = 'hint';
        yay.textContent = 'Target reached. Well done! Your money stays here until you choose to withdraw it.';
        box.append(yay);
      }
      return box;
    }));
  }

  async function moveGoal(goal, input, deposit) {
    const amountKobo = toKobo(input.value);
    if (!amountKobo) { say('Enter an amount in naira, with up to two decimal places.'); return; }
    // One key per click. A replayed request never moves money twice.
    const result = await call('savings/' + goal.id + '/' + (deposit ? 'deposits' : 'withdrawals'),
      {method: 'POST', csrf: state.csrf, key: crypto.randomUUID(), body: {amountKobo}}).catch(() => null);
    if (result && (result.status === 201 || result.status === 200)) {
      say((deposit ? 'Added ' : 'Withdrew ') + money(amountKobo) + (deposit ? ' to ' : ' from ') + goal.name + '.', true);
    } else {
      say(moneyError(result, 'That savings movement could not be completed.'));
    }
    await refreshMoney();
  }

  $('goalForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('goalCreate'), async () => {
      const name = $('goalName').value.trim();
      const targetKobo = toKobo($('goalTarget').value);
      if (!name || !targetKobo) { say('Give the goal a name and a target amount.'); return; }
      const result = await call('savings', {method: 'POST', csrf: state.csrf, body: {name, targetKobo}}).catch(() => null);
      if (result && result.status === 201) { $('goalForm').reset(); say('Goal created. Add money whenever you like.', true); }
      else say(moneyError(result, 'We could not create that goal.'));
      await refreshMoney();
    });
  });

  async function loadLoans() {
    const generation = state.generation;
    const result = await call('loans').catch(() => null);
    if (generation !== state.generation || !result || result.status !== 200) return;
    const loan = result.data.active;
    state.loan = loan;
    $('loanActive').hidden = !loan;
    $('quoteForm').hidden = !!loan;
    if (!loan) return;
    $('loanOutstanding').textContent = money(loan.outstandingKobo) + ' of ' + money(loan.totalKobo);
    $('loanNext').textContent = loan.nextDue
      ? money(loan.nextDue.amountKobo) + ' by ' + dateOnly(loan.nextDue.dueDate) + (loan.nextDue.state === 'OVERDUE' ? ' · overdue' : '')
      : '—';
    $('loanSchedule').replaceChildren(...loan.installments.map(i => {
      const li = document.createElement('li');
      li.className = i.state;
      const word = {PAID: 'Paid', OVERDUE: 'Overdue', DUE: 'Due today', UPCOMING: 'Upcoming'}[i.state] || i.state;
      li.textContent = dateOnly(i.dueDate) + ' · ' + money(i.amountKobo) + ' · ' + word
        + (i.paidKobo > 0 && i.paidKobo < i.amountKobo ? ' (' + money(i.paidKobo) + ' paid)' : '');
      return li;
    }));
  }

  $('quoteForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('quoteSubmit'), async () => {
      const principalKobo = toKobo($('loanAmount').value);
      if (!principalKobo) { say('Enter an amount in naira.'); return; }
      const result = await call('loan-quotes', {method: 'POST', csrf: state.csrf,
        body: {principalKobo, months: Number($('loanMonths').value)}}).catch(() => null);
      if (!result || result.status !== 201) {
        const reason = result && result.data && result.data.reason;
        say(ineligibleText[reason] || moneyError(result, 'We could not prepare a repayment plan.'));
        return;
      }
      state.quote = result.data;
      $('quotePrincipal').textContent = money(result.data.principalKobo);
      $('quoteTotal').textContent = money(result.data.totalKobo);
      $('quoteSchedule').replaceChildren(...result.data.installments.map(i => {
        const li = document.createElement('li');
        li.textContent = dateOnly(i.dueDate) + ' · ' + money(i.amountKobo);
        return li;
      }));
      say('');
      $('quoteDialog').showModal();
      $('quoteTitle').focus();
    });
  });
  $('quoteCancel').addEventListener('click', () => { $('quoteDialog').close(); state.quote = null; });
  $('quoteAccept').addEventListener('click', () => guarded($('quoteAccept'), async () => {
    $('quoteDialog').close();
    if (!state.quote) return;
    const quote = state.quote;
    state.quote = null;
    const key = crypto.randomUUID();
    let result = await call('loan-quotes/' + quote.id + '/accept', {method: 'POST', csrf: state.csrf, key}).catch(() => null);
    if (!result || result.status >= 500) {
      result = await call('loan-quotes/' + quote.id + '/accept', {method: 'POST', csrf: state.csrf, key}).catch(() => null);
    }
    if (result && (result.status === 201 || result.status === 200)) {
      $('quoteForm').reset();
      say(money(quote.principalKobo) + ' is now in your wallet. Your first payment is due ' + dateOnly(quote.installments[0].dueDate) + '.', true);
    } else {
      say(moneyError(result, 'We could not open that loan.'));
    }
    await refreshMoney();
  }));

  $('repayForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('repaySubmit'), async () => {
      if (!state.loan) return;
      const amountKobo = toKobo($('repayAmount').value);
      if (!amountKobo) { say('Enter an amount in naira.'); return; }
      const key = crypto.randomUUID();
      let result = await call('loans/' + state.loan.id + '/repayments', {method: 'POST', csrf: state.csrf, key, body: {amountKobo}}).catch(() => null);
      if (!result || result.status >= 500) {
        result = await call('loans/' + state.loan.id + '/repayments', {method: 'POST', csrf: state.csrf, key, body: {amountKobo}}).catch(() => null);
      }
      if (result && (result.status === 201 || result.status === 200)) {
        $('repayForm').reset();
        const closed = amountKobo === state.loan.outstandingKobo;
        say(closed ? 'Loan fully repaid. Well done!' : 'Repaid ' + money(amountKobo) + '. Thank you.', true);
      } else {
        say(moneyError(result, 'That repayment could not be completed.'));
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
  // ---- Statement, saved recipients and inbox (phase G) ------------------------------------------

  const lagosDay = new Intl.DateTimeFormat('en-CA', {timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit'});
  const kindLabels = {OPENING: 'Opening credit', TRANSFER_OUT: 'Transfer', TRANSFER_IN: 'Transfer', BILL: 'Bill payment',
    SAVINGS_DEPOSIT: 'Savings', SAVINGS_WITHDRAWAL: 'Savings', LOAN_DISBURSEMENT: 'Loan', LOAN_REPAYMENT: 'Loan'};
  const statusLabels = {POSTED: '', DECLINED: 'Declined · no money moved', PENDING: 'Pending · money on hold',
    FAILED: 'Failed · money returned'};

  function filters() {
    const params = new URLSearchParams();
    if ($('filterGroup').value) params.set('group', $('filterGroup').value);
    if ($('filterText').value.trim()) params.set('q', $('filterText').value.trim());
    if ($('filterFrom').value) params.set('from', $('filterFrom').value);
    if ($('filterTo').value) params.set('to', $('filterTo').value);
    return params;
  }

  function signed(item) {
    if (item.status !== 'POSTED') return money(item.amountKobo);
    return (item.deltaKobo >= 0 ? '+' : '−') + money(Math.abs(item.deltaKobo));
  }

  async function openLine(item) {
    if (item.kind === 'TRANSFER_OUT' || item.kind === 'TRANSFER_IN') {
      if (item.status !== 'POSTED') { say('That payment was declined. No money moved.'); return; }
      const r = await call('payments/' + item.id);
      if (r.status === 200) showReceipt(r.data); else say('That receipt is not available right now.');
    } else if (item.kind === 'BILL') {
      const r = await call('bills/' + item.id);
      if (r.status === 200) showBillReceipt(r.data); else say('That bill is not available right now.');
    }
  }

  function lineRow(item) {
    const clickable = item.kind.startsWith('TRANSFER') || item.kind === 'BILL';
    const row = document.createElement(clickable ? 'button' : 'div');
    if (clickable) row.type = 'button';
    row.className = 'line-item ' + (item.status === 'POSTED' ? (item.deltaKobo >= 0 ? 'in' : 'out') : 'declined');
    const text = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = item.title;
    const detail = document.createElement('small');
    detail.textContent = [kindLabels[item.kind], lagosTime.format(new Date(item.at)), statusLabels[item.status]]
      .filter(Boolean).join(' · ');
    text.append(title, detail);
    const amount = document.createElement('strong');
    amount.textContent = signed(item);
    row.append(text, amount);
    if (clickable) row.addEventListener('click', () => guarded(row, () => openLine(item)));
    return row;
  }

  // Only the latest statement request may change the list, so Apply and Clear never mix results.
  async function loadActivity(fresh) {
    const generation = state.generation;
    const run = state.statementRun = (state.statementRun || 0) + 1;
    if (fresh) { state.cursor = null; $('entries').replaceChildren(); }
    const params = filters();
    params.set('limit', '20');
    if (state.cursor) params.set('cursor', state.cursor);
    const result = await call('statement?' + params);
    if (generation !== state.generation || run !== state.statementRun) return;
    if (result.status === 400) { say('Check the dates and search, then try again.'); return; }
    if (result.status !== 200) return;
    result.data.items.forEach(item => $('entries').append(lineRow(item)));
    state.cursor = result.data.nextCursor;
    $('more').hidden = !state.cursor;
    $('empty').hidden = $('entries').childElementCount > 0;
  }
  $('more').addEventListener('click', () => guarded($('more'), () => loadActivity(false)));
  $('filterForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('applyFilters'), () => loadActivity(true));
  });
  $('clearFilters').addEventListener('click', () => {
    $('filterForm').reset();
    guarded($('clearFilters'), () => loadActivity(true));
  });

  // The period for print and download: the chosen dates, or this month so far.
  function period() {
    const today = lagosDay.format(new Date());
    return {from: $('filterFrom').value || today.slice(0, 8) + '01', to: $('filterTo').value || today};
  }

  async function loadPeriod() {
    const {from, to} = period();
    const result = await call('statement/period?from=' + from + '&to=' + to);
    if (result.status === 200) return result.data;
    say(result.status === 400 ? 'Choose a period of at most one year, with the start before the end.'
      : 'The statement is not available right now.');
    return null;
  }

  function cell(tag, text, className) {
    const el = document.createElement(tag);
    el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function paintPrintable(p) {
    const box = $('printable');
    const head = document.createElement('div');
    head.append(cell('strong', 'ZubeKobo · Simulated account statement', 'receiptBrand'),
      cell('h2', p.displayName), cell('p', 'Wallet ' + p.walletReference),
      cell('p', 'Period ' + p.from + ' to ' + p.to + ' (Lagos time) · produced ' + lagosTime.format(new Date(p.generatedAt))),
      cell('p', 'Opening balance ' + money(p.openingKobo) + ' · Closing balance ' + money(p.closingKobo)));
    const table = document.createElement('table');
    const header = document.createElement('tr');
    ['Date', 'Description', 'Status', 'Money in', 'Money out'].forEach(h => header.append(cell('th', h)));
    table.append(header);
    p.lines.forEach(l => {
      const row = document.createElement('tr');
      row.append(cell('td', lagosTime.format(new Date(l.at))), cell('td', l.title + (l.detail ? ' · ' + l.detail : '')),
        cell('td', l.status === 'POSTED' ? 'Completed' : statusLabels[l.status]),
        cell('td', l.deltaKobo > 0 ? money(l.deltaKobo) : ''), cell('td', l.deltaKobo < 0 ? money(-l.deltaKobo) : ''));
      table.append(row);
    });
    const note = cell('p', (p.truncated ? 'Only the first 1,000 items are shown. Choose a shorter period. ' : '')
      + 'Simulation only. No real money moved. This is not an official bank statement.', 'small');
    box.replaceChildren(head, table, note);
  }

  $('printStatement').addEventListener('click', () => guarded($('printStatement'), async () => {
    const p = await loadPeriod();
    if (!p) return;
    paintPrintable(p);
    document.body.classList.add('printing-statement');
    window.print();
    document.body.classList.remove('printing-statement');
  }));

  // Spreadsheet-safe: a cell that starts with = + - @ or a control character is prefixed with a quote.
  function csvCell(value) {
    let text = value === null || value === undefined ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  $('downloadStatement').addEventListener('click', () => guarded($('downloadStatement'), async () => {
    const p = await loadPeriod();
    if (!p) return;
    const toNaira = kobo => (kobo / 100).toFixed(2);
    const rows = [['ZubeKobo simulated statement. Not an official bank statement. No real money.'],
      ['Name', p.displayName], ['Wallet', p.walletReference], ['Period (Lagos)', p.from + ' to ' + p.to],
      ['Opening balance NGN', toNaira(p.openingKobo)], ['Closing balance NGN', toNaira(p.closingKobo)], [],
      ['Date and time (Lagos)', 'Type', 'Description', 'Detail', 'Status', 'Amount NGN', 'Change to balance NGN', 'Reference']];
    p.lines.forEach(l => rows.push([lagosTime.format(new Date(l.at)), kindLabels[l.kind], l.title, l.detail || '',
      l.status, toNaira(l.amountKobo), toNaira(l.deltaKobo), l.reference || '']));
    const csv = '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
    link.download = 'zubekobo-statement-' + p.from + '-to-' + p.to + '.csv';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    say('Statement downloaded.', true);
  }));

  // Saved recipients
  async function loadRecipients() {
    const generation = state.generation;
    const result = await call('beneficiaries');
    if (generation !== state.generation || result.status !== 200) return;
    const items = result.data.items;
    const select = $('savedRecipient');
    const first = select.options[0];
    select.replaceChildren(first);
    $('recipientList').replaceChildren();
    items.forEach(r => {
      const option = document.createElement('option');
      option.value = r.reference;
      option.textContent = r.nickname + ' · ' + r.name;
      select.append(option);
      const li = document.createElement('li');
      const text = document.createElement('span');
      text.append(cell('strong', r.nickname), cell('small', r.name + ' · ZK-…' + r.reference.slice(-4)));
      const use = cell('button', 'Send');
      use.type = 'button';
      use.addEventListener('click', () => { $('recipient').value = r.reference; $('amount').focus(); });
      const remove = cell('button', 'Remove');
      remove.type = 'button';
      remove.addEventListener('click', () => guarded(remove, async () => {
        const done = await call('beneficiaries/' + r.id + '/remove', {method: 'POST', csrf: state.csrf});
        if (done.status === 204) say('Removed ' + r.nickname + ' from your saved recipients.', true);
        await loadRecipients();
      }));
      li.append(text, use, remove);
      $('recipientList').append(li);
    });
    $('savedPick').hidden = items.length === 0;
  }
  $('savedRecipient').addEventListener('change', () => {
    if ($('savedRecipient').value) { $('recipient').value = $('savedRecipient').value; $('amount').focus(); }
  });
  $('recipientForm').addEventListener('submit', event => {
    event.preventDefault();
    guarded($('saveRecipient'), async () => {
      const reference = $('saveReference').value.trim();
      const nickname = $('saveNickname').value.trim();
      if (!reference || !nickname) { say('Enter a wallet reference and a name to remember them by.'); return; }
      if (state.recipientKey?.reference !== reference || state.recipientKey?.nickname !== nickname) {
        state.recipientKey = {reference, nickname, key: crypto.randomUUID()};
      }
      const result = await call('beneficiaries', {method: 'POST', csrf: state.csrf, key: state.recipientKey.key,
        body: {reference, nickname}});
      if (result.status === 201 || result.status === 200) {
        state.recipientKey = null;
        $('recipientForm').reset();
        say(result.status === 201 ? 'Saved ' + nickname + '.' : 'That recipient is already saved.', true);
        await loadRecipients();
      } else if (result.status === 404) say('No ZubeKobo wallet has that reference. Check it and try again.');
      else if (result.data?.code === 'SELF_TRANSFER') say('That is your own wallet.');
      else if (result.data?.code === 'RATE_LIMITED') say('You can keep up to 50 saved recipients. Remove one first.');
      else say(explain(result, 'Check the reference and the name (up to 30 characters), then try again.'));
    });
  });

  // Inbox
  const messageText = {
    TRANSFER_RECEIVED: m => 'You received ' + money(m.amountKobo) + ' · ' + m.detail,
    BILL_PAID: m => 'Bill paid · ' + money(m.amountKobo) + ' · ' + m.detail,
    BILL_FAILED: m => 'Bill payment failed · ' + money(m.amountKobo) + ' returned to your wallet · ' + m.detail,
    APPROVED: m => 'Verification approved · now ' + (tierNames[m.detail.split(' · ')[0]] || m.detail),
    REJECTED: m => 'Verification not approved · ' + (reasonText[m.detail.split(' · ')[1]] || 'please try another sample'),
    LOAN_DUE: m => 'Loan repayment of ' + money(m.amountKobo) + ' due soon · ' + m.detail,
    LOAN_OVERDUE: m => 'Loan repayment of ' + money(m.amountKobo) + ' is overdue · ' + m.detail
  };

  function messageRow(m) {
    const li = document.createElement('li');
    li.className = m.read ? 'read' : 'unread';
    const text = document.createElement('span');
    text.append(cell('strong', (messageText[m.kind] || (() => m.kind))(m)), cell('small', lagosTime.format(new Date(m.at))));
    li.append(text);
    if (m.id && !m.read) {
      const mark = cell('button', 'Mark as read');
      mark.type = 'button';
      mark.addEventListener('click', () => guarded(mark, async () => {
        await call('inbox/' + m.id + '/read', {method: 'POST', csrf: state.csrf});
        await loadInbox();
        await refreshVerification();
      }));
      li.append(mark);
    }
    return li;
  }

  async function loadInbox() {
    const generation = state.generation;
    const result = await call('inbox');
    if (generation !== state.generation || result.status !== 200) return;
    const box = result.data;
    $('reminders').replaceChildren(...box.reminders.map(messageRow));
    $('messages').replaceChildren(...box.items.map(messageRow));
    $('inboxEmpty').hidden = box.items.length + box.reminders.length > 0;
    const count = box.unread + box.reminders.length;
    $('inboxCount').textContent = String(count);
    $('inboxCount').hidden = count === 0;
    $('inboxButton').setAttribute('aria-label', 'Inbox, ' + count + ' new');
    $('readAll').hidden = box.unread === 0;
  }

  async function refreshVerification() {
    const v = await call('verification');
    if (v.status === 200) paintSetup(v.data);
  }

  $('inboxButton').addEventListener('click', () => {
    const open = $('inbox').hidden;
    $('inbox').hidden = !open;
    $('inboxButton').setAttribute('aria-expanded', String(open));
    if (open) { $('inboxTitle').tabIndex = -1; $('inboxTitle').focus(); }
  });
  $('readAll').addEventListener('click', () => guarded($('readAll'), async () => {
    await call('inbox/read-all', {method: 'POST', csrf: state.csrf});
    await loadInbox();
    await refreshVerification();
  }));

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

  // One busy flag per button: a double click cannot submit twice, but one action never silently
  // blocks a different one (for example Review while the page refreshes after a payment).
  async function guarded(button, action) {
    if (button.dataset.busy === '1') return;
    button.dataset.busy = '1'; button.disabled = true;
    try { await action(); } finally { delete button.dataset.busy; button.disabled = false; }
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
    stopCamera(true);
    if (state.reviewTimer) { clearInterval(state.reviewTimer); state.reviewTimer = null; }
    state.verification = null; state.fixtureSignature = null;
    $('notices').replaceChildren(); $('history').replaceChildren();
    if (state.billTimer) { clearInterval(state.billTimer); state.billTimer = null; }
    state.billCatalogue = null; $('billEntries').replaceChildren(); $('meter').replaceChildren();
    state.loan = null; state.quote = null; $('goals').replaceChildren(); $('loanSchedule').replaceChildren();
    try { await call('logout', {method: 'POST', csrf: state.csrf}); } catch { /* signed out locally below */ }
    state.csrf = null; state.balance = null; state.limits = null; state.pending = null;
    $('entries').replaceChildren(); $('fixtures').replaceChildren(); $('retryConfirm').hidden = true;
    $('messages').replaceChildren(); $('reminders').replaceChildren(); $('recipientList').replaceChildren();
    $('printable').replaceChildren(); $('filterForm').reset(); $('inbox').hidden = true;
    $('inboxCount').hidden = true; $('savedPick').hidden = true; state.recipientKey = null;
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
