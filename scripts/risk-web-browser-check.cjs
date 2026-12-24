// M4 Chrome check: Shield holds an unusual transfer, explains it and lets the customer cancel; Insights shows
// the month. Creates three fictional accounts. A hold is triggered the honest way, with no database
// shortcut: three ₦2,000 payments build a usual amount, then the same customer signs in from another
// browser (a new device) and sends ₦25,000, more than ten times the usual, to someone new.
// Works with or without the intelligence service: explanations then come from templates, labelled as such.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PIN, setUpPin, approve } = require('./zk-pin.cjs');

const app = 'http://127.0.0.1:8080';
const shots = path.join(__dirname, '..', 'build', 'screens', 'm5');
fs.mkdirSync(shots, {recursive: true});
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

function watch(page, context) {
  page.problems = [];
  page.on('pageerror', e => page.problems.push('page error: ' + e.message));
  page.on('console', m => { if (/Content.Security.Policy|Refused to/i.test(m.text())) page.problems.push('CSP: ' + m.text().slice(0, 160)); });
  context.on('request', r => { const u = new URL(r.url()); if (['http:', 'https:'].includes(u.protocol) && u.origin !== app) page.problems.push('other origin: ' + u.origin); });
}

async function signup(browser, width, username, display) {
  const context = await browser.newContext({viewport: {width, height: 900}});
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  watch(page, context);
  const password = 'mango ferry lantern ' + crypto.randomBytes(4).toString('hex');
  await page.goto(app + '/signup');
  await page.fill('input[name=displayName]', display);
  await page.fill('input[name=username]', username);
  await page.fill('input[name=password]', password);
  await page.fill('input[name=confirm]', password);
  await page.check('#accept');
  await page.click('button[type=submit]');
  await page.waitForURL(app + '/dashboard');
  await page.waitForSelector('[data-testid=account-number]');
  return {page, password, username};
}

