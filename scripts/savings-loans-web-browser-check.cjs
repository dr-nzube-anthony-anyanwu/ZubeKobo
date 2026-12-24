// M5 slice 5 Chrome check: savings and loans in the new pages (/savings, /loans). Creates
// one fictional account. Covers the loan tier gate, a goal at 20% with a date, a withdrawal, close refused
// while not empty, saving not using the daily allowance, a deposit whose reply is lost after Java saved it
// (pressing again moves money once), closing an empty goal, a ₦30,000 three-month quote, acceptance, a
// repayment whose reply is lost (pressing again repays once), overpayment refused, repayment to zero,
// the dashboard cards and 360/768/1440 px. Never logs cookies, tokens or passwords.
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

const api = (page, p) => page.evaluate(async q => (await fetch('/api/v1/customer/' + q, {cache: 'no-store'})).json(), p);
async function status(page, part) {
  try {
    await page.waitForFunction(p => [...document.querySelectorAll('[role=status]')].some(s => s.textContent.includes(p)), part);
  } catch {
    const seen = await page.evaluate(() => [...document.querySelectorAll('[role=status]')].map(s => s.textContent.trim()).filter(Boolean));
    throw new Error(`waited for "${part}", saw ${JSON.stringify(seen)}`);
  }
}
async function noOverflow(page, label) {
  const [scroll, inner, culprit] = await page.evaluate(() => {
    const wide = [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    return [document.documentElement.scrollWidth, innerWidth, wide ? `${wide.tagName.toLowerCase()} "${(wide.textContent || '').trim().slice(0, 40)}"` : ''];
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
const goal = name => `[data-testid=goal][data-goal="${name}"]`;

// Drops the first reply on a route after Java has handled the request, then lets later ones through.
async function dropFirstReply(page, pattern) {
  const keys = [];
  let dropped = false;
  await page.route(pattern, async route => {
    keys.push(route.request().headers()['idempotency-key']);
    if (!dropped) { dropped = true; await route.fetch(); await route.abort('connectionreset'); return; }
    await route.continue();
  });
  return keys;
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  try {
    const context = await browser.newContext({viewport: {width: 1440, height: 900}});
    context.setDefaultTimeout(20000);
    const page = await context.newPage();
    const problems = [];
    page.on('pageerror', e => problems.push('page error: ' + e.message));
    page.on('console', m => { if (/Content.Security.Policy|Refused to/i.test(m.text())) problems.push('CSP: ' + m.text().slice(0, 160)); });
    context.on('request', r => { const u = new URL(r.url()); if (['http:', 'https:'].includes(u.protocol) && u.origin !== origin) problems.push('other origin: ' + u.origin); });
    const password = 'yam lantern harbour ' + crypto.randomBytes(4).toString('hex');
    await page.goto(app + '/signup');
    await page.fill('input[name=displayName]', 'Ada Saver');
    await page.fill('input[name=username]', 'saver_' + tag);
    await page.fill('input[name=password]', password);
    await page.fill('input[name=confirm]', password);
    await page.check('#accept');
    await page.click('button[type=submit]');
    await page.waitForURL(app + '/dashboard');
    await setUpPin(page, password, app);

    // ---- the loan tier gate, then Tier 1 and Tier 2 with samples
    await page.goto(app + '/verify');
    await page.click('[data-testid=path-sample]');
    await page.click('[data-testid=verify-submit]');
    await page.waitForFunction(() => document.querySelector('[data-testid=tier]')?.textContent === 'Tier 1 · Basic');
    await page.click('aside a[href="/loans"]');
    await page.waitForSelector('[data-testid=loan-tier]');
    assert.ok(await page.isDisabled('[data-testid=quote-form] button[type=submit]'));
    await page.click('[data-testid=loan-tier] a[href="/verify"]');
    await page.click('[data-testid=path-sample]');
    await page.waitForSelector('input[value="DEMO-SELFIE-01"]');
    await page.click('[data-testid=verify-submit]');
    await page.waitForFunction(() => document.querySelector('[data-testid=tier]')?.textContent === 'Tier 2 · Plus');
    console.log('tiers: loans gated at Tier 1, Tier 2 by sample selfie');

    // ---- savings: create, add, withdraw, close refused
    const allowance = (await api(page, 'limits')).remainingKobo;
    await page.click('aside a[href="/savings"]');
    await page.waitForSelector('[data-testid=no-goals]');
    await page.fill('[data-testid=goal-form] input[name=name]', 'New laptop');
    await page.fill('[data-testid=goal-form] input[name=target]', '100,000');
    await page.fill('[data-testid=goal-form] input[name=date]', '2027-06-30');
    await page.click('[data-testid=goal-form] button[type=submit]');
    await status(page, 'New laptop created');
    await page.waitForSelector(goal('New laptop'));
    assert.ok((await page.textContent(goal('New laptop'))).includes('By 30 Jun 2027'));
    await page.fill(`${goal('New laptop')} input`, '20,000');
    await page.click(`${goal('New laptop')} button:has-text("Add")`);
    await approve(page);
    await status(page, 'Added ₦20,000.00 to New laptop');
    await page.waitForFunction(g => document.querySelector(g + ' [data-testid=goal-percent]')?.textContent === '20%', goal('New laptop'));
    assert.ok((await page.textContent(`${goal('New laptop')} [data-testid=goal-amounts]`)).includes('₦80,000.00 to go'));
    assert.equal((await api(page, 'me')).wallet.availableKobo, 8_000_000);
    assert.equal((await api(page, 'limits')).remainingKobo, allowance, 'saving does not use the daily allowance');
    await threeWidths(page, 'savings');
    await page.fill(`${goal('New laptop')} input`, '5,000');
    await page.click(`${goal('New laptop')} button:has-text("Withdraw")`);
    await approve(page);
    await status(page, 'Withdrew ₦5,000.00 from New laptop');
    await page.waitForFunction(g => document.querySelector(g + ' [data-testid=goal-percent]')?.textContent === '15%', goal('New laptop'));
    await page.click(`${goal('New laptop')} button:has-text("Close goal")`);
    await status(page, 'Withdraw everything from the goal before closing it');
    console.log('savings: goal with a date, 20%, ₦80,000.00 to go, allowance unchanged, withdrawal, close refused');

    // ---- a deposit whose reply is lost after Java saved it: pressing again moves money once
    const depositKeys = await dropFirstReply(page, '**/api/v1/customer/savings/*/deposits');
    await page.fill(`${goal('New laptop')} input`, '1,000');
    await page.click(`${goal('New laptop')} button:has-text("Add")`);
    await approve(page);
    await status(page, 'We didn’t hear back');
    await page.click(`${goal('New laptop')} button:has-text("Add")`);
    await approve(page);
    await status(page, 'Added ₦1,000.00 to New laptop');
    await page.unroute('**/api/v1/customer/savings/*/deposits');
    assert.equal(depositKeys.length, 2); assert.equal(depositKeys[0], depositKeys[1], 'same Idempotency-Key');
    const laptop = (await api(page, 'savings')).goals.find(g => g.name === 'New laptop');
    assert.equal(laptop.balanceKobo, 1_600_000, '₦15,000 + ₦1,000 once');
    assert.equal((await api(page, 'me')).wallet.availableKobo, 8_400_000);
    console.log('lost reply: the second press reused the key, ₦1,000.00 saved once');

    // ---- empty the goal, then close it
    await page.fill(`${goal('New laptop')} input`, '16,000');
    await page.click(`${goal('New laptop')} button:has-text("Withdraw")`);
    await approve(page);
    await status(page, 'Withdrew ₦16,000.00');
    await page.click(`${goal('New laptop')} button:has-text("Close goal")`);
    await status(page, 'New laptop closed');
    await page.waitForSelector('[data-testid=no-goals]');
    assert.equal((await api(page, 'me')).wallet.availableKobo, 10_000_000);
    console.log('savings: emptied and closed, wallet back to ₦100,000.00');

    // ---- loans: quote, not now, quote again, accept
    await page.click('aside a[href="/loans"]');
    await page.waitForSelector('[data-testid=quote-form]');
    await page.fill('[data-testid=quote-form] input[name=amount]', '30,000');
    await page.selectOption('#loan-months', '3');
    await page.click('[data-testid=quote-form] button[type=submit]');
    await page.waitForSelector('[data-testid=loan-quote]');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'quote-title');
    const quote = await page.textContent('[data-testid=loan-quote]');
    assert.ok(quote.includes('₦30,000.00') && quote.includes('₦0.00'), 'principal and zero fee');
    assert.equal(await page.$$eval('[data-testid=quote-schedule] li', l => l.filter(x => x.textContent.includes('₦10,000.00')).length), 3, 'three ₦10,000 installments');
    await threeWidths(page, 'loans-quote');
    await page.click('button:has-text("Not now")');
    assert.equal((await api(page, 'loans')).active, null, 'nothing borrowed before accepting');
    await page.fill('[data-testid=quote-form] input[name=amount]', '30,000');
    await page.click('[data-testid=quote-form] button[type=submit]');
    await approve(page);
    await status(page, '₦30,000.00 is now in your wallet');
    await page.waitForSelector('[data-testid=loan-active]');
    assert.equal((await api(page, 'me')).wallet.availableKobo, 13_000_000);
    assert.ok((await page.textContent('[data-testid=loan-next]')).includes('₦10,000.00'));
    await threeWidths(page, 'loans-active');
    console.log('loans: ₦30,000 over 3 months, schedule of three ₦10,000.00, accepted once, ₦130,000.00 in the wallet');

    // ---- a repayment whose reply is lost: pressing again repays once
    const repayKeys = await dropFirstReply(page, '**/api/v1/customer/loans/*/repayments');
    await page.click('button:has-text("Next installment")');
    assert.equal(await page.inputValue('#repay-amount'), '10000.00');
    await page.click('[data-testid=repay-form] button[type=submit]');
    await approve(page);
    await status(page, 'We didn’t hear back');
    await page.click('[data-testid=repay-form] button[type=submit]');
    await approve(page);
    await status(page, 'Repaid ₦10,000.00');
    await page.unroute('**/api/v1/customer/loans/*/repayments');
    assert.equal(repayKeys[0], repayKeys[1], 'same Idempotency-Key');
    assert.equal((await api(page, 'loans')).active.outstandingKobo, 2_000_000, 'repaid once');
    await page.waitForFunction(() => document.querySelector('[data-testid=loan-schedule]')?.textContent.includes('Paid'));
    console.log('lost reply: the second press reused the key, ₦10,000.00 repaid once');

    // ---- overpayment refused, then everything
    await page.fill('#repay-amount', '25,000');
    await page.click('[data-testid=repay-form] button[type=submit]');
    await approve(page);
    await status(page, 'That is more than you owe');
    await page.click('button:has-text("Everything")');
    assert.equal(await page.inputValue('#repay-amount'), '20000.00');
    await page.click('[data-testid=repay-form] button[type=submit]');
    await approve(page);
    await status(page, 'Loan fully repaid');
    await page.waitForSelector('[data-testid=quote-form]');
    assert.ok((await page.textContent('[data-testid=loans-past]')).includes('1 past loan'));
    assert.equal((await api(page, 'me')).wallet.availableKobo, 10_000_000);
    console.log('loans: overpayment refused, repaid to zero, quote form back, one past loan');

    // ---- dashboard cards link to the new pages
    await page.goto(app + '/dashboard');
    await page.waitForSelector('[data-testid=greeting]');
    assert.ok(await page.isVisible('main a[href="/savings"]'));
    assert.ok(await page.isVisible('main a[href="/loans"]'));
    console.log('dashboard: savings and loan cards open the new pages');

    assert.deepEqual(problems, [], 'no CSP violations, page errors or other origins');
    console.log('M5 savings and loans check passed. Screenshots: build/screens/m5');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exit(1); });
