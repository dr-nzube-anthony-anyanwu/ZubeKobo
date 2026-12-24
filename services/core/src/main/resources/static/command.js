'use strict';
(() => {
  const API = '/api/v1/command';
  const $ = id => document.getElementById(id);
  const state = { csrf: null, permissions: [], range: '7d', invitation: null, secret: null, generation: 0, riskTries: 0 };

  // ---- helpers -------------------------------------------------------------------------------------

  function status(text, ok) {
    const box = $('status');
    box.textContent = text || '';
    box.className = ok ? 'ok' : '';
    if (text) box.focus();
  }

  function show(id) {
    for (const section of ['signIn', 'enroll', 'reset', 'codes', 'board']) $(section).hidden = section !== id;
    const signedIn = id === 'board' || id === 'reset';
    $('who').hidden = !signedIn;
    $('signOut').hidden = !signedIn;
  }

  async function api(method, path, body) {
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (state.csrf && method === 'POST') headers['X-CSRF-Token'] = state.csrf;
    let response;
    try {
      response = await fetch(API + path, { method, headers, credentials: 'same-origin', cache: 'no-store',
        body: body === undefined ? undefined : JSON.stringify(body) });
    } catch (e) {
      return { status: 0, data: { code: 'OFFLINE' } };
    }
    let data = null;
    try { data = await response.json(); } catch (e) { data = null; }
    return { status: response.status, data: data || {} };
  }

  // Each button runs one request at a time.
  function guarded(button, action) {
    return async event => {
      if (event) event.preventDefault();
      if (button.dataset.busy) return;
      button.dataset.busy = '1';
      button.disabled = true;
      try { await action(); } finally { delete button.dataset.busy; button.disabled = false; }
    };
  }

  const naira = kobo => '₦' + (Number(kobo) / 100).toLocaleString('en-NG',
    { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const count = n => Number(n).toLocaleString('en-NG');
  const when = iso => new Date(iso).toLocaleString('en-NG', { timeZone: 'Africa/Lagos', dateStyle: 'medium',
    timeStyle: 'short' });

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function sessionEnded(message) {
    state.csrf = null;
    state.generation++;
    show('signIn');
    resetSignIn();
    status(message || 'Your Command session ended. Sign in again.');
  }

  function explain(result, fallback) {
    const code = result.data.code;
    if (result.status === 0) return 'You appear to be offline. Nothing was changed.';
    if (code === 'RATE_LIMITED') return `Too many attempts. Try again in ${Math.ceil((result.data.retryAfterSeconds || 60) / 60)} minute(s).`;
    if (code === 'PASSWORD_REJECTED') return 'Choose a longer, less common password (at least 15 characters).';
    if (code === 'UNAVAILABLE') return 'Command is unavailable right now. Try again shortly.';
    return fallback;
  }

  // ---- sign-in -------------------------------------------------------------------------------------

  function resetSignIn() {
    $('passwordForm').hidden = false;
    $('codeForm').hidden = true;
    $('recoveryForm').hidden = true;
    $('password').value = '';
    $('code').value = '';
    $('recoveryCode').value = '';
  }

  $('passwordForm').addEventListener('submit', guarded($('passwordForm').querySelector('button'), async () => {
    const result = await api('POST', '/login', { username: $('username').value, password: $('password').value });
    $('password').value = '';
    if (result.status === 200) {
      status('');
      $('passwordForm').hidden = true;
      $('codeForm').hidden = false;
      $('code').focus();
    } else {
      status(explain(result, 'Those details did not match a staff account.'));
    }
  }));

  async function finishSignIn(body, input) {
    const result = await api('POST', '/mfa/verify', body);
    input.value = '';
    if (result.status === 200) {
      state.csrf = result.data.csrfToken;
      status('');
      await load();
    } else if (result.status === 401 && result.data.code === 'UNAUTHENTICATED') {
      resetSignIn();
      status('That sign-in step expired. Enter your password again.');
    } else {
      status(explain(result, 'That code did not work. Check your authenticator and try again.'));
    }
  }

  $('codeForm').addEventListener('submit', guarded($('codeForm').querySelector('.primary'),
    () => finishSignIn({ code: $('code').value.trim() }, $('code'))));
  $('recoveryForm').addEventListener('submit', guarded($('recoveryForm').querySelector('.primary'),
    () => finishSignIn({ recoveryCode: $('recoveryCode').value.trim() }, $('recoveryCode'))));
  $('useRecovery').addEventListener('click', () => { $('codeForm').hidden = true; $('recoveryForm').hidden = false; $('recoveryCode').focus(); });
  $('useCode').addEventListener('click', () => { $('recoveryForm').hidden = true; $('codeForm').hidden = false; $('code').focus(); });

  $('signOut').addEventListener('click', guarded($('signOut'), async () => {
    await api('POST', '/logout');
    sessionEnded('You signed out of Command.');
    document.querySelector('#status').className = 'ok';
  }));

  // ---- enrollment ----------------------------------------------------------------------------------

  async function startEnrollment(token) {
    state.invitation = token;
    const result = await api('POST', '/enrollment/start', { invitation: token });
    if (result.status !== 200) {
      show('signIn');
      resetSignIn();
      status('This setup link is not valid. It may have expired or already been used.');
      return;
    }
    state.secret = result.data.secret;
    $('secret').textContent = state.secret.replace(/(.{4})/g, '$1 ').trim();
    show('enroll');
  }

  $('enrollForm').addEventListener('submit', guarded($('enrollForm').querySelector('button'), async () => {
    const result = await api('POST', '/enrollment', { invitation: state.invitation, username: $('newUsername').value.trim(),
      password: $('newPassword').value, secret: state.secret, code: $('firstCode').value.trim() });
    $('firstCode').value = '';
    if (result.status === 201) {
      $('newPassword').value = '';
      state.invitation = null;
      state.secret = null;
      $('secret').textContent = '';
      const list = $('codeList');
      list.replaceChildren(...result.data.recoveryCodes.map(c => el('li', c)));
      show('codes');
      status('Setup complete. Save your recovery codes now.', true);
    } else if (result.status === 404) {
      status('This setup link is no longer valid.');
    } else if (result.data.code === 'SIGN_IN_FAILED') {
      status('That code did not match. Check the key in your app and the time on this device.');
    } else if (result.data.code === 'CONFLICT') {
      status('That username is taken. Choose another.');
    } else {
      status(explain(result, 'Check the username (3–32 lowercase letters, digits or underscores) and try again.'));
    }
  }));

  $('codesSaved').addEventListener('click', () => {
    $('codeList').replaceChildren();
    show('signIn');
    resetSignIn();
    status('Sign in with your new username, password and a code.', true);
  });

  // ---- factor reset after a recovery-code sign-in ----------------------------------------------------

  async function startReset() {
    const result = await api('POST', '/factor/start');
    if (result.status === 401) return sessionEnded();
    if (result.status !== 200) { status(explain(result, 'Could not start the authenticator reset.')); return; }
    state.secret = result.data.secret;
    $('resetSecret').textContent = state.secret.replace(/(.{4})/g, '$1 ').trim();
    show('reset');
  }

  $('resetForm').addEventListener('submit', guarded($('resetForm').querySelector('button'), async () => {
    const result = await api('POST', '/factor/reset', { secret: state.secret, code: $('resetCode').value.trim() });
    $('resetCode').value = '';
    if (result.status === 201) {
      state.secret = null;
      state.csrf = null;
      $('resetSecret').textContent = '';
      $('codeList').replaceChildren(...result.data.recoveryCodes.map(c => el('li', c)));
      show('codes');
      status('Authenticator replaced. Save your new recovery codes, then sign in again.', true);
    } else if (result.status === 401 && result.data.code === 'UNAUTHENTICATED') {
      sessionEnded();
    } else {
      status(explain(result, 'That code did not match the new key. Check your app and try again.'));
    }
  }));

  // ---- board ---------------------------------------------------------------------------------------

  async function load() {
    const generation = ++state.generation;
    const me = await api('GET', '/me');
    if (generation !== state.generation) return;
    if (me.status !== 200) { if (me.status === 401 || me.status === 403) { show('signIn'); resetSignIn(); } else status(explain(me, 'Command is unavailable.')); return; }
    state.csrf = me.data.csrfToken;
    state.permissions = me.data.permissions;
    $('who').textContent = me.data.username;
    if (me.data.factorResetRequired) return startReset();
    show('board');
    await Promise.all([overview(generation), activity(generation), reviews(generation), risk(generation), security(generation), audit(generation)]);
  }

  function card(title, value, detail, tone) {
    const box = el('div', null, 'card' + (tone ? ' ' + tone : ''));
    box.append(el('h3', title), el('strong', value));
    if (detail) box.append(el('small', detail));
    return box;
  }

  async function overview(generation) {
    if (!state.permissions.includes('OVERVIEW_READ')) { $('cards').replaceChildren(); return; }
    const result = await api('GET', '/overview?range=' + state.range);
    if (generation !== state.generation) return;
    if (result.status === 401) return sessionEnded();
    if (result.status !== 200) { status(explain(result, 'The overview could not load.')); return; }
    const d = result.data;
    const label = { today: 'today', '7d': 'in the last 7 days', '30d': 'in the last 30 days' }[d.range];
    const scope = { today: 'Today', '7d': 'Last 7 days', '30d': 'Last 30 days' }[d.range];
    $('asOf').textContent = `Local simulation · ${scope}, Lagos time · refreshed ${when(d.asOf)}`;
    const f = d.figures;
    $('unavailable').hidden = !!f;
    if (!f) { $('cards').replaceChildren(); return; }
    const tiers = f.verification.byTier;
    $('cards').replaceChildren(
      card('Registered customers', count(f.customers.total), `${count(f.customers.joined)} joined ${label}`),
      card('Active customers', count(f.customers.active), `sent, paid, saved or borrowed ${label}`),
      card('Posted transfers', naira(f.transfers.postedKobo), `${count(f.transfers.posted)} posted · ${count(f.transfers.declined)} declined`),
      card('Unresolved bill payments', count(f.bills.pendingNow), `${naira(f.bills.heldKoboNow)} held now · not spent`,
        f.bills.pendingNow > 0 ? 'alert' : ''),
      card('Bills settled', naira(f.bills.settledKobo), `${count(f.bills.settled)} settled · ${count(f.bills.failed)} failed or released`),
      card('Waiting for Tier 3 review', count(f.verification.inReview),
        `${count(f.verification.approved)} approved · ${count(f.verification.rejected)} rejected ${label}`,
        f.verification.inReview > 0 ? 'alert' : ''),
      card('Verification tiers', `${count(tiers.TIER_3)} at Tier 3`,
        `Unverified ${count(tiers.UNVERIFIED)} · Tier 1 ${count(tiers.TIER_1)} · Tier 2 ${count(tiers.TIER_2)}`),
      card('Savings', naira(f.savings.depositedKobo), `deposited · ${count(f.savings.openGoalsNow)} open goals now`),
      card('Loans outstanding', naira(f.loans.outstandingKoboNow), `${count(f.loans.activeNow)} active · ${naira(f.loans.disbursedKobo)} disbursed`),
      card('Ledger check', f.ledgerIssuesNow === 0 ? 'Balanced' : `${count(f.ledgerIssuesNow)} issue(s)`,
        'every journal sums to zero', f.ledgerIssuesNow === 0 ? 'good' : 'alert'));
  }

  const KINDS = {
    CUSTOMER_JOINED: 'Joined ZubeKobo', TRANSFER_POSTED: 'Transfer posted', TRANSFER_DECLINED: 'Transfer declined',
    BILL_POSTED: 'Bill paid', BILL_RESERVED: 'Bill pending', BILL_RELEASED: 'Bill failed · money released',
    BILL_DECLINED: 'Bill declined', SAVINGS_DEPOSIT: 'Saved', SAVINGS_WITHDRAWAL: 'Withdrew savings',
    LOAN_DISBURSEMENT: 'Loan paid out', LOAN_REPAYMENT: 'Loan repayment', VERIFY_IN_REVIEW: 'Verification in review',
    VERIFY_APPROVED: 'Verification approved', VERIFY_REJECTED: 'Verification rejected'
  };

  async function activity(generation) {
    if (!state.permissions.includes('OVERVIEW_READ')) return;
    const group = $('activityGroup').value;
    const result = await api('GET', '/activity' + (group ? '?group=' + group : ''));
    if (generation !== state.generation || result.status !== 200) return;
    const items = result.data.items;
    $('activityEmpty').hidden = items.length > 0;
    $('activity').replaceChildren(...items.map(item => {
      const row = el('li');
      const text = el('span', `${KINDS[item.kind] || item.kind} · ${item.customer}`);
      text.append(el('small', when(item.at) + (item.detail ? ' · ' + item.detail.replaceAll('_', ' ').toLowerCase() : '')));
      row.append(text);
      if (item.amountKobo !== null) row.append(el('b', naira(item.amountKobo)));
      return row;
    }));
  }

  const REASONS = { ADDRESS_MISMATCH: 'Address does not match the bill', STALE_DOCUMENT: 'Bill is too old',
    UNREADABLE_DOCUMENT: 'Document cannot be read' };

  async function reviews(generation) {
    const allowed = state.permissions.includes('VERIFY_REVIEW');
    $('reviews').hidden = !allowed;
    if (!allowed) return;
    const result = await api('GET', '/reviews');
    if (generation !== state.generation || result.status !== 200) return;
    const items = result.data.items;
    $('reviewsEmpty').hidden = items.length > 0;
    $('reviewList').replaceChildren(...items.map(reviewCard));
  }

  function reviewCard(item) {
    const box = el('article', null, 'review');
    box.append(el('h3', `${item.customer} · Tier 2 to Tier 3`));
    const facts = el('dl');
    const hint = item.simulatedCheck.outcome === 'APPROVED' ? 'Details match'
      : 'Suggests rejection · ' + (REASONS[item.simulatedCheck.reason] || item.simulatedCheck.reason);
    for (const [term, value, cls] of [['Address', item.address], ['Bill', item.bill], ['Waiting since', when(item.waitingSince)],
      ['Fixture check', hint, item.simulatedCheck.outcome === 'APPROVED' ? 'hintOk' : 'hintNo']]) {
      facts.append(el('dt', term), el('dd', value, cls));
    }
    const row = el('div', null, 'decide');
    const approve = el('button', 'Approve', 'primary');
    approve.type = 'button';
    const reason = el('select');
    reason.setAttribute('aria-label', 'Rejection reason');
    for (const [code, text] of Object.entries(REASONS)) { const o = el('option', text); o.value = code; reason.append(o); }
    if (item.simulatedCheck.reason && REASONS[item.simulatedCheck.reason]) reason.value = item.simulatedCheck.reason;
    const reject = el('button', 'Reject');
    reject.type = 'button';
    approve.addEventListener('click', guarded(approve, () => decide(item, { decision: 'APPROVE' })));
    reject.addEventListener('click', guarded(reject, () => decide(item, { decision: 'REJECT', reason: reason.value })));
    row.append(approve, reason, reject);
    box.append(facts, row);
    return box;
  }

  async function decide(item, body) {
    let result = await api('POST', `/reviews/${item.requestKey}/decision`, body);
    if (result.status === 403 && result.data.code === 'STEP_UP_REQUIRED') {
      if (!(await stepUp())) return;
      result = await api('POST', `/reviews/${item.requestKey}/decision`, body);
    }
    if (result.status === 401) return sessionEnded();
    if (result.status === 200) {
      status(result.data.outcome === 'APPROVED' ? `Approved · ${item.customer} is now Tier 3.`
        : `Rejected · ${item.customer} stays at ${result.data.tier.replace('_', ' ').toLowerCase()}.`, true);
    } else if (result.data.code === 'ALREADY_DECIDED' || result.status === 404) {
      status('This application was already decided.');
    } else {
      status(explain(result, 'The decision was not recorded. Nothing changed.'));
    }
    await load();
  }

  // ---- M4: transfers held by Shield (SECURITY_REVIEW) -----------------------------------------------
  const kobo = k => '₦' + (k / 100).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  async function risk(generation) {
    const allowed = state.permissions.includes('SECURITY_REVIEW');
    $('riskPanel').hidden = !allowed;
    if (!allowed) return;
    const result = await api('GET', '/risk');
    if (generation !== state.generation || result.status !== 200) return;
    const { cases, last30Days } = result.data;
    $('riskEmpty').hidden = cases.length > 0;
    $('riskList').replaceChildren(...cases.map(riskCard));
    const held = last30Days.REVIEW || 0, allowedCount = last30Days.ALLOW || 0;
    $('riskCounts').textContent = `Last 30 days: ${allowedCount} transfers allowed, ${held} held for review.`;
    // AI summaries are written in the background: look again a few times while any is being written.
    if (cases.some(c => c.summary && c.summary.updating) && state.riskTries < 4) {
      state.riskTries = (state.riskTries || 0) + 1;
      setTimeout(() => risk(state.generation), 2500);
    } else if (!cases.some(c => c.summary && c.summary.updating)) {
      state.riskTries = 0;
    }
  }

  function riskCard(item) {
    const box = el('article', null, 'review');
    box.setAttribute('data-risk', '');
    box.append(el('h3', `${item.customer} · ${kobo(item.amountKobo)}`));
    const facts = el('dl');
    facts.append(el('dt', 'Held'), el('dd', when(item.heldAt)));
    for (const f of item.facts) facts.append(el('dt', f.label), el('dd', f.value));
    if (item.score !== null && item.score !== undefined) {
      facts.append(el('dt', 'Model score'), el('dd', `${item.score.toFixed(2)} (review at ${item.threshold.toFixed(2)}) · ${item.modelVersion}`));
    }
    const rules = el('ul', null, 'feed');
    for (const r of item.rules) rules.append(el('li', r));
    box.append(facts, el('p', 'Why it was held', 'small'), rules);
    if (item.summary) {
      box.append(el('p', item.summary.text));
      box.append(el('p', item.summary.source === 'MODEL' ? 'Summary written by AI from the facts above only, then checked.' : 'Summary written by ZubeKobo from the facts above.', 'small'));
    }
    const row = el('div', null, 'decide');
    const release = el('button', 'Release transfer', 'primary');
    release.type = 'button';
    const reject = el('button', 'Reject');
    reject.type = 'button';
    release.addEventListener('click', guarded(release, () => decideRisk(item, 'RELEASE')));
    reject.addEventListener('click', guarded(reject, () => decideRisk(item, 'REJECT')));
    row.append(release, reject);
    box.append(row);
    return box;
  }

  async function decideRisk(item, decision) {
    const path = `/risk/${item.id}/decision`;
    let result = await api('POST', path, { decision });
    if (result.status === 403 && result.data.code === 'STEP_UP_REQUIRED') {
      if (!(await stepUp())) return;
      result = await api('POST', path, { decision });
    }
    if (result.status === 401) return sessionEnded();
    if (result.status === 200) {
      status(result.data.outcome === 'RELEASED'
        ? `Released · ${kobo(item.amountKobo)} from ${item.customer} was sent.`
        : `Rejected · ${kobo(item.amountKobo)} is available to ${item.customer} again.`, true);
    } else if (result.data.code === 'ALREADY_DECIDED' || result.status === 404) {
      status('This transfer was already decided.');
    } else {
      status(explain(result, 'The decision was not recorded. Nothing changed.'));
    }
    await load();
  }

  // ---- phase I: PIN resets, Shield observations and security activity (SECURITY_REVIEW) -----------
  const SECURITY_WORDS = { PIN_CREATED: 'PIN created', PIN_CHANGED: 'PIN changed', PIN_RESET: 'New PIN after a reset',
    PIN_WARNING: 'Three wrong PINs', LOCKED: 'Approvals locked', FROZEN: 'Payments frozen', UNFROZEN: 'Payments unfrozen',
    RECOVERY_REQUESTED: 'PIN reset requested', RECOVERY_APPROVED: 'PIN reset approved', RECOVERY_REJECTED: 'PIN reset rejected',
    PASSKEY_ADDED: 'Passkey added', PASSKEY_REMOVED: 'Passkey removed', SESSION_REVOKED: 'Session ended',
    SIGNED_OUT_EVERYWHERE: 'Signed out everywhere', APPROVED: 'Payment approved', SHIELD_FLAG: 'Shield observation' };
  const SHIELD_WORDS = { LARGE_VS_USUAL: 'Larger than usual', NEW_RECIPIENT: 'New recipient', VELOCITY: 'Many payments quickly',
    RECENT_FAILURES: 'After wrong PINs', RECENT_RECOVERY: 'Soon after a PIN reset', UNFAMILIAR_DEVICE: 'Unfamiliar device',
    // M4 review rules (recorded with each held transfer)
    RATIO_NEW_RECIPIENT_NEW_DEVICE: 'Held: much larger than usual, new recipient and device',
    TAKEOVER_SIGNALS: 'Held: new device and recipient after a wrong PIN or reset',
    BURST_TO_NEW_RECIPIENT: 'Held: several payments, then a new recipient',
    LARGE_FIRST_PAYMENT: 'Held: large first payment to a new recipient', MODEL_SCORE: 'Held: model score' };

  async function security(generation) {
    const allowed = state.permissions.includes('SECURITY_REVIEW');
    $('securityPanel').hidden = !allowed;
    if (!allowed) return;
    const result = await api('GET', '/security');
    if (generation !== state.generation || result.status !== 200) return;
    const { recoveries, shield, activity } = result.data;
    $('recoveriesEmpty').hidden = recoveries.length > 0;
    $('recoveryList').replaceChildren(...recoveries.map(recoveryCard));
    $('shieldEmpty').hidden = shield.length > 0;
    $('shieldList').replaceChildren(...shield.map(s => el('li', `${SHIELD_WORDS[s.reason] || s.reason} · ${s.count}`)));
    $('securityFeedEmpty').hidden = activity.length > 0;
    $('securityFeed').replaceChildren(...activity.map(a => el('li', `${when(a.at)} · ${SECURITY_WORDS[a.kind] || a.kind} · ${a.customer}`)));
  }

  function recoveryCard(item) {
    const box = el('article', null, 'review');
    box.setAttribute('data-recovery', '');
    box.append(el('h3', `${item.customer} · PIN reset`));
    const facts = el('dl');
    for (const [term, value] of [['Asked', when(item.requestedAt)], ['Wrong PINs today', String(item.failuresToday)],
      ['Lockouts today', String(item.lockoutsToday)]]) {
      facts.append(el('dt', term), el('dd', value));
    }
    const row = el('div', null, 'decide');
    const approve = el('button', 'Approve reset', 'primary');
    approve.type = 'button';
    const reject = el('button', 'Reject');
    reject.type = 'button';
    approve.addEventListener('click', guarded(approve, () => decideRecovery(item, 'APPROVE')));
    reject.addEventListener('click', guarded(reject, () => decideRecovery(item, 'REJECT')));
    row.append(approve, reject);
    box.append(facts, row);
    return box;
  }

  async function decideRecovery(item, decision) {
    const path = `/security/recoveries/${item.id}/decision`;
    let result = await api('POST', path, { decision });
    if (result.status === 403 && result.data.code === 'STEP_UP_REQUIRED') {
      if (!(await stepUp())) return;
      result = await api('POST', path, { decision });
    }
    if (result.status === 401) return sessionEnded();
    if (result.status === 200) {
      status(result.data.outcome === 'APPROVED'
        ? `Reset approved · ${item.customer} is signed out and can choose a new PIN after their password.`
        : `Reset rejected · ${item.customer} keeps their current PIN.`, true);
    } else if (result.data.code === 'ALREADY_DECIDED' || result.status === 404) {
      status('This reset was already decided.');
    } else {
      status(explain(result, 'The decision was not recorded. Nothing changed.'));
    }
    await load();
  }

  function stepUp() {
    return new Promise(resolve => {
      const dialog = $('stepUp');
      const form = $('stepUpForm');
      const input = $('stepUpCode');
      input.value = '';
      const finish = value => { form.onsubmit = null; $('stepUpCancel').onclick = null; dialog.close(); resolve(value); };
      form.onsubmit = async event => {
        event.preventDefault();
        const result = await api('POST', '/step-up', { code: input.value.trim() });
        input.value = '';
        if (result.status === 200) return finish(true);
        if (result.status === 401 && result.data.code === 'UNAUTHENTICATED') { finish(false); return sessionEnded(); }
        $('stepUpTitle').textContent = 'That code did not work · try the next one';
      };
      $('stepUpCancel').onclick = () => finish(false);
      $('stepUpTitle').textContent = 'Confirm it is you';
      dialog.showModal();
      input.focus();
    });
  }

  async function audit(generation) {
    const allowed = state.permissions.includes('AUDIT_READ');
    $('auditPanel').hidden = !allowed;
    if (!allowed) return;
    const result = await api('GET', '/audit');
    if (generation !== state.generation || result.status !== 200) return;
    $('audit').replaceChildren(...result.data.items.map(item => {
      const row = el('li');
      const text = el('span', `${item.staff} · ${item.operation.toLowerCase().replace('_', ' ')} ${item.target.toLowerCase().replaceAll('_', ' ')}`);
      text.append(el('small', when(item.at) + (item.reason ? ' · ' + item.reason.toLowerCase().replaceAll('_', ' ') : '')
        + (item.subject ? ' · ' + item.subject : '')));
      row.append(text, el('b', item.outcome.toLowerCase()));
      return row;
    }));
  }

  for (const button of document.querySelectorAll('[data-range]')) {
    button.addEventListener('click', guarded(button, async () => {
      state.range = button.dataset.range;
      for (const b of document.querySelectorAll('[data-range]')) b.setAttribute('aria-pressed', String(b === button));
      await load();
    }));
  }
  $('refresh').addEventListener('click', guarded($('refresh'), load));
  $('activityGroup').addEventListener('change', () => activity(state.generation));

  // ---- start ---------------------------------------------------------------------------------------

  // Also handles a setup link opened in a tab that already shows this page: only the fragment
  // changes then, so the page is not reloaded.
  function route() {
    const hash = location.hash;
    if (!hash.startsWith('#enroll=')) return false;
    // Keep the one-time token out of the address bar and history.
    history.replaceState(null, '', location.pathname);
    status('');
    startEnrollment(hash.slice('#enroll='.length));
    return true;
  }
  window.addEventListener('hashchange', route);
  if (!route()) load();
})();
