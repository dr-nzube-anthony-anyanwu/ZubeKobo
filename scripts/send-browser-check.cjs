// M5 slice 2 Chrome check: send money in the new pages (/send and /receipt), served
// by Java. Creates two fictional accounts through the new sign-up page and finishes Tier 1 for one
// of them through the new Verify page. Covers validation, review, edit, confirm, receipt, a decline,
// a reply lost after Java posted (retry with the same key pays once), an expired review, saved
// recipients, recent transfers, receipts for both sides and for nobody else, print, keyboard focus
// and 360/768/1440 px. Never logs cookies, tokens, passwords or response bodies.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PIN, setUpPin, approve } = require('./zk-pin.cjs');

const origin = 'http://127.0.0.1:8080';
const app = origin;
const shots = path.join(__dirname, '..', 'build', 'screens', 'm5');
fs.mkdirSync(shots, {recursive: true});
const naira = kobo => new Intl.NumberFormat('en-NG', {style: 'currency', currency: 'NGN'}).format(kobo / 100);

async function newPage(browser, width) {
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
  return page;
}

async function signup(browser, width, username, display) {
  const page = await newPage(browser, width);
  const password = 'savannah kettle drum ' + crypto.randomBytes(4).toString('hex');
  await page.goto(app + '/signup');
  await page.fill('input[name=displayName]', display);
  await page.fill('input[name=username]', username);
  await page.fill('input[name=password]', password);
  await page.fill('input[name=confirm]', password);
  await page.check('#accept');
  await page.click('button[type=submit]');
  await page.waitForURL(app + '/dashboard');
  await setUpPin(page, password, app);
  await page.goto(app + '/dashboard');
  await page.waitForSelector('[data-testid=account-number]');
  return page;
}

const api = (page, p) => page.evaluate(async q => (await fetch('/api/v1/customer/' + q, {cache: 'no-store'})).json(), p);
const status = (page, part) => page.waitForFunction(p => [...document.querySelectorAll('[role=status]')].some(s => s.textContent.includes(p)), part);

async function noOverflow(page, label) {
  const [scroll, inner, widest] = await page.evaluate(() => {
    // Name the deepest element that ends past the window, so a failure points at its cause.
    const over = [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 0.5);
    const leaf = over.filter(e => !over.some(o => o !== e && e.contains(o)))[0];
    const name = leaf ? leaf.tagName.toLowerCase() + (leaf.dataset.testid ? `[${leaf.dataset.testid}]` : '')
      + ` "${(leaf.textContent || '').trim().slice(0, 40)}"` : 'none';
    return [document.documentElement.scrollWidth, window.innerWidth, name];
  });
  assert.ok(scroll <= inner, `${label}: page is ${scroll}px wide in a ${inner}px window (widest: ${widest})`);
}

async function threeWidths(page, name) {
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({width, height: 900});
    await page.waitForTimeout(120);
    await noOverflow(page, `${name} ${width}`);
    await page.screenshot({path: path.join(shots, `${name}-${width}.png`), fullPage: true});
  }
  await page.setViewportSize({width: 1440, height: 900});
}

