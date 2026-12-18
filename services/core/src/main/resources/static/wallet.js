'use strict';
const el = id => document.getElementById(id);
const money = kobo => '₦' + (kobo / 100).toLocaleString('en-NG', {
  minimumFractionDigits: 2, maximumFractionDigits: 2
});
const date = timestamp => new Date(timestamp).toLocaleString('en-NG', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos'
}) + ' WAT';
const statusText = message => { el('status').textContent = message; };
const tabs = new BroadcastChannel('zk-wallet');
let wallet, ada, emeka, cursor, lastId, pending, retry, expiry, reviewed;
let busy = false;
let generation = 0;

function controls() {
  for (const item of document.querySelectorAll('form input, form button')) {
    item.disabled = busy || !wallet || !!retry || !!pending;
  }
  for (const item of document.querySelectorAll('#entries button, #more, #reset, #inspect')) {
    item.disabled = busy || !wallet || !!retry || !!pending || (item.id === 'inspect' && !lastId);
  }
  el('retry').hidden = busy || !retry;
}

function clearWallet() {
  generation++;
  clearTimeout(expiry);
  wallet = ada = emeka = cursor = lastId = pending = retry = reviewed = null;
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  for (const id of ['entries','journal','reference','when','paid','parties','preview','count','empty']) {
    el(id).replaceChildren();
  }
  for (const id of ['ada','emeka','total','walletRef']) el(id).textContent = '—';
  el('more').hidden = true;
  el('amount').value = '20000';
}

function ended() {
  clearWallet();
  statusText('This wallet has expired or changed in another tab. Open the current demo to continue.');
  retry = start;
  el('retry').textContent = 'Open wallet';
  controls();
}
tabs.onmessage = ended;

async function request(path, options = {}) {
  const version = generation;
  const response = await fetch('/api/v1/' + path, {
    ...options, cache: 'no-store', mode: 'same-origin', signal: AbortSignal.timeout(12000)
  });
  const data = await response.json();
  if (version !== generation) throw new Error('stale');
  if (!response.ok && !(response.status === 422 && data.state === 'DECLINED')) {
    throw Object.assign(new Error('Request failed'), {status: response.status});
  }
  return data;
}

async function run(action) {
  if (busy || !action) return;
  const version = generation;
  busy = true;
  retry = null;
  controls();
  try {
    await action();
  } catch (error) {
    if (version !== generation) return;
    if ([401, 403, 404].includes(error.status)) return ended();
    if ([400, 409, 413, 422].includes(error.status)) {
      pending = null;
      sessionStorage.removeItem('zk.pending');
      statusText('Transfer could not be accepted. Check activity and review the amount before continuing.');
      return;
    }
    retry = pending ? submit : start;
    el('retry').textContent = pending ? 'Retry safely' : 'Refresh wallet';
    statusText(pending ? 'Transfer outcome unknown. Retry the same payment to check it safely.'
      : 'Unable to load the latest wallet information. Refresh to check your activity.');
  } finally {
    busy = false;
    controls();
  }
}

function balances(accounts) {
  ada = accounts.find(account => account.owner === 'Ada');
  emeka = accounts.find(account => account.owner === 'Emeka');
  el('ada').textContent = money(ada.availableKobo);
  el('emeka').textContent = money(emeka.postedKobo);
  el('total').textContent = money(ada.postedKobo + emeka.postedKobo);
}

