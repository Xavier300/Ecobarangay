import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const values = new Map();
const listeners = new Map();
const elements = {
  'official-notification-list': { children: [], replaceChildren() { this.children = []; }, append(node) { this.children.push(node); } },
  'official-notification-count': { style: {}, textContent: '' },
  'official-notification-panel': { style: { display: 'none' } },
  'official-notification-button': { setAttribute() {} },
};
const document = {
  getElementById: id => elements[id],
  createElement: tag => ({ tag, style: {}, children: [], append(...nodes) { this.children.push(...nodes); }, addEventListener() {} }),
  addEventListener: (name, callback) => listeners.set(name, callback),
};
const localStorage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
const published = [];
const alerts = [];
let sounds = 0;
const window = {
  EB: { state: { ready: true, session: { user: { id: 'official-1' } } }, addAnnouncement: async item => published.push(item) },
  AudioContext: class {
    currentTime = 0;
    destination = {};
    createOscillator() { return { frequency: {}, connect() {}, start() { sounds += 1; }, stop() {} }; }
    createGain() { return { gain: {}, connect() {} }; }
    async close() {}
  },
};
values.set('eb_reports', JSON.stringify([{ id: 'r1', status: 'Pending', location: 'Main Street', when: new Date().toISOString() }]));
values.set('eb_forms', JSON.stringify([{ id: 'f1', status: 'Pending', address: 'Hall Road', createdAt: Date.now() }]));
values.set('eb_schedules', '[]');
const source = `let ZONES = [{ id: 'Z1', name: 'Zone 1', days: ['Mon'], start: '06:00', waste: ['Bio'] }];\n` +
  readFileSync(new URL('../public/official-notifications.js', import.meta.url), 'utf8');
runInNewContext(source, { document, localStorage, window, Date, Set, String, Number, alert: message => alerts.push(message) });
assert.equal(elements['official-notification-count'].textContent, '2');
assert.equal(elements['official-notification-list'].children.length, 2);
values.set('eb_settings', JSON.stringify({ sound: true }));
values.set('eb_reports', JSON.stringify([
  { id: 'r1', status: 'Pending', location: 'Main Street', when: new Date().toISOString() },
  { id: 'r2', status: 'Pending', location: 'Market Road', when: new Date().toISOString() },
]));
listeners.get('eb:data')();
listeners.get('eb:data')();
assert.equal(sounds, 1);
assert.equal(elements['official-notification-list'].children.length, 3);
values.set('eb_reports', JSON.stringify([
  { id: 'r1', status: 'Pending', location: 'Main Street', when: new Date().toISOString() },
  { id: 'r2', status: 'Under Review', location: 'Market Road', when: new Date().toISOString() },
]));
listeners.get('eb:data')();
assert.equal(sounds, 1);
window.markOfficialNotificationsRead();
assert.equal(elements['official-notification-count'].style.display, 'none');
await window.notifyZone('Z1');
assert.equal(published.length, 1);
assert.equal(published[0].type, 'Zone:Zone 1');
assert.equal(published[0].status, 'Published');
assert.match(alerts[0], /published/);
