import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.route('https://cdn.jsdelivr.net/**', route => route.abort());
  await page.addInitScript(() => {
    window.supabase = { createClient: () => ({ auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    } }) };
  });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`${process.env.WEB_TEST_BASE_URL || 'http://127.0.0.1:5175'}/signin.html`);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    assert.equal(await page.getByText('Sign In to Existing Account').count(), 0);
    await page.getByRole('button', { name: /Get Started/ }).click();
    assert.equal(await page.locator('#terms').isVisible(), true);
    assert.equal(await page.locator('#terms-title').textContent(), 'Before You Continue');
    for (const file of ['terms-of-use.html', 'privacy-policy.html', 'cctv-data-notice.html']) {
      assert.equal(await page.locator(`#terms a[href="/${file}"]`).count() > 0, true);
    }
    assert.equal(await page.locator('#terms-continue').isDisabled(), true);
    await page.locator('#terms-check').check();
    await page.getByRole('button', { name: 'Agree and Continue' }).click();
    assert.equal(await page.locator('#login').isVisible(), true);
    assert.equal(await page.locator('#terms').isVisible(), false);
    assert.equal(await page.locator('#register').isVisible(), false);
    assert.equal(await page.evaluate(() => window.scrollY), 0);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  }
  await page.evaluate(() => window.EB.signOut());
  await page.waitForURL('**/signin.html');
  await page.getByRole('button', { name: /Get Started/ }).click();
  assert.equal(await page.locator('#login').isVisible(), true);
  assert.equal(await page.locator('#terms').isVisible(), false);
  await page.getByText('Register', { exact: true }).click();
  assert.equal(await page.locator('#register').isVisible(), true);
  assert.deepEqual(await page.locator('#r_zone option').allTextContents(), ['Select zone','Zone 1','Zone 2','Zone 3','Zone 4','Zone 5','Zone 6']);
  await page.getByRole('button', { name: 'Show registration password' }).click();
  assert.equal(await page.locator('#r_password').getAttribute('type'), 'text');
  await page.getByRole('button', { name: 'Hide registration password' }).click();
  assert.equal(await page.locator('#r_password').getAttribute('type'), 'password');
  await page.getByRole('button', { name: 'Show confirmation password' }).click();
  assert.equal(await page.locator('#r_password2').getAttribute('type'), 'text');
  await page.goto(`${process.env.WEB_TEST_BASE_URL || 'http://127.0.0.1:5175'}/signin.html?portal=official`);
  assert.equal(await page.locator('#login').isVisible(), true);
  assert.equal(await page.locator('#terms').isVisible(), false);
  await page.getByRole('button', { name: 'Show sign-in password' }).click();
  assert.equal(await page.locator('#password').getAttribute('type'), 'text');
} finally {
  await browser.close();
}
