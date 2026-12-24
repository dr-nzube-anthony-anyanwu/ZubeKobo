// Phase I Chrome check: the previous pages at /classic are read-only for money. Signing up, Verify and reading
// still work there; every money button (transfer, saved recipient, savings deposit, bill) is refused by Java,
// explained, and changes no balance. Replaces the classic transfer, statement, savings-loans and bill checks,
// whose money flows now live only in the main pages (send, statement-inbox-web, savings-loans-web, bills-web).
// Creates two fictional accounts per run. Never logs cookies, tokens, passwords or response bodies.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const origin = 'http://127.0.0.1:8080';

async function signup(browser, username, display, viewport) {
  const context = await browser.newContext({viewport});
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  page.errors = 0;
  page.on('pageerror', () => page.errors++);
  context.on('request', r => { if (new URL(r.url()).origin !== origin) page.errors++; });
  const password = 'river lantern copper ' + crypto.randomBytes(4).toString('hex');
  await page.goto(origin + '/classic');
  await page.click('#goSignup');
  await page.fill('#displayName', display);
  await page.fill('#newUsername', username);
  await page.fill('#newPassword', password);
  await page.fill('#confirmPassword', password);
  await page.check('#accept');
  await page.click('#signupSubmit');
  await page.waitForSelector('#dashboard', {state: 'visible'});
  await page.waitForFunction(() => document.getElementById('tierBadge').textContent !== '—');
  return page;
}

const text = (page, id) => page.textContent('#' + id);
const READ_ONLY = 'This older page is read-only';
async function refused(page, what) {
  await page.waitForFunction(p => document.getElementById('status').textContent.includes(p), READ_ONLY);
  assert.ok((await text(page, 'status')).includes('use the main ZubeKobo pages'), what);
  await page.evaluate(() => { document.getElementById('status').textContent = ''; });
}
const balanceIs = (page, naira) =>
  page.waitForFunction(n => document.getElementById('balance').textContent.includes(n), naira);

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  let ada;
  try {
    ada = await signup(browser, 'ro_ada_' + tag, 'Readonly Ada', {width: 1440, height: 900});
    const bisi = await signup(browser, 'ro_bisi_' + tag, 'Readonly Bisi', {width: 360, height: 800});
    const bisiRef = await text(bisi, 'reference');
    const notice = await ada.textContent('p.notice');
    assert.ok(notice.includes(READ_ONLY), 'read-only notice shown');
    assert.equal(await ada.getAttribute('p.notice a', 'href'), '/');

    // Verify still works on the previous pages.
    await ada.check('input[value="DEMO-ID-01"]');
    await ada.click('#setupSubmit');
    await ada.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 1 · Basic');

    // Transfer: review works, confirmation is refused and explained, no receipt.
    await ada.fill('#recipient', bisiRef);
    await ada.fill('#amount', '1000');
    await ada.click('#reviewSubmit');
    await ada.waitForSelector('#reviewDialog[open]');
    assert.equal(await text(ada, 'reviewName'), 'Readonly Bisi');
    await ada.click('#confirmSend');
    await refused(ada, 'transfer');
    assert.equal(await ada.isVisible('#receiptDialog[open]'), false);
    assert.equal(await ada.isVisible('#retryConfirm'), false, 'a refusal is not an uncertain reply');
    await balanceIs(ada, '100,000.00');
    console.log('transfer: reviewed, confirmation refused as read-only, balance ₦100,000.00');

    // Saved recipient: needs its own approval, so it is refused too.
    await ada.click('#recipientsBox summary');
    await ada.fill('#saveReference', bisiRef);
    await ada.fill('#saveNickname', 'Bisi');
    await ada.click('#saveRecipient');
    await refused(ada, 'saved recipient');
    assert.equal(await ada.locator('#recipientList li').count(), 0);
    console.log('saved recipient: refused as read-only, none saved');

    // Savings: creating a goal moves no money and still works; adding money is refused.
    await ada.fill('#goalName', 'School fees');
    await ada.fill('#goalTarget', '10000');
    await ada.click('#goalCreate');
    const add = ada.locator('#goals button', {hasText: 'Add'}).first();
    await add.waitFor();
    await ada.fill('#goals input', '500');
    await add.click();
    await refused(ada, 'savings deposit');
    await balanceIs(ada, '100,000.00');
    console.log('savings: goal created, deposit refused as read-only');

    // Bills, when the bill service is on: review works, payment is refused before any provider call.
    if (await ada.isVisible('#billsPanel')) {
      await ada.selectOption('#meter', {index: 0});
      await ada.fill('#billAmount', '500');
      await ada.click('#billReview');
      await ada.waitForSelector('#billDialog[open]');
      await ada.click('#billConfirm');
      await refused(ada, 'bill');
      assert.ok((await text(ada, 'holds')).includes('0.00'), 'no hold');
      console.log('bill: reviewed, payment refused as read-only, no hold');
    } else {
      console.log('bill: skipped (bills are off on this core)');
    }

    await balanceIs(ada, '100,000.00');
    await bisi.reload();
    await balanceIs(bisi, '100,000.00');
    for (const [page, width] of [[ada, 1440], [ada, 768], [bisi, 360]]) {
      await page.setViewportSize({width, height: 900});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width);
      await page.screenshot({path: `build/classic-readonly-${width}.png`, fullPage: true});
    }
    assert.equal(ada.errors + bisi.errors, 0, 'page errors or off-origin requests');
    console.log('PASS | /classic is read-only for money: both balances ₦100,000.00 at 1440/768/360');
  } catch (error) {
    if (ada) {
      await ada.screenshot({path: 'build/classic-readonly-failure.png', fullPage: true}).catch(() => {});
      console.error('Status at failure: ' + await ada.textContent('#status').catch(() => ''));
    }
    throw error;
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error('FAIL |', error.message); process.exit(1); });
