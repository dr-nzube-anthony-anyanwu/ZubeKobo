// Phase I helpers for the Chrome checks: create the transaction PIN through the real Security page and
// approve a protected action through the real approval panel. The PIN is invented for these fictional
// test accounts and never used anywhere else.
const PIN = '284716';

async function setUpPin(page, password, app) {
  await page.goto(app + '/security?setup=pin');
  await page.waitForSelector('[data-testid=reauth] input[name=password]');
  await page.fill('[data-testid=reauth] input[name=password]', password);
  await page.click('[data-testid=reauth] button[type=submit]');
  await page.waitForSelector('[data-testid=pin-create-form] [data-testid=pin-input]');
  await page.fill('[data-testid=pin-create-form] [data-testid=pin-input]', PIN);
  await page.click('[data-testid=pin-create-form] button[type=submit]');
  await page.waitForFunction(() => document.querySelector('[data-testid=pin-create-form] label')?.textContent.includes('Confirm'));
  await page.fill('[data-testid=pin-create-form] [data-testid=pin-input]', PIN);
  await page.click('[data-testid=pin-create-form] button[type=submit]');
  await page.waitForFunction(() => document.querySelector('[data-testid=pin-status]')?.textContent.includes('approves every payment'));
}

async function approve(page, pin = PIN) {
  await page.waitForSelector('[data-testid=approve] [data-testid=pin-input]');
  await page.fill('[data-testid=approve] [data-testid=pin-input]', pin);
  await page.click('[data-testid=approve-pin]');
}

module.exports = { PIN, setUpPin, approve };
