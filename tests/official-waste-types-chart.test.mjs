import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/official.html', import.meta.url), 'utf8');
const chart = 'const DECLARED_WASTE_TYPES' + html.split('const DECLARED_WASTE_TYPES')[1]
  .split('function setReportStatus')[0];
const elements = new Map();
function makeElement(tag = 'div') {
  return {
    tag, children: [], style: {}, attributes: {}, textContent: '', className: '',
    setAttribute(name, value) { this.attributes[name] = value; },
    append(...children) { this.children.push(...children); },
    replaceChildren() { this.children = []; },
  };
}
function element(id) {
  if (!elements.has(id)) elements.set(id, makeElement());
  return elements.get(id);
}
let forms = [
  { date: '2026-09-25', status: 'Verified', waste: ['Bio', 'Recyc', 'Bio'] },
  { date: '2026-09-26', status: 'Approved', waste: ['Bio'] },
  { date: '2026-09-27', status: 'Verified', waste: ['Spec'], legacyMissedDate: '2026-09-27' },
  { status: 'Verified', waste: ['Resid'] },
  ...['Pending', 'Under Review', 'Rejected', 'Disapproved', undefined].map(status => ({
    date: '2026-09-28', status, waste: ['Bio', 'Recyc', 'Resid', 'Spec'],
  })),
];
const context = {
  document: { getElementById: element, createElement: makeElement, createElementNS: (_ns, tag) => makeElement(tag) },
  analyticsRows: () => forms,
  Object, Array, Set, Math, String,
};
runInNewContext(`${chart}\nrenderOverviewWasteTypes();`, context);
assert.equal(element('ov-waste-arcs').children.length, 2);
assert.equal(element('ov-waste-center').textContent, '67%');
assert.equal(element('ov-waste-legend').children.length, 4);
assert.equal(element('ov-waste-legend').children[0].children[1].textContent, 'Bio 67% (2)');
assert.equal(element('ov-waste-legend').children[1].children[1].textContent, 'Recyc 33% (1)');
assert.match(element('ov-waste-chart').attributes['aria-label'], /3 total selections/);
assert.equal(element('ov-waste-legend').children[2].children[1].textContent, 'Resid 0% (0)');
assert.equal(element('ov-waste-legend').children[3].children[1].textContent, 'Special 0% (0)');

// A previously counted declaration stops contributing after disapproval.
forms[0].status = 'Rejected';
runInNewContext('renderOverviewWasteTypes()', context);
assert.equal(element('ov-waste-legend').children[0].children[1].textContent, 'Bio 100% (1)');
assert.equal(element('ov-waste-legend').children[1].children[1].textContent, 'Recyc 0% (0)');

// New approvals enter the count without counting unapproved declarations.
forms.push({date:'2026-09-29',status:'Verified',waste:['Spec']});
runInNewContext('renderOverviewWasteTypes()', context);
assert.equal(element('ov-waste-legend').children[0].children[1].textContent, 'Bio 50% (1)');
assert.equal(element('ov-waste-legend').children[3].children[1].textContent, 'Special 50% (1)');

forms = [{date:'2026-09-30',status:'Rejected',waste:['Bio']}];
runInNewContext('renderOverviewWasteTypes()', context);
assert.equal(element('ov-waste-arcs').children.length, 0);
assert.equal(element('ov-waste-empty').style.display, 'block');

forms = [];
runInNewContext('renderOverviewWasteTypes()', context);
assert.equal(element('ov-waste-arcs').children.length, 0);
assert.equal(element('ov-waste-center').textContent, '0%');
assert.equal(element('ov-waste-empty').style.display, 'block');
