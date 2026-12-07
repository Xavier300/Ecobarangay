import assert from "node:assert/strict";
import { test } from "node:test";
import { firstLocationFix } from "./locationFix.ts";

test("GPS stops its watcher after the first fix and ignores later fixes", async () => {
  let callback;
  let removed = 0;
  const fix = firstLocationFix(async (onLocation) => {
    callback = onLocation;
    return {
      remove() {
        removed++;
      },
    };
  }, new AbortController().signal);
  await Promise.resolve();
  callback({ latitude: 13.59, longitude: 124.19 });
  callback({ latitude: 0, longitude: 0 });
  assert.deepEqual(await fix, { latitude: 13.59, longitude: 124.19 });
  assert.equal(removed, 1);
});

test("GPS timeout cleans up and rejects without supplying stale coordinates", async () => {
  let removed = 0;
  const fix = firstLocationFix(
    async () => ({
      remove() {
        removed++;
      },
    }),
    new AbortController().signal,
    10,
  );
  await assert.rejects(fix, /GPS could not find/);
  assert.equal(removed, 1);
});

test("leaving the screen removes a watcher whose setup finishes after cancellation", async () => {
  const controller = new AbortController();
  let finishSetup;
  let removed = 0;
  const fix = firstLocationFix(
    () =>
      new Promise((resolve) => {
        finishSetup = resolve;
      }),
    controller.signal,
  );
  controller.abort();
  await assert.rejects(fix, /canceled/);
  finishSetup({
    remove() {
      removed++;
    },
  });
  await Promise.resolve();
  assert.equal(removed, 1);
});

test("a first fix during native setup still removes the eventual watcher", async () => {
  let removed = 0;
  const fix = firstLocationFix(async (onLocation) => {
    onLocation("first fix");
    return {
      remove() {
        removed++;
      },
    };
  }, new AbortController().signal);
  assert.equal(await fix, "first fix");
  assert.equal(removed, 1);
});

test("native failures clean up the watcher and allow a new request", async () => {
  let fail;
  let removed = 0;
  const fix = firstLocationFix(async (_onLocation, onError) => {
    fail = onError;
    return {
      remove() {
        removed++;
      },
    };
  }, new AbortController().signal);
  await Promise.resolve();
  fail("Location unavailable");
  await assert.rejects(fix, /Location unavailable/);
  assert.equal(removed, 1);
  await assert.rejects(
    firstLocationFix(async () => {
      throw new Error("Provider failed");
    }, new AbortController().signal),
    /Provider failed/,
  );
});

test("already canceled requests never start a native watcher", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    firstLocationFix(async () => {
      assert.fail("watcher must not start");
    }, controller.signal),
    /canceled/,
  );
});
