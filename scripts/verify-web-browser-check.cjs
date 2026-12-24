// M5 slice 3 Chrome check: Verify in the new pages (/verify), served by Java. Uses Chrome's
// synthetic fake camera, never a real one. Creates two fictional accounts through the new sign-up.
// Covers Tier 1 rejection and approval, the Tier 2 camera (explicit start, capture, retake, camera off
// after capture, picture erased), the denied-camera fallback, Tier 3 simulated review with a
// rejection notice and an approval, history, 360/768/1440 px, and proves no request carries image
// data and nothing is stored. Needs the core with Command off (the simulated reviewer runs only then).
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const origin = 'http://127.0.0.1:8080';
const app = origin;
const shots = path.join(__dirname, '..', 'build', 'screens', 'm5');
fs.mkdirSync(shots, {recursive: true});

async function account(browser, width, username, display, camera) {
  const context = await browser.newContext({viewport: {width, height: 900}});
  if (camera) await context.grantPermissions(['camera'], {origin});
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  page.problems = [];
  page.bodies = [];
  page.on('pageerror', e => page.problems.push('page error: ' + e.message));
  page.on('console', m => { if (/Content.Security.Policy|Refused to|Permissions.Policy/i.test(m.text())) page.problems.push('policy: ' + m.text().slice(0, 160)); });
  page.on('request', r => {
    const url = new URL(r.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) page.problems.push('other origin: ' + url.origin);
    const body = r.postData();
    if (body) page.bodies.push(body);
  });
  const password = 'baobab lantern river ' + crypto.randomBytes(4).toString('hex');
  await page.goto(app + '/signup');
  await page.fill('input[name=displayName]', display);
  await page.fill('input[name=username]', username);
  await page.fill('input[name=password]', password);
  await page.fill('input[name=confirm]', password);
  await page.check('#accept');
  await page.click('button[type=submit]');
  await page.waitForURL(app + '/dashboard');
  await page.waitForSelector('[data-testid=account-number]');
  return page;
}

const status = (page, part) => page.waitForFunction(p => [...document.querySelectorAll('[role=status]')].some(s => s.textContent.includes(p)), part);
// Story v2: every step starts with an explicit choice between typed details and a sample.
const samples = page => page.click('[data-testid=path-sample]');
const tier = (page, name, timeout = 20000) => page.waitForFunction(n => document.querySelector('[data-testid=tier]')?.textContent === n, name, {timeout});

