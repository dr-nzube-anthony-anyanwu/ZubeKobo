// Phase D end-to-end check: Chrome, the Java core, PostgreSQL and the real Go simulator over pinned TLS.
// This script starts the simulator itself so it can crash and restart it while a bill is pending.
// Needs: the core running with bills enabled, ZK_PAY_BIN, ZK_PAY_SECRETS and ZK_PAY_STATE pointing at a
// built simulator and its directories, and no other simulator on port 8090. Fictional data only.
const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const origin = 'http://127.0.0.1:8080';

function startPay() {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.ZK_PAY_BIN, ['-secrets', process.env.ZK_PAY_SECRETS, '-state', process.env.ZK_PAY_STATE],
      {stdio: ['ignore', 'pipe', 'pipe']});
    let errors = '';
    child.stderr.on('data', chunk => { errors += String(chunk); });
    const timer = setTimeout(() => reject(new Error('simulator did not start: ' + errors.trim())), 15000);
    child.stdout.on('data', chunk => { if (String(chunk).includes('https://')) { clearTimeout(timer); resolve(child); } });
    child.on('exit', code => { clearTimeout(timer); reject(new Error('simulator exited ' + code + ': ' + errors.trim())); });
  });
}

// Abrupt termination, like a crash. Resolves at once if the process has already gone.
function crash(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(resolve => { child.removeAllListeners('exit'); child.on('exit', resolve); child.kill(); });
}

async function run() {
  let pay = await startPay();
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
    const settled = () => page.waitForLoadState('networkidle');

    const password = 'river lantern copper ' + crypto.randomBytes(4).toString('hex');
    await page.goto(origin + '/classic');
    await page.click('#goSignup');
    await page.fill('#displayName', 'Kola Check');
    await page.fill('#newUsername', 'kola_' + tag);
    await page.fill('#newPassword', password);
    await page.fill('#confirmPassword', password);
    await page.check('#accept');
    await page.click('#signupSubmit');
    await page.waitForSelector('#dashboard', {state: 'visible'});
    await page.check('input[value="DEMO-ID-01"]');
    await page.click('#setupSubmit');
    await page.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 1 · Basic');
    await page.waitForSelector('#billsPanel', {state: 'visible'});

    async function payBill(meter, naira) {
      await settled();
      await page.selectOption('#meter', meter);
      await page.fill('#billAmount', naira);
      await page.click('#billReview');
      await page.waitForSelector('#billDialog[open]');
      await page.click('#billConfirm');
    }

    // Immediate success: receipt with an unusable simulated token.
    await payBill('ZKM-1000-0001', '5000');
    await page.waitForSelector('#billReceipt[open]');
    assert.match(await text('billReceiptToken'), /^SIM-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-NOT-VALID$/);
    await page.screenshot({path: 'build/bill-receipt-1440.png'});
    await page.click('#billReceiptDone');
    await page.waitForFunction(() => document.getElementById('balance').textContent.includes('95,000.00'));

    // Definitive failure: the hold is released and nothing leaves the wallet.
    await payBill('ZKM-1000-0003', '1000');
    await status('hold was released');
    await page.waitForFunction(() => document.getElementById('billEntries').textContent.includes('Failed'));
    assert.ok((await text('balance')).includes('95,000.00'));

    // Over the per-payment limit is refused before any provider call.
    await payBill('ZKM-1000-0001', '25000.01');
    await status('per-payment limit');

    // Delayed success: money on hold, then paid after about five seconds.
    await payBill('ZKM-1000-0002', '2000');
    await status('on hold');
    await page.waitForFunction(() => document.getElementById('onHold').textContent.includes('2,000.00'));
    assert.ok((await text('balance')).includes('93,000.00'), 'available excludes the hold');
    assert.ok((await text('holds')).includes('2,000.00'));
    await page.screenshot({path: 'build/bill-pending-1440.png', fullPage: true});
    await page.waitForFunction(() => document.getElementById('onHold').hidden, null, {timeout: 30000});
    assert.ok((await text('balance')).includes('93,000.00'));
    assert.ok((await text('usedToday')).includes('7,000.00'));

    // Provider crash while a bill is pending: the hold survives, then the same reference settles once.
    await payBill('ZKM-1000-0002', '1500');
    await status('on hold');
    await crash(pay);
    pay = null;
    await page.waitForTimeout(4000);
    await page.reload();
    await page.waitForFunction(() => document.getElementById('onHold').textContent.includes('1,500.00'));
    // A provider outage is uncertainty, not failure: still only the one deliberate failed bill.
    await page.waitForFunction(() => document.getElementById('billEntries').textContent.includes('Pending'));
    const failed = ((await page.textContent('#billEntries')).match(/Failed/g) || []).length;
    assert.equal(failed, 1, 'an outage must not turn into a failed bill');
    pay = await startPay();
    await page.waitForFunction(() => document.getElementById('onHold').hidden, null, {timeout: 45000});
    assert.ok((await text('balance')).includes('91,500.00'));

    for (const width of [768, 360]) {
      await page.setViewportSize({width, height: 900});
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width);
      await page.screenshot({path: `build/bill-wallet-${width}.png`, fullPage: true});
    }
    assert.equal(errors, 0, 'page errors or off-origin requests');
    console.log('PASS | immediate success with token, definitive failure released, limit refusal, delayed success via hold, provider crash and restart settles once');
  } catch (error) {
    if (page) {
      await page.screenshot({path: 'build/bill-failure.png', fullPage: true}).catch(() => {});
      console.error('Status at failure: ' + await page.textContent('#status').catch(() => ''));
    }
    throw error;
  } finally {
    await browser.close();
    await crash(pay).catch(() => {});
  }
}

run().catch(error => { console.error('FAIL |', error.message); process.exit(1); });