function textNode(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

async function historyPage(append = false) {
  const suffix = append ? '?cursor=' + encodeURIComponent(cursor) : '';
  const page = await request('accounts/' + ada.id + '/history' + suffix);
  if (!append) el('entries').replaceChildren();
  for (const item of page.items) {
    const row = document.createElement('button');
    row.className = 'row';
    const label = document.createElement('span');
    label.append(textNode('strong', item.counterparty), textNode('small', date(item.createdAt) + ' · Receipt'));
    row.append(textNode('i','↗'), label, textNode('strong', '−' + money(-item.deltaKobo)));
    row.onclick = () => run(() => receipt(item.id));
    el('entries').append(row);
  }
  cursor = page.nextCursor;
  el('more').hidden = !cursor;
  const count = el('entries').childElementCount;
  el('count').textContent = count ? count + ' shown' : '';
  el('empty').textContent = 'Your completed transfers will appear here.';
  el('empty').hidden = !!count;
}

async function showWallet(details) {
  wallet = details;
  balances(details.accounts);
  el('walletRef').textContent = '•••• ' + ada.id.slice(-4).toUpperCase();
  expiry = setTimeout(ended, Math.max(0, Date.parse(details.expiresAt) - Date.now()));
  await historyPage();
  let saved;
  try {
    saved = JSON.parse(sessionStorage.getItem('zk.pending') || 'null');
  } catch {
    retry = start;
    el('retry').textContent = 'Refresh wallet';
    statusText('Unable to check previous payments. Allow tab storage and refresh before sending.');
    return;
  }
  if (saved?.command?.sourceId === ada.id && saved.command.targetId === emeka.id) {
    pending = saved;
    el('amount').value = (pending.command.amountKobo / 100).toFixed(2);
    retry = submit;
    el('retry').textContent = 'Retry safely';
    statusText('A confirmed transfer needs checking. Retry with the original payment reference.');
  } else {
    if (saved) sessionStorage.removeItem('zk.pending');
    statusText('');
  }
}

async function start() {
  statusText('Opening your wallet…');
  let details;
  try {
    details = await request('sessions/current');
  } catch (error) {
    if (error.status !== 401) throw error;
    details = await request('sessions', {method:'POST'});
    tabs.postMessage('changed');
  }
  clearTimeout(expiry);
  lastId = null;
  el('journal').replaceChildren();
  await showWallet(details);
}

async function receipt(id) {
  const payment = await request('transfers/' + id);
  const r = payment.receipt;
  if (payment.state !== 'POSTED' || !r?.simulated || r.reference !== id ||
      payment.sourceId !== ada.id || payment.targetId !== emeka.id) throw new Error('Unavailable');
  lastId = id;
  el('journal').replaceChildren();
  el('paid').textContent = money(r.amountKobo);
  el('parties').textContent = r.sender + ' → ' + r.recipient + ' · Fee ' + money(r.feeKobo);
  el('when').textContent = date(r.createdAt);
  el('reference').textContent = r.reference;
  el('receipt').showModal();
}

async function submit() {
  statusText('Checking your transfer…');
  const decision = await request('transfers', {
    method: 'POST',
    headers: {'Content-Type':'application/json', 'X-CSRF-Token':wallet.csrfToken, 'Idempotency-Key':pending.key},
    body: JSON.stringify(pending.command)
  });
  if (decision.state === 'DECLINED') {
    statusText('Insufficient funds. No money moved. Try a smaller amount.');
  } else if (decision.state === 'POSTED') {
    const accounts = await request('accounts');
    if (!accounts.some(account => account.id === ada.id)) return ended();
    balances(accounts);
    await historyPage();
    await receipt(decision.id);
    statusText('Transfer complete. Find your receipt in Activity.');
  } else throw new Error('Unresolved');
  pending = null;
  sessionStorage.removeItem('zk.pending');
}

document.querySelector('form').onsubmit = event => {
  event.preventDefault();
  if (!wallet || busy || pending) return;
  const match = /^(0|[1-9]\d{0,6})(?:\.(\d{1,2}))?$/.exec(el('amount').value.trim());
  const amount = match && Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
  if (!amount || amount > 100000000) {
    statusText('Enter ₦0.01 to ₦1,000,000.00 with up to two decimal places.');
    el('amount').focus();
    return;
  }
  reviewed = {sourceId:ada.id, targetId:emeka.id, amountKobo:amount, currency:'NGN', kind:'INTERNAL'};
  el('preview').textContent = money(amount);
  el('review').showModal();
};
[5000,10000,20000].forEach((value, index) => {
  el('q' + (index + 1)).onclick = () => { el('amount').value = value; statusText(''); };
});
el('confirm').onclick = () => {
  if (!reviewed || busy || pending || !el('review').open) return;
  el('review').close();
  pending = {key:crypto.randomUUID(), command:reviewed};
  reviewed = null;
  try {
    sessionStorage.setItem('zk.pending', JSON.stringify(pending));
  } catch {
    pending = null;
    statusText('Nothing was sent. Allow tab storage to protect your transfer against duplicate payments.');
    el('status').focus();
    return;
  }
  run(submit);
};
el('retry').onclick = () => run(retry);
el('edit').onclick = () => { el('review').close(); el('amount').select(); };
el('cancel').onclick = () => el('review').close();
el('done').onclick = () => el('receipt').close();
el('print').onclick = () => window.print();
el('more').onclick = () => run(() => historyPage(true));
el('reset').onclick = () => el('restart').showModal();
el('no').onclick = () => el('restart').close();
el('yes').onclick = () => {
  el('restart').close();
  run(async () => {
    statusText('Resetting your demo…');
    const fresh = await request('sessions/reset', {method:'POST',headers:{'X-CSRF-Token':wallet.csrfToken}});
    tabs.postMessage('changed');
    clearTimeout(expiry);
    lastId = null;
    el('journal').replaceChildren();
    el('amount').value = '20000';
    await showWallet(fresh);
  });
};
el('tech').onclick = () => {
  el('behind').hidden = false;
  el('closeTech').focus();
};
el('closeTech').onclick = () => { el('behind').hidden = true; el('tech').focus(); };
el('inspect').onclick = () => run(async () => {
  const ledger = await request('transfers/' + lastId + '/ledger');
  el('journal').replaceChildren(textNode('p', ledger.id));
  for (const line of ledger.lines) {
    const name = line.accountId === ada.id ? ada.owner : emeka.owner;
    el('journal').append(textNode('p', name + (line.deltaKobo < 0 ? ' −' : ' +') + money(Math.abs(line.deltaKobo))));
  }
});
window.addEventListener('pageshow', event => { if (event.persisted) ended(); });
run(start);
