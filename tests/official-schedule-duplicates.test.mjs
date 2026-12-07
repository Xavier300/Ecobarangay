import "../public/collection-dates.js";
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const db = readFileSync(new URL('../public/db.js', import.meta.url), 'utf8');
const code = db.slice(db.indexOf('async function scheduleRowsForGroup'), db.indexOf('async function updateScheduleStatus'));
const zone = { id: 'new', name: 'Zone 1', days: ['Tue', 'Wed'], waste: ['Recyc'], start: '06:00', end: '08:00', collector_id: 'collector-1' };
const saved = {
  id: 'existing', zone: zone.name, day_of_week: 'Tue', waste_type: 'Recyc',
  time_start: '06:00:00', time_end: '08:00:00', collector_id: zone.collector_id,
  status: 'Scheduled', notes: '{"orig_id":"old","collection_date":null}',
};
function harness(records, readError = null, collectorStatus = 'Active', collectorRole = true) {
  const inserts = [], deletes = [], updates = [];
  const sb = { async rpc() { return { data:collectorRole, error:null }; }, from(table) {
    let filters = [];
    const query = {
      select() { return query; },
      async maybeSingle() { return { data:{id:filters[0]?.[1],status:collectorStatus}, error:null }; },
      update(row) { updates.push(row); return query; },
      in() { return query; },
      eq(key, value) { filters.push([key, value]); return query; },
      then(resolve, reject) { return Promise.resolve({ data: records.filter(row => filters.every(([key, value]) => row[key] === value)), error: readError }).then(resolve, reject); },
      async insert(rows) { inserts.push(...rows); return { error: null }; },
      delete() { return { async in(_key, ids) { deletes.push(...ids); return { error: null }; } }; },
    };
    return query;
  } };
  const save = runInNewContext(`${code}\nsaveZone`, { sb, window:{EBCollectionDates:globalThis.EBCollectionDates}, hydrateAll: async () => {} });
  return { save, inserts, deletes, updates };
}
test('recreating an identical weekday under a new release ID is rejected before any write', async () => {
  const h = harness([saved]);
  await assert.rejects(h.save(zone), /identical collection schedule/);
  assert.equal(h.inserts.length, 0);
  assert.equal(h.deletes.length, 0);
});
test('editing the same group and distinct times, dates, waste or collectors remain allowed', async () => {
  for (const changes of [
    { id: 'old' }, { start: '09:00' }, { date: globalThis.EBCollectionDates.manilaDateKey(new Date()) },
    { waste: ['Bio'] }, { collector_id: 'collector-2' },
  ]) {
    const h = harness([saved]);
    await h.save({ ...zone, ...changes });
    assert.ok(h.inserts.length > 0);
  }
});
test('failed duplicate lookup prevents insertion', async () => {
  const h = harness([], new Error('Schedule read failed'));
  await assert.rejects(h.save(zone), /Schedule read failed/);
  assert.equal(h.inserts.length, 0);
});
test('disabled or changed-role collectors fail fresh verification before schedule writes', async () => {
  for (const [status,role] of [['Disabled',true],['Active',false]]) {
    const h = harness([],null,status,role);
    await assert.rejects(h.save(zone), /active Collector/);
    assert.equal(h.inserts.length,0);
    assert.equal(h.updates.length,0);
  }
});
test('rapid repeated Official clicks submit only once and unlock after failure', async () => {
  const html = readFileSync(new URL('../public/official.html', import.meta.url), 'utf8');
  const code = html.slice(html.indexOf('let scheduleSaving = false;'), html.indexOf('window.deleteZone = function'));
  let rejectSave, calls = 0;
  const button = { disabled: false };
  const fields = { 'zm-name': 'Zone 1', 'zm-frequency': 'weekly', 'zm-coll': '', 'zm-start': '06:00', 'zm-end': '08:00', 'zm-color': '#4ade80' };
  const context = {
    window: { EB: { saveZone: async () => { calls++; return new Promise((_resolve, reject) => { rejectSave = reject; }); } } },
    document: {
      getElementById: id => ({ value: fields[id] }),
      querySelector: () => button,
      querySelectorAll: selector => [{ value: selector.includes('days') ? 'Tue' : 'Recyc' }],
    },
    activeCollectors: () => [], ZONE_EDIT_ID: null, ZONES: [], alert() {}, closeZoneModal() {},
  };
  runInNewContext(code, context);
  const first = context.window.saveZone();
  await context.window.saveZone();
  assert.equal(calls, 1);
  assert.equal(button.disabled, true);
  rejectSave(new Error('Try again'));
  await first;
  assert.equal(button.disabled, false);
  const retry = context.window.saveZone();
  assert.equal(calls, 2);
  rejectSave(new Error('Try again'));
  await retry;
});

test('editing preserves completed rows and original IDs without deleting history', async () => {
  const h = harness([{...saved, status:'Completed'}]);
  await h.save({...zone,id:'old'});
  assert.equal(h.deletes.length,0);
  assert.equal(h.updates.length,0);
  assert.equal(h.inserts.length,1);
  assert.equal(h.inserts[0].day_of_week,'Wed');
});
test('removing a weekday cancels the active row without deleting it', async () => {
  const h = harness([saved,{...saved,id:'wednesday',day_of_week:'Wed'}]);
  await h.save({...zone,id:'old',days:['Tue']});
  assert.equal(h.deletes.length,0);
  assert.equal(h.inserts.length,0);
  assert.ok(h.updates.some(row=>row.status==='Cancelled'));
});

test('new past or invalid dates fail before writing; future recurrence start is stored',async()=>{
  const h=harness([]);
  await assert.rejects(h.save({...zone,start_date:'2000-01-01'}),/today or a future date/);
  await assert.rejects(h.save({...zone,date:'2099-02-30'}),/today or a future date/);
  assert.equal(h.inserts.length,0);
  await h.save({...zone,start_date:'2099-05-10'});
  assert.equal(JSON.parse(h.inserts[0].notes).start_date,'2099-05-10');
});
