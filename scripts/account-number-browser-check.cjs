// Phase H Chrome check: account numbers, Receive and QR in the new pages. Creates two fictional
// accounts. Covers the dashboard number and Copy (clipboard contents checked), the blocked-clipboard
// fallback, the Receive card (no balance or private data) at 360/768/1440 px, share falling back to
// copy, Escape returning focus, a QR round trip (the app's own QR, read back from its SVG, fed to
// Chrome as a fake camera and scanned on the send screen), a foreign QR refused, and the ₦20,000
// transfer between two customers with both statements. Never logs cookies, tokens or passwords.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setUpPin, approve } = require('./zk-pin.cjs');
const qrcode = require(path.join(__dirname, '..', 'web', 'node_modules', 'qrcode-generator'));

const origin = 'http://127.0.0.1:8080';
const app = origin;
const shots = path.join(__dirname, '..', 'build', 'screens', 'm5');
fs.mkdirSync(shots, {recursive: true});
const grouped = n => `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;

function watch(page) {
  page.problems = [];
  page.on('pageerror', e => page.problems.push('page error: ' + e.message));
  page.on('console', m => { if (/Content.Security.Policy|Refused to|Permissions.Policy/i.test(m.text())) page.problems.push('policy: ' + m.text().slice(0, 160)); });
  page.context().on('request', r => {
    const url = new URL(r.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) page.problems.push('other origin: ' + url.origin);
  });
}

async function signup(context, username, display) {
  const page = await context.newPage();
  watch(page);
  const password = 'tamarind ferry lantern ' + crypto.randomBytes(4).toString('hex');
  await page.goto(app + '/signup');
  await page.fill('input[name=displayName]', display);
  await page.fill('input[name=username]', username);
  await page.fill('input[name=password]', password);
  await page.fill('input[name=confirm]', password);
  await page.check('#accept');
  await page.click('button[type=submit]');
  await page.waitForURL(app + '/dashboard');
  await page.waitForSelector('[data-testid=account-number]');
  await setUpPin(page, password, app);
  await page.goto(app + '/dashboard');
  await page.waitForSelector('[data-testid=account-number]');
  return {page, password};
}

const api = (page, p) => page.evaluate(async q => (await fetch('/api/v1/customer/' + q, {cache: 'no-store'})).json(), p);
async function status(page, part) {
  try {
    await page.waitForFunction(p => [...document.querySelectorAll('[role=status]')].some(s => s.textContent.includes(p)), part);
  } catch (error) {
    const seen = await page.evaluate(() => [...document.querySelectorAll('[role=status]')].map(s => s.textContent.trim()).filter(Boolean));
    throw new Error(`waited for "${part}", saw ${JSON.stringify(seen)}`);
  }
}

async function noOverflow(page, label) {
  const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert.ok(scroll <= inner, `${label}: page is ${scroll}px wide in a ${inner}px window`);
}

// A QR matrix as a grayscale Y4M video (one frame, looped by Chrome): dark modules on white.
function y4m(file, isDark, count) {
  const size = 480, quiet = 4, cell = Math.floor(size / (count + quiet * 2)), offset = Math.floor((size - cell * count) / 2);
  const y = Buffer.alloc(size * size, 235);
  for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) {
    if (!isDark(r, c)) continue;
    for (let dy = 0; dy < cell; dy++) y.fill(16, (offset + r * cell + dy) * size + offset + c * cell, (offset + r * cell + dy) * size + offset + (c + 1) * cell);
  }
  const chroma = Buffer.alloc((size / 2) * (size / 2) * 2, 128);
  fs.writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${size} H${size} F10:1 Ip A1:1 C420jpeg\nFRAME\n`), y, chroma]));
}

// Reads the app's own SVG QR: modules are "M{x} {y}h1v1h-1z" squares inside a four-module quiet zone.
function matrixFromSvg(viewBoxSize, d) {
  const count = viewBoxSize - 8;
  const dark = new Set();
  for (const m of d.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) dark.add(`${Number(m[2]) - 4},${Number(m[1]) - 4}`);
  return {count, isDark: (r, c) => dark.has(`${r},${c}`)};
}

