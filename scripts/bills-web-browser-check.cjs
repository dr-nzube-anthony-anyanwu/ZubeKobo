// M5 slice 4 Chrome check: bills in the new pages (/bills) with the real Go simulator. Needs the
// core with bills enabled and the simulator running on 8090. Creates two fictional accounts. Covers the
// unverified state, review and edit, a paid bill with its simulated token, printing only the receipt,
// a provider failure that releases the hold, a per-payment decline, a pending bill that holds money and
// settles by itself, a reply lost after Java paid (retry with the same key pays once), history,
// reopening a bill from history and from Home, someone else's bill, and 360/768/1440 px.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setUpPin, approve } = require('./zk-pin.cjs');

const origin = 'http://127.0.0.1:8080';
const app = origin;
const shots = path.join(__dirname, '..', 'build', 'screens', 'm5');
fs.mkdirSync(shots, {recursive: true});

async function signup(browser, width, username, display) {
  const context = await browser.newContext({viewport: {width, height: 900}});
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', e => page.problems.push('page error: ' + e.message));
  page.on('console', m => { if (/Content.Security.Policy|Refused to/i.test(m.text())) page.problems.push('CSP: ' + m.text().slice(0, 160)); });
  context.on('request', r => {
    const url = new URL(r.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) page.problems.push('other origin: ' + url.origin);
  });
  const password = 'cassava lantern bridge ' + crypto.randomBytes(4).toString('hex');
  await page.goto(app + '/signup');
  await page.fill('input[name=displayName]', display);
  await page.fill('input[name=username]', username);
  await page.fill('input[name=password]', password);
  await page.fill('input[name=confirm]', password);
  await page.check('#accept');
  await page.click('button[type=submit]');
  await page.waitForURL(app + '/dashboard');
  await page.waitForSelector('[data-testid=account-number]');
  await setUpPin(page, password, app);
  await page.goto(app + '/dashboard');
  await page.waitForSelector('[data-testid=account-number]');
  return page;
}

const api = (page, p) => page.evaluate(async q => (await fetch('/api/v1/customer/' + q, {cache: 'no-store'})).json(), p);
async function status(page, part) {
  try {
    await page.waitForFunction(p => [...document.querySelectorAll('[role=status]')].some(s => s.textContent.includes(p)), part);
  } catch {
    const seen = await page.evaluate(() => [...document.querySelectorAll('[role=status]')].map(s => s.textContent.trim()).filter(Boolean));
    throw new Error(`waited for "${part}", saw ${JSON.stringify(seen)}`);
  }
}
const outcome = (page, state, timeout = 20000) => page.waitForSelector(`[data-testid=bill-outcome][data-state=${state}]`, {timeout});

async function noOverflow(page, label) {
  const [scroll, inner, culprit] = await page.evaluate(() => {
    const wide = [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    return [document.documentElement.scrollWidth, innerWidth,
      wide ? `${wide.tagName.toLowerCase()}.${String(wide.className).slice(0, 80)} "${(wide.textContent || '').trim().slice(0, 40)}"` : ''];
  });
  assert.ok(scroll <= inner, `${label}: page is ${scroll}px wide in a ${inner}px window; widest: ${culprit}`);
}

async function threeWidths(page, name) {
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({width, height: 900});
    await page.waitForTimeout(150);
    await noOverflow(page, `${name} ${width}`);
    await page.screenshot({path: path.join(shots, `${name}-${width}.png`), fullPage: true});
  }
  await page.setViewportSize({width: 1440, height: 900});
}

