import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/db.js', import.meta.url), 'utf8');
const functionSource = `async function setCompStatus${source
  .split('async function setCompStatus')[1]
  .split('async function deleteComp')[0]}`;

function harness(result = { data: [{ id: 'form-1' }], error: null }) {
  const calls = [];
  let hydrated = 0;
  const request = {
    update(value) {
      calls.push(['update', value]);
      return this;
    },
    eq(column, value) {
      calls.push(['eq', column, value]);
      return this;
    },
    async select(value) {
      calls.push(['select', value]);
      return result;
    },
  };
  const context = {
    sb: {
      from(table) {
        calls.push(['from', table]);
        return request;
      },
    },
    hydrateAll: async () => {
      hydrated++;
    },
    Error,
  };
  const setCompStatus = runInNewContext(`${functionSource}\nsetCompStatus`, context);
  return { calls, setCompStatus, hydrated: () => hydrated };
}

const plain = value => JSON.parse(JSON.stringify(value));

{
  const test = harness();
  await test.setCompStatus('form-1', 'Verified');
  assert.deepEqual(plain(test.calls), [
    ['from', 'compliance_forms'],
    ['update', { status: 'Verified', review_comment: null }],
    ['eq', 'id', 'form-1'],
    ['eq', 'status', 'Under Review'],
    ['select', 'id'],
  ]);
  assert.equal(test.hydrated(), 1);
}

{
  const test = harness();
  await test.setCompStatus('form-1', 'Rejected', '  Please segregate the waste.  ');
  assert.deepEqual(plain(test.calls[1]), ['update', { status: 'Rejected', review_comment: 'Please segregate the waste.' }]);
  assert.deepEqual(plain(test.calls.at(-2)), ['eq', 'status', 'Under Review']);
}

for (const comment of ['', ' \n\t ', 'x'.repeat(1001)]) {
  const test = harness();
  await assert.rejects(() => test.setCompStatus('form-1', 'Rejected', comment), /disapproval comment/i);
  assert.equal(test.calls.length, 0);
}

{
  const test = harness();
  await test.setCompStatus('form-1', 'Pending');
  assert.deepEqual(plain(test.calls), [
    ['from', 'compliance_forms'],
    ['update', { status: 'Under Review', review_comment: null }],
    ['eq', 'id', 'form-1'],
    ['select', 'id'],
  ]);
}

{
  const test = harness({ data: [], error: null });
  await assert.rejects(
    () => test.setCompStatus('form-1', 'Verified'),
    /already reviewed or could not be updated/i,
  );
  assert.equal(test.hydrated(), 0);
}

{
  const test = harness();
  await assert.rejects(() => test.setCompStatus('form-1', 'Approved'), /invalid compliance status/i);
  assert.deepEqual(test.calls, []);
}
