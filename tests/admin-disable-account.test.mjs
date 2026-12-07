import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
try {
  const page = await browser.newPage();
  await page.route('https://cdn.jsdelivr.net/**', route => route.abort());
  await page.addInitScript(() => {
    window.confirm = () => true;
    const adminId = '11111111-1111-4111-8111-111111111111';
    const collectorId = '22222222-2222-4222-8222-222222222222';
    const profiles = [
      { id: adminId, email: 'admin@example.test', full_name: 'Admin User', status: 'Active' },
      { id: collectorId, email: 'collector@example.test', full_name: 'Test Collector', status: 'Active' },
    ];
    const roles = [{ user_id: adminId, role: 'admin' }, { user_id: collectorId, role: 'collector' }];
    window.testAccountCalls = [];
    window.supabase = { createClient: () => ({
      channel() { return { on() { return this; }, subscribe() { return this; } }; },
      removeChannel: async () => {},
      auth: {
        getUser: async () => ({data:{user:{id:adminId}},error:null}),
        getSession: async () => ({ data: { session: { user: { id: adminId, email: 'admin@example.test' } } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
      from(table) {
        const filters = [];
        const query = {
          select() { return this; }, eq(column, value) { filters.push([column, value]); return this; },
          order() { return this; }, limit() { return this; }, range() { return this; },
          in() { return this; },
          maybeSingle: async () => ({ data: (table === 'profiles' ? profiles : roles).find(row => filters.every(([key, value]) => row[key] === value)) || null, error: null }),
          then(resolve) {
            const rows = table === 'profiles' ? profiles : table === 'user_roles' ? roles : [];
            return Promise.resolve({ data: rows.filter(row => filters.every(([key, value]) => row[key] === value)), error: null }).then(resolve);
          },
        };
        return query;
      },
      functions: { invoke: async (name, { body }) => {
        window.testAccountCalls.push({ name, body });
        profiles.find(profile => profile.id === body.user_id).status = body.disabled ? 'Disabled' : 'Active';
        return { data: { ok: true, message: body.disabled ? 'Account disabled.' : 'Account enabled.' }, error: null };
      } },
    }) };
  });
  await page.goto(`${process.env.WEB_TEST_BASE_URL || 'http://127.0.0.1:5175'}/admin.html?view=users`);
  await page.getByRole('button', { name: 'Suspend Test Collector' }).click();
  await page.getByRole('button', { name: 'Enable Test Collector' }).waitFor();
  assert.match(await page.locator('#users-body').innerText(), /Disabled/);
  await page.getByRole('button', { name: 'Enable Test Collector' }).click();
  await page.getByRole('button', { name: 'Suspend Test Collector' }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.testAccountCalls.map(call => call.body.disabled)), [true, false]);
} finally {
  await browser.close();
}
