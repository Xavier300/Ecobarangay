import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const html = readFileSync(new URL('../public/official.html', import.meta.url), 'utf8');
const code = 'const OFFICIAL_SCREEN_PERMISSIONS' + html.split('const OFFICIAL_SCREEN_PERMISSIONS')[1]
  .split('const ADMIN_TITLES')[0];
let grants = [];
const context = {
  window: { EB: { hasOfficialPermission: permission => grants.includes(permission) } },
  document: { getElementById: () => null },
};
const canOpen = runInNewContext(`${code}\nofficialCanOpen`, context);
assert.equal(canOpen('a-overview'), true);
assert.equal(canOpen('a-cctv'), false);
assert.equal(canOpen('a-reports'), false);

test('the dashboard shows analytics only while the account has analytics permission', () => {
  assert.match(html, /class="a-screen show" id="a-overview"[\s\S]*?<section id="dashboard-analytics"[^>]*\bhidden>/);
  assert.doesNotMatch(html, /id="anav-a-analytics"/);

  const analytics = { hidden: true };
  const monthly = { hidden: false };
  const dialog = { open: false, close() { this.open = false; } };
  const elements = new Map([
    ['dashboard-analytics', analytics],
    ['ov-monthly-card', monthly],
    ['waste-expanded-dialog', dialog],
  ]);
  let hasAnalytics = false;
  let renders = 0;
  const apply = runInNewContext(`${code}\napplyOfficialPermissions`, {
    window: { EB: { hasOfficialPermission: permission => hasAnalytics && permission === 'analytics.view' } },
    document: { getElementById: id => elements.get(id), querySelectorAll: () => [] },
    renderAnalytics: () => renders++,
    expandedChartKind: 'zones',
  });

  apply();
  assert.equal(analytics.hidden, true);
  assert.equal(monthly.hidden, false);
  assert.equal(renders, 0);

  hasAnalytics = true;
  apply();
  assert.equal(analytics.hidden, false);
  assert.equal(monthly.hidden, true);
  assert.equal(renders, 1);

  dialog.open = true;
  hasAnalytics = false;
  apply();
  assert.equal(analytics.hidden, true);
  assert.equal(monthly.hidden, false);
  assert.equal(dialog.open, false);
});
grants = ['reports.view'];
assert.equal(canOpen('a-reports'), true);
assert.equal(canOpen('a-cctv'), false);
grants = ['cctv.view'];
assert.equal(canOpen('a-cctv'), true);
assert.equal(canOpen('a-reports'), false);
