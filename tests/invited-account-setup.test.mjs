import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/signin.html', import.meta.url), 'utf8');
const code = 'function routeByDbRole' + html.split('function routeByDbRole')[1]
  .split('async function handleCompleteProfile')[0];
let setupShown = false;
let mobileShown = false;
const context = {
  window: { EB: { needsInvitedSetup: () => true }, location: { href: '' } },
  document: { getElementById: () => ({ style: {} }) },
  showInvitedSetup: () => { setupShown = true; },
  showAuthSection: id => { mobileShown = id === 'invited-mobile-ready'; },
  localStorage: { getItem: () => 'accepted' },
};
const route = runInNewContext(`${code}\nrouteByDbRole`, context);
route('official');
assert.equal(setupShown, true);
assert.equal(context.window.location.href, '');

setupShown = false;
context.window.EB.needsInvitedSetup = () => false;
route('collector');
assert.equal(setupShown, false);
assert.equal(mobileShown, true);
assert.equal(context.window.location.href, '');

const submitCode = 'async function handleInvitedSetup' + html
  .split('async function handleInvitedSetup')[1]
  .split('function routeByDbRole')[0];
const fields = new Map([
  ['invited-name', { value: 'Alex Official' }],
  ['invited-phone', { value: '09123456789' }],
  ['invited-password', { value: 'securepass123' }],
  ['invited-password-confirm', { value: 'securepass123' }],
  ['invited-terms-check', { checked: false }],
  ['invited-error', { textContent: '', classList: { add() {}, remove() {} } }],
  ['invited-submit', { disabled: false, textContent: '' }],
]);
const saved = [];
const submitContext = {
  document: { getElementById: id => fields.get(id) },
  window: { EB: {
    supabase: { auth: { updateUser: async patch => { saved.push(patch); return { error: null }; } } },
    completeInvitedAccount: async patch => { saved.push(patch); },
    needsInvitedSetup: () => false,
    state: { role: 'official' },
  } },
  routeByDbRole: role => { saved.push(role); },
};
const submit = runInNewContext(`${submitCode}\nhandleInvitedSetup`, submitContext);
await submit({ preventDefault() {} });
assert.equal(saved.length, 0);
fields.get('invited-terms-check').checked = true;
for (const phone of ['0912345678', '091234567890', '09123abc789']) {
  fields.get('invited-phone').value = phone;
  await submit({ preventDefault() {} });
  assert.equal(saved.length, 0, 'invalid phone must not change credentials or complete setup');
}
fields.get('invited-phone').value = '09123456789';
await submit({ preventDefault() {} });
assert.equal(saved.length, 3);
assert.equal(saved[1].acceptTerms, true);
assert.equal(saved[2], 'official');
