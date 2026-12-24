// Phase A Chrome check against the local core with customer accounts enabled.
// Creates one fictional account per run. Never logs cookies, tokens, passwords or response bodies.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const origin = 'http://127.0.0.1:8080';

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const suffix = crypto.randomBytes(4).toString('hex');
  const username = 'check_' + suffix;
  const password = 'river lantern copper ' + crypto.randomBytes(4).toString('hex');
  let errors = 0;
  const watch = context => {
    context.setDefaultTimeout(15000);
    context.on('page', p => p.on('pageerror', () => errors++));
    context.on('request', r => { if (new URL(r.url()).origin !== origin) errors++; });
  };
  try {
    const laptop = await browser.newContext();
    watch(laptop);
    const page = await laptop.newPage();
    const visible = id => page.waitForSelector('#' + id, {state: 'visible'});
    const text = id => page.textContent('#' + id);
    const fits = async () => assert.ok(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.wallet h2, .panel, .hero, form')].every(n => n.scrollWidth <= n.clientWidth + 1)),
      'layout overflows');
    const shots = async name => {
      for (const width of [1440, 768, 360]) {
        await page.setViewportSize({width, height: 900});
        await fits();
        await page.screenshot({path: `build/account-${name}-${width}.png`, fullPage: true});
      }
      await page.setViewportSize({width: 1440, height: 900});
    };

    // Welcome
    await page.goto(origin + '/classic');
    await visible('welcome');
    for (const label of ['Create account', 'Log in', 'Try demo']) {
      assert.ok((await page.textContent('body')).includes(label), label);
    }
    await shots('welcome');

    // Weak password is explained and creates nothing
    await page.click('#goSignup');
    await visible('signup');
    await page.fill('#displayName', 'Ngozi Check');
    await page.fill('#newUsername', username);
    await page.fill('#newPassword', 'password-password-1');
    await page.fill('#confirmPassword', 'password-password-1');
    await page.check('#accept');
    await shots('signup');
    await page.press('#confirmPassword', 'Enter');
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('too common'));
    assert.ok(await page.isVisible('#signup'));

    // Mismatched confirmation is caught in the page
    await page.fill('#newPassword', password);
    await page.fill('#confirmPassword', password + 'x');
    await page.click('#signupSubmit');
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('do not match'));

    // Successful signup signs in to the new wallet
    await page.fill('#confirmPassword', password);
    await page.click('#signupSubmit');
    await visible('dashboard');
    assert.equal(await text('greeting'), 'Welcome, Ngozi Check');
    assert.ok((await text('balance')).includes('100,000.00'), 'opening balance');
    const reference = await text('reference');
    assert.match(reference, /^ZK-[0-9A-F]{32}$/);
    assert.equal(await text('accountUsername'), username);
    await shots('wallet');

    // Hide and show balance
    await page.click('#toggleBalance');
    assert.ok(!(await text('balance')).includes('100,000'));
    await page.click('#toggleBalance');
    assert.ok((await text('balance')).includes('100,000.00'));

    // Reload keeps the login
    await page.reload();
    await visible('dashboard');
    assert.equal(await text('reference'), reference);

    // A second device signs in independently
    const phone = await browser.newContext({viewport: {width: 360, height: 800}});
    watch(phone);
    const other = await phone.newPage();
    await other.goto(origin + '/classic');
    await other.waitForSelector('#welcome', {state: 'visible'});
    await other.click('#goLogin');
    await other.fill('#username', username.toUpperCase());
    await other.fill('#password', password);
    await other.press('#password', 'Enter');
    await other.waitForSelector('#dashboard', {state: 'visible'});
    assert.equal(await other.textContent('#reference'), reference);

    // Sign out on the laptop only
    await page.click('#signout');
    await visible('welcome');
    assert.ok((await text('status')).includes('signed out'));
    await page.reload();
    await visible('welcome');
    await other.reload();
    await other.waitForSelector('#dashboard', {state: 'visible'});

    // Wrong password is generic, then return to the same wallet
    await page.click('#goLogin');
    await page.fill('#username', username);
    await page.fill('#password', password + 'x');
    await page.click('#loginSubmit');
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('did not match'));
    await page.fill('#password', password);
    await page.click('#loginSubmit');
    await visible('dashboard');
    assert.equal(await text('reference'), reference);
    assert.ok((await text('balance')).includes('100,000.00'));

    // Try demo still opens the Ada and Emeka wallet
    await page.goto(origin + '/classic');
    await visible('dashboard');
    await page.click('#dashboard a[href="/wallet.html"]');
    await page.waitForSelector('#send:enabled');
    assert.ok((await page.textContent('#ada')).includes('100,000.00'));

    assert.equal(errors, 0, 'page errors or off-origin requests');
    console.log('PASS | welcome, weak password, signup, wallet, reload, two devices, logout, login, Try demo at 1440/768/360');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error('FAIL |', error.message); process.exit(1); });
