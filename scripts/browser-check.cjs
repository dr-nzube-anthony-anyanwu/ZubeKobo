// Optional local regression suite. Requires playwright-core and installed Chrome.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const url = 'http://127.0.0.1:8068';
async function run() {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    console.log('Chrome', browser.version());
    const context = await browser.newContext();
    const errors = [];
    context.on('request', request => {
      if (new URL(request.url()).origin !== url) errors.push('External request');
    });
    context.on('page', page => page.on('pageerror', () => errors.push('Page error')));
    context.setDefaultTimeout(4000);
    const other = await context.newPage();
    await other.goto(url);
    await other.waitForSelector('#send:enabled');
    for (const width of [1440, 1024, 768, 360]) {
      const page = await context.newPage();
      await page.setViewportSize({ width, height: width === 1024 ? 768 : 900 });
      const key = k => page.keyboard.press(k);
      const wait = selector => page.waitForSelector(selector);
      const checkWidth = async () => assert.ok(await page.evaluate(() =>
        document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('.row, dialog[open], .wallet h2, .wallet .line, .quick')].every(
          e => e.scrollWidth <= e.clientWidth)), 'Overflow at '+width);
      async function activate(id) {
        for (let n = 0; n < 24; n++) {
          if (await page.evaluate(() => document.activeElement.id) === id) return key('Enter');
          await key('Tab');
        }
        throw Error('Keyboard cannot reach '+id);
      }
      await page.goto(url);
      await wait('#send:enabled');
      assert.match(await page.textContent('#ada'), /100,000.00/);
      await page.screenshot({path:'build/wallet-'+width+'.png',fullPage:true});
      await checkWidth();
      await activate('q3');
      await activate('send');
      assert.match(await page.textContent('#review'), /Simulation only/);
      await key('Enter');
      assert.ok(await page.isVisible('#review'), 'Repeated Enter should leave review open');
      await key('Escape');
      await activate('send');
      await activate('edit');
      assert.equal(await page.locator('#entries .row').count(),0);
      await activate('send');
      await activate('confirm');
      await wait('#receipt[open]');
      await checkWidth();
      const ref = await page.textContent('#reference');
      assert.match(await page.textContent('#paid'), /20,000.00/);
      await page.emulateMedia({media:'print'});
      assert.equal(await page.locator('header:visible, main:visible, button:visible').count(),0);
      assert.ok(await page.isVisible('#reference'));
      await page.screenshot({path:'build/print-'+width+'.png'});
      await page.pdf({path:'build/receipt-'+width+'.pdf'});
      await page.emulateMedia({media:'screen'});
      await activate('done');
      for (let n=0; n<20 && !await page.locator('#entries button:focus').count(); n++)
        await key('Tab');
      assert.equal(await page.locator('#entries button:focus').count(),1);
      await key('Enter');
      assert.equal(await page.textContent('#reference'),ref);
      await activate('done');
      await page.fill('#amount','300');
      await activate('tech');
      await activate('replay');
      await wait('#proofStatus:text("Replay")');
      await checkWidth();
      assert.match(await page.textContent('#ada'), /80,000.00/);
      assert.match(await page.textContent('#emeka'), /50,000.00/);
      assert.match(await page.textContent('#total'), /130,000.00/);
      assert.ok((await page.textContent('#journal')).includes(ref.slice(0,8)));
      await activate('closeTech');
      async function send(amount) {
        await page.fill('#amount',amount);
        await key('Enter');
        await activate('confirm');
      }
      await send('90000');
      await wait('#status:text("Declined")');
      await page.fill('#amount','0.001');
      await key('Enter');
      await wait('#status:text("decimals")');
      assert.equal(await page.locator('#entries .row').count(),1);
      await send('0.01');
      await wait('#receipt[open]');
      await activate('done');
      assert.match(await page.textContent('#ada'), /79,999.99/);
      assert.match(await page.textContent('#emeka'), /50,000.01/);
      await activate('reset');
      await key('Enter');
      assert.ok(await page.isVisible('#restart'), 'Repeated Enter should leave reset open');
      await activate('no');
      assert.equal(await page.locator('#entries .row').count(),2);
      await activate('reset');
      await activate('yes');
      await wait('#send:enabled');
      assert.equal(await page.locator('#entries .row').count(),0);
      assert.match(await page.textContent('#ada'), /100,000.00/);
      assert.match(await other.textContent('#ada'), /100,000.00/);
      console.log('PASS | wallet flow',width);
      if (width === 360) {
        await page.route('**/send', async route => {
          await route.fetch();
          await route.abort();
        }, {times:1});
        await send('20000');
        await wait('#retry');
        assert.ok(await page.isDisabled('#send'));
        assert.ok(await page.isDisabled('#amount'));
        await activate('retry');
        await wait('#send:enabled');
        assert.match(await page.textContent('#ada'), /80,000.00/);
        assert.equal(await page.locator('#entries .row').count(),1);
        assert.ok(await page.isVisible('#receipt'), 'Missing receipt after recovering lost reply');
        await activate('done');
        await page.route('**/send', route => route.fulfill({
          status:401, json:{error:'EXPIRED'}
        }), {times:1});
        await send('10');
        await wait('#status:text("Session expired")');
        assert.ok(await page.isDisabled('#send'));
        assert.equal(await page.locator('#entries .row').count(),0);
        await activate('reset');
        await activate('yes');
        await wait('#send:enabled');
      }
      await page.close();
    }
    assert.deepEqual(errors, []);
    console.log('PASS | lost reply, local requests only, no page errors');
  } finally {
    await browser.close();
  }
}
run().catch(error => {console.error(error); process.exitCode=1;});
