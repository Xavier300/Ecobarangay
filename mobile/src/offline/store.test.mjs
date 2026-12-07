import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import * as store from "./store.ts";

let values;
const profile = {
  full_name: "Resident",
  phone: "09123456789",
  zone: "Zone 1",
  status: "Active",
  avatar_url: null,
};
function account(id = "resident", role = "resident", zone = "Zone 1") {
  store.saveAccount({ id }, role, { ...profile, zone });
  return store.savedAccount();
}
function action(id, userId = "resident", operation = { kind: "collection", scheduleId: id }) {
  return {
    id,
    userId,
    role: "resident",
    zone: "Zone 1",
    createdAt: new Date().toISOString(),
    status: "pending",
    operation,
  };
}
beforeEach(() => {
  values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
});
test("Retrying one declaration leaves unrelated failed actions intact", () => {
  account();
  store.addAction({
    ...action("declaration"),
    status: "failed",
    error: "Date passed",
    operation: { kind: "compliance", input: {} },
  });
  store.addAction({
    ...action("report"),
    status: "failed",
    error: "Photo failed",
    operation: { kind: "report", input: {} },
  });
  store.retryActions("resident", ["declaration"]);
  assert.equal(store.pendingActions("resident")[0].status, "pending");
  assert.equal(store.pendingActions("resident")[1].status, "failed");
  assert.equal(store.pendingActions("resident")[1].error, "Photo failed");
});

test("offline verification expires after seven days and rejects future timestamps", () => {
  const a = account();
  assert.equal(store.savedAccount(a.verifiedAt + store.offlineMaxAge).user.id, a.user.id);
  assert.equal(store.savedAccount(a.verifiedAt + store.offlineMaxAge + 1), null);
  assert.equal(store.savedAccount(a.verifiedAt - 1), null);
});
test("offline identities exclude admin, official, disabled and malformed accounts", () => {
  for (const role of ["admin", "official"]) {
    account("person", role);
    assert.equal(store.savedAccount(), null);
  }
  store.saveAccount({ id: "resident" }, "resident", { ...profile, status: "Disabled" });
  assert.equal(store.savedAccount(), null);
  values.set("ecobarangay_offline_v1_account", "broken JSON");
  assert.equal(store.savedAccount(), null);
});
test("cached records are scoped by user, role and assigned zone", () => {
  const a = account();
  store.cacheData(a, { reports: ["private"] });
  assert.deepEqual(store.cachedData(a).data, { reports: ["private"] });
  assert.equal(store.cachedData({ ...a, user: { id: "other" } }), null);
  assert.equal(store.cachedData({ ...a, role: "collector" }), null);
  assert.equal(store.cachedData({ ...a, profile: { ...profile, zone: "Zone 2" } }), null);
  account("resident", "resident", "Zone 2");
  assert.equal(store.cachedData(a), null);
});
test("signout clears cached data and account but does not silently discard outbox", () => {
  const a = account();
  store.cacheData(a, ["private"]);
  store.addAction(action("one"));
  store.forgetAccount();
  assert.equal(store.savedAccount(), null);
  assert.equal(store.cachedData(a), null);
  assert.equal(store.pendingActions("resident").length, 1);
  assert.equal(store.pendingActions("other").length, 0);
});
test("serialized actions persist with original IDs across a module restart", async () => {
  store.addAction(action("persistent"));
  const restarted = await import("./store.ts?restart");
  assert.equal(restarted.pendingActions("resident")[0].id, "persistent");
});
test("a lost connection retains the same action for safe retry", async () => {
  const a = account();
  store.addAction(action("one"));
  store.addAction(action("two"));
  const sent = [];
  await store.flushActions(
    a,
    async (item) => {
      sent.push(item.id);
      throw new Error("offline");
    },
    () => true,
    () => true,
  );
  assert.deepEqual(sent, ["one"]);
  assert.equal(store.pendingActions("resident")[0].status, "pending");
  await store.flushActions(
    a,
    async (item) => sent.push(item.id),
    () => true,
    () => false,
  );
  assert.deepEqual(sent, ["one", "one", "two"]);
  assert.equal(store.pendingActions("resident").length, 0);
});
test("server rejection stays visible and is retried only when requested", async () => {
  const a = account();
  store.addAction(action("one"));
  await store.flushActions(
    a,
    async () => {
      throw { message: "Assignment revoked" };
    },
    () => true,
    () => false,
  );
  assert.equal(store.pendingActions("resident")[0].error, "Assignment revoked");
  let sent = 0;
  await store.flushActions(
    a,
    async () => sent++,
    () => true,
    () => false,
  );
  assert.equal(sent, 0);
  store.retryActions("resident");
  await store.flushActions(
    a,
    async () => sent++,
    () => true,
    () => false,
  );
  assert.equal(sent, 1);
});
test("changed role or zone cannot send a saved action", async () => {
  const a = account("resident", "collector", "Zone 2");
  store.addAction(action("one"));
  await store.flushActions(
    a,
    async () => assert.fail("must not send"),
    () => true,
    () => false,
  );
  assert.match(store.pendingActions("resident")[0].error, /assignment changed/);
});
test("sync stops immediately after its verified account is no longer allowed", async () => {
  const a = account();
  store.addAction(action("one"));
  store.addAction(action("two"));
  let allowed = true;
  const sent = [];
  await store.flushActions(
    a,
    async (item) => {
      sent.push(item.id);
      allowed = false;
    },
    () => allowed,
    () => false,
  );
  assert.deepEqual(sent, ["one"]);
  assert.equal(store.pendingActions("resident")[0].id, "two");
});
test("concurrent syncs cannot send duplicate actions; new actions are retained", async () => {
  const a = account();
  store.addAction(action("one"));
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const sent = [];
  const execute = async (item) => {
    sent.push(item.id);
    await gate;
  };
  const first = store.flushActions(
    a,
    execute,
    () => true,
    () => false,
  );
  assert.equal(store.actionIsSyncing("one"), true);
  store.addAction(action("two"));
  const second = store.flushActions(
    a,
    execute,
    () => true,
    () => false,
  );
  release();
  await Promise.all([first, second]);
  assert.deepEqual(sent, ["one"]);
  assert.equal(store.actionIsSyncing("one"), false);
  assert.equal(store.pendingActions("resident")[0].id, "two");
});
test("discarding another queued item during sync prevents sending it", async () => {
  const a = account();
  store.addAction(action("one"));
  store.addAction(action("two"));
  const sent = [];
  await store.flushActions(
    a,
    async (item) => {
      sent.push(item.id);
      store.removeAction("resident", "two");
    },
    () => true,
    () => false,
  );
  assert.deepEqual(sent, ["one"]);
});
test("one collector decision is allowed per record until it is synced or removed", () => {
  store.addAction(
    action("one", "resident", {
      kind: "review",
      formId: "form",
      decision: "Verified",
      comment: "",
    }),
  );
  assert.throws(
    () =>
      store.addAction(
        action("two", "resident", {
          kind: "review",
          formId: "form",
          decision: "Rejected",
          comment: "Reason",
        }),
      ),
    /already saved/,
  );
  store.removeAction("resident", "one");
  store.addAction(
    action("two", "resident", {
      kind: "review",
      formId: "form",
      decision: "Rejected",
      comment: "Reason",
    }),
  );
});
