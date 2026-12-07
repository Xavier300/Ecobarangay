import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/db.js', import.meta.url), 'utf8');
const realtime = source.split('// ---------- realtime ----------')[1].split('// ---------- write API ----------')[0];
const listeners = new Map();
const windowListeners = new Map();
const values = new Map([['eb_reports', '[]'], ['eb_forms', '[]'], ['eb_schedules', '[]']]);
const elements = {
  'official-notification-list': { children: [], replaceChildren() { this.children = []; }, append(node) { this.children.push(node); } },
  'official-notification-count': { style: {}, textContent: '' },
  'official-notification-panel': { style: { display: 'none' } },
  'official-notification-button': { setAttribute() {} },
};
const localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
const document = {
  hidden: false,
  getElementById: id => elements[id],
  createElement: tag => ({ tag, style: {}, children: [], append(...nodes) { this.children.push(...nodes); }, addEventListener() {} }),
  addEventListener: (name, callback) => listeners.set(name, callback),
  dispatchEvent: event => listeners.get(event.type)?.(event),
};
const subscriptions = new Map();
let subscriptionStatus;
let refreshes = 0;
let reports = [];
let channelsCreated = 0;
let channelsRemoved = 0;
const channel = {
  on(_kind, config, callback) { subscriptions.set(config.table, callback); return this; },
  subscribe(callback) { subscriptionStatus = callback; return this; },
};
const window = {
  EB: { state: { ready: true, session: { user: { id: 'official-1' } } } },
  addEventListener: (name, callback) => windowListeners.set(name, callback),
};
const context = {
  window, document, localStorage, Date, Set, String, Number,
  console: { error() {}, warn() {} },
  alert() {},
  state: { session: window.EB.state.session, role: 'official' },
  sb: {
    channel: () => { channelsCreated += 1; return channel; },
    removeChannel: async removed => { assert.equal(removed, channel); channelsRemoved += 1; },
  },
  debounce: callback => callback,
  loadOfficialPermissions: async () => {},
  hydrateAll: async () => {
    refreshes += 1;
    localStorage.setItem('eb_reports', JSON.stringify(reports));
    document.dispatchEvent({ type: 'eb:data' });
  },
};
runInNewContext(`let ZONES = []; ${readFileSync(new URL('../public/official-notifications.js', import.meta.url), 'utf8')}`, context);
runInNewContext(`${realtime}\nsubscribeRealtime(); subscribeRealtime(); installLiveRefreshFallbacks();`, context);
const settled = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

assert.equal(channelsCreated, 1);
subscriptionStatus('SUBSCRIBED');
await settled();
assert.equal(elements['official-notification-count'].style.display, 'none');
reports = [{ id: 'mobile-report-1', status: 'Pending', location: 'Main Street', when: new Date().toISOString() }];
subscriptions.get('reports')();
await settled();
assert.equal(JSON.parse(localStorage.getItem('eb_reports'))[0].id, 'mobile-report-1');
assert.equal(elements['official-notification-count'].textContent, '1');
assert.equal(elements['official-notification-list'].children.length, 1);

const beforeFocus = refreshes;
windowListeners.get('focus')();
await settled();
assert.ok(refreshes > beforeFocus);
document.hidden = true;
const beforeHidden = refreshes;
document.hidden = false;
listeners.get('visibilitychange')();
await settled();
assert.ok(refreshes > beforeHidden);

await runInNewContext('stopRealtime()', context);
assert.equal(channelsRemoved, 1);
runInNewContext('subscribeRealtime()', context);
assert.equal(channelsCreated, 2);
