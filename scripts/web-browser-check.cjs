// M5 Chrome check: the customer pages at the root (homepage, sign-up, sign-in, dashboard),
// served by Java from the same origin. Creates one fictional account through the new sign-up page.
// Checks layout at 360, 768 and 1440 px, keyboard use, the story maths, fonts and the ₦ glyph,
// the Content-Security-Policy, loading/offline/ended states and that every figure on the dashboard
// equals the API reply. Saves screenshots to build/screens/m5. Never logs cookies, tokens,
// passwords or response bodies.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const origin = 'http://127.0.0.1:8080';
const app = origin;
const widths = [360, 768, 1440];
const shots = path.join(__dirname, '..', 'build', 'screens', 'm5');
fs.mkdirSync(shots, {recursive: true});
const naira = new Intl.NumberFormat('en-NG', {style: 'currency', currency: 'NGN'});

// ---- colour contrast of the token pairs the pages use (WCAG 2.x) ------------------------------
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const pairs = [
  ['ink on ivory', '#082F29', '#FAF8F2', 4.5], ['muted on ivory', '#49655D', '#FAF8F2', 4.5],
  ['muted on white', '#49655D', '#FFFFFF', 4.5], ['muted on soft', '#49655D', '#E4EFDF', 4.5],
  ['ink on lime', '#082F29', '#C1F446', 4.5], ['white on emerald', '#FFFFFF', '#063F36', 4.5],
  ['mist on emerald', '#D7E7DF', '#063F36', 4.5], ['lime on emerald', '#C1F446', '#063F36', 4.5],
  ['mist on wallet dark', '#D7E7DF', '#146452', 4.5], ['warning on white', '#854300', '#FFFFFF', 4.5],
  ['positive on white', '#1D6B3C', '#FFFFFF', 4.5], ['error on white', '#A52B33', '#FFFFFF', 4.5],
  ['focus ring on ivory', '#2069BE', '#FAF8F2', 3],
];

async function newPage(browser, width) {
  const context = await browser.newContext({viewport: {width, height: 900}});
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', e => page.problems.push('page error: ' + e.message));
  page.on('console', m => { if (/Content.Security.Policy|Refused to/i.test(m.text())) page.problems.push('CSP: ' + m.text().slice(0, 160)); });
  context.on('request', r => {
    const url = new URL(r.url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) page.problems.push('other origin: ' + url.origin);
  });
  return page;
}

async function noOverflow(page, label) {
  const [scroll, inner] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  assert.ok(scroll <= inner, `${label}: page is ${scroll}px wide in a ${inner}px window`);
}

async function shot(page, name) {
  await page.screenshot({path: path.join(shots, name + '.png'), fullPage: true});
}

// Which fonts Chrome actually used for an element's text (needs the element's own text node).
async function fontsFor(page, selector) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const {root} = await cdp.send('DOM.getDocument', {depth: -1});
  const {nodeId} = await cdp.send('DOM.querySelector', {nodeId: root.nodeId, selector});
  const {fonts} = await cdp.send('CSS.getPlatformFontsForNode', {nodeId});
  await cdp.detach();
  return fonts.map(f => f.familyName);
}

