import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  readNoticeIds,
  readRemovedNoticeIds,
  saveNoticeIds,
  saveRemovedNoticeIds,
} from "./noticePreferences.ts";

let values;
beforeEach(() => {
  values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
});

test("read and removed notifications persist independently for the same user", () => {
  saveNoticeIds("resident", new Set(["announcement:a1"]));
  saveRemovedNoticeIds("resident", new Set(["report:r1:Pending"]));
  assert.deepEqual([...readNoticeIds("resident")], ["announcement:a1"]);
  assert.deepEqual([...readRemovedNoticeIds("resident")], ["report:r1:Pending"]);
  assert.equal(readRemovedNoticeIds("resident").has("report:r1:Verified"), false);
});

test("notification preferences remain separate between accounts and preserve existing read keys", () => {
  values.set("ecobarangay_mobile_notice_reads_first", '["existing-read"]');
  saveRemovedNoticeIds("first", new Set(["removed"]));
  saveNoticeIds("second", new Set(["second-read"]));
  assert.deepEqual([...readNoticeIds("first")], ["existing-read"]);
  assert.deepEqual([...readNoticeIds("second")], ["second-read"]);
  assert.deepEqual([...readRemovedNoticeIds("second")], []);
});

test("invalid persisted preferences recover safely and ignore non-string IDs", () => {
  for (const invalid of ["bad JSON", "null", "{}", "42"]) {
    values.set("ecobarangay_mobile_notice_reads_user", invalid);
    assert.deepEqual([...readNoticeIds("user")], []);
  }
  values.set("ecobarangay_mobile_notice_removed_user", '["valid",42,null,"valid"]');
  assert.deepEqual([...readRemovedNoticeIds("user")], ["valid"]);
});
