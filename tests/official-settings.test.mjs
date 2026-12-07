import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/official.html', import.meta.url), 'utf8');
const settingsScript = html.split('<!-- ─── SETTINGS MODAL ─── -->')[1]
  .split('<script>')[1].split('</script>')[0];
const values = new Map([['eb_reports', '[{"id":"old"}]']]);
const elements = new Map();
function element(id) {
  if (!elements.has(id)) elements.set(id, {
    value: '', checked: false, disabled: false, textContent: '', style: {},
    classList: { toggle() {} }, focus() {},
  });
  return elements.get(id);
}
const localStorage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: key => values.delete(key),
};
let profilePatch;
let profileError = null;
let refreshes = 0;
let hydrations = 0;
let interval;
let dataEvents = 0;
const profile = { full_name: 'Current Name', phone: '09123456789', position: 'secretary' };
const window = {
  EB: {
    state: { session: { user: { id: 'official-1' } }, profile },
    updateSelfProfile: async patch => {
      if (profileError) throw profileError;
      profilePatch = patch;
      profile.full_name = patch.name;
      profile.phone = patch.phone;
    },
    refreshLiveData: async () => { refreshes += 1; },
    hydrateAll: async () => { hydrations += 1; },
  },
  Notification: { permission: 'default', requestPermission: async () => 'granted' },
};
const document = {
  hidden: false,
  getElementById: element,
  querySelector: () => element('sidebar-name'),
  dispatchEvent: () => { dataEvents += 1; },
};
runInNewContext(settingsScript, {
  window, document, localStorage, Notification: window.Notification,
  CustomEvent: class { constructor(type) { this.type = type; } },
  setInterval: callback => { interval = callback; return 1; },
  clearInterval: () => { interval = null; },
  confirm: () => true,
  location: { reload: () => { throw new Error('Settings must not reload the page'); } },
  console,
});

window.openSettings();
assert.equal(element('set-position').value, 'secretary');
assert.equal(element('settings-modal').style.display, 'flex');
element('set-name').value = 'Updated Name';
element('set-phone').value = '09987654321';
element('set-position').value = 'admin'; // A modified client field must never be sent.
element('set-notif').checked = true;
element('set-sound').checked = true;
element('set-refresh').value = '15';
element('set-rows').value = '20';
await window.saveSettings();
assert.equal(profilePatch.name, 'Updated Name');
assert.equal(profilePatch.phone, '09987654321');
assert.equal(Object.hasOwn(profilePatch, 'position'), false);
assert.equal(window.EB_ROWS_PER_PAGE, 20);
assert.equal(JSON.parse(values.get('eb_settings')).sound, true);
assert.equal(JSON.parse(values.get('eb_settings')).position, undefined);
assert.equal(element('sidebar-name').textContent, 'Updated Name');
assert.equal(dataEvents, 1);
interval();
assert.equal(refreshes, 1);

await window.clearLocalData();
assert.equal(values.has('eb_reports'), false);
assert.equal(hydrations, 1);
assert.equal(values.has('eb_settings'), true);

profileError = new Error('Profile update denied');
element('set-name').value = 'Rejected Name';
await window.saveSettings();
assert.match(element('settings-message').textContent, /Profile update denied/);
assert.equal(profile.full_name, 'Updated Name');
