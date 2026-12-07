import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/official.html', import.meta.url), 'utf8');
const directory = html.split('// Read-only directory, populated by the existing RLS-authorized eb_users data.')[1]
  .split('// ================= USER MANAGEMENT =================')[0];
const rows = [
  { id: 'resident-1', name: 'Ana Resident', email: 'ana@example.test', phone: '09171234567', zone: 'Zone 1', status: 'Active', _dbRole: 'resident' },
  { id: 'collector-1', name: 'Ben Collector', email: 'ben@example.test', phone: '09999999999', zone: 'Zone 2', status: 'Active', _dbRole: 'collector' },
];
const elements = new Map();
function makeElement(tag = 'div') {
  return {
    tag, children: [], textContent: '', innerHTML: '', value: '', colSpan: 1,
    append(child) { this.children.push(child); },
    replaceChildren() { this.children = []; },
  };
}
function getElement(id) {
  if (!elements.has(id)) elements.set(id, makeElement());
  return elements.get(id);
}
const context = {
  window: { EB_ROWS_PER_PAGE: 10 },
  document: { getElementById: getElement, createElement: makeElement },
  localStorage: { getItem: key => key === 'eb_users' ? JSON.stringify(rows) : null },
  JSON, Array, Math,
};
runInNewContext(`${directory}\nrenderResidentDirectory();`, context);
const body = getElement('residents-tbody');
assert.equal(body.children.length, 1);
assert.equal(body.children[0].children[0].textContent, 'Ana Resident');
assert.equal(body.children[0].children[1].textContent, '09171234567');
assert.equal(body.children[0].children.length, 5); // No account actions.

getElement('residents-search').value = '09171234567';
runInNewContext('filterResidents()', context);
assert.equal(body.children.length, 1);
getElement('residents-search').value = '09999999999';
runInNewContext('filterResidents()', context);
assert.match(body.children[0].children[0].textContent, /No residents match/);

getElement('residents-search').value = '';
for (let index = 2; index <= 11; index++) rows.push({ ...rows[0], id: `resident-${index}`, name: `Resident ${index}` });
runInNewContext('filterResidents()', context);
assert.equal(body.children.length, 10);
runInNewContext('pageResidents(2)', context);
assert.equal(body.children.length, 1);
assert.equal(body.children[0].children[0].textContent, 'Resident 11');
