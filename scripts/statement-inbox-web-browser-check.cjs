// M5 slice 6 Chrome check: statement, inbox and saved recipients in the new pages, with the real Go
// simulator for one bill. Creates two fictional accounts; the sender's display name starts with "=" to
// prove the CSV neutralises formulas. Covers saving recipients by number (duplicate, own, unknown),
// sending from the list, removing, the statement newest first with filters and search, opening receipts
// and bills from it, the printable statement, the CSV download, the inbox with unread counts and marking
// read, and 360/768/1440 px. Never logs cookies, tokens or passwords.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { setUpPin, approve } = require('./zk-pin.cjs');

const origin = 'http://127.0.0.1:8080';
const app = origin;
const shots = path.join(__dirname, '..', 'build', 'screens', 'm5');
fs.mkdirSync(shots, {recursive: true});
const grouped = n => `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;

async function signup(browser, width, username, display) {
  const context = await browser.newContext({viewport: {width, height: 900}, acceptDownloads: true});
  context.setDefaultTimeout(20000);
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', e => page.problems.push('page error: ' + e.message));
  page.on('console', m => { if (/Content.Security.Policy|Refused to/i.test(m.text())) page.problems.push('CSP: ' + m.text().slice(0, 160)); });
  context.on('request', r => { const u = new URL(r.url()); if (['http:', 'https:'].includes(u.protocol) && u.origin !== origin) page.problems.push('other origin: ' + u.origin); });
  const password = 'mango ferry lantern ' + crypto.randomBytes(4).toString('hex');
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
  return page;
}

const api = (page, p) => page.evaluate(async q => (await fetch('/api/v1/customer/' + q, {cache: 'no-store'})).json(), p);
async function status(page, part) {
  try {
    await page.waitForFunction(p => [...document.querySelectorAll('[role=status]')].some(s => s.textContent.includes(p)), part);
  } catch {
    const seen = await page.evaluate(() => [...document.querySelectorAll('[role=status]')].map(s => s.textContent.trim()).filter(Boolean));
    throw new Error(`waited for "${part}", saw ${JSON.stringify(seen)}`);
  }
}
async function noOverflow(page, label) {
  const [scroll, inner, culprit] = await page.evaluate(() => {
    const wide = [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1)
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    return [document.documentElement.scrollWidth, innerWidth, wide ? `${wide.tagName.toLowerCase()} "${(wide.textContent || '').trim().slice(0, 40)}"` : ''];
  });
  assert.ok(scroll <= inner, `${label}: page is ${scroll}px wide in a ${inner}px window; widest: ${culprit}`);
}
async function threeWidths(page, name) {
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({width, height: 900});
    await page.waitForTimeout(150);
    await noOverflow(page, `${name} ${width}`);
    await page.screenshot({path: path.join(shots, `${name}-${width}.png`), fullPage: true});
  }
  await page.setViewportSize({width: 1440, height: 900});
}
const lines = page => page.$$eval('[data-testid=statement] li', l => l.map(x => x.textContent));

async function run() {
  const browser = await chromium.launch({channel: 'chrome'});
  const tag = crypto.randomBytes(3).toString('hex');
  try {
    const bisi = await signup(browser, 390, 'stb_' + tag, 'Bisi Inbox');
    const ada = await signup(browser, 1440, 'sta_' + tag, '=Ada Statement');
    const bisiNumber = (await api(bisi, 'me')).wallet.accountNumber;
    const adaMe = await api(ada, 'me');
    await ada.goto(app + '/verify');
    await ada.click('[data-testid=path-sample]');
    await ada.click('[data-testid=verify-submit]');
    await ada.waitForFunction(() => document.querySelector('[data-testid=tier]')?.textContent === 'Tier 1 · Basic');

    // ---- saved recipients: save by number, duplicate, own, unknown, use, remove
    await ada.goto(app + '/send');
    const form = '[data-testid=save-recipient]';
    await ada.fill(`${form} input[name=number]`, grouped(bisiNumber));
    await ada.fill(`${form} input[name=nickname]`, 'Bisi from school');
    await ada.click(`${form} button[type=submit]`);
    await approve(ada);
    await status(ada, 'Saved Bisi from school.');
    await ada.waitForSelector('[data-testid=saved-item]');
    assert.ok((await ada.textContent('[data-testid=saved-recipients]')).includes('Bisi Inbox · ' + grouped(bisiNumber)));
    await ada.fill(`${form} input[name=number]`, bisiNumber);
    await ada.fill(`${form} input[name=nickname]`, 'Bisi again');
    await ada.click(`${form} button[type=submit]`);
    await approve(ada);
    await status(ada, 'That person is already saved.');
    await ada.fill(`${form} input[name=number]`, adaMe.wallet.accountNumber);
    await ada.fill(`${form} input[name=nickname]`, 'Me');
    await ada.click(`${form} button[type=submit]`);
    await approve(ada);
    await status(ada, 'That is your own account number.');
    await ada.fill(`${form} input[name=number]`, bisiNumber.startsWith('0') ? '9' + bisiNumber.slice(1) : '0' + bisiNumber.slice(1));
    await ada.fill(`${form} input[name=nickname]`, 'Nobody');
    await ada.click(`${form} button[type=submit]`);
    await approve(ada);
    await status(ada, 'We couldn’t confirm this ZubeKobo account');
    await ada.click('[data-testid=saved-item] button:has-text("Send")');
    assert.equal(await ada.inputValue('#send-reference'), bisiNumber);
    await ada.fill('#send-amount', '5,000');
    await ada.click('[data-testid=send-form] button[type=submit]');
    await ada.waitForSelector('[data-testid=review]');
    await approve(ada);
    await ada.waitForSelector('[data-testid=receipt]');
    const reference = await ada.textContent('[data-testid=receipt-reference]');
    console.log('recipients: saved by number, duplicate, own and unknown refused, sent ₦5,000 from the list');

    // ---- a bill through the real simulator
    await ada.goto(app + '/bills');
    await ada.waitForSelector('#bill-meter option', {state: 'attached'});
    await ada.selectOption('#bill-meter', 'ZKM-1000-0001');
    await ada.fill('#bill-amount', '1,000');
    await ada.click('[data-testid=bill-form] button[type=submit]');
    await approve(ada);
    await ada.waitForSelector('[data-testid=bill-outcome][data-state=POSTED]');

    // ---- statement: newest first, filters, search, open receipt and bill
    await ada.click('aside a[href="/statement"]');
    await ada.waitForSelector('[data-testid=statement]');
    let all = await lines(ada);
    assert.equal(all.length, 3, 'opening, transfer, bill');
    assert.ok(all[0].includes('Bill payment') && all[2].includes('Opening credit'), 'newest first');
    assert.ok(all.some(l => l.includes('To Bisi Inbox') && l.includes('−₦5,000.00')));
    await threeWidths(ada, 'statement');
    await ada.selectOption('[data-testid=filters] select[name=group]', 'TRANSFERS');
    await ada.click('[data-testid=filters] button[type=submit]');
    await ada.waitForFunction(() => document.querySelectorAll('[data-testid=statement] li').length === 1);
    assert.ok((await lines(ada))[0].includes('To Bisi Inbox'));
    await ada.click('[data-testid=filters] button[type=reset]');
    await ada.waitForFunction(() => document.querySelectorAll('[data-testid=statement] li').length === 3);
    await ada.fill('[data-testid=filters] input[name=q]', '5,000');
    await ada.click('[data-testid=filters] button[type=submit]');
    await ada.waitForFunction(() => document.querySelectorAll('[data-testid=statement] li').length === 1);
    await ada.fill('[data-testid=filters] input[name=q]', 'nobody-here');
    await ada.click('[data-testid=filters] button[type=submit]');
    await ada.waitForSelector('[data-testid=statement-empty]');
    await ada.click('[data-testid=filters] button[type=reset]');
    await ada.waitForFunction(() => document.querySelectorAll('[data-testid=statement] li').length === 3);
    await ada.click('[data-testid=statement] li[data-kind=TRANSFER_OUT] a');
    await ada.waitForSelector('[data-testid=receipt]');
    assert.equal(await ada.textContent('[data-testid=receipt-reference]'), reference);
    await ada.goBack();
    await ada.click('[data-testid=statement] li[data-kind=BILL] a');
    await ada.waitForSelector('[data-testid=bill-outcome][data-state=POSTED]');
    await ada.goto(app + '/statement');
    await ada.waitForSelector('[data-testid=statement]');
    console.log('statement: newest first, transfer filter, amount search, empty result, clear, receipt and bill open from rows');

    // ---- print: only the statement, labelled
    await ada.evaluate(() => { window.print = () => {}; });
    await ada.click('button:has-text("Print statement")');
    await ada.waitForSelector('[data-testid=printable]', {state: 'attached'});
    await ada.emulateMedia({media: 'print'});
    const printed = await ada.evaluate(() => {
      const p = document.querySelector('[data-testid=printable]');
      return {shown: getComputedStyle(p).display !== 'none' && getComputedStyle(p).visibility === 'visible',
        list: getComputedStyle(document.querySelector('[data-testid=statement]')).visibility, text: p.textContent};
    });
    await ada.emulateMedia({media: 'screen'});
    assert.ok(printed.shown && printed.list === 'hidden');
    assert.ok(printed.text.includes('Simulated account statement') && printed.text.includes('not an official bank statement'));
    assert.ok(printed.text.includes(grouped(adaMe.wallet.accountNumber)) && !printed.text.includes(adaMe.wallet.reference));
    assert.ok(!(await ada.isVisible('[data-testid=printable]')), 'hidden on screen');
    console.log('print: the statement alone, with the account number and the simulation line');

    // ---- CSV download
    const [download] = await Promise.all([ada.waitForEvent('download'), ada.click('[data-testid=download-csv]')]);
    assert.match(download.suggestedFilename(), /^zubekobo-statement-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = fs.readFileSync(await download.path(), 'utf8');
    assert.ok(csv.startsWith('\ufeff"ZubeKobo simulated statement. Not an official bank statement. No real money."'));
    assert.ok(csv.includes(`"Account number","${adaMe.wallet.accountNumber}"`));
    assert.ok(csv.includes(`"Name","'=Ada Statement"`), 'formula in the name neutralised');
    assert.ok(csv.includes('"To Bisi Inbox"') && csv.includes(reference), 'the transfer and its reference');
    assert.ok(!csv.includes(adaMe.wallet.reference), 'no internal wallet reference');
    await status(ada, 'Statement downloaded.');
    console.log('CSV: simulation line, account number, formula neutralised, transfer reference, no internal reference');

    // ---- inbox: the recipient's message, unread count, mark read; the sender's bill message, mark all
    await bisi.goto(app + '/dashboard');
    // Two new: the money received and the security alert from creating a PIN (phase I).
    await bisi.waitForFunction(() => document.querySelector('[data-testid=inbox-link]')?.getAttribute('aria-label') === 'Inbox, 2 new');
    await bisi.click('[data-testid=inbox-link]');
    await bisi.waitForSelector('[data-testid=messages]');
    const message = await bisi.textContent('[data-testid=message][data-kind=TRANSFER_RECEIVED]');
    assert.ok(message.includes('You received ₦5,000.00') && message.includes('Unread'));
    await threeWidths(bisi, 'inbox');
    await bisi.setViewportSize({width: 390, height: 844});
    await bisi.click('[data-testid=message][data-kind=TRANSFER_RECEIVED] button:has-text("Mark as read")');
    await bisi.waitForSelector('[data-testid=message][data-kind=TRANSFER_RECEIVED][data-read=true]');
    await bisi.waitForFunction(() => document.querySelector('[data-testid=inbox-link]')?.getAttribute('aria-label') === 'Inbox, 1 new');
    const alert = await bisi.textContent('[data-testid=message][data-kind=PIN_CREATED]');
    assert.ok(alert.includes('Transaction PIN created') && !alert.includes('PIN_CREATED'), 'security alert in plain words: ' + alert);
    await bisi.click('[data-testid=message][data-kind=PIN_CREATED] button:has-text("Mark as read")');
    await bisi.waitForFunction(() => document.querySelector('[data-testid=inbox-link]')?.getAttribute('aria-label') === 'Inbox');
    assert.equal((await api(bisi, 'inbox')).unread, 0);
    await ada.click('[data-testid=inbox-link]');
    await ada.waitForSelector('[data-testid=message][data-kind=BILL_PAID]');
    assert.ok((await ada.textContent('[data-testid=message][data-kind=BILL_PAID]')).includes('Your electricity payment of ₦1,000.00 is complete'));
    await ada.click('[data-testid=read-all]');
    await status(ada, 'All messages marked as read.');
    assert.equal((await api(ada, 'inbox')).unread, 0);
    console.log('inbox: unread count on the bell, received-money message read, PIN alert in plain words, bill message, mark all as read');

    // ---- remove the saved recipient
    await ada.goto(app + '/send');
    await ada.click('[data-testid=saved-item] button:has-text("Remove")');
    await status(ada, 'Removed Bisi from school');
    await ada.waitForFunction(() => !document.querySelector('[data-testid=saved-item]'));
    assert.equal((await api(ada, 'beneficiaries')).items.length, 0);
    console.log('recipients: removed');

    for (const p of [ada, bisi]) assert.deepEqual(p.problems, [], 'no CSP violations, page errors or other origins');
    console.log('M5 statement and inbox check passed. Screenshots: build/screens/m5');
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exit(1); });