const api = (page, p) => page.evaluate(async q => (await fetch('/api/v1/customer/' + q, {cache: 'no-store'})).json(), p);
async function noOverflow(page, label) {
  const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(scroll <= inner, `${label}: page is ${scroll}px wide in a ${inner}px window`);
}
async function send(page, number, naira) {
  await page.goto(app + '/send');
  await page.fill('#send-reference', number);
  await page.fill('#send-amount', naira);
  await page.click('[data-testid=send-form] button[type=submit]');
  await page.waitForSelector('[data-testid=review]');
  await approve(page);
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  try {
    const ada = await signup(browser, 1440, 'rka_' + tag, 'Ada Shield');
    const bisi = await signup(browser, 390, 'rkb_' + tag, 'Bisi Usual');
    const chidi = await signup(browser, 390, 'rkc_' + tag, 'Chidi New');
    const bisiNo = (await api(bisi.page, 'me')).wallet.accountNumber;
    const chidiNo = (await api(chidi.page, 'me')).wallet.accountNumber;
    await setUpPin(ada.page, ada.password, app);
    await ada.page.goto(app + '/verify');
    await ada.page.click('[data-testid=path-sample]');
    await ada.page.click('[data-testid=verify-submit]');
    await ada.page.waitForFunction(() => document.querySelector('[data-testid=tier]')?.textContent === 'Tier 1 · Basic');

    // ---- a usual amount: three ₦2,000 payments to the same person
    for (let i = 0; i < 3; i++) {
      await send(ada.page, bisiNo, '2,000');
      await ada.page.waitForSelector('[data-testid=receipt]');
    }
    console.log('history: three ₦2,000 payments to Bisi, each sent at once');

    // ---- the same customer on a phone (a new device) sends ₦25,000 to someone new: held
    const phoneContext = await browser.newContext({viewport: {width: 390, height: 844}, userAgent: PHONE, isMobile: true, hasTouch: true});
    phoneContext.setDefaultTimeout(20000);
    const phone = await phoneContext.newPage();
    watch(phone, phoneContext);
    await phone.goto(app + '/login');
    await phone.fill('input[name=username]', ada.username);
    await phone.fill('input[name=password]', ada.password);
    await phone.click('button[type=submit]');
    await phone.waitForURL(app + '/dashboard');
    const before = (await api(phone, 'me')).wallet;
    await send(phone, chidiNo, '25,000');
    await phone.waitForSelector('[data-testid=held-step]');
    assert.equal(await phone.textContent('#held-heading'), 'Your transfer is waiting for a quick check');
    await phone.waitForSelector('[data-testid=held-transfer][data-state=HELD]');
    const explanation = await phone.textContent('[data-testid=held-explanation]');
    const source = await phone.textContent('[data-testid=held-source]');
    assert.ok(explanation.includes('₦25,000.00'), 'the explanation names the amount: ' + explanation);
    assert.ok(/Written by (AI from these facts only|ZubeKobo from these facts)/.test(source), source);
    assert.ok((await phone.textContent('[data-testid=held-transfer]')).includes('Nothing has left your account'));
    assert.ok((await phone.textContent('[data-testid=held-transfer]')).includes('much larger than usual, to a new recipient, from a new device'));
    const after = (await api(phone, 'me')).wallet;
    assert.equal(after.postedKobo, before.postedKobo, 'nothing posted');
    assert.equal(after.availableKobo, before.availableKobo - 2_500_000, 'the money is set aside');
    assert.equal((await api(chidi.page, 'me')).wallet.postedKobo, 10_000_000, 'the recipient has received nothing');
    await noOverflow(phone, 'held 390');
    await phone.screenshot({path: path.join(shots, 'held-390.png'), fullPage: true});
    console.log(`held: ₦25,000 waits for a check; money set aside, recipient unchanged; explanation (${source.includes('AI') ? 'AI, checked' : 'template'})`);

    // ---- the customer cancels from the held card; then a second hold waits on the Security page
    await phone.click('[data-testid=held-cancel]');
    await phone.waitForFunction(() => document.querySelector('[data-testid=held-status]')?.textContent.includes('Cancelled'));
    assert.equal((await api(phone, 'me')).wallet.availableKobo, before.availableKobo, 'money available again');
    await send(phone, chidiNo, '21,000');
    await phone.waitForSelector('[data-testid=held-step]');
    await ada.page.goto(app + '/security');
    await ada.page.waitForSelector('[data-testid=held-card]');
    const cards = await ada.page.$$eval('[data-testid=held-transfer]', a => a.map(x => x.getAttribute('data-state')));
    assert.deepEqual(cards.slice(0, 2), ['HELD', 'CANCELLED']);
    const inbox = JSON.stringify((await api(ada.page, 'inbox')).items);
    assert.ok(inbox.includes('HELD_FOR_REVIEW') && inbox.includes('REVIEW_CANCELLED'));
    for (const width of [1440, 768, 360]) {
      await ada.page.setViewportSize({width, height: 900});
      await ada.page.waitForTimeout(150);
      await noOverflow(ada.page, `security held ${width}`);
    }
    await ada.page.setViewportSize({width: 1440, height: 900});
    await ada.page.screenshot({path: path.join(shots, 'security-held-1440.png'), fullPage: true});
    console.log('cancel: the money is available again; Security lists the open and the cancelled hold; inbox alerts');

    // ---- Insights: the month from Ada's own statement
    await ada.page.goto(app + '/insights');
    await ada.page.waitForSelector('[data-testid=insights]');
    assert.ok((await ada.page.textContent('[data-testid=money-in]')).includes('₦100,000.00'));
    assert.ok((await ada.page.textContent('[data-testid=money-out]')).includes('₦6,000.00'), 'held money is not counted as gone');
    const bars = await ada.page.$$eval('[data-testid=out-bars] li', l => l.map(x => x.getAttribute('data-key')));
    assert.deepEqual(bars, ['transfers']);
    const summary = await ada.page.textContent('[data-testid=summary]');
    assert.ok(summary.length > 10, summary);
    assert.ok(/Written by (AI from the totals|ZubeKobo from the totals)/.test(await ada.page.textContent('[data-testid=summary-source]')));
    await ada.page.focus('[data-testid=day-chart] rect[tabindex="0"] >> nth=0');
    assert.ok((await ada.page.textContent('[data-testid=day-readout]')).includes('out on'));
    await ada.page.click('summary:has-text("Show as a table")');
    assert.ok((await ada.page.textContent('[data-testid=day-table]')).includes('₦6,000.00'));
    assert.equal(await ada.page.isDisabled('[data-testid=month-next]'), true, 'no future months');
    const thisMonth = await ada.page.textContent('[data-testid=month-label]');
    await ada.page.click('[data-testid=month-prev]');
    await ada.page.waitForFunction(m => document.querySelector('[data-testid=month-label]')?.textContent !== m, thisMonth);
    assert.ok((await ada.page.textContent('[data-testid=money-out]')).includes('₦0.00'), 'last month: nothing went out');
    await ada.page.click('[data-testid=month-next]');
    await ada.page.waitForFunction(m => document.querySelector('[data-testid=month-label]')?.textContent === m, thisMonth);
    for (const width of [1440, 768, 360]) {
      await ada.page.setViewportSize({width, height: 900});
      await ada.page.waitForTimeout(150);
      await noOverflow(ada.page, `insights ${width}`);
      await ada.page.screenshot({path: path.join(shots, `insights-${width}.png`), fullPage: true});
    }
    console.log(`insights: ₦100,000.00 in, ₦6,000.00 out, transfers bar, day chart with keyboard readout and table; summary (${summary.slice(0, 60)}…)`);

    for (const p of [ada.page, bisi.page, chidi.page, phone]) assert.deepEqual(p.problems, [], 'no CSP violations, page errors or other origins');
    console.log('M4 Shield and insights check passed. Screenshots: build/screens/m5');
  } finally {
    await browser.close();
  }
}

run().catch(e => { console.error(e); process.exit(1); });
