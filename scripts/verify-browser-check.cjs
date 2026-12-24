// Phase C Chrome check: Verify Tier 2 camera and sample paths, Tier 3 simulated review, notices and history.
// Uses Chrome's synthetic fake camera, never a real one. Creates two fictional accounts per run.
// Proves that no request body carries image data and nothing is left in browser storage.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const origin = 'http://127.0.0.1:8080';

async function account(browser, username, display, camera) {
  const context = await browser.newContext({viewport: {width: 1440, height: 900}});
  if (camera) await context.grantPermissions(['camera'], {origin});
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  page.errors = 0;
  page.bodies = [];
  page.on('pageerror', () => page.errors++);
  page.on('request', r => {
    if (new URL(r.url()).origin !== origin) page.errors++;
    const body = r.postData();
    if (body) page.bodies.push(body);
  });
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
  await page.waitForFunction(() => document.getElementById('setupTitle').textContent.includes('Finish setup'));
  await page.check('input[value="DEMO-ID-01"]');
  await page.click('#setupSubmit');
  await page.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 1 · Basic');
  await page.waitForFunction(() => document.getElementById('setupTitle').textContent.includes('Tier 2'));
  return page;
}

const status = (page, part) => page.waitForFunction(p => document.getElementById('status').textContent.includes(p), part);

async function run() {
  // A synthetic test pattern stands in for a camera. Permission is still required per site.
  const browser = await chromium.launch({channel: 'chrome', args: ['--use-fake-device-for-media-stream']});
  const tag = crypto.randomBytes(3).toString('hex');
  try {
    // ---- Tier 2 with the on-device camera ----
    const ife = await account(browser, 'ife_' + tag, 'Ife Check', true);
    assert.ok(await ife.isChecked('input[value="DEMO-SELFIE-01"]'), 'a sample is the default');
    assert.ok(await ife.isHidden('#camera'));
    await ife.check('input[value="DEMO-SELFIE-00"]');
    await ife.waitForSelector('#camera', {state: 'visible'});
    await ife.click('#setupSubmit');
    await status(ife, 'capture a picture first');
    await ife.click('#startCamera');
    await ife.waitForFunction(() => { const v = document.getElementById('preview'); return !v.hidden && v.readyState >= 2; });
    await ife.screenshot({path: 'build/verify-camera-1440.png', fullPage: true});
    await ife.click('#capture');
    await ife.waitForSelector('#snapshot', {state: 'visible'});
    assert.ok(await ife.evaluate(() => document.getElementById('preview').srcObject === null), 'camera stops after capture');
    await ife.click('#retake');
    await ife.waitForFunction(() => document.getElementById('preview').readyState >= 2);
    await ife.click('#capture');
    await ife.click('#setupSubmit');
    await status(ife, 'Tier 2');
    await ife.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 2 · Plus');
    assert.ok(await ife.evaluate(() => document.getElementById('snapshot').width === 0), 'picture erased after submit');
    assert.ok((await ife.textContent('#perPayment')).includes('100,000.00'));

    // ---- Tier 3: stale bill is rejected by the simulated reviewer, then a matching bill is approved ----
    await ife.waitForFunction(() => document.getElementById('setupTitle').textContent.includes('Tier 3'));
    await ife.check('input[value="DEMO-ADDR-01"]');
    await ife.check('input[value="DEMO-BILL-02"]');
    await ife.click('#setupSubmit');
    await status(ife, 'reviewer (simulated)');
    await ife.waitForSelector('#openApplication', {state: 'visible'});
    await ife.screenshot({path: 'build/verify-review-1440.png', fullPage: true});
    await ife.waitForFunction(() => document.getElementById('notices').textContent.includes('more than three months'),
      null, {timeout: 90000});
    assert.equal(await ife.textContent('#tierBadge'), 'Tier 2 · Plus', 'old tier kept after rejection');
    await ife.click('#notices button');
    await ife.waitForFunction(() => document.getElementById('notices').childElementCount === 0);
    await ife.check('input[value="DEMO-ADDR-01"]');
    await ife.check('input[value="DEMO-BILL-01"]');
    await ife.click('#setupSubmit');
    await ife.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 3 · Enhanced',
      null, {timeout: 90000});
    assert.equal(await ife.textContent('#setupTitle'), 'Highest tier reached');
    await ife.click('#historyBox summary');
    const history = await ife.textContent('#history');
    for (const part of ['Approved', 'Not approved', 'In review (simulated)', 'On-device camera', 'five months old']) {
      assert.ok(history.includes(part), 'history shows ' + part);
    }
    await ife.screenshot({path: 'build/verify-tier3-1440.png', fullPage: true});

    // Nothing the page sent or kept contains image data.
    for (const body of ife.bodies) {
      assert.ok(body.length < 1000 && !/data:|base64|image\//i.test(body), 'request body carries no image');
    }
    const stored = await ife.evaluate(async () => ({
      local: localStorage.length, session: Object.keys(sessionStorage).length,
      databases: indexedDB.databases ? (await indexedDB.databases()).length : 0
    }));
    assert.deepEqual(stored, {local: 0, session: 0, databases: 0});

    // ---- No camera permission: the page falls back to a sample, at phone width ----
    const tomi = await account(browser, 'tomi_' + tag, 'Tomi Check', false);
    await tomi.setViewportSize({width: 360, height: 800});
    await tomi.check('input[value="DEMO-SELFIE-00"]');
    await tomi.click('#startCamera');
    await status(tomi, 'sample selfie is selected');
    assert.ok(await tomi.isChecked('input[value="DEMO-SELFIE-01"]'));
    await tomi.check('input[value="DEMO-SELFIE-02"]');
    await tomi.click('#setupSubmit');
    await status(tomi, 'too dark');
    await tomi.check('input[value="DEMO-SELFIE-01"]');
    await tomi.click('#setupSubmit');
    await tomi.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 2 · Plus');
    assert.ok(await tomi.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no overflow at 360');
    await tomi.screenshot({path: 'build/verify-sample-360.png', fullPage: true});

    assert.equal(ife.errors + tomi.errors, 0, 'page errors or off-origin requests');
    console.log('PASS | camera capture, retake and erase, denied camera fallback, Tier 2 and 3, simulated review, notices, history, no image data sent or stored');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error('FAIL |', error.message); process.exit(1); });
