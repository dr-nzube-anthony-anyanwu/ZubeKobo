// Phase F Chrome check: owner enrollment, password plus authenticator sign-in, the Command overview,
// a Tier 3 review decided by staff, the audit trail and sign-out, through the real pages only.
// Phase I: a PIN reset asked for on the main pages, approved by staff (who never see a PIN), then a new PIN.
// Needs ENROLL_FILE: the enrollment link file written by the bootstrap, with VERIFY_REVIEW and SECURITY_REVIEW granted.
// Acts as the authenticator app. Never logs the link, key, codes, cookies, passwords or bodies.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { setUpPin } = require('./zk-pin.cjs');
const origin = 'http://127.0.0.1:8080';

function totp(base32, offset) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of base32.replace(/\s/g, '')) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 1000 / 30) + offset));
  const hash = crypto.createHmac('sha1', key).update(counter).digest();
  const o = hash[hash.length - 1] & 15;
  return String((hash.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}

async function run() {
  const link = fs.readFileSync(process.env.ENROLL_FILE, 'utf8').trim();
  assert.ok(link.startsWith(origin + '/command.html#enroll='), 'enrollment link for this origin');
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  let page;
  try {
    let errors = 0;
    const watch = context => {
      context.setDefaultTimeout(20000);
      context.on('request', r => { if (new URL(r.url()).origin !== origin) errors++; });
    };

    // ---- a customer reaches Tier 3 review on the customer page ----
    const customer = await browser.newContext({viewport: {width: 1440, height: 900}});
    watch(customer);
    const shopper = await customer.newPage();
    shopper.on('pageerror', () => errors++);
    const password = 'river lantern copper ' + crypto.randomBytes(4).toString('hex');
    await shopper.goto(origin + '/classic');
    await shopper.click('#goSignup');
    await shopper.fill('#displayName', 'Kemi Review');
    await shopper.fill('#newUsername', 'kemi_' + tag);
    await shopper.fill('#newPassword', password);
    await shopper.fill('#confirmPassword', password);
    await shopper.check('#accept');
    await shopper.click('#signupSubmit');
    await shopper.waitForSelector('#dashboard', {state: 'visible'});
    await shopper.check('input[value="DEMO-ID-01"]');
    await shopper.click('#setupSubmit');
    await shopper.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 1 · Basic');
    await shopper.waitForSelector('input[value="DEMO-SELFIE-01"]');
    await shopper.check('input[value="DEMO-SELFIE-01"]');
    await shopper.click('#setupSubmit');
    await shopper.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 2 · Plus');
    await shopper.waitForFunction(() => document.getElementById('setupTitle').textContent.includes('Tier 3'));
    await shopper.check('input[value="DEMO-ADDR-01"]');
    await shopper.check('input[value="DEMO-BILL-01"]');
    await shopper.click('#setupSubmit');
    await shopper.waitForFunction(() => document.getElementById('status').textContent.includes('reviewer (simulated)'));

    // ---- phase I: another customer forgets their PIN and asks for a reset on the main pages ----
    const resetContext = await browser.newContext({viewport: {width: 1440, height: 900}});
    watch(resetContext);
    const femi = await resetContext.newPage();
    femi.on('pageerror', () => errors++);
    const femiPassword = 'mango ferry lantern ' + crypto.randomBytes(4).toString('hex');
    await femi.goto(origin + '/signup');
    await femi.fill('input[name=displayName]', 'Femi Reset');
    await femi.fill('input[name=username]', 'femi_' + tag);
    await femi.fill('input[name=password]', femiPassword);
    await femi.fill('input[name=confirm]', femiPassword);
    await femi.check('#accept');
    await femi.click('button[type=submit]');
    await femi.waitForURL(origin + '/dashboard');
    await setUpPin(femi, femiPassword, origin);
    await femi.goto(origin + '/security');
    await femi.click('[data-testid=recovery-start]');
    await femi.click('[data-testid=recovery-confirm]');
    await femi.waitForSelector('[data-testid=recovery-pending]');

    // ---- the owner enrolls from the one-time link ----
    const staff = await browser.newContext({viewport: {width: 1440, height: 900}});
    watch(staff);
    page = await staff.newPage();
    page.on('pageerror', () => errors++);
    // Open the sign-in page first: the link then changes only the fragment, without a reload.
    await page.goto(origin + '/command.html');
    await page.waitForSelector('#passwordForm', {state: 'visible'});
    await page.goto(link);
    await page.waitForSelector('#enroll', {state: 'visible'});
    assert.ok(!page.url().includes('enroll='), 'one-time token removed from the address bar');
    const key = (await page.textContent('#secret')).replace(/\s/g, '');
    assert.match(key, /^[A-Z2-7]{32}$/);
    const staffPassword = 'harbour violet signal ' + crypto.randomBytes(4).toString('hex');
    await page.fill('#newUsername', 'owner_' + tag);
    await page.fill('#newPassword', staffPassword);
    await page.fill('#firstCode', totp(key, 0));
    await page.click('#enrollForm button');
    await page.waitForSelector('#codes', {state: 'visible'});
    assert.equal(await page.locator('#codeList li').count(), 10, 'ten recovery codes shown once');
    await page.screenshot({path: 'build/command-codes-1440.png'});
    await page.click('#codesSaved');
    assert.equal(await page.locator('#codeList li').count(), 0, 'codes cleared from the page');

    // ---- the link is single use ----
    const again = await staff.newPage();
    await again.goto(link);
    await again.waitForFunction(() => document.getElementById('status').textContent.includes('not valid'));
    await again.close();

    // ---- password, then authenticator code ----
    await page.fill('#username', 'owner_' + tag);
    await page.fill('#password', staffPassword);
    await page.click('#passwordForm button');
    await page.waitForSelector('#codeForm', {state: 'visible'});
    assert.ok(await page.isHidden('#board'), 'no Command data after the password alone');
    await page.fill('#code', totp(key, 1));
    await page.click('#codeForm .primary');
    await page.waitForSelector('#board', {state: 'visible'});
    await page.waitForFunction(() => document.getElementById('asOf').textContent.includes('Last 7 days, Lagos time'));
    const cards = await page.textContent('#cards');
    for (const part of ['Registered customers', 'Active customers', 'Posted transfers', 'Unresolved bill payments',
      'Waiting for Tier 3 review', 'Ledger check', 'Balanced']) assert.ok(cards.includes(part), part);
    assert.ok(!cards.includes('Kemi') && !(await page.textContent('#activity')).includes('kemi_' + tag), 'customers masked');
    await page.selectOption('#activityGroup', 'VERIFICATION');
    await page.waitForFunction(() => {
      const t = document.getElementById('activity').textContent;
      return t.includes('Verification') && !t.includes('Joined ZubeKobo');
    });
    await page.selectOption('#activityGroup', '');
    await page.waitForFunction(() => document.getElementById('activity').textContent.includes('Joined ZubeKobo'));
    await page.click('[data-range="today"]');
    await page.waitForFunction(() => document.getElementById('asOf').textContent.includes('Today, Lagos time'));
    await page.screenshot({path: 'build/command-overview-1440.png', fullPage: true});

    // ---- staff decide the review; the customer sees Tier 3 ----
    await page.waitForSelector('#reviewList .review');
    const review = page.locator('#reviewList .review', {hasText: 'ke***'});
    assert.ok((await review.textContent()).includes('Details match'));
    await review.locator('button:has-text("Approve")').click();
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('now Tier 3'));
    await page.waitForFunction(() => document.getElementById('audit').textContent.includes('decide tier3 review'));
    await shopper.reload();
    await shopper.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 3 · Enhanced');

    // ---- staff approve the PIN reset; they never see a PIN; the customer is signed out and chooses a new one ----
    await page.click('#refresh');
    const reset = page.locator('#recoveryList [data-recovery]', {hasText: 'fe•••'});
    await reset.waitFor();
    const resetText = await reset.textContent();
    assert.ok(!resetText.includes('Femi') && !resetText.includes('femi_'), 'customer masked in the reset queue');
    assert.ok(!(await page.textContent('#securityPanel')).match(/\b\d{6}\b/), 'no six-digit value in the security panel');
    await reset.locator('button:has-text("Approve reset")').click();
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('Reset approved'));
    await page.waitForFunction(() => document.getElementById('audit').textContent.includes('decide pin recovery'));
    await page.waitForFunction(() => ![...document.querySelectorAll('#recoveryList [data-recovery]')].some(c => c.textContent.includes('fe•••')));
    assert.equal(await femi.evaluate(async () => (await fetch('/api/v1/customer/me')).status), 401, 'the customer was signed out');
    await femi.goto(origin + '/login');
    await femi.fill('input[name=username]', 'femi_' + tag);
    await femi.fill('input[name=password]', femiPassword);
    await femi.click('button[type=submit]');
    await femi.waitForURL(origin + '/dashboard');
    await femi.goto(origin + '/security');
    await femi.waitForFunction(() => document.querySelector('[data-testid=pin-status]')?.textContent.includes('reset was approved'));
    await femi.click('[data-testid=pin-create]');
    await femi.fill('[data-testid=reauth] input[name=password]', femiPassword);
    await femi.click('[data-testid=reauth] button[type=submit]');
    for (let i = 0; i < 2; i++) {
      await femi.fill('[data-testid=pin-create-form] [data-testid=pin-input]', '395174');
      await femi.click('[data-testid=pin-create-form] button[type=submit]');
    }
    await femi.waitForFunction(() => document.querySelector('[data-testid=pin-status]')?.textContent.includes('approves every payment'));
    await page.screenshot({path: 'build/command-security-1440.png', fullPage: true});

    // ---- phone width, then sign out ----
    await page.setViewportSize({width: 390, height: 844});
    await page.screenshot({path: 'build/command-overview-390.png', fullPage: true});
    await page.click('#signOut');
    await page.waitForSelector('#passwordForm', {state: 'visible'});
    const after = await page.evaluate(async () => (await fetch('/api/v1/command/overview')).status);
    assert.equal(after, 401, 'signed out on the server');
    assert.equal(errors, 0, 'no page errors or outside requests');
    console.log('PASS | owner enrollment, single-use link, password then code, masked overview, staff Tier 3 approval, PIN reset approved without seeing a PIN and a new PIN chosen, audit, sign-out');
  } catch (failure) {
    if (page) await page.screenshot({path: 'build/command-failure.png', fullPage: true}).catch(() => {});
    throw failure;
  } finally {
    await browser.close();
  }
}

run().catch(failure => {
  console.error('FAIL |', failure.message);
  process.exitCode = 1;
});