async function review(page, reference, amount) {
  await page.fill('#send-reference', reference);
  await page.fill('#send-amount', amount);
  await page.click('[data-testid=send-form] button[type=submit]');
  await page.waitForSelector('[data-testid=review]');
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  const pages = [];
  try {
    const bisi = await signup(browser, 390, 'bisi_' + tag, 'Bisi Okafor');
    const ada = await signup(browser, 1440, 'ada_' + tag, 'Ada Bello');
    pages.push(bisi, ada);
    // Account numbers as shown (grouped) and as Java stores them (ten digits).
    const bisiShown = (await bisi.textContent('[data-testid=account-number]')).trim();
    const bisiNumber = bisiShown.replaceAll(' ', '');
    const adaNumber = (await ada.textContent('[data-testid=account-number]')).trim().replaceAll(' ', '');
    const bisiRef = (await api(bisi, 'me')).wallet.reference;

    // ---- unverified: the screen explains and sends to setup instead of letting a decline happen
    await ada.click('aside a[href="/send"]');
    await ada.waitForURL(app + '/send');
    await ada.waitForSelector('[data-testid=unverified]');
    assert.ok(await ada.isDisabled('[data-testid=send-form] button[type=submit]'), 'review disabled until setup');
    await ada.screenshot({path: path.join(shots, 'send-unverified-1440.png'), fullPage: true});
    await ada.click('[data-testid=unverified] a[href="/verify"]');
    await ada.waitForURL(app + '/verify');
    await ada.click('[data-testid=path-sample]');
    await ada.check('input[value="DEMO-ID-01"]');
    await ada.click('[data-testid=verify-submit]');
    await ada.waitForFunction(() => document.querySelector('[data-testid=tier]')?.textContent === 'Tier 1 · Basic');
    await ada.goto(app + '/send');
    await ada.waitForFunction(() => document.querySelector('[data-testid=allowance]')?.textContent.includes('left to send today'));
    const limits = await api(ada, 'limits');
    assert.ok((await ada.textContent('[data-testid=allowance]')).includes(naira(limits.remainingKobo)), 'allowance equals the API');
    console.log(`setup: unverified screen, then Tier 1 with ${naira(limits.remainingKobo)} left today`);

    // ---- validation, before and by Java
    for (const bad of ['ZK-123', '080-462-5193', '12345', '+804625193', '８０４６２５１９３１']) {
      await ada.fill('#send-reference', bad);
      await ada.fill('#send-amount', '100');
      await ada.click('[data-testid=send-form] button[type=submit]');
      await status(ada, '10-digit ZubeKobo account number');
    }
    assert.equal(await ada.evaluate(() => document.activeElement.getAttribute('role')), 'status', 'message takes focus');
    await ada.fill('#send-reference', bisiShown);
    await ada.fill('#send-amount', '12.345');
    await ada.click('[data-testid=send-form] button[type=submit]');
    await status(ada, 'up to two decimal places');
    await ada.fill('#send-reference', adaNumber);
    await ada.fill('#send-amount', '100');
    await ada.click('[data-testid=send-form] button[type=submit]');
    await status(ada, 'your own account number');
    await ada.fill('#send-reference', bisiNumber.startsWith('0') ? '9' + bisiNumber.slice(1) : '0' + bisiNumber.slice(1));
    await ada.click('[data-testid=send-form] button[type=submit]');
    await status(ada, 'We couldn’t confirm this ZubeKobo account');
    console.log('validation: five malformed numbers, three decimals, own number, unknown number');

    // ---- review, edit, review again, confirm
    await ada.fill('#send-amount', '5,000');
    assert.ok((await ada.textContent('#send-amount-hint')).includes('₦5,000.00'), 'amount preview');
    await review(ada, '  ' + bisiShown + ' ', '5,000');
    assert.equal(await ada.evaluate(() => document.activeElement.id), 'review-title', 'focus moves to the review');
    assert.equal(await ada.textContent('#review-title'), 'Send ₦5,000.00 to Bisi Okafor?');
    assert.equal(await ada.textContent('[data-testid=review-name]'), 'Bisi Okafor');
    assert.equal(await ada.textContent('[data-testid=review-account]'), '•••• ' + bisiNumber.slice(6), 'review shows a masked number');
    assert.ok(!(await ada.textContent('[data-testid=review]')).includes(bisiNumber), 'full number not repeated');
    assert.ok((await ada.textContent('[data-testid=review]')).includes('no real money moves'), 'simulation note before confirming');
    await threeWidths(ada, 'send-review');
    await ada.click('button:has-text("Edit details")');
    await ada.waitForSelector('[data-testid=send-form]');
    assert.equal(await ada.inputValue('#send-amount'), '5,000', 'edit keeps the details');
    assert.equal(await ada.inputValue('#send-reference'), '  ' + bisiShown + ' ');
    assert.equal((await api(ada, 'me')).wallet.availableKobo, 10_000_000, 'review and edit moved nothing');
    await ada.click('[data-testid=send-form] button[type=submit]');
    await ada.waitForSelector('[data-testid=review]');
    await approve(ada);
    await ada.waitForSelector('[data-testid=receipt]');
    assert.equal(await ada.evaluate(() => document.activeElement.id), 'receipt-title', 'focus moves to the receipt');
    assert.equal(await ada.textContent('[data-testid=receipt-title]'), 'Transfer successful');
    assert.equal(await ada.textContent('[data-testid=receipt-amount]'), '₦5,000.00');
    assert.equal(await ada.textContent('[data-testid=receipt-party]'), 'Bisi Okafor');
    const firstRef = await ada.textContent('[data-testid=receipt-reference]');
    assert.match(firstRef, /^ZKT-[0-9A-F]{32}$/);
    await ada.waitForFunction(() => document.querySelector('main').textContent.includes('₦95,000.00'));
    assert.equal((await api(ada, 'me')).wallet.availableKobo, 9_500_000);
    await threeWidths(ada, 'send-receipt');
    console.log('transfer: review, edit keeps details, confirm, receipt ' + firstRef.slice(0, 8) + '…, balance ₦95,000.00');

    // Print shows only the receipt.
    await ada.emulateMedia({media: 'print'});
    const printed = await ada.evaluate(() => ({
      receipt: getComputedStyle(document.querySelector('[data-testid=receipt]')).visibility,
      heading: getComputedStyle(document.querySelector('main h1')).visibility,
      nav: document.querySelector('aside nav') ? getComputedStyle(document.querySelector('aside')).display : 'none',
      buttons: getComputedStyle(document.querySelector('[data-testid=receipt] .no-print')).display,
      label: document.querySelector('[data-testid=receipt]').textContent.includes('No real money moved'),
    }));
    assert.deepEqual(printed, {receipt: 'visible', heading: 'hidden', nav: 'none', buttons: 'none', label: true});
    await ada.emulateMedia({media: 'screen'});
    console.log('print: only the receipt, with its simulation line');

    // ---- a decline moves nothing and says why
    await ada.click('button:has-text("Send another")');
    await review(ada, bisiNumber, '30,000');
    await approve(ada);
    await ada.waitForSelector('[data-testid=receipt-declined]');
    assert.equal(await ada.textContent('[data-testid=receipt-title]'), 'Transfer declined');
    assert.ok((await ada.textContent('[data-testid=receipt]')).includes('per-payment limit of ' + naira(limits.perPaymentKobo)), 'decline gives the limit');
    assert.equal((await api(ada, 'me')).wallet.availableKobo, 9_500_000, 'decline moved nothing');
    await ada.screenshot({path: path.join(shots, 'send-declined-1440.png'), fullPage: true});
    await ada.click('button:has-text("Change amount")');
    await ada.waitForSelector('[data-testid=send-form]');
    assert.equal(await ada.inputValue('#send-amount'), '30,000');
    console.log('decline: per-payment limit explained, balance unchanged, amount kept for editing');

    // ---- the reply is lost after Java posted: retry uses the same key and pays once
    const keys = [];
    let dropped = false;
    await ada.route('**/api/v1/customer/transfer-intents/*/confirm', async route => {
      keys.push(route.request().headers()['idempotency-key']);
      if (!dropped) { dropped = true; await route.fetch(); await route.abort('connectionreset'); return; }
      await route.continue();
    });
    await review(ada, bisiNumber, '1,000');
    await approve(ada);
    await ada.waitForSelector('[data-testid=approve-pin]:has-text("Retry safely with PIN")');
    assert.equal(await ada.textContent('#review-title'), 'Checking your payment. Please don’t send again.');
    // Going back would drop the retry key, so the second action is to check recent transfers instead.
    assert.equal(await ada.locator('[data-testid=approve] button:has-text("Edit details")').count(), 0);
    assert.equal(await ada.locator('[data-testid=approve] button:has-text("Check recent transfers")').count(), 1);
    assert.equal(await ada.evaluate(() => document.activeElement.id), 'review-title');
    await ada.screenshot({path: path.join(shots, 'send-uncertain-1440.png'), fullPage: true});
    assert.equal((await api(ada, 'me')).wallet.availableKobo, 9_400_000, 'Java posted the first attempt');
    await approve(ada);
    await ada.waitForSelector('[data-testid=receipt]');
    assert.equal(await ada.textContent('[data-testid=receipt-title]'), 'Transfer successful');
    await ada.unroute('**/api/v1/customer/transfer-intents/*/confirm');
    assert.equal(keys.length, 2); assert.equal(keys[0], keys[1], 'retry reuses the same Idempotency-Key');
    const after = await api(ada, 'payments?limit=50');
    assert.equal(after.items.filter(p => p.state === 'POSTED' && p.amountKobo === 100_000).length, 1, 'exactly one ₦1,000 payment');
    assert.equal((await api(ada, 'me')).wallet.availableKobo, 9_400_000, 'retry did not pay twice');
    console.log('lost reply: uncertain screen, retry with the same key, one payment, balance ₦94,000.00');

    // ---- an expired review goes back to the form with the details kept (Java's reply stubbed)
    await ada.click('button:has-text("Send another")');
    await ada.route('**/api/v1/customer/transfer-intents/*/confirm', route => route.fulfill({status: 422,
      contentType: 'application/json', body: JSON.stringify({code: 'INTENT_EXPIRED', retryable: false, traceId: crypto.randomUUID()})}));
    await review(ada, bisiNumber, '2,000');
    await approve(ada);
    await status(ada, 'review expired');
    assert.equal(await ada.inputValue('#send-amount'), '2,000');
    await ada.unroute('**/api/v1/customer/transfer-intents/*/confirm');
    console.log('expired: back to the form with the details kept');

    // ---- saved recipients fill the reference; review is still required
    // Saving a recipient needs its own approval since phase I, so the PIN travels with this request.
    const saved = await ada.evaluate(async ([ref, pin]) => {
      const me = await (await fetch('/api/v1/customer/me')).json();
      return (await fetch('/api/v1/customer/beneficiaries', {method: 'POST', headers: {'Content-Type': 'application/json',
        'X-CSRF-Token': me.csrfToken, 'Idempotency-Key': crypto.randomUUID()}, body: JSON.stringify({reference: ref, nickname: 'Bisi from school', pin})})).status;
    }, [bisiRef, PIN]);
    assert.equal(saved, 201, 'saved by reference with the PIN');
    await ada.goto(app + '/send');
    await ada.waitForSelector('#saved');
    await ada.fill('#send-reference', '');
    // Saved the old way (by wallet reference), shown and used by account number.
    await ada.selectOption('#saved', bisiNumber);
    assert.equal(await ada.inputValue('#send-reference'), bisiNumber);
    assert.ok((await ada.textContent('#saved')).includes('Bisi from school · Bisi Okafor · ' + bisiShown));
    await review(ada, bisiNumber, '100');
    assert.ok((await ada.textContent('[data-testid=review]')).includes('Bisi from school'), 'nickname beside the resolved name');
    assert.equal(await ada.textContent('[data-testid=review-name]'), 'Bisi Okafor');
    await ada.click('button:has-text("Edit details")');
    await threeWidths(ada, 'send-form');
    console.log('saved recipient: an entry saved by reference is chosen by number; review shows nickname and resolved name');

    // ---- recent transfers and receipts for the sender, the recipient and nobody else
    await ada.waitForSelector('[data-testid=recent]');
    const recent = await ada.textContent('[data-testid=recent]');
    assert.ok(recent.includes('To Bisi Okafor') && recent.includes('Declined'), 'recent transfers include the decline');
    await ada.click(`[data-testid=recent] a:has-text("₦5,000.00")`);
    await ada.waitForURL(/\/receipt\?id=/);
    await ada.waitForSelector('[data-testid=receipt]');
    assert.equal(await ada.textContent('[data-testid=receipt-reference]'), firstRef, 'reopened receipt matches');
    const declined = after.items.find(p => p.state === 'DECLINED');

    await bisi.goto(app + '/dashboard');
    await bisi.waitForSelector('[data-testid=activity]');
    const activity = await bisi.textContent('[data-testid=activity]');
    assert.ok(activity.includes('From Ada Bello') && activity.includes('+₦5,000.00') && activity.includes('+₦1,000.00'), 'recipient sees both credits');
    assert.equal((await api(bisi, 'me')).wallet.availableKobo, 10_600_000);
    await bisi.click('[data-testid=activity] a:has-text("From Ada Bello") >> nth=-1');
    await bisi.waitForSelector('[data-testid=receipt]');
    assert.equal(await bisi.textContent('[data-testid=receipt-title]'), 'Money received');
    assert.equal(await bisi.textContent('[data-testid=receipt-reference]'), firstRef, 'statement row opens the same payment');
    await bisi.goto(app + '/receipt?id=' + declined.id);
    await bisi.waitForSelector('[data-testid=receipt-missing]');
    await bisi.goto(app + '/receipt?id=not-a-receipt');
    await bisi.waitForSelector('[data-testid=receipt-missing]');
    await threeWidths(bisi, 'receipt-missing');
    console.log('receipts: sender reopens, recipient sees Money received from the statement, others get not found');

    for (const p of pages) assert.deepEqual(p.problems, [], 'no CSP violations, page errors or other origins');
    console.log('M5 send check passed. Screenshots: build/screens/m5');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exit(1); });
