import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/official.html', import.meta.url), 'utf8');
const source = 'function monthlyReportCounts' + html.split('function monthlyReportCounts')[1]
  .split('function setReportStatus')[0];
const elements = new Map();
function element(id) {
  if (!elements.has(id)) elements.set(id, {
    innerHTML: '', textContent: '', style: {}, attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    classList: { toggle() {} },
  });
  return elements.get(id);
}
const year = new Date().getFullYear();
let reports = [
  { id: 'jan', createdAt: new Date(year, 0, 2).getTime() },
  { id: 'feb-1', createdAt: new Date(year, 1, 3).getTime() },
  { id: 'feb-2', createdAt: new Date(year, 1, 4).getTime() },
  { id: 'old', createdAt: new Date(year - 1, 1, 4).getTime() },
  { id: 'invalid', createdAt: 'invalid' },
];
const context = {
  document: { getElementById: element },
  analyticsRows: () => reports,
  MONTHS: ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],
  Date, Array, Math, Number,
};
runInNewContext(`${source}\nrenderOverviewMonthlyChart();`, context);
assert.equal(element('ov-chart-year').textContent, year);
assert.match(element('ov-monthly-bars').innerHTML, new RegExp(`Jan ${year}: 1 reports`));
assert.match(element('ov-monthly-bars').innerHTML, new RegExp(`Feb ${year}: 2 reports`));
assert.equal((element('ov-monthly-bars').innerHTML.match(/bar-chart-bar/g) || []).length, 12);
assert.equal((element('ov-monthly-bars').innerHTML.match(/height:5px/g) || []).length, 10);
assert.match(element('ov-monthly-bars').attributes['aria-label'], /3 total/);
assert.match(element('ov-monthly-bars').innerHTML, /monthly-chart-empty[^>]*display:none/);

reports = [];
runInNewContext('renderOverviewMonthlyChart()', context);
assert.equal((element('ov-monthly-bars').innerHTML.match(/height:5px/g) || []).length, 12);
assert.match(element('ov-monthly-bars').innerHTML, /monthly-chart-empty[^>]*display:flex/);
assert.match(element('ov-monthly-bars').innerHTML, /No dumping reports/);
