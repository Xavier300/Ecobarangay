import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const baseURL = process.env.WEB_TEST_BASE_URL || 'http://127.0.0.1:5175';
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true,
});
try {
  for (const role of ['resident', 'collector']) {
    const context = await browser.newContext();
    await context.route('https://cdn.jsdelivr.net/**', route => route.abort());
    await context.addInitScript(role => {
      const user = { id: 'mobile-user', email: 'mobile@example.test' };
      window.supabase = { createClient: () => ({
        auth: {
          getSession: async () => ({ data: { session: { user } } }),
          onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        },
        from(table) {
          if (!['profiles', 'user_roles'].includes(table)) throw new Error(`Unexpected operational query: ${table}`);
          return {
            select() { return this; }, eq() { return this; },
            maybeSingle: async () => ({ data: { id: user.id, full_name: 'Mobile User', status: 'Active' }, error: null }),
            then(resolve) { return Promise.resolve({ data: [{ role }], error: null }).then(resolve); },
          };
        },
      }) };
    }, role);
    const page = await context.newPage();
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${baseURL}/signin.html`);
      await page.locator('#invited-mobile-ready').waitFor({ state: 'visible' });
      assert.match(await page.locator('#invited-mobile-ready').innerText(), /Resident and Collector accounts use the EcoBarangay mobile app/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await page.getByRole('button', { name: 'Sign out of browser' }).isVisible(), true);
    }
    for (const portal of ['admin', 'official']) {
      await page.goto(`${baseURL}/${portal}.html`);
      await page.waitForURL('**/signin.html?mobile=1');
      await page.locator('#invited-mobile-ready').waitFor({ state: 'visible' });
    }
    await page.goto(`${baseURL}/residential/waste/history`);
    await page.waitForURL('**/signin.html?mobile=1');
    await page.locator('#invited-mobile-ready').waitFor({ state: 'visible' });
    await context.close();
  }
  for (const portal of ['resident', 'collector']) {
    const response = await browser.newPage();
    const result = await response.goto(`${baseURL}/${portal}.html`);
    assert.equal(result.status(), 404);
    await response.close();
  }
  console.log('Mobile guidance, protected web redirects, legacy route and removed pages passed at phone/desktop widths.');
} finally {
  await browser.close();
}
