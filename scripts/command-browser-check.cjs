// Phase F Chrome check: owner enrollment, password plus authenticator sign-in, the Command overview,
// a Tier 3 review decided by staff, the audit trail and sign-out, through the real pages only.
// Phase I: a PIN reset asked for on the main pages, approved by staff (who never see a PIN), then a new PIN.
// M4: a transfer Shield held is released by the reviewer and arrives exactly once.
// Needs ENROLL_FILE: the enrollment link file written by the bootstrap, with VERIFY_REVIEW and SECURITY_REVIEW granted.
// Acts as the authenticator app. Never logs the link, key, codes, cookies, passwords or bodies.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { setUpPin, approve } = require('./zk-pin.cjs');
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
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

    // ---- M4: Shield holds Femi's unusual transfer; the reviewer releases it in Command (sent once) ----
    const sendAs = async (p, number, naira) => {
      await p.goto(origin + '/send');
      await p.fill('#send-reference', number);
      await p.fill('#send-amount', naira);
      await p.click('[data-testid=send-form] button[type=submit]');
      await p.waitForSelector('[data-testid=review]');
      await approve(p, '395174');
    };
    const meOf = p => p.evaluate(async () => (await fetch('/api/v1/customer/me', {cache: 'no-store'})).json());
    await femi.goto(origin + '/verify');
    await femi.click('[data-testid=path-sample]');
    await femi.click('[data-testid=verify-submit]');
    await femi.waitForFunction(() => document.querySelector('[data-testid=tier]')?.textContent === 'Tier 1 · Basic');
    const kemiNumber = (await meOf(shopper)).wallet.accountNumber;
    for (let i = 0; i < 3; i++) {
      await sendAs(femi, kemiNumber, '2,000');
      await femi.waitForSelector('[data-testid=receipt]');
    }
    const payeeContext = await browser.newContext({viewport: {width: 1440, height: 900}});
    watch(payeeContext);
    const gbenga = await payeeContext.newPage();
    gbenga.on('pageerror', () => errors++);
    const gbengaPassword = 'mango ferry lantern ' + crypto.randomBytes(4).toString('hex');
    await gbenga.goto(origin + '/signup');
    await gbenga.fill('input[name=displayName]', 'Gbenga Payee');
    await gbenga.fill('input[name=username]', 'gbenga_' + tag);
    await gbenga.fill('input[name=password]', gbengaPassword);
    await gbenga.fill('input[name=confirm]', gbengaPassword);
    await gbenga.check('#accept');
    await gbenga.click('button[type=submit]');
    await gbenga.waitForURL(origin + '/dashboard');
    const phoneContext = await browser.newContext({viewport: {width: 390, height: 844}, userAgent: PHONE});
    watch(phoneContext);
    const femiPhone = await phoneContext.newPage();
    femiPhone.on('pageerror', () => errors++);
    await femiPhone.goto(origin + '/login');
    await femiPhone.fill('input[name=username]', 'femi_' + tag);
    await femiPhone.fill('input[name=password]', femiPassword);
    await femiPhone.click('button[type=submit]');
    await femiPhone.waitForURL(origin + '/dashboard');
    await sendAs(femiPhone, (await meOf(gbenga)).wallet.accountNumber, '25,000');
    await femiPhone.waitForSelector('[data-testid=held-step]');
    assert.equal((await meOf(gbenga)).wallet.postedKobo, 10_000_000, 'held: nothing received yet');
    await page.click('#refresh');
    const held = page.locator('#riskList [data-risk]', {hasText: 'fe•••'});
    await held.waitFor();
    const heldText = await held.textContent();
    assert.ok(heldText.includes('₦25,000.00') && heldText.includes('much larger than usual'), 'case shows amount and rule');
    assert.ok(!heldText.includes('Femi') && !heldText.includes('Gbenga'), 'names masked');
    await held.locator('button:has-text("Release transfer")').click();
    // Minutes have passed since the sign-in code, so Command may ask for a fresh one: answer as the authenticator.
    const asked = await page.waitForSelector('#stepUp[open]', {timeout: 4000}).then(() => true, () => false);
    if (asked) {
      await page.fill('#stepUpCode', totp(key, 0));
      await page.click('#stepUpForm .primary');
    }
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('Released'));
    console.log(`release: ${asked ? 'a fresh code was asked for and given' : 'the sign-in code was still fresh'}`);
    await page.waitForFunction(() => document.getElementById('audit').textContent.includes('decide risk review'));
    assert.equal((await meOf(gbenga)).wallet.postedKobo, 12_500_000, 'released: received exactly once');
    await page.screenshot({path: 'build/command-risk-1440.png', fullPage: true});

    // ---- phone width, then sign out ----
    await page.setViewportSize({width: 390, height: 844});
    await page.screenshot({path: 'build/command-overview-390.png', fullPage: true});
    await page.click('#signOut');
    await page.waitForSelector('#passwordForm', {state: 'visible'});
    const after = await page.evaluate(async () => (await fetch('/api/v1/command/overview')).status);
    assert.equal(after, 401, 'signed out on the server');
    assert.equal(errors, 0, 'no page errors or outside requests');
    console.log('PASS | owner enrollment, single-use link, password then code, masked overview, staff Tier 3 approval, PIN reset approved without seeing a PIN and a new PIN chosen, a held transfer released once, audit, sign-out');
  } catch (failure) {
    if (page) await page.screenshot({path: 'build/command-failure.png', fullPage: true}).catch(() => {});
    throw failure;
  } finally {
    await browser.close();
  }
}

run().catch(failure => {
  console.error('FAIL |', failure.message, (failure.stack || '').split('\n').find(l => l.includes('command-browser-check.cjs:')) || '');
  process.exitCode = 1;
});
