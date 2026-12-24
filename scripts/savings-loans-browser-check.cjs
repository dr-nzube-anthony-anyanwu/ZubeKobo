// Phase E Chrome check: savings goals and a simulated loan through the real pages only.
// Creates one fictional account per run. Never logs cookies, tokens, passwords or response bodies.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const origin = 'http://127.0.0.1:8080';

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  let page;
  try {
    const context = await browser.newContext({viewport: {width: 1440, height: 900}});
    context.setDefaultTimeout(20000);
    page = await context.newPage();
    let errors = 0;
    page.on('pageerror', () => errors++);
    context.on('request', r => { if (new URL(r.url()).origin !== origin) errors++; });
    const text = id => page.textContent('#' + id);
    const status = part => page.waitForFunction(p => document.getElementById('status').textContent.includes(p), part);
    const balance = amount => page.waitForFunction(a => document.getElementById('balance').textContent.includes(a), amount);

    const password = 'river lantern copper ' + crypto.randomBytes(4).toString('hex');
    await page.goto(origin + '/classic');
    await page.click('#goSignup');
    await page.fill('#displayName', 'Bisi Check');
    await page.fill('#newUsername', 'bisi_' + tag);
    await page.fill('#newPassword', password);
    await page.fill('#confirmPassword', password);
    await page.check('#accept');
    await page.click('#signupSubmit');
    await page.waitForSelector('#dashboard', {state: 'visible'});

    // Unverified customers cannot borrow, and the page says why.
    await page.fill('#loanAmount', '30000');
    await page.click('#quoteSubmit');
    await status('Tier 2');

    // Reach Tier 2 through the verification card.
    await page.check('input[value="DEMO-ID-01"]');
    await page.click('#setupSubmit');
    await page.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 1 · Basic');
    await page.waitForSelector('input[value="DEMO-SELFIE-01"]');
    await page.check('input[value="DEMO-SELFIE-01"]');
    await page.click('#setupSubmit');
    await page.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 2 · Plus');

    // Savings: ₦20,000 toward ₦100,000 is 20%, available ₦80,000. Withdraw ₦5,000.
    await page.fill('#goalName', 'School fees');
    await page.fill('#goalTarget', '100000');
    await page.click('#goalCreate');
    await status('Goal created');
    await page.waitForSelector('.goal input');
    await page.fill('.goal input', '20000');
    await page.click('.goal button:has-text("Add")');
    await status('Added');
    await balance('80,000.00');
    await page.waitForFunction(() => document.querySelector('.goal small').textContent.includes('20%'));
    await page.fill('.goal input', '5000');
    await page.click('.goal button:has-text("Withdraw")');
    await status('Withdrew');
    await balance('85,000.00');
    await page.click('.goal button:has-text("Close goal")');
    await status('Withdraw everything');
    assert.ok((await text('usedToday')).includes('0.00'), 'saving does not use the daily allowance');
    await page.screenshot({path: 'build/savings-1440.png', fullPage: true});

    // Loan: ₦30,000 over three months shows three ₦10,000 installments before acceptance.
    await page.fill('#loanAmount', '30000');
    await page.selectOption('#loanMonths', '3');
    await page.click('#quoteSubmit');
    await page.waitForSelector('#quoteDialog[open]');
    const plan = await page.$$eval('#quoteSchedule li', items => items.map(i => i.textContent));
    assert.equal(plan.length, 3);
    for (const line of plan) assert.ok(line.includes('10,000.00'), line);
    await page.screenshot({path: 'build/loan-quote-1440.png'});
    await page.click('#quoteAccept');
    await status('now in your wallet');
    await balance('115,000.00');
    await page.waitForSelector('#loanActive', {state: 'visible'});
    assert.ok((await text('loanOutstanding')).includes('30,000.00'));

    // Overpayment is refused. Then repay ₦10,000 and the remaining ₦20,000.
    await page.fill('#repayAmount', '30000.01');
    await page.click('#repaySubmit');
    await status('more than you owe');
    await page.fill('#repayAmount', '10000');
    await page.click('#repaySubmit');
    await status('Repaid');
    await page.waitForFunction(() => document.getElementById('loanOutstanding').textContent.startsWith('₦20,000.00'));
    assert.ok((await page.textContent('#loanSchedule')).includes('Paid'));
    await page.screenshot({path: 'build/loan-active-1440.png', fullPage: true});
    await page.fill('#repayAmount', '20000');
    await page.click('#repaySubmit');
    await status('fully repaid');
    await page.waitForSelector('#quoteForm', {state: 'visible'});
    await balance('85,000.00');

    for (const width of [768, 360]) {
      await page.setViewportSize({width, height: 900});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width);
      await page.screenshot({path: `build/savings-loans-${width}.png`, fullPage: true});
    }
    assert.equal(errors, 0, 'page errors or off-origin requests');
    console.log('PASS | tier gate, savings 20% then withdraw, close refused, loan plan, accept, overpayment refused, repay to zero');
  } catch (error) {
    if (page) {
      await page.screenshot({path: 'build/savings-loans-failure.png', fullPage: true}).catch(() => {});
      console.error('Status at failure: ' + await page.textContent('#status').catch(() => ''));
    }
    throw error;
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error('FAIL |', error.message); process.exit(1); });
