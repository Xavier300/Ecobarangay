import assert from 'node:assert/strict';
import test from 'node:test';
import { isAllowedOfficialRequest } from '../scripts/cctv-request-guard.mjs';

const origins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173']);

test('official page browser requests are accepted', () => {
  assert.equal(isAllowedOfficialRequest({ origin: 'http://localhost:5173', referer: 'http://localhost:5173/official.html?view=official' }, origins), true);
  assert.equal(isAllowedOfficialRequest({ referer: 'http://127.0.0.1:5173/official.html' }, origins), true);
});

test('missing headers and other pages or origins are rejected', () => {
  assert.equal(isAllowedOfficialRequest({}, origins), false);
  assert.equal(isAllowedOfficialRequest({ origin: 'http://evil.example' }, origins), false);
  assert.equal(isAllowedOfficialRequest({ origin: 'http://localhost:5173' }, origins), false);
  assert.equal(isAllowedOfficialRequest({ origin: 'http://localhost:5173', referer: 'http://localhost:5173/resident.html' }, origins), false);
  assert.equal(isAllowedOfficialRequest({ referer: 'http://localhost:5173.evil.example/official.html' }, origins), false);
});
