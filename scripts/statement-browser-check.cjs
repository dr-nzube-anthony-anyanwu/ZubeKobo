// Phase G Chrome check: saved recipients, the unified statement with filters, a printable and a CSV
// statement, and the notifications inbox, through the real pages only. Creates two fictional accounts.
// Never logs cookies, tokens, passwords or response bodies.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const origin = 'http://127.0.0.1:8080';

async function signup(browser, username, display, viewport) {
  const context = await browser.newContext({viewport, acceptDownloads: true});
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  page.errors = 0;
  page.on('pageerror', () => page.errors++);
  context.on('request', r => { if (!['http:', 'https:'].includes(new URL(r.url()).protocol)) return;
    if (new URL(r.url()).origin !== origin) page.errors++; });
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
  await page.waitForFunction(() => document.getElementById('tierBadge').textContent !== '—');
  return page;
}

const has = (page, id, part) => page.waitForFunction(([i, p]) => document.getElementById(i).textContent.includes(p), [id, part]);

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  let ada;
  try {
    ada = await signup(browser, 'ada_' + tag, 'Ada Statement', {width: 1440, height: 900});
    const bisi = await signup(browser, 'bisi_' + tag, 'Bisi Inbox', {width: 390, height: 844});
    const bisiRef = (await bisi.textContent('#reference')).trim();

    await ada.check('input[value="DEMO-ID-01"]');
    await ada.click('#setupSubmit');
    await ada.waitForFunction(() => document.getElementById('tierBadge').textContent === 'Tier 1 · Basic');

    // ---- save a recipient and send to them from the list
    assert.ok(await ada.isHidden('#savedPick'), 'no saved recipients yet');
    await ada.click('#recipientsBox summary');
    await ada.fill('#saveReference', bisiRef.toLowerCase());
    await ada.fill('#saveNickname', 'Bisi from school');
    await ada.click('#saveRecipient');
    await has(ada, 'status', 'Saved Bisi from school');
    await has(ada, 'recipientList', 'Bisi Inbox');
    await ada.waitForSelector('#savedPick', {state: 'visible'});
    await ada.selectOption('#savedRecipient', bisiRef);
    assert.equal(await ada.inputValue('#recipient'), bisiRef);
    await ada.fill('#amount', '5,000');
    await ada.click('#reviewSubmit');
    await ada.waitForSelector('#reviewDialog[open]');
    await ada.click('#confirmSend');
    await ada.waitForSelector('#receiptDialog[open]');
    await ada.click('#receiptDone');

    // ---- one statement, newest first, with filters and search
    await has(ada, 'entries', 'To Bisi Inbox');
    const entries = await ada.textContent('#entries');
    assert.ok(entries.indexOf('To Bisi Inbox') < entries.indexOf('Welcome credit'), 'newest first');
    await ada.selectOption('#filterGroup', 'TRANSFERS');
    await ada.click('#applyFilters');
    // The list is cleared before new results arrive, so wait for the filtered result itself.
    await ada.waitForFunction(() => document.querySelectorAll('#entries .line-item').length === 1
      && !document.getElementById('entries').textContent.includes('Welcome credit'));
    await ada.click('#clearFilters');
    await has(ada, 'entries', 'Welcome credit');
    await ada.fill('#filterText', '5,000');
    await ada.click('#applyFilters');
    await ada.waitForFunction(() => document.querySelectorAll('#entries .line-item').length === 1);
    await ada.fill('#filterText', 'nobody-here');
    await ada.click('#applyFilters');
    await ada.waitForSelector('#empty', {state: 'visible'});
    await ada.click('#clearFilters');
    await has(ada, 'entries', 'Welcome credit');
    await ada.click('#entries button.line-item');
    await ada.waitForSelector('#receiptDialog[open]');
    await ada.click('#receiptDone');

    // ---- printable statement for this month: only the statement prints
    await ada.evaluate(() => {
      window.print = () => { window.printedWithClass = document.body.classList.contains('printing-statement'); };
    });
    await ada.click('#printStatement');
    await ada.waitForFunction(() => window.printedWithClass !== undefined);
    assert.equal(await ada.evaluate(() => window.printedWithClass), true, 'statement print mode during print');
    await ada.emulateMedia({media: 'print'});
    const printed = await ada.evaluate(() => {
      document.body.classList.add('printing-statement');
      // Rendered boxes, not the element's own display value: a hidden parent hides its children.
      const visible = id => document.getElementById(id).getClientRects().length > 0;
      const result = {statement: visible('printable'), list: visible('entries'), send: visible('sendForm')};
      document.body.classList.remove('printing-statement');
      return result;
    });
    assert.deepEqual(printed, {statement: true, list: false, send: false});
    await ada.emulateMedia({media: 'screen'});
    const sheet = await ada.textContent('#printable');
    for (const part of ['Simulated account statement', 'Opening balance ₦0.00', 'Closing balance ₦95,000.00',
      'To Bisi Inbox', 'not an official bank statement']) assert.ok(sheet.includes(part), part);

    // ---- CSV download with a statement header and spreadsheet-safe cells
    const [download] = await Promise.all([ada.waitForEvent('download'), ada.click('#downloadStatement')]);
    assert.match(download.suggestedFilename(), /^zubekobo-statement-\d{4}-\d{2}-01-to-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = fs.readFileSync(await download.path(), 'utf8');
    assert.ok(csv.includes('Not an official bank statement'));
    assert.ok(csv.includes('"To Bisi Inbox"') && csv.includes('"-5000.00"') === false && csv.includes("\"'-5000.00\""),
      'negative amounts are quoted so spreadsheets do not treat them as formulas');
    assert.ok(csv.includes('"Closing balance NGN","95000.00"'));
    await ada.screenshot({path: 'build/statement-1440.png', fullPage: true});

    // ---- the recipient's inbox
    await bisi.reload();
    await bisi.waitForSelector('#inboxCount', {state: 'visible'});
    assert.equal((await bisi.textContent('#inboxCount')).trim(), '1');
    await bisi.click('#inboxButton');
    await has(bisi, 'messages', 'You received ₦5,000.00 · From Ada Statement');
    await bisi.screenshot({path: 'build/inbox-390.png', fullPage: true});
    await bisi.click('#messages button:has-text("Mark as read")');
    await bisi.waitForSelector('#inboxCount', {state: 'hidden'});
    await has(bisi, 'entries', 'From Ada Statement');
    assert.ok(await bisi.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no overflow at 390');

    // ---- remove the saved recipient
    await ada.click('#recipientList button:has-text("Remove")');
    await has(ada, 'status', 'Removed Bisi from school');
    await ada.waitForSelector('#savedPick', {state: 'hidden'});

    assert.equal(ada.errors + bisi.errors, 0, 'no page errors or outside requests');
    console.log('PASS | saved recipient, send from list, unified statement, filters and search, print and CSV statement, inbox and read');
  } catch (failure) {
    if (ada) await ada.screenshot({path: 'build/statement-failure.png', fullPage: true}).catch(() => {});
    throw failure;
  } finally {
    await browser.close();
  }
}

run().catch(failure => {
  console.error('FAIL |', failure.message);
  process.exitCode = 1;
});