async function review(page, meter, naira) {
  if (!(await page.$('[data-testid=bill-form]'))) await page.click('button:has-text("Pay another bill"), button:has-text("Change amount")');
  await page.waitForSelector('[data-testid=bill-form]');
  await page.selectOption('#bill-meter', meter);
  await page.fill('#bill-amount', naira);
  await page.click('[data-testid=bill-form] button[type=submit]');
  await page.waitForSelector('[data-testid=bill-review]');
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  try {
    const ada = await signup(browser, 1440, 'billa_' + tag, 'Ada Bills');
    // ---- unverified: explained, cannot review
    await ada.click('aside a[href="/bills"]');
    await ada.waitForURL(app + '/bills');
    await ada.waitForSelector('[data-testid=unverified]');
    assert.ok(await ada.isDisabled('[data-testid=bill-form] button[type=submit]'));
    await ada.click('[data-testid=unverified] a[href="/verify"]');
    await ada.click('[data-testid=path-sample]');
    await ada.click('[data-testid=verify-submit]');
    await ada.waitForFunction(() => document.querySelector('[data-testid=tier]')?.textContent === 'Tier 1 · Basic');
    await ada.goto(app + '/bills');
    await ada.waitForSelector('#bill-meter option', {state: 'attached'});
    const meters = (await api(ada, 'billers')).meters.map(m => m.meterNumber);
    assert.ok(['ZKM-1000-0001', 'ZKM-1000-0002', 'ZKM-1000-0003'].every(m => meters.includes(m)), 'simulator meters listed');
    await threeWidths(ada, 'bills-form');
    console.log('setup: unverified screen, then Tier 1 and the meter list');

    // ---- review, edit, confirm: paid with a simulated token
    await review(ada, 'ZKM-1000-0001', '5,000');
    const meter1 = (await api(ada, 'billers')).meters.find(m => m.meterNumber === 'ZKM-1000-0001');
    assert.equal(await ada.textContent('[data-testid=bill-review-holder]'), meter1.holder);
    assert.ok((await ada.textContent('[data-testid=bill-review]')).includes(meter1.address));
    assert.equal(await ada.evaluate(() => document.activeElement.id), 'bill-review-title');
    await threeWidths(ada, 'bills-review');
    await ada.click('button:has-text("Edit details")');
    assert.equal(await ada.inputValue('#bill-amount'), '5,000', 'edit keeps the amount');
    await ada.click('[data-testid=bill-form] button[type=submit]');
    await approve(ada);
    await outcome(ada, 'POSTED');
    assert.equal(await ada.evaluate(() => document.activeElement.id), 'bill-title');
    assert.match(await ada.textContent('[data-testid=bill-token]'), /^SIM-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-NOT-VALID$/);
    assert.ok((await ada.textContent('[data-testid=bill-outcome]')).includes('It won’t work on a real meter'));
    assert.equal((await api(ada, 'me')).wallet.availableKobo, 9_500_000);
    await threeWidths(ada, 'bills-paid');
    await ada.emulateMedia({media: 'print'});
    const printed = await ada.evaluate(() => ({
      card: getComputedStyle(document.querySelector('[data-testid=bill-outcome]')).visibility,
      heading: getComputedStyle(document.querySelector('main h1')).visibility,
      label: document.querySelector('[data-testid=bill-outcome]').textContent.includes('No real money moved'),
    }));
    assert.deepEqual(printed, {card: 'visible', heading: 'hidden', label: true});
    await ada.emulateMedia({media: 'screen'});
    console.log('paid: holder and address reviewed, edit keeps the amount, simulated token, ₦95,000.00 left, prints alone');

    // ---- the provider fails: the hold is released and nothing leaves the wallet
    await review(ada, 'ZKM-1000-0003', '1,000');
    await approve(ada);
    await outcome(ada, 'FAILED');
    assert.ok((await ada.textContent('[data-testid=bill-explain]')).includes('hold was released'));
    assert.equal((await api(ada, 'me')).wallet.availableKobo, 9_500_000);
    console.log('failed: hold released, balance unchanged');

    // ---- over the per-payment limit is declined before any provider call
    await review(ada, 'ZKM-1000-0001', '25,000.01');
    await approve(ada);
    await outcome(ada, 'DECLINED');
    assert.ok((await ada.textContent('[data-testid=bill-explain]')).includes('per-payment limit of ₦25,000.00'));
    await ada.click('button:has-text("Change amount")');
    assert.equal(await ada.inputValue('#bill-amount'), '25,000.01');
    console.log('declined: per-payment limit explained, amount kept for editing');

    // ---- delayed: money on hold, then paid by itself
    await review(ada, 'ZKM-1000-0002', '2,000');
    await approve(ada);
    await outcome(ada, 'PENDING');
    let me = await api(ada, 'me');
    assert.deepEqual([me.wallet.postedKobo, me.wallet.availableKobo], [9_500_000, 9_300_000], 'available excludes the hold');
    await ada.waitForFunction(() => document.querySelector('[data-testid=bill-holds]')?.textContent.includes('₦2,000.00'));
    await threeWidths(ada, 'bills-pending');
    await outcome(ada, 'POSTED', 40000);
    me = await api(ada, 'me');
    assert.deepEqual([me.wallet.postedKobo, me.wallet.availableKobo], [9_300_000, 9_300_000], 'settled once');
    await ada.waitForFunction(() => !document.querySelector('[data-testid=bill-holds]'));
    console.log('pending: ₦2,000.00 on hold, then paid by itself, settled once');

    // ---- the reply is lost after Java paid: retry uses the same key and pays once
    const keys = [];
    let dropped = false;
    await ada.route('**/api/v1/customer/bill-intents/*/confirm', async route => {
      keys.push(route.request().headers()['idempotency-key']);
      if (!dropped) { dropped = true; await route.fetch(); await route.abort('connectionreset'); return; }
      await route.continue();
    });
    await review(ada, 'ZKM-1000-0001', '700');
    await approve(ada);
    await ada.waitForSelector('[data-testid=approve-pin]:has-text("Retry safely with PIN")');
    assert.equal(await ada.textContent('#bill-review-title'), 'Checking your payment. Please don’t pay again.');
    assert.equal(await ada.locator('[data-testid=approve] button:has-text("Edit details")').count(), 0, 'only a safe retry after a lost reply');
    await approve(ada);
    await outcome(ada, 'POSTED');
    await ada.unroute('**/api/v1/customer/bill-intents/*/confirm');
    assert.equal(keys.length, 2); assert.equal(keys[0], keys[1], 'same Idempotency-Key');
    const bills = (await api(ada, 'bills')).items;
    assert.equal(bills.filter(b => b.amountKobo === 70_000).length, 1, 'exactly one ₦700 bill');
    assert.equal((await api(ada, 'me')).wallet.postedKobo, 9_230_000);
    console.log('lost reply: retry with the same key, one ₦700 bill, ₦92,300.00 left');

    // ---- history and reopening
    await ada.waitForFunction(() => document.querySelectorAll('[data-testid=bill-history] li').length === 5);
    const history = await ada.textContent('[data-testid=bill-history]');
    for (const word of ['Paid', 'Failed', 'Declined']) assert.ok(history.includes(word), 'history shows ' + word);
    await ada.click('[data-testid=bill-history] a:has-text("Failed")');
    await outcome(ada, 'FAILED');
    const failedId = bills.find(b => b.state === 'FAILED').id;
    await ada.goto(app + '/dashboard');
    await ada.waitForSelector('[data-testid=activity]');
    await ada.click('[data-testid=activity] a[href*="/bills?id="] >> nth=0');
    await ada.waitForURL(/\/bills\?id=/);
    await ada.waitForSelector('[data-testid=bill-outcome]');
    console.log('history: five bills with their states, reopened from history and from Home');

    const bisi = await signup(browser, 390, 'billb_' + tag, 'Bisi Bills');
    await bisi.goto(app + '/bills?id=' + failedId);
    await status(bisi, 'We couldn’t find that bill');
    assert.equal(await bisi.$('[data-testid=bill-outcome]'), null);
    console.log('privacy: another customer cannot open the bill');

    for (const p of [ada, bisi]) assert.deepEqual(p.problems, [], 'no CSP violations, page errors or other origins');
    console.log('M5 bills check passed. Screenshots: build/screens/m5');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exit(1); });