async function scanWith(videoFile, login, expectNumber) {
  const browser = await chromium.launch({channel: 'chrome', args: ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${videoFile}`]});
  try {
    const context = await browser.newContext({viewport: {width: 390, height: 844}});
    await context.grantPermissions(['camera'], {origin});
    context.setDefaultTimeout(20000);
    const page = await context.newPage();
    watch(page);
    await page.goto(app + '/login');
    await page.fill('input[name=username]', login.username);
    await page.fill('input[name=password]', login.password);
    await page.click('button[type=submit]');
    await page.waitForURL(app + '/dashboard');
    await page.goto(app + '/send');
    await page.click('[data-testid=scan]');
    await page.waitForSelector('[data-testid=scanner]');
    if (expectNumber) {
      await page.waitForFunction(n => document.querySelector('#send-reference')?.value === n, expectNumber, {timeout: 20000});
      await status(page, 'Scanned ' + grouped(expectNumber));
      assert.equal(await page.$('[data-testid=scanner]'), null, 'scanner closes after a read');
      assert.ok(await page.isVisible('[data-testid=send-form]'), 'nothing was paid: still on the form');
      await page.screenshot({path: path.join(shots, 'account-scan-390.png'), fullPage: true});
    } else {
      await page.waitForFunction(() => document.querySelector('[data-testid=scanner-message]')?.textContent.includes('isn’t a ZubeKobo account'), null, {timeout: 20000});
      assert.equal(page.url(), app + '/send', 'no link was opened');
      assert.equal(await page.inputValue('#send-reference'), '');
      await page.click('button:has-text("Stop scanning")');
    }
    assert.deepEqual(page.problems, []);
  } finally {
    await browser.close();
  }
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zk-qr-'));
  try {
    const adaContext = await browser.newContext({viewport: {width: 1440, height: 900}});
    adaContext.setDefaultTimeout(20000);
    await adaContext.grantPermissions(['clipboard-read', 'clipboard-write'], {origin});
    const bisiContext = await browser.newContext({viewport: {width: 360, height: 800}});
    bisiContext.setDefaultTimeout(20000);
    const ada = await signup(adaContext, 'adan_' + tag, 'Ada Nwosu');
    const bisi = await signup(bisiContext, 'bisin_' + tag, 'Bisi Danjuma');
    const adaMe = await api(ada.page, 'me');
    const bisiMe = await api(bisi.page, 'me');
    for (const me of [adaMe, bisiMe]) assert.match(me.wallet.accountNumber, /^[0-9]{10}$/);

    // ---- dashboard: grouped on screen, ten clean digits on the clipboard
    const p = ada.page;
    assert.equal(await p.textContent('[data-testid=account-number]'), grouped(adaMe.wallet.accountNumber));
    assert.ok(!(await p.textContent('main')).includes(adaMe.wallet.reference), 'internal reference not on screen');
    await p.click('[data-testid=copy-number]');
    await status(p, 'Account number copied.');
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), adaMe.wallet.accountNumber);
    console.log(`dashboard: ${grouped(adaMe.wallet.accountNumber)} shown, ${adaMe.wallet.accountNumber.length} digits copied`);

    // ---- Receive: share card, QR, copy, share fallback, Escape returns focus
    await p.click('[data-testid=receive-open]');
    await p.waitForSelector('[data-testid=receive][open]');
    const card = await p.textContent('[data-testid=share-card]');
    assert.ok(card.includes('Ada Nwosu') && card.includes(grouped(adaMe.wallet.accountNumber)) && card.includes('ZubeKobo only · Simulated funds'));
    assert.ok(!card.includes('₦') && !/tier/i.test(card) && !card.includes(adaMe.username) && !card.includes(adaMe.wallet.reference), 'no balance, tier, username or reference on the card');
    assert.equal(await p.getAttribute('[data-testid=qr]', 'aria-label'), `QR code for ZubeKobo account ${grouped(adaMe.wallet.accountNumber)}`);
    for (const width of [360, 768, 1440]) {
      await p.setViewportSize({width, height: 900});
      await p.waitForTimeout(150);
      await noOverflow(p, `receive ${width}`);
      await p.screenshot({path: path.join(shots, `account-receive-${width}.png`)});
    }
    await p.setViewportSize({width: 1440, height: 900});
    await p.click('[data-testid=receive-copy]');
    await status(p, 'Account number copied.');
    assert.equal(await p.evaluate(() => navigator.clipboard.readText()), adaMe.wallet.accountNumber);
    // Share, three ways. The system share sheet cannot be driven by a test, so it is replaced in turn by a
    // completing one, a cancelled one and none at all (the fallback copies the details).
    await p.evaluate(() => { window.__shared = null; navigator.share = async data => { window.__shared = data; }; });
    await p.click('button:has-text("Share details")');
    await status(p, 'Shared.');
    const sheet = await p.evaluate(() => window.__shared);
    assert.equal(sheet.title, 'My ZubeKobo account');
    assert.ok(sheet.text.includes(adaMe.wallet.accountNumber) && sheet.text.includes('Simulation only') && !('url' in sheet), 'share carries text only');
    await p.evaluate(() => { navigator.share = async () => { throw new DOMException('cancelled', 'AbortError'); }; });
    await p.click('button:has-text("Share details")');
    await p.waitForTimeout(300);
    assert.ok(!(await p.textContent('[data-testid=receive]')).match(/error|couldn/i), 'cancelling is not an error');
    await p.evaluate(() => { delete Navigator.prototype.share; delete navigator.share; });
    await p.click('button:has-text("Share details")');
    await status(p, 'Account details copied.');
    const shared = (await p.evaluate(() => navigator.clipboard.readText())).replaceAll('\r\n', '\n'); // Windows clipboard line ends
    assert.equal(shared, `Send to Ada Nwosu on ZubeKobo\nAccount number ${adaMe.wallet.accountNumber}\nSimulation only. Use within ZubeKobo. No real money moves.`);
    // The app's own QR, read back from its SVG, for the round trip below.
    const svg = await p.evaluate(() => {
      const s = document.querySelector('[data-testid=qr]');
      return {box: Number(s.getAttribute('viewBox').split(' ')[2]), d: s.querySelector('path').getAttribute('d')};
    });
    await p.keyboard.press('Escape');
    await p.waitForSelector('[data-testid=receive]:not([open])', {state: 'attached'});
    assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('data-testid')), 'receive-open', 'focus returns to Receive');
    console.log('receive: card without private data at 360/768/1440, copy, share sheet, cancel without error, copy fallback with the simulated details, Escape returns focus');

    // ---- a blocked clipboard offers selectable text instead (Copy rejected in this tab)
    await bisi.page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new DOMException('blocked', 'NotAllowedError')); });
    await bisi.page.click('[data-testid=copy-number]');
    await status(bisi.page, 'Copy isn’t available here');
    assert.equal(await bisi.page.textContent('[data-testid=copy-fallback]'), bisiMe.wallet.accountNumber);
    await noOverflow(bisi.page, 'dashboard 360');
    await bisi.page.screenshot({path: path.join(shots, 'account-dashboard-360.png'), fullPage: true});
    console.log('clipboard blocked: the number is offered as selectable text, nothing claims it was copied');

    // ---- QR round trip and a foreign code, through Chrome's fake camera
    const mine = matrixFromSvg(svg.box, svg.d);
    y4m(path.join(tmp, 'mine.y4m'), mine.isDark, mine.count);
    // Bisi scans Ada's code. Verify Tier 1 first so Bisi can send.
    await bisi.page.goto(app + '/verify');
    await bisi.page.click('[data-testid=path-sample]');
    await bisi.page.click('[data-testid=verify-submit]');
    await bisi.page.waitForFunction(() => document.querySelector('[data-testid=tier]')?.textContent === 'Tier 1 · Basic');
    await scanWith(path.join(tmp, 'mine.y4m'), {username: 'bisin_' + tag, password: bisi.password}, adaMe.wallet.accountNumber);
    const foreign = qrcode(0, 'M');
    foreign.addData('https://example.com/pay?to=' + adaMe.wallet.accountNumber);
    foreign.make();
    y4m(path.join(tmp, 'foreign.y4m'), (r, c) => foreign.isDark(r, c), foreign.getModuleCount());
    await scanWith(path.join(tmp, 'foreign.y4m'), {username: 'bisin_' + tag, password: bisi.password}, null);
    console.log('QR: the app’s own code scanned back to the same number (no payment); a URL code refused, nothing opened');

    // ---- ₦20,000 from Bisi to Ada by account number, typed with the displayed grouping
    const b = bisi.page;
    await b.goto(app + '/send');
    await b.fill('#send-reference', grouped(adaMe.wallet.accountNumber));
    await b.fill('#send-amount', '20,000');
    await b.click('[data-testid=send-form] button[type=submit]');
    await b.waitForSelector('[data-testid=review]');
    assert.equal(await b.textContent('#review-title'), 'Send ₦20,000.00 to Ada Nwosu?');
    assert.equal(await b.textContent('[data-testid=review-account]'), '•••• ' + adaMe.wallet.accountNumber.slice(6));
    await approve(b);
    await b.waitForSelector('[data-testid=receipt]');
    const reference = await b.textContent('[data-testid=receipt-reference]');
    assert.equal((await api(b, 'me')).wallet.availableKobo, 8_000_000);
    assert.equal((await api(p, 'me')).wallet.availableKobo, 12_000_000);
    const out = (await api(b, 'statement')).items.filter(i => i.reference === reference);
    const into = (await api(p, 'statement')).items.filter(i => i.reference === reference);
    assert.deepEqual([out.length, into.length], [1, 1], 'one line in each statement');
    assert.deepEqual([out[0].deltaKobo, into[0].deltaKobo], [-2_000_000, 2_000_000]);
    assert.equal((await api(p, 'inbox')).items.filter(i => i.kind === 'TRANSFER_RECEIVED').length, 1, 'one notification');
    await p.goto(app + '/dashboard');
    await p.waitForSelector('[data-testid=activity]');
    assert.ok((await p.textContent('[data-testid=activity]')).includes('+₦20,000.00'));
    await b.screenshot({path: path.join(shots, 'account-receipt-360.png'), fullPage: true});
    console.log(`₦20,000: balances ₦80,000.00 and ₦120,000.00, one line in each statement, one notification (${reference.slice(0, 8)}…)`);

    for (const page of [p, b]) assert.deepEqual(page.problems, [], 'no policy violations, page errors or other origins');
    console.log('Phase H account-number check passed. Screenshots: build/screens/m5');
  } finally {
    fs.rmSync(tmp, {recursive: true, force: true});
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exit(1); });
