// Phase B Chrome check: finish setup, send between two registered accounts, receipt, activity and limits.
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
const statusIncludes = (page, part) =>
  page.waitForFunction(p => document.getElementById('status').textContent.includes(p), part);

async function send(page, reference, naira) {
  // No settling wait on purpose: the page must accept Review while it is still refreshing.
  await page.fill('#recipient', reference);
  await page.fill('#amount', naira);
  await page.click('#reviewSubmit');
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  let ngozi;
  try {
    ngozi = await signup(browser, 'ngozi_' + tag, 'Ngozi Check', {width: 1440, height: 900});
    const tunde = await signup(browser, 'tunde_' + tag, 'Tunde Check', {width: 360, height: 800});
    const tundeRef = await text(tunde, 'reference');

    // Unverified: setup card shows, limits are zero, a transfer is refused with a clear reason.
    assert.ok(await ngozi.isVisible('#setup'));
    assert.equal(await text(ngozi, 'setupTitle'), 'Finish setup to start sending');
    assert.equal(await text(ngozi, 'tierBadge'), 'Unverified');
    assert.ok((await text(ngozi, 'remaining')).includes('0.00'));
    await send(ngozi, tundeRef, '1,000');
    await ngozi.waitForSelector('#reviewDialog[open]');
    assert.equal(await text(ngozi, 'reviewName'), 'Tunde Check');
    await ngozi.click('#confirmSend');
    await statusIncludes(ngozi, 'Finish setup');
    await ngozi.screenshot({path: 'build/transfer-unverified-1440.png', fullPage: true});

    // Rejected sample, then approved sample.
    await ngozi.check('input[value="DEMO-ID-02"]');
    await ngozi.click('#setupSubmit');
    await statusIncludes(ngozi, 'not approved');
    await ngozi.check('input[value="DEMO-ID-01"]');
    await ngozi.click('#setupSubmit');
    await statusIncludes(ngozi, 'Tier 1');
    await ngozi.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 1 · Basic');
    assert.equal(await text(ngozi, 'tierBadge'), 'Tier 1 · Basic');
    assert.ok((await text(ngozi, 'remaining')).includes('50,000.00'));

    // Over the per-payment limit is explained before any money moves.
    await send(ngozi, tundeRef, '25000.01');
    await ngozi.waitForSelector('#reviewDialog[open]');
    await ngozi.click('#confirmSend');
    await statusIncludes(ngozi, 'per-payment limit');

    // A real ₦20,000 transfer with review, confirm and receipt.
    await send(ngozi, tundeRef, '20000');
    await ngozi.waitForSelector('#reviewDialog[open]');
    assert.ok((await text(ngozi, 'reviewAmount')).includes('20,000.00'));
    await ngozi.screenshot({path: 'build/transfer-review-1440.png'});
    await ngozi.click('#confirmSend');
    await ngozi.waitForSelector('#receiptDialog[open]');
    assert.equal(await text(ngozi, 'receiptTitle'), 'Transfer successful');
    assert.match(await text(ngozi, 'receiptReference'), /^ZKT-[0-9A-F]{32}$/);
    await ngozi.screenshot({path: 'build/transfer-receipt-1440.png'});
    await ngozi.click('#receiptDone');
    await ngozi.waitForFunction(() => document.getElementById('balance').textContent.includes('80,000.00'));
    assert.ok((await text(ngozi, 'usedToday')).includes('20,000.00'));
    assert.ok((await text(ngozi, 'remaining')).includes('30,000.00'));
    await ngozi.waitForFunction(() => document.getElementById('entries').textContent.includes('To Tunde Check'));
    for (const width of [1440, 768, 360]) {
      await ngozi.setViewportSize({width, height: 900});
      assert.ok(await ngozi.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width);
      await ngozi.screenshot({path: `build/transfer-wallet-${width}.png`, fullPage: true});
    }

    // Recipient sees the credit and a receipt with the sender's name, on a phone layout.
    await tunde.reload();
    await tunde.waitForFunction(() => document.getElementById('balance').textContent.includes('120,000.00'));
    // Activity loads just after the balance, so wait for the row rather than reading immediately.
    await tunde.waitForFunction(() => document.getElementById('entries').textContent.includes('From Ngozi Check'));
    await tunde.click('#entries button');
    await tunde.waitForSelector('#receiptDialog[open]');
    assert.equal(await text(tunde, 'receiptTitle'), 'Money received');
    await tunde.screenshot({path: 'build/transfer-recipient-360.png', fullPage: true});

    assert.equal(ngozi.errors + tunde.errors, 0, 'page errors or off-origin requests');
    console.log('PASS | setup, unverified and per-payment refusals, transfer, receipt, limits, recipient view at 1440/768/360');
  } catch (error) {
    // Keep evidence of where it stopped. The status line never contains secrets.
    if (ngozi) {
      await ngozi.screenshot({path: 'build/transfer-failure.png', fullPage: true}).catch(() => {});
      const status = await ngozi.textContent('#status').catch(() => '');
      console.error('Status at failure: ' + status);
    }
    throw error;
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error('FAIL |', error.message); process.exit(1); });
