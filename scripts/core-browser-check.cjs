// Local PostgreSQL simulation only. Never log headers, response bodies or browser storage.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const origin = 'http://127.0.0.1:8080';
const url = origin + '/wallet.html';

async function run() {
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const context = await browser.newContext();
    context.setDefaultTimeout(12000);
    let errors = 0;
    context.on('page', page => page.on('pageerror', () => errors++));
    context.on('request', r => { if (new URL(r.url()).origin !== origin) errors++; });
    const page = await context.newPage();
    const click = id => page.locator('#' + id).click();
    const wait = selector => page.waitForSelector(selector);
    const check = async (id, part) => assert.ok((await page.textContent('#' + id)).includes(part), id);
    const ready = async () => { await wait('#send:enabled'); };
    const fits = async () => assert.ok(await page.evaluate(() =>
      document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll('.row,dialog[open],.wallet h2,.quick')].every(n => n.scrollWidth <= n.clientWidth + 1)));
    await page.goto(url);
    await ready();
    await check('ada','100,000.00');
    for (const width of [1440, 768, 360]) {
      await page.setViewportSize({width,height:900});
      await fits();
      await page.screenshot({path:'build/core-'+width+'.png', fullPage:true});
      await click('send');
      await page.keyboard.press('Enter');
      await wait('#review[open]');
      await fits();
      await click('edit');
    }
    let submissions = 0;
    page.on('request', r => { if (r.url() === origin + '/api/v1/transfers') submissions++; });
    await page.evaluate(() => {
      Storage.prototype.setItem = () => { throw new DOMException('Storage full', 'QuotaExceededError'); };
    });
    await click('send');
    await click('confirm');
    await check('status','Nothing was sent');
    await page.reload();
    await ready();
    assert.equal(submissions, 0);
    console.log('PASS unavailable retry storage blocks submission');
    await page.fill('#amount','1.005');
    await click('send');
    await check('status','decimal');
    await page.fill('#amount','100000.01');
    await click('send');
    await click('confirm');
    await ready();
    await check('status','Insufficient');
    await check('ada','100,000.00');
    assert.equal(await page.locator('#entries button').count(),0);
    console.log('PASS layouts, keyboard review, edit, validation and decline');

    await click('q3');
    await click('send');
    await check('preview','20,000.00');
    await click('confirm');
    await wait('#receipt[open]');
    await fits();
    await check('paid','20,000.00');
    await check('ada','80,000.00');
    const reference = await page.textContent('#reference');
    assert.match(reference,/^[0-9a-f-]{36}$/);
    await page.screenshot({path:'build/core-receipt.png'});
    await page.pdf({path:'build/core-receipt.pdf'});
    await click('done');
    await page.reload();
    await ready();
    await check('ada','80,000.00');
    await page.locator('#entries button').first().click();
    await wait('#receipt[open]');
    assert.equal(await page.textContent('#reference'),reference);
    await click('done');
    await click('tech');
    await click('inspect');
    await wait('#journal p');
    await check('journal','20,000.00');
    await check('emeka','50,000.00');
    await click('closeTech');
    console.log('PASS posting, printed receipt PDF, reload, activity and ledger');

    let posted = false;
    await page.route('**/api/v1/transfers', async route => {
      const response = await route.fetch();
      posted = response.status() === 201;
      await route.abort();
    }, {times:1});
    await page.fill('#amount','0.01');
    await click('send');
    await click('confirm');
    await wait('#retry:visible');
    assert.ok(posted);
    await page.reload();
    await wait('#retry:visible');
    await click('retry');
    await wait('#receipt[open]');
    await check('paid','0.01');
    await click('done');
    await check('ada','79,999.99');
    assert.equal(await page.locator('#entries button').count(),2);
    console.log('PASS lost reply, reload and idempotent recovery');

    const other = await browser.newPage();
    await other.clock.install();
    await other.goto(url);
    await other.waitForSelector('#send:enabled');
    assert.ok((await other.textContent('#ada')).includes('100,000.00'));
    assert.equal(await other.locator('#entries button').count(),0);
    await other.clock.fastForward(31 * 60 * 1000);
    await other.waitForSelector('#retry:visible');
    assert.equal(await other.textContent('#ada'),'—');
    const tab = await context.newPage();
    await tab.goto(url);
    await tab.waitForSelector('#send:enabled');
    await click('reset');
    await click('no');
    await check('ada','79,999.99');
    await click('reset');
    await click('yes');
    await ready();
    await check('ada','100,000.00');
    await tab.waitForSelector('#retry:visible');
    assert.equal(await tab.locator('#entries button').count(),0);
    assert.equal(await page.locator('#entries button').count(),0);
    await context.clearCookies();
    await click('send');
    await click('confirm');
    await wait('#retry:visible');
    await check('ada','—');
    await check('status','expired');
    assert.equal(errors,0);
    console.log('PASS independent browser, expiry timer, reset, stale tab and missing session');
  } finally {
    await browser.close();
  }
}
run().catch(error => {
  console.error(error.name, error.message.split('\n')[0].slice(0,120),
    error.stack.split('\n').find(line => line.includes('core-browser-check.cjs')));
  process.exitCode = 1;
});
