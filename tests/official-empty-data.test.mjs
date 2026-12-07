import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../public/official.html', import.meta.url), 'utf8');
const rebuild = html.split('  function rebuildAll(){')[1].split("    const zoneRows =")[0];
const context = {
  REPORTS: [{ id: 'old-report' }], COMP: [{ id: 'old-form' }],
  ANNOUNCEMENTS: [{ id: 'old-announcement' }],
  USERS: [{ id: 'old-user' }], LOGS: [{ id: 'old-log' }],
  loadJSON: () => [], normReport: row => row, normForm: row => row,
  normAnn: row => row, normUser: row => row, normLog: row => row,
};
runInNewContext(rebuild, context);
for (const key of ['REPORTS', 'COMP', 'ANNOUNCEMENTS', 'USERS', 'LOGS']) {
  assert.equal(context[key].length, 0, `${key} clears when the authorized dataset becomes empty`);
  const declaration = html.match(new RegExp(`let ${key} = .*?;`))[0];
  const initial = runInNewContext(`${declaration}\n${key}`);
  assert.equal(initial.length, 0, `${key} starts without prototype records`);
}