async function run() {
  for (const [label, fg, bg, min] of pairs) {
    const ratio = contrast(fg, bg);
    assert.ok(ratio >= min, `${label} contrast ${ratio.toFixed(2)} < ${min}`);
  }
  console.log('contrast: ' + pairs.length + ' token pairs meet WCAG AA');

  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  const username = 'tony_' + tag;
  const display = 'Tony ' + tag.slice(0, 3).toUpperCase();
  const password = 'harmattan mango ferry ' + crypto.randomBytes(4).toString('hex');
  const pages = [];
  try {
    // ---- homepage at three widths
    for (const width of widths) {
      const page = await newPage(browser, width); pages.push(page);
      const response = await page.goto(app);
      assert.equal(response.status(), 200);
      const csp = response.headers()['content-security-policy'] || '';
      assert.ok(csp.includes("script-src 'self'") && csp.includes("style-src 'self'") && !csp.includes('unsafe'), 'strict CSP on the customer pages');
      await page.waitForFunction(() => document.fonts.status === 'loaded');
      await page.locator('h1').waitFor();
      assert.equal((await page.textContent('h1')).replace(/\s+/g, ' ').trim(), 'Every kobo accounted for.');
      await noOverflow(page, `home ${width}`);
      await shot(page, `home-${width}`);
    }
    const home = pages[2];

    // Fonts: self-hosted Inter and Plus Jakarta Sans render text and the ₦ sign (no fallback).
    assert.ok(await home.evaluate(() => document.fonts.check('700 16px "Plus Jakarta Sans Variable"', 'Every kobo')), 'Jakarta loaded');
    assert.ok(await home.evaluate(() => document.fonts.check('16px "Inter Variable"', '₦')), 'Inter loaded');
    const heading = await fontsFor(home, '#story-title');
    assert.ok(heading.length && heading.every(f => /^Plus Jakarta Sans/.test(f)), 'story heading uses only Plus Jakarta Sans: ' + heading);
    const amount = await fontsFor(home, '[data-testid=story-available]');
    assert.ok(amount.length && amount.every(f => /^Inter/.test(f)), 'amount with ₦ uses only Inter: ' + amount);
    console.log('fonts: Plus Jakarta Sans and Inter render headings, amounts and ₦ without fallback');

    // Story v2: five moments by mouse and keyboard. 100,000 → 90,000 → 65,000 → 45,000 + 20,000 held → 65,000.
    const story = async () => [await home.textContent('[data-testid=story-available]'), await home.textContent('[data-testid=story-held]')];
    assert.deepEqual(await story(), ['₦100,000', 'Nothing held for review']);
    await home.click('button[aria-pressed]:has-text("Pay electricity")');
    assert.equal((await story())[0], '₦90,000');
    await home.focus('button[aria-pressed]:has-text("Save")');
    await home.keyboard.press('Space');
    assert.equal((await story())[0], '₦65,000');
    await home.focus('button[aria-pressed]:has-text("Send")');
    await home.keyboard.press('Enter');
    let [sum, held] = await story();
    assert.equal(sum, '₦45,000'); assert.ok(held.includes('₦20,000') && held.includes('not spent'), held);
    assert.equal(await home.evaluate(() => document.activeElement.textContent), 'Send', 'focus stays on the chosen moment');
    await home.click('button[aria-pressed]:has-text("Cancel the hold")');
    assert.deepEqual(await story(), ['₦65,000', 'Nothing held for review']);
    assert.equal(await home.getAttribute('button[aria-pressed]:has-text("Payday")', 'aria-pressed'), 'false');
    console.log('story: 100,000 → 90,000 → 65,000 → 45,000 with 20,000 held → 65,000');

    // Keyboard: skip link first, visible focus, then the logo.
    await home.goto(app);
    await home.keyboard.press('Tab');
    assert.equal(await home.evaluate(() => document.activeElement.textContent), 'Skip to content');
    assert.ok(await home.evaluate(() => document.activeElement.getBoundingClientRect().width > 0), 'skip link becomes visible');
    await home.keyboard.press('Tab');
    assert.equal(await home.evaluate(() => document.activeElement.textContent.trim()), 'ZubeKobo');
    const outline = await home.evaluate(() => getComputedStyle(document.activeElement).outlineWidth);
    assert.equal(outline, '3px', 'visible focus ring');
    const order = [];
    for (let i = 0; i < 8; i++) { await home.keyboard.press('Tab'); order.push(await home.evaluate(() => document.activeElement.textContent.trim())); }
    assert.deepEqual(order, ['Payday', 'Payments', 'Savings & loans', 'AI Insights', 'Security', 'Verify', 'Sign in', 'Create account']);
    console.log('keyboard: skip link, logo, ' + order.join(', '));

    // Every link on the homepage goes somewhere real.
    const links = await home.$$eval('a[href]', as => [...new Set(as.map(a => a.getAttribute('href')))]);
    for (const href of links) {
      const url = new URL(href, app + '/');
      if (url.hash && url.pathname === '/') {
        assert.ok(await home.$(url.hash), `section ${url.hash} exists`);
        continue;
      }
      const status = await home.evaluate(async u => (await fetch(u, {cache: 'no-store'})).status, url.pathname);
      assert.equal(status, 200, `${href} returns 200`);
    }
    console.log('links: ' + links.join(' '));

    // Mobile menu: opens, Escape closes it and returns focus.
    const small = pages[0];
    assert.ok(await small.isHidden('#site-menu'));
    await small.click('button[aria-controls=site-menu]');
    assert.equal(await small.getAttribute('button[aria-controls=site-menu]', 'aria-expanded'), 'true');
    assert.ok(await small.isVisible('#site-menu a:has-text("Payday")'));
    assert.ok(await small.isVisible('[data-testid=site-header] [data-testid=account-actions] a:has-text("Sign in")'), 'account entry stays outside the menu');
    await noOverflow(small, 'menu 360');
    await shot(small, 'home-360-menu');
    await small.keyboard.press('Escape');
    assert.ok(await small.isHidden('#site-menu'));
    assert.equal(await small.evaluate(() => document.activeElement.getAttribute('aria-controls')), 'site-menu');
    console.log('menu: opens at 360 px, Escape closes it and returns focus');

    // Reduced motion shortens animations to nothing.
    await small.emulateMedia({reducedMotion: 'reduce'});
    const duration = await small.evaluate(() => getComputedStyle(document.querySelector('.hero-phone')).transitionDuration);
    assert.ok(parseFloat(duration) < 0.001, 'reduced motion: ' + duration);
    console.log('motion: animations stop with prefers-reduced-motion');

    // 404 page for a missing file; unknown top-level addresses are refused outright (403), never guessed
    const missing = await small.goto(app + '/brand/nowhere.svg');
    assert.equal(missing.status(), 404);
    assert.equal((await small.context().request.get(app + '/nowhere')).status(), 403);
    assert.ok((await small.textContent('h1')).includes('couldn’t find'));

    // ---- sign-up through the new page
    const page = await newPage(browser, 1440); pages.push(page);
    await page.goto(app + '/signup');
    await page.fill('input[name=displayName]', display);
    await page.fill('input[name=username]', username);
    await page.fill('input[name=password]', password);
    await page.fill('input[name=confirm]', password + 'x');
    await page.click('button[type=submit]');
    await page.waitForFunction(() => document.querySelector('[role=status]').textContent.includes('do not match'));
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('role')), 'status', 'message takes focus');
    await page.fill('input[name=confirm]', password);
    await page.click('button[type=submit]');
    await page.waitForFunction(() => document.querySelector('[role=status]').textContent.includes('simulation'));
    for (const width of widths) {
      await page.setViewportSize({width, height: 900});
      await noOverflow(page, `signup ${width}`);
      await shot(page, `signup-${width}`);
    }
    await page.setViewportSize({width: 1440, height: 900});
    await page.check('#accept');
    await page.click('button[type=submit]');
    await page.waitForURL(app + '/dashboard');
    await page.waitForSelector('[data-testid=balance]');
    await page.waitForSelector('[data-testid=activity]');
    console.log('signup: validation messages, then a new account lands on the dashboard');

    // Every figure equals the API reply (read with the same cookie; GET only).
    const api = await page.evaluate(async () => {
      const get = async p => (await fetch('/api/v1/customer/' + p, {cache: 'no-store'})).json();
      const [me, limits, statement] = await Promise.all([get('me'), get('limits'), get('statement?limit=5')]);
      return {display: me.displayName, number: me.wallet.accountNumber, available: me.wallet.availableKobo,
        tier: limits.tier, titles: statement.items.map(i => i.title), deltas: statement.items.map(i => i.deltaKobo)};
    });
    assert.equal(await page.textContent('[data-testid=greeting]'), `Hi, ${api.display}.`);
    assert.equal(await page.textContent('[data-testid=balance]'), naira.format(api.available / 100));
    assert.ok((await page.textContent('[data-testid=summary]')).includes(naira.format(api.available / 100)));
    assert.match(api.number, /^[0-9]{10}$/);
    assert.equal(await page.textContent('[data-testid=account-number]'),
      `${api.number.slice(0, 3)} ${api.number.slice(3, 6)} ${api.number.slice(6)}`, 'account number shown grouped');
    assert.ok(!(await page.textContent('main')).includes(await page.evaluate(async () => (await (await fetch('/api/v1/customer/me')).json()).wallet.reference)), 'internal reference not shown');
    const activity = await page.textContent('[data-testid=activity]');
    for (const title of api.titles) assert.ok(activity.includes(title), 'activity shows ' + title);
    assert.ok(activity.includes('+' + naira.format(api.deltas[0] / 100)), 'opening credit shown as a posted credit');
    assert.equal(api.tier, 'UNVERIFIED');
    assert.ok(await page.isVisible('main a[href="/verify"]'), 'unverified customers are sent to finish setup');
    assert.ok((await page.textContent('section[aria-labelledby=goals-title]')).includes('Give your savings a name'), 'savings empty state');
    assert.ok((await page.textContent('section[aria-labelledby=loan-title]')).includes('No active loan'), 'loan empty state');
    console.log(`dashboard: greeting, ${naira.format(api.available / 100)}, account number and ${api.titles.length} activity line(s) equal the API`);

    await page.click('button[aria-pressed]:has-text("Hide balance")');
    assert.equal(await page.textContent('[data-testid=balance]'), '₦ • • • • • •');
    assert.ok(!(await page.textContent('[data-testid=activity]')).includes('₦'), 'activity amounts hidden too');
    await page.click('button[aria-pressed]:has-text("Show balance")');

    for (const width of widths) {
      await page.setViewportSize({width, height: 900});
      await page.waitForTimeout(150);
      await noOverflow(page, `dashboard ${width}`);
      await shot(page, `dashboard-${width}`);
    }
    await page.setViewportSize({width: 1440, height: 900});

    // A quick action opens the current full wallet at the right section, still signed in.
    assert.ok(await page.isVisible('main a[href="/send"]'), 'Send money stays in the new pages');
    // Every screen now lives in the new pages: nothing on the dashboard leads back to the current wallet.
    for (const inApp of ['/send', '/savings', '/loans', '/statement', '/inbox']) {
      assert.ok(await page.$(`a[href="${inApp}"]`), inApp + ' linked from the dashboard');
    }
    const legacy = await page.$$eval('a[href]', as => as.map(a => a.getAttribute('href')).filter(h => h.startsWith('/classic') || h.startsWith('/#') || h.startsWith('/index')));
    assert.deepEqual(legacy, [], 'no links to the current wallet');
    await page.click('main a[href="/statement"]');
    await page.waitForURL(app + '/statement');
    await page.waitForSelector('[data-testid=statement]');
    console.log('complete: every destination is a new page; no link leads back to the current wallet');

    // Loading and offline states (the API reply is held back, then refused).
    await page.route('**/api/v1/customer/me', route => setTimeout(() => route.continue(), 1200));
    await page.goto(app + '/dashboard');
    assert.ok(await page.isVisible('[aria-label="Loading your wallet"]'), 'loading state');
    await page.waitForSelector('[data-testid=balance]');
    await page.unroute('**/api/v1/customer/me');
    await page.route('**/api/v1/customer/me', route => route.abort('internetdisconnected'));
    await page.goto(app + '/dashboard');
    await page.waitForSelector('text=We can’t reach ZubeKobo');
    await shot(page, 'dashboard-offline-1440');
    await page.unroute('**/api/v1/customer/me');
    await page.click('button:has-text("Try again")');
    await page.waitForSelector('[data-testid=balance]');
    console.log('states: loading skeleton, offline message, Try again recovers');

    // Sign out, then the dashboard needs a sign-in again.
    await page.click('[data-signout]');
    await page.waitForURL(/\/login\?notice=signedout/);
    await page.waitForFunction(() => document.querySelector('[role=status]').textContent.includes('signed out'));
    await page.goto(app + '/dashboard');
    await page.waitForURL(app + '/login');
    for (const width of widths) {
      await page.setViewportSize({width, height: 900});
      await noOverflow(page, `login ${width}`);
      await shot(page, `login-${width}`);
    }
    await page.setViewportSize({width: 1440, height: 900});

    // Wrong password, then the right one.
    await page.fill('input[name=username]', username);
    await page.fill('input[name=password]', password + 'x');
    await page.click('button[type=submit]');
    await page.waitForFunction(() => document.querySelector('[role=status]').textContent.includes('did not match'));
    await page.fill('input[name=password]', password);
    await page.click('button[type=submit]');
    await page.waitForURL(app + '/dashboard');
    await page.waitForSelector('[data-testid=balance]');

    // A session that ends elsewhere sends the customer to sign in with a notice.
    await page.context().clearCookies();
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForURL(/\/login\?notice=ended/);
    await page.waitForFunction(() => document.querySelector('[role=status]').textContent.includes('session ended'));
    console.log('session: sign-out notice, protected dashboard, login errors, ended session');

    for (const p of pages) assert.deepEqual(p.problems, [], 'no CSP violations, page errors or other origins');
    console.log('M5 web check passed. Screenshots: build/screens/m5');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exit(1); });
