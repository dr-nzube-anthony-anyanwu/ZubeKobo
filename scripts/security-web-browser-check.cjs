// Phase I Chrome check: transaction approval and the Security Centre, following the five-minute walkthrough
// in docs/ZubeKobo-Security-Tests.md. Creates three fictional accounts (two at 127.0.0.1, one at localhost for
// passkeys). Covers PIN set-up prompted before the first payment, a wrong PIN moving nothing, the right PIN
// paying exactly once, a second payment asking again, the lock after five wrong PINs, freeze blocking even with
// the right PIN and unfreeze needing a password plus PIN, sessions, Forgot PIN, passkeys with Chrome's virtual
// authenticator (register, approve, cancel, missing user verification, bad signature) and 360/768/1440 px.
// A virtual authenticator demonstrates the protocol only; it is not a hardware test.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PIN, setUpPin, approve } = require('./zk-pin.cjs');

const ip = 'http://127.0.0.1:8080';
const local = 'http://localhost:8080';
const shots = path.join(__dirname, '..', 'build', 'screens', 'm5');
fs.mkdirSync(shots, {recursive: true});

async function signup(browser, origin, width, username, display) {
  const context = await browser.newContext({viewport: {width, height: 900}});
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', e => page.problems.push('page error: ' + e.message));
  page.on('console', m => { if (/Content.Security.Policy|Refused to/i.test(m.text())) page.problems.push('CSP: ' + m.text().slice(0, 160)); });
  context.on('request', r => { const u = new URL(r.url()); if (['http:', 'https:'].includes(u.protocol) && u.origin !== origin) page.problems.push('other origin: ' + u.origin); });
  const password = 'plantain harbour lantern ' + crypto.randomBytes(4).toString('hex');
  await page.goto(origin + '/signup');
  await page.fill('input[name=displayName]', display);
  await page.fill('input[name=username]', username);
  await page.fill('input[name=password]', password);
  await page.fill('input[name=confirm]', password);
  await page.check('#accept');
  await page.click('button[type=submit]');
  await page.waitForURL(origin + '/dashboard');
  await page.waitForSelector('[data-testid=account-number]');
  return {page, password, origin};
}