async function noOverflow(page, label) {
  const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert.ok(scroll <= inner, `${label}: page is ${scroll}px wide in a ${inner}px window`);
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome', args: ['--use-fake-device-for-media-stream']});
  const tag = crypto.randomBytes(3).toString('hex');
  try {
    // ---- Tier 1 from the dashboard's Finish setup, a rejection, then approval
    const ife = await account(browser, 1440, 'ife_' + tag, 'Ife Verify', true);
    await ife.click('main a[href="/verify"]:has-text("Finish setup")');
    await ife.waitForURL(app + '/verify');
    await tier(ife, 'Unverified');
    assert.equal(await ife.textContent('[data-testid=next-title]'), 'Finish setup to start sending');
    await samples(ife);
    assert.ok(await ife.isChecked('input[value="DEMO-ID-01"]'), 'a matching sample is the default');
    await ife.check('input[value="DEMO-ID-02"]');
    await ife.click('[data-testid=verify-submit]');
    await status(ife, 'name does not match');
    await tier(ife, 'Unverified');
    await samples(ife);
    await ife.check('input[value="DEMO-ID-01"]');
    await ife.click('[data-testid=verify-submit]');
    await status(ife, 'You are now Tier 1 · Basic');
    await tier(ife, 'Tier 1 · Basic');
    await ife.waitForFunction(() => document.querySelector('[data-testid=per-payment]')?.textContent === '₦25,000.00');
    await ife.waitForFunction(() => document.querySelector('[data-testid=next-title]')?.textContent.includes('Tier 2'));
    for (const width of [360, 768, 1440]) {
      await ife.setViewportSize({width, height: 900});
      await ife.waitForTimeout(120);
      await noOverflow(ife, `verify ${width}`);
      await ife.screenshot({path: path.join(shots, `verify-tier2-${width}.png`), fullPage: true});
    }
    await ife.setViewportSize({width: 1440, height: 900});
    console.log('tier 1: rejection explained, then approved with ₦25,000.00 per payment');

    // ---- Tier 2 with the on-device camera
    await samples(ife);
    assert.ok(await ife.isChecked('input[value="DEMO-SELFIE-01"]'), 'a sample selfie is the default');
    assert.equal(await ife.$('[data-testid=camera]'), null, 'no camera until chosen');
    await ife.check('input[value="DEMO-SELFIE-00"]');
    await ife.waitForSelector('[data-testid=camera]');
    assert.ok(await ife.isHidden('[data-testid=camera-video]'), 'camera does not start by itself');
    await ife.click('[data-testid=verify-submit]');
    await status(ife, 'take a picture first');
    await ife.click('button:has-text("Start camera")');
    await ife.waitForFunction(() => { const v = document.querySelector('[data-testid=camera-video]'); return v && !v.hidden && v.readyState >= 2; });
    await ife.screenshot({path: path.join(shots, 'verify-camera-1440.png'), fullPage: true});
    await ife.click('button:has-text("Take picture")');
    await ife.waitForSelector('[data-testid=camera-picture]', {state: 'visible'});
    assert.ok(await ife.evaluate(() => document.querySelector('[data-testid=camera-video]').srcObject === null), 'camera stops after capture');
    await ife.click('button:has-text("Retake")');
    await ife.waitForFunction(() => document.querySelector('[data-testid=camera-video]').readyState >= 2);
    await ife.click('button:has-text("Take picture")');
    await ife.click('[data-testid=verify-submit]');
    await status(ife, 'You are now Tier 2 · Plus');
    await tier(ife, 'Tier 2 · Plus');
    assert.equal(await ife.$('[data-testid=camera]'), null, 'camera step closed and picture gone after submit');
    await ife.waitForFunction(() => document.querySelector('[data-testid=per-payment]')?.textContent === '₦100,000.00');
    console.log('tier 2: explicit camera start, capture, retake, camera off after capture, picture erased');

    // ---- Tier 3: a stale bill is rejected by the simulated reviewer, then a matching bill is approved
    await ife.waitForFunction(() => document.querySelector('[data-testid=next-title]')?.textContent.includes('Tier 3'));
    await samples(ife);
    assert.ok((await ife.textContent('form')).includes('Sample · not a real bill'), 'bills are watermarked samples');
    await ife.check('input[value="DEMO-ADDR-01"]');
    await ife.check('input[value="DEMO-BILL-02"]');
    await ife.click('[data-testid=verify-submit]');
    await status(ife, 'A reviewer will decide');
    await ife.waitForSelector('[data-testid=waiting]');
    await ife.screenshot({path: path.join(shots, 'verify-waiting-1440.png'), fullPage: true});
    await ife.waitForFunction(() => document.querySelector('[data-testid=notices]')?.textContent.includes('more than three months'), null, {timeout: 90000});
    await tier(ife, 'Tier 2 · Plus');
    await ife.click('[data-testid=notices] button:has-text("Dismiss")');
    await ife.waitForFunction(() => !document.querySelector('[data-testid=notices]'));
    await samples(ife);
    await ife.check('input[value="DEMO-ADDR-01"]');
    await ife.check('input[value="DEMO-BILL-01"]');
    await ife.click('[data-testid=verify-submit]');
    await tier(ife, 'Tier 3 · Enhanced', 90000);
    await ife.waitForSelector('[data-testid=complete]');
    const history = await ife.textContent('[data-testid=history]');
    for (const part of ['Approved', 'Not approved', 'In review (simulated)', 'On-device camera', 'five months old', 'name does not match']) {
      assert.ok(history.includes(part), 'history shows ' + part);
    }
    await ife.screenshot({path: path.join(shots, 'verify-tier3-1440.png'), fullPage: true});
    console.log('tier 3: waiting card, rejection notice dismissed, approved, history complete');

    for (const body of ife.bodies) {
      assert.ok(body.length < 1000 && !/data:|base64|image\//i.test(body), 'request body carries no image');
    }
    const stored = await ife.evaluate(async () => ({
      local: localStorage.length, session: Object.keys(sessionStorage).length,
      databases: indexedDB.databases ? (await indexedDB.databases()).length : 0,
    }));
    assert.deepEqual(stored, {local: 0, session: 0, databases: 0});
    console.log(`privacy: ${ife.bodies.length} request bodies, none with image data; nothing stored in the browser`);

    // ---- no camera permission: falls back to a sample, at phone width
    const tomi = await account(browser, 360, 'tomi_' + tag, 'Tomi Verify', false);
    await tomi.goto(app + '/verify');
    await samples(tomi);
    await tomi.click('[data-testid=verify-submit]');
    await tier(tomi, 'Tier 1 · Basic');
    await samples(tomi);
    await tomi.waitForSelector('input[value="DEMO-SELFIE-00"]');
    await tomi.check('input[value="DEMO-SELFIE-00"]');
    await tomi.click('button:has-text("Start camera")');
    await status(tomi, 'sample selfie is selected');
    assert.ok(await tomi.isChecked('input[value="DEMO-SELFIE-01"]'));
    await tomi.check('input[value="DEMO-SELFIE-02"]');
    await tomi.click('[data-testid=verify-submit]');
    await status(tomi, 'too dark');
    await samples(tomi);
    await tomi.check('input[value="DEMO-SELFIE-01"]');
    await tomi.click('[data-testid=verify-submit]');
    await tier(tomi, 'Tier 2 · Plus');
    await noOverflow(tomi, 'verify 360 after Tier 2');
    await tomi.screenshot({path: path.join(shots, 'verify-sample-360.png'), fullPage: true});
    console.log('fallback: denied camera selects a sample, dark selfie rejected, Tier 2 at 360 px');

    for (const p of [ife, tomi]) assert.deepEqual(p.problems, [], 'no policy violations, page errors or other origins');
    console.log('M5 verify check passed. Screenshots: build/screens/m5');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exit(1); });
