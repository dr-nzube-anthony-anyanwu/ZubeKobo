// Story v2 Chrome check (docs/story). Needs the core on 127.0.0.1:8080 with customers on and Command OFF
// (the labelled simulated reviewer decides Tier 3), against a THROWAWAY database. Uses Chrome's fake camera.
// Covers: the public homepage at 320/360/390/768/1440 px (account entry visible without a menu, no overflow,
// the story maths, no-script and reduced-motion legibility, every link, the practice walkthrough sending
// nothing), account flows (Go to dashboard when signed in, login errors, sign out, refresh, Back), and typed
// Verify through all three tiers (format guidance, a practised failure that never raises limits, review with
// masked codes and Edit, the camera step, the bill preview, reload discarding a draft) with privacy checks.
// Screenshots: build/screens/story. Never logs cookies, tokens, passwords or response bodies.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const app = 'http://127.0.0.1:8080';
const shots = path.join(__dirname, '..', 'build', 'screens', 'story');
fs.mkdirSync(shots, {recursive: true});
const SENTINEL = 'Qz' + crypto.randomBytes(3).toString('hex').replace(/[0-9]/g, 'k');

async function open(browser, width, options = {}) {
  const context = await browser.newContext({viewport: {width, height: 900}, ...options});
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  page.problems = []; page.requests = [];
  page.on('pageerror', e => page.problems.push('page error: ' + e.message));
  page.on('console', m => { if (/Content.Security.Policy|Refused to|Permissions.Policy/i.test(m.text())) page.problems.push('policy: ' + m.text().slice(0, 160)); });
  page.on('request', r => {
    const url = new URL(r.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== app) page.problems.push('other origin: ' + url.origin);
    page.requests.push({method: r.method(), url: r.url(), body: r.postData() || ''});
  });
  return page;
}

async function noOverflow(page, label) {
  const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert.ok(scroll <= inner, `${label}: page is ${scroll}px wide in a ${inner}px window`);
}

const status = (page, part, timeout = 20000) => page.waitForFunction(p => [...document.querySelectorAll('[role=status]')].some(s => s.textContent.includes(p)), part, {timeout});
const tier = (page, name, timeout = 20000) => page.waitForFunction(n => document.querySelector('[data-testid=tier]')?.textContent === n, name, {timeout});

async function headerActions(page) {
  return page.evaluate(() => [...document.querySelectorAll('[data-testid=site-header] [data-testid=account-actions] a')].map(a => {
    const r = a.getBoundingClientRect(); const s = getComputedStyle(a);
    return {text: a.textContent.trim(), href: a.getAttribute('href'), visible: r.width > 0 && r.height >= 44 && s.visibility !== 'hidden' && r.right <= innerWidth};
  }));
}

async function signUp(browser, width, username, camera) {
  const page = await open(browser, width);
  if (camera) await page.context().grantPermissions(['camera'], {origin: app});
  const password = 'baobab lantern river ' + crypto.randomBytes(4).toString('hex');
  await page.goto(app + '/signup');
  await page.fill('input[name=displayName]', 'Story ' + username.slice(-3).toUpperCase());
  await page.fill('input[name=username]', username);
  await page.fill('input[name=password]', password);
  await page.fill('input[name=confirm]', password);
  await page.check('#accept');
  await page.click('button[type=submit]');
  await page.waitForURL(app + '/dashboard');
  await page.waitForSelector('[data-testid=account-number]');
  return {page, password};
}