const api = (page, p) => page.evaluate(async q => (await fetch('/api/v1/customer/' + q, {cache: 'no-store'})).json(), p);
async function said(page, selector, part) {
  try {
    await page.waitForFunction(([s, p]) => document.querySelector(s)?.textContent.includes(p), [selector, part]);
  } catch {
    throw new Error(`waited for "${part}" in ${selector}, saw ${JSON.stringify(await page.evaluate(s => document.querySelector(s)?.textContent, selector))}`);
  }
}
// Press a button and wait for the reply to this press (a response whose URL contains `reply`), then for the
// message and for the panel to be ready again, so a step never reads the previous step's message.
async function pressed(page, selector, part, reply) {
  await Promise.all([page.waitForResponse(r => r.url().includes(reply)), page.click(selector)]);
  await said(page, '[data-testid=approve-status]', part);
  await page.waitForSelector(selector + ':not([disabled])');
}
async function noOverflow(page, label) {
  const [scroll, inner, widest] = await page.evaluate(() => {
    // Name the deepest element that ends past the window, so a failure points at its cause.
    const over = [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 0.5);
    const leaf = over.filter(e => !over.some(o => o !== e && e.contains(o)))[0];
    const name = leaf ? leaf.tagName.toLowerCase() + (leaf.dataset.testid ? `[${leaf.dataset.testid}]` : '')
      + ` "${(leaf.textContent || '').trim().slice(0, 40)}"` : 'none';
    return [document.documentElement.scrollWidth, innerWidth, name];
  });
  assert.ok(scroll <= inner, `${label}: page is ${scroll}px wide in a ${inner}px window (widest: ${widest})`);
}
async function review(page, origin, number, naira) {
  await page.goto(origin + '/send');
  await page.fill('#send-reference', number);
  await page.fill('#send-amount', naira);
  await page.click('[data-testid=send-form] button[type=submit]');
  await page.waitForSelector('[data-testid=review]');
}
async function tier1(page, origin) {
  await page.goto(origin + '/verify');
  await page.click('[data-testid=path-sample]');
  await page.click('[data-testid=verify-submit]');
  await page.waitForFunction(() => document.querySelector('[data-testid=tier]')?.textContent === 'Tier 1 · Basic');
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  try {
    // ---- 1. two customers with ₦100,000 each; B can receive with no PIN
    const a = await signup(browser, ip, 1440, 'pina_' + tag, 'Ada Approve');
    const b = await signup(browser, ip, 390, 'pinb_' + tag, 'Bisi Receive');
    const bNumber = (await api(b.page, 'me')).wallet.accountNumber;
    await tier1(a.page, ip);

    // ---- 2. the first payment asks for a PIN first
    await review(a.page, ip, bNumber, '25,000');
    await a.page.waitForSelector('[data-testid=approve-setup]');
    assert.ok((await a.page.textContent('[data-testid=approve-setup]')).includes('Create your transaction PIN'));
    await a.page.goto(ip + '/security?setup=pin');
    await a.page.waitForSelector('[data-testid=reauth] input[name=password]');
    await a.page.fill('[data-testid=reauth] input[name=password]', a.password);
    await a.page.click('[data-testid=reauth] button[type=submit]');
    await a.page.fill('[data-testid=pin-create-form] [data-testid=pin-input]', '123456');
    await a.page.click('[data-testid=pin-create-form] button[type=submit]');
    await a.page.fill('[data-testid=pin-create-form] [data-testid=pin-input]', '123456');
    await a.page.click('[data-testid=pin-create-form] button[type=submit]');
    await said(a.page, '[data-testid=pin-create-form]', 'too easy to guess');
    await a.page.fill('[data-testid=pin-create-form] [data-testid=pin-input]', PIN);
    await a.page.click('[data-testid=pin-create-form] button[type=submit]');
    await a.page.fill('[data-testid=pin-create-form] [data-testid=pin-input]', '284717');
    await a.page.click('[data-testid=pin-create-form] button[type=submit]');
    await said(a.page, '[data-testid=pin-create-form]', 'don’t match');
    await a.page.fill('[data-testid=pin-create-form] [data-testid=pin-input]', PIN);
    await a.page.click('[data-testid=pin-create-form] button[type=submit]');
    await said(a.page, '[data-testid=pin-status]', 'approves every payment');
    const meA = await api(a.page, 'me');
    assert.equal(meA.wallet.availableKobo, 10_000_000, 'set-up moved nothing');
    for (const width of [360, 768, 1440]) {
      await a.page.setViewportSize({width, height: 900});
      await a.page.waitForTimeout(150);
      await noOverflow(a.page, `security ${width}`);
      await a.page.screenshot({path: path.join(shots, `security-${width}.png`), fullPage: true});
    }
    await a.page.setViewportSize({width: 1440, height: 900});
    console.log('set-up: asked before the first payment, a simple PIN and a mismatch refused, balance unchanged');

    // ---- 3. one wrong PIN moves nothing; 4. the right PIN pays once; a second payment asks again
    await review(a.page, ip, bNumber, '25,000');
    assert.ok((await a.page.textContent('[data-testid=review]')).includes('Total'));
    await a.page.screenshot({path: path.join(shots, 'approve-1440.png'), fullPage: true});
    await approve(a.page, '999998');
    await said(a.page, '[data-testid=approve-status]', 'That PIN isn’t right');
    assert.equal((await api(a.page, 'me')).wallet.availableKobo, 10_000_000);
    assert.equal((await api(b.page, 'me')).wallet.availableKobo, 10_000_000);
    assert.equal(await a.page.inputValue('[data-testid=approve] [data-testid=pin-input]'), '', 'PIN cleared after a refusal');
    await approve(a.page);
    await a.page.waitForSelector('[data-testid=receipt]');
    await a.page.reload();
    assert.equal((await api(a.page, 'me')).wallet.availableKobo, 7_500_000);
    assert.equal((await api(b.page, 'me')).wallet.availableKobo, 12_500_000);
    const ref = (await api(a.page, 'statement')).items[0].reference;
    assert.equal((await api(b.page, 'statement')).items.filter(i => i.reference === ref).length, 1, 'one matching line for B');
    await review(a.page, ip, bNumber, '1,000');
    await a.page.waitForSelector('[data-testid=approve] [data-testid=pin-input]');
    console.log('payment: wrong PIN moved nothing; the right PIN sent ₦25,000 once (₦75,000 and ₦125,000); the next payment asks again');

    // ---- lock after five wrong PINs, even for the right one
    // Each refusal names its own count, so wait for the reply to this attempt, not for text already shown.
    const attempt = async pin => {
      const before = await a.page.textContent('[data-testid=approve-status]');
      await approve(a.page, pin);
      await a.page.waitForFunction(t => document.querySelector('[data-testid=approve-status]').textContent !== t, before);
      return a.page.textContent('[data-testid=approve-status]');
    };
    const seen = [];
    for (let i = 0; i < 4; i++) {
      const said4 = await attempt('999998');
      assert.ok(said4.includes('isn’t right'), said4);
      seen.push(said4);
    }
    assert.ok(seen.some(t => t.includes('Careful')), 'a warning before the lock: ' + seen.join(' | '));
    assert.ok((await attempt('999998')).includes('locked'));
    await approve(a.page);
    await said(a.page, '[data-testid=approve-status]', 'locked');
    assert.equal((await api(a.page, 'me')).wallet.availableKobo, 7_500_000);
    console.log('lock: warning at three, locked at five, the right PIN refused while locked');

    // ---- freeze from B; incoming still arrives; unfreeze needs password and PIN
    await setUpPin(b.page, b.password, ip);
    await b.page.click('[data-testid=freeze]');
    await said(b.page, '[data-testid=freeze-status]', 'frozen');
    await tier1(b.page, ip);
    await review(b.page, ip, meA.wallet.accountNumber, '1,000');
    await b.page.waitForSelector('[data-testid=approve-frozen]');
    await b.page.goto(ip + '/security');
    await b.page.click('[data-testid=unfreeze]');
    // The password asked for at PIN set-up stays fresh for five minutes; after that Unfreeze asks again.
    let deadline;
    const step = await Promise.race([
      b.page.waitForSelector('[data-testid=reauth] input[name=password]').then(() => 'password', () => new Promise(() => {})),
      b.page.waitForSelector('[data-testid=approve] [data-testid=pin-input]').then(() => 'pin', () => new Promise(() => {})),
      new Promise((_, fail) => { deadline = setTimeout(async () => {
        await b.page.screenshot({path: path.join(shots, 'unfreeze-failure.png'), fullPage: true}).catch(() => {});
        fail(new Error('Unfreeze showed neither a password nor a PIN: ' + (await b.page.textContent('main').catch(() => '')).slice(0, 400)));
      }, 20000); })]);
    clearTimeout(deadline);
    if (step === 'password') {
      await b.page.fill('[data-testid=reauth] input[name=password]', b.password);
      await b.page.click('[data-testid=reauth] button[type=submit]');
    }
    console.log(`unfreeze: ${step === 'password' ? 'asked for the password' : 'password from PIN set-up still fresh'}, then the PIN`);
    await approve(b.page);
    await said(b.page, '[data-testid=freeze-status]', 'Lost your phone');
    const inboxB = JSON.stringify((await api(b.page, 'inbox')).items);
    assert.ok(inboxB.includes('FROZEN') && inboxB.includes('UNFROZEN') && inboxB.includes('PIN_CREATED'));
    console.log('freeze: payments blocked, unfrozen after the password and PIN, alerts in the inbox');

    // ---- sessions and Forgot PIN
    const second = await browser.newContext({viewport: {width: 1440, height: 900}});
    const other = await second.newPage();
    await other.goto(ip + '/login');
    await other.fill('input[name=username]', 'pinb_' + tag);
    await other.fill('input[name=password]', b.password);
    await other.click('button[type=submit]');
    await other.waitForURL(ip + '/dashboard');
    await b.page.goto(ip + '/security');
    await b.page.waitForFunction(() => document.querySelectorAll('[data-testid=sessions] li').length >= 2);
    assert.ok((await b.page.textContent('[data-testid=sessions]')).includes('Chrome on'));
    await b.page.click('[data-testid=recovery-start]');
    await b.page.click('[data-testid=recovery-confirm]').catch(async () => {
      await b.page.fill('[data-testid=reauth] input[name=password]', b.password);
      await b.page.click('[data-testid=reauth] button[type=submit]');
      await b.page.click('[data-testid=recovery-confirm]');
    });
    await b.page.waitForSelector('[data-testid=recovery-pending]');
    await b.page.click('[data-testid=sign-out-everywhere]');
    await b.page.waitForURL(/\/login\?notice=signedout/);
    assert.equal((await other.evaluate(async () => (await fetch('/api/v1/customer/me')).status)), 401, 'the other browser was signed out');
    await second.close();
    console.log('sessions: both browsers listed with labels; PIN reset requested; signed out everywhere');

    // ---- passkeys at localhost with Chrome's virtual authenticator
    const c = await signup(browser, local, 1440, 'pinc_' + tag, 'Chidi Passkey');
    await setUpPin(c.page, c.password, local);
    await tier1(c.page, local);
    const cdp = await c.page.context().newCDPSession(c.page);
    await cdp.send('WebAuthn.enable');
    const {authenticatorId} = await cdp.send('WebAuthn.addVirtualAuthenticator', {options: {protocol: 'ctap2', transport: 'internal',
      hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true}});
    await c.page.goto(local + '/security');
    await c.page.click('[data-testid=passkey-add]');
    if (await c.page.$('[data-testid=reauth] input[name=password]')) {
      await c.page.fill('[data-testid=reauth] input[name=password]', c.password);
      await c.page.click('[data-testid=reauth] button[type=submit]');
    }
    await c.page.fill('[data-testid=passkey-form] [data-testid=pin-input]', PIN);
    await c.page.click('[data-testid=passkey-form] button[type=submit]');
    await c.page.waitForSelector('[data-testid=passkeys] li');
    const aNumber = meA.wallet.accountNumber;
    const before = (await api(c.page, 'me')).wallet.availableKobo;
    // Cancelled device prompt: nothing is submitted.
    await review(c.page, local, aNumber, '1,000');
    await c.page.evaluate(() => { const real = navigator.credentials.get.bind(navigator.credentials); window.__realGet = real;
      navigator.credentials.get = () => Promise.reject(new DOMException('cancelled', 'NotAllowedError')); });
    await pressed(c.page, '[data-testid=approve-passkey]', 'nothing was sent', '/security/approval-options');
    await c.page.evaluate(() => { navigator.credentials.get = window.__realGet; });
    assert.equal((await api(c.page, 'me')).wallet.availableKobo, before);
    // Without user verification Chrome refuses on its own, because the server asks for it.
    await cdp.send('WebAuthn.setUserVerified', {authenticatorId, isUserVerified: false});
    await pressed(c.page, '[data-testid=approve-passkey]', 'nothing was sent', '/security/approval-options');
    // A tampered page that asks for no verification gets a real signed assertion with UV off: the server refuses it.
    await c.page.evaluate(() => { const real = navigator.credentials.get.bind(navigator.credentials); window.__realGet = real;
      navigator.credentials.get = o => real({...o, publicKey: {...o.publicKey, userVerification: 'discouraged'}}); });
    await pressed(c.page, '[data-testid=approve-passkey]', 'couldn’t be confirmed', '/confirm');
    await c.page.evaluate(() => { navigator.credentials.get = window.__realGet; });
    await cdp.send('WebAuthn.setUserVerified', {authenticatorId, isUserVerified: true});
    // A bad signature is refused by the server too.
    await cdp.send('WebAuthn.setResponseOverrideBits', {authenticatorId, isBogusSignature: true});
    await pressed(c.page, '[data-testid=approve-passkey]', 'couldn’t be confirmed', '/confirm');
    await cdp.send('WebAuthn.setResponseOverrideBits', {authenticatorId, isBogusSignature: false});
    assert.equal((await api(c.page, 'me')).wallet.availableKobo, before, 'nothing moved on refused passkeys');
    // A real assertion with user verification approves ₦1,000.
    await c.page.click('[data-testid=approve-passkey]');
    await c.page.waitForSelector('[data-testid=receipt]');
    assert.equal((await api(c.page, 'me')).wallet.availableKobo, before - 100_000);
    console.log('passkeys: registered with user verification; cancel, Chrome refusing without verification, a server-refused unverified assertion and a bad signature moved nothing; a verified passkey sent ₦1,000');

    // ---- nothing secret kept in the browser
    for (const p of [a.page, c.page]) {
      const stored = await p.evaluate(() => JSON.stringify({...localStorage}) + JSON.stringify({...sessionStorage}) + location.href);
      assert.ok(!stored.includes(PIN) && !stored.includes('argon2'), 'no PIN or verifier in storage or the URL');
    }
    for (const p of [a.page, b.page, c.page]) assert.deepEqual(p.problems, [], 'no CSP violations, page errors or other origins');
    console.log('Phase I security check passed. Screenshots: build/screens/m5');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exit(1); });