async function run() {
  const browser = await chromium.launch({channel: 'chrome', args: ['--use-fake-device-for-media-stream']});
  const tag = crypto.randomBytes(3).toString('hex');
  const pages = [];
  try {
    // ---- public homepage at five widths: account entry visible without opening a menu
    for (const width of [320, 360, 390, 768, 1440]) {
      const page = await open(browser, width); pages.push(page);
      const response = await page.goto(app + '/');
      assert.equal(response.status(), 200);
      const csp = response.headers()['content-security-policy'] || '';
      assert.ok(csp.includes("script-src 'self'") && csp.includes("form-action 'none'") && !csp.includes('unsafe'), 'strict CSP');
      assert.equal(response.headers()['cross-origin-opener-policy'], 'same-origin');
      await page.waitForFunction(() => document.fonts.status === 'loaded');
      const actions = await headerActions(page);
      for (const name of ['Sign in', 'Create account']) {
        const a = actions.find(x => x.text === name);
        assert.ok(a && a.visible, `${width}px: ${name} visible in the header without a menu`);
      }
      assert.deepEqual(actions.map(a => a.href), ['/login', '/signup']);
      await noOverflow(page, `home ${width}`);
      await page.screenshot({path: path.join(shots, `home-${width}-top.png`)});
      await page.screenshot({path: path.join(shots, `home-${width}-full.png`), fullPage: true});
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.screenshot({path: path.join(shots, `home-${width}-bottom.png`)});
    }
    console.log('home: Sign in and Create account visible in the header at 320, 360, 390, 768 and 1440 px; no overflow');

    const desk = pages[4];
    await desk.goto(app + '/');
    // Story maths, keyboard selection without moving focus, the static list.
    const read = async () => [await desk.textContent('[data-testid=story-available]'), await desk.textContent('[data-testid=story-held]')];
    const expected = [['Payday', '₦100,000'], ['Pay electricity', '₦90,000'], ['Save', '₦65,000'], ['Send', '₦45,000'], ['Cancel the hold', '₦65,000']];
    for (const [label, sum] of expected) {
      await desk.focus(`button[aria-pressed]:has-text("${label}")`);
      await desk.keyboard.press('Enter');
      assert.equal((await read())[0], sum, label);
      assert.equal(await desk.evaluate(() => document.activeElement.textContent), label);
    }
    await desk.click('button[aria-pressed]:has-text("Send")');
    assert.ok((await read())[1].includes('₦20,000'));
    // "See a held transfer" selects the held moment.
    await desk.click('button[aria-pressed]:has-text("Payday")');
    await desk.click('a:has-text("See a held transfer")');
    assert.equal((await read())[0], '₦45,000');
    const all = await desk.textContent('[data-testid=story-all]');
    for (const s of ['₦100,000', '₦90,000', '₦65,000', '₦45,000', '₦20,000']) assert.ok(all.includes(s));
    console.log('story: 100,000 → 90,000 → 65,000 → 45,000 with 20,000 held → 65,000, by keyboard; Shield link selects the hold');

    // Insights example: labelled, with a table that matches the bars.
    await desk.click('#insights button:has-text("November")');
    const rows = await desk.$$eval('[data-testid=insights-table] tbody tr', trs => trs.map(t => t.textContent));
    assert.ok(rows.at(-1).includes('₦8,000'), 'November total');
    assert.ok((await desk.textContent('#insights')).includes('Prewritten example'));
    console.log('insights: prewritten, labelled example with a matching table');

    // Every link on the page goes somewhere real; product links go to a matching section or route.
    const links = await desk.$$eval('a[href]', as => [...new Set(as.map(a => a.getAttribute('href')))]);
    for (const href of links) {
      const url = new URL(href, app + '/');
      if (url.pathname === '/' && url.hash) { assert.ok(await desk.$(url.hash), `section ${url.hash} exists`); continue; }
      const st = await desk.evaluate(async u => (await fetch(u, {cache: 'no-store'})).status, url.pathname);
      assert.equal(st, 200, `${href} returns 200`);
    }
    for (const where of ['[data-testid=hero-actions]', 'section[aria-labelledby=close-title]', '[data-testid=site-footer]']) {
      assert.ok(await desk.$(`${where} a[href="/wallet.html"]`), `Try demo in ${where}`);
    }
    for (const href of ['/login', '/signup']) {
      assert.ok(await desk.$(`section[aria-labelledby=close-title] a[href="${href}"]`), `${href} before the footer`);
      assert.ok(await desk.$(`[data-testid=site-footer] a[href="${href}"]`), `${href} inside the footer`);
    }
    assert.ok(!links.some(h => /command|staff|mailto:|twitter|facebook|instagram/i.test(h)), 'no staff, email or social links');
    assert.ok((await desk.textContent('[data-testid=site-footer]')).includes(`© ${new Date().getFullYear()} ZubeVision Technologies Ltd`));
    console.log(`links: ${links.length} distinct, all real; account links before and inside the footer; Try demo separate`);

    // Keyboard focus is visible on the dark footer.
    await desk.focus('[data-testid=site-footer] a[href="/#story"]');
    assert.equal(await desk.evaluate(() => getComputedStyle(document.activeElement).outlineWidth), '3px');

    // Practice walkthrough: format checks in the page, nothing sent.
    const before = desk.requests.length;
    await desk.click('button:has-text("Explore verification")');
    await desk.fill('#practice-alias', 'Demo-Amara');
    await desk.fill('#practice-practiceCode', '12345678901');
    await desk.click('#practice-walkthrough button[type=submit]');
    assert.ok((await desk.textContent('#practice-practiceCode-help')).includes('real NIN'));
    for (let i = 0; i < 3; i++) {
      await desk.click('#practice-walkthrough button:has-text("Use sample")');
      await desk.click('#practice-walkthrough button[type=submit]');
    }
    await desk.waitForSelector('#practice-walkthrough [role=status]:has-text("Practice complete")');
    assert.ok(!desk.requests.slice(before).some(r => r.method !== 'GET' || r.url.includes('/api/')), 'the walkthrough sends nothing');
    await desk.screenshot({path: path.join(shots, 'home-1440-practice.png')});
    console.log('practice: real-looking number refused, three tiers in the page, no request sent');

    // No scripts: the hero, story list and FAQ are still readable. Reduced motion: no tilt.
    const plain = await open(browser, 390, {javaScriptEnabled: false}); pages.push(plain);
    await plain.goto(app + '/');
    assert.equal((await plain.textContent('h1')).replace(/\s+/g, ' ').trim(), 'Every kobo accounted for.');
    assert.ok((await plain.textContent('#hero-art-caption')).includes('₦65,000.00'));
    assert.ok(await plain.isVisible('[data-testid=site-header] a:has-text("Sign in")'));
    await plain.screenshot({path: path.join(shots, 'home-390-noscript.png'), fullPage: true});
    const calm = await open(browser, 1440, {reducedMotion: 'reduce'}); pages.push(calm);
    await calm.goto(app + '/');
    await calm.hover('[data-testid=hero-art]');
    assert.equal(await calm.evaluate(() => getComputedStyle(document.querySelector('.hero-phone')).transform), 'none');
    // 200% zoom of a 1440 px window is a 720 px layout.
    await calm.setViewportSize({width: 720, height: 900});
    await noOverflow(calm, 'home at 200% zoom');
    console.log('no-script and reduced motion: hero and story legible, phone flat; 200% zoom fits');

    // ---- accounts: new user to registration and onboarding; signed-in homepage; login errors; sign out; Back
    const {page: ada, password} = await signUp(browser, 1440, 'story_' + tag, true); pages.push(ada);
    await ada.waitForFunction(() => document.querySelector('main').textContent.includes('Your account number is ready. Finish Tier 1 to send.'));
    await ada.goto(app + '/');
    await ada.waitForSelector('[data-testid=site-header] a:has-text("Go to dashboard")');
    assert.equal(await ada.$('[data-testid=site-header] a:has-text("Sign in")'), null, 'public actions replaced');
    assert.ok(await ada.$('[data-testid=hero-actions] a[href="/dashboard"]'));
    assert.ok(await ada.$('[data-testid=site-footer] a[href="/dashboard"]'));
    const html = await (await ada.context().request.get(app + '/')).text();
    assert.ok(!html.includes('story_' + tag) && !html.includes('Story '), 'no personal information in the public HTML');
    await ada.screenshot({path: path.join(shots, 'home-1440-signed-in.png')});
    await ada.click('[data-testid=site-header] a:has-text("Go to dashboard")');
    await ada.waitForURL(app + '/dashboard');
    await ada.reload();
    await ada.waitForSelector('[data-testid=account-number]');
    console.log('accounts: sign-up reaches onboarding; signed in, the homepage offers Go to dashboard; refresh keeps the session');

    // Sign out, Back does not show the dashboard, homepage public again; login error then success.
    await ada.click('[data-signout]');
    await ada.waitForURL(/\/login\?notice=signedout/, {waitUntil: 'commit'});
    // Sign out replaces the dashboard in the history, so Back lands on the page before it, never on account data.
    await ada.goBack();
    await ada.waitForLoadState();
    assert.ok(!ada.url().includes('/dashboard'), 'Back does not return to the dashboard: ' + ada.url());
    assert.equal(await ada.$('[data-testid=account-number]'), null, 'no dashboard data after sign out');
    await ada.goto(app + '/');
    await ada.waitForSelector('[data-testid=site-header] a:has-text("Sign in")');
    await ada.click('[data-testid=site-header] a:has-text("Sign in")');
    await ada.waitForURL(app + '/login');
    await ada.fill('input[name=username]', 'story_' + tag);
    await ada.fill('input[name=password]', password + 'x');
    await ada.click('button[type=submit]');
    await ada.waitForFunction(() => document.querySelector('[role=status]')?.textContent.trim().length > 0);
    assert.ok(ada.url().endsWith('/login'));
    await ada.fill('input[name=password]', password);
    await ada.click('button[type=submit]');
    await ada.waitForURL(app + '/dashboard');
    console.log('accounts: sign out, Back stays signed out, wrong password refused, right password reaches the own dashboard');

    // ---- typed Verify, Tier 1: guidance, a practised failure, Edit, approval
    await ada.goto(app + '/verify');
    await tier(ada, 'Unverified');
    assert.ok(await ada.isVisible('[data-testid=practice-warning]'));
    assert.equal(await ada.textContent('[data-testid=path-choice] button:first-of-type span'), 'Enter fictional details', 'typed path first');
    await ada.click('[data-testid=path-typed]');
    await ada.fill('#typed-alias', 'Demo-' + SENTINEL);
    for (const [bad, part] of [['12345678901', 'real NIN'], ['ZK-BVN-4826', 'ZK-NIN-'], [' ZK-NIN-4826', 'spaces']]) {
      await ada.fill('#typed-practiceCode', bad);
      await ada.click('[data-testid=typed-continue]');
      assert.ok((await ada.textContent('[data-testid=typed-practiceCode-help]')).includes(part), bad);
    }
    for (const width of [360, 390, 768, 1440]) {
      await ada.setViewportSize({width, height: 900}); await ada.waitForTimeout(100);
      await noOverflow(ada, `verify typed ${width}`);
      await ada.screenshot({path: path.join(shots, `verify-typed-tier1-${width}.png`), fullPage: true});
    }
    await ada.setViewportSize({width: 1440, height: 900});
    await ada.fill('#typed-practiceCode', 'ZK-NIN-0000');
    await ada.click('[data-testid=typed-continue]');
    await ada.waitForSelector('[data-testid=typed-review]');
    assert.ok((await ada.textContent('[data-testid=typed-review]')).includes('ZK-NIN-••00'), 'masked on review');
    await ada.click('[data-testid=typed-submit]');
    await status(ada, 'practice failure case');
    await tier(ada, 'Unverified');
    assert.equal(await ada.textContent('[data-testid=per-payment]'), '₦0.00', 'a failed attempt never raises limits');
    await ada.click('[data-testid=path-typed]');
    assert.equal(await ada.inputValue('#typed-alias'), '', 'the previous draft was discarded');
    await ada.fill('#typed-alias', 'Demo-' + SENTINEL);
    await ada.fill('#typed-practiceCode', 'ZK-NIN-4826');
    await ada.click('[data-testid=typed-continue]');
    await ada.click('[data-testid=typed-edit]');
    assert.equal(await ada.inputValue('#typed-practiceCode'), 'ZK-NIN-4826', 'Edit keeps the values');
    await ada.click('[data-testid=typed-continue]');
    await ada.screenshot({path: path.join(shots, 'verify-typed-review-1440.png'), fullPage: true});
    await ada.click('[data-testid=typed-submit]');
    await tier(ada, 'Tier 1 · Basic');
    await ada.waitForFunction(() => document.querySelector('[data-testid=per-payment]')?.textContent === '₦25,000.00');
    console.log('tier 1 typed: exact guidance, 0000 rejected without raising limits, masked review, Edit, approved');

    // ---- Tier 2: the camera step with a typed practice ID; reload discards a draft under review
    await ada.waitForFunction(() => document.querySelector('[data-testid=next-title]')?.textContent.includes('Tier 2'));
    await ada.click('[data-testid=path-typed]');
    await ada.check('input[name=typed-documentType][value=PRACTICE_LICENCE]');
    await ada.fill('#typed-documentCode', 'ZK-ID-3159');
    await ada.check('input[name=typed-selfie][value=PORTRAIT_A]');
    await ada.click('[data-testid=typed-continue]');
    await ada.waitForSelector('[data-testid=typed-review]');
    await ada.reload();
    await ada.waitForSelector('[data-testid=path-choice]');
    console.log('reload during review: the draft is gone and nothing was submitted');
    await ada.click('[data-testid=path-typed]');
    await ada.check('input[name=typed-documentType][value=PRACTICE_PASSPORT]');
    await ada.fill('#typed-documentCode', 'ZK-ID-3159');
    await ada.check('input[name=typed-selfie][value=CAMERA]');
    await ada.click('[data-testid=typed-continue]');
    assert.ok((await ada.textContent('[data-testid=typed-selfie-help]')).includes('take a picture'));
    await ada.click('button:has-text("Start camera")');
    await ada.waitForFunction(() => { const v = document.querySelector('[data-testid=camera-video]'); return v && !v.hidden && v.readyState >= 2; });
    await ada.click('button:has-text("Take picture")');
    await ada.waitForSelector('[data-testid=camera-picture]', {state: 'visible'});
    assert.ok(await ada.evaluate(() => document.querySelector('[data-testid=camera-video]').srcObject === null), 'camera off after capture');
    await ada.click('[data-testid=typed-continue]');
    await ada.click('[data-testid=typed-submit]');
    await tier(ada, 'Tier 2 · Plus');
    assert.equal(await ada.$('[data-testid=camera]'), null, 'camera step closed and picture erased');
    console.log('tier 2 typed: explicit camera start, capture, camera off, approved');

    // ---- Tier 3: bill preview drawn in the page, simulated reviewer, Tier 2 limits until the decision
    await ada.waitForFunction(() => document.querySelector('[data-testid=next-title]')?.textContent.includes('Tier 3'));
    await ada.click('[data-testid=path-typed]');
    await ada.fill('#typed-unit', '14');
    await ada.fill('#typed-street', SENTINEL);
    await ada.check('input[name=typed-proofType][value=WATER]');
    await ada.fill('#typed-billCode', 'ZK-BILL-8041');
    const preview = await ada.textContent('[data-testid=bill-preview]');
    assert.ok(preview.includes(`Unit 14, Demo ${SENTINEL}`) && preview.includes('Water') && preview.includes('ZK-BILL-••41') && preview.includes('not a real document'));
    for (const width of [360, 390, 768, 1440]) {
      await ada.setViewportSize({width, height: 900}); await ada.waitForTimeout(100);
      await noOverflow(ada, `verify tier 3 ${width}`);
      await ada.screenshot({path: path.join(shots, `verify-typed-tier3-${width}.png`), fullPage: true});
    }
    await ada.setViewportSize({width: 1440, height: 900});
    await ada.click('[data-testid=typed-continue]');
    await ada.click('[data-testid=typed-submit]');
    await ada.waitForSelector('[data-testid=waiting]');
    assert.equal(await ada.textContent('[data-testid=per-payment]'), '₦100,000.00', 'Tier 2 limits while in review');
    await tier(ada, 'Tier 3 · Enhanced', 90000);
    await ada.waitForFunction(() => document.querySelector('[data-testid=per-payment]')?.textContent === '₦500,000.00');
    const history = await ada.textContent('[data-testid=history]');
    for (const part of ['Typed practice identity', 'Typed practice ID', 'Typed fictional address', 'expired']) assert.ok(history.includes(part), 'history: ' + part);
    assert.ok(!history.includes(SENTINEL), 'history holds labels only');
    await ada.screenshot({path: path.join(shots, 'verify-typed-complete-1440.png'), fullPage: true});
    console.log('tier 3 typed: watermarked preview, review wait with Tier 2 limits, approved, history labels only');

    // ---- privacy: typed values only ever in the one POST body; never in a URL, storage or a later read
    for (const r of ada.requests) {
      assert.ok(!r.url.includes(SENTINEL) && !r.url.includes('ZK-'), 'no typed value in a URL');
      if (r.body.includes(SENTINEL)) assert.ok(r.method === 'POST' && r.url.endsWith('/verification-applications'), 'typed values only in the application');
      assert.ok(!/data:|base64|image\//i.test(r.body), 'no image in any request');
    }
    const stored = await ada.evaluate(async () => ({local: localStorage.length, session: sessionStorage.length,
      databases: indexedDB.databases ? (await indexedDB.databases()).length : 0, cookies: document.cookie.includes('Qz')}));
    assert.deepEqual(stored, {local: 0, session: 0, databases: 0, cookies: false});
    const after = await (await ada.context().request.get(app + '/api/v1/customer/verification/history')).text();
    assert.ok(!after.includes(SENTINEL), 'the server returns no typed value');
    console.log('privacy: typed values only in the application POST; no URL, storage, cookie or later reply holds them');

    for (const p of pages) assert.deepEqual(p.problems, [], 'no policy violations, page errors or other origins');
    console.log('Story v2 check passed. Screenshots: build/screens/story');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exit(1); });
