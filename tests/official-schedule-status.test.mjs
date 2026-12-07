import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const source = readFileSync(new URL("../public/db.js", import.meta.url), "utf8");
const code = source.slice(
  source.indexOf("async function updateScheduleStatus"),
  source.indexOf("async function deleteZone"),
);
const id = "00000000-0000-4000-8000-000000000001";
function harness({ allowed = true, rows = [{ id }], error = null } = {}) {
  const calls = [];
  const q = {
    update(patch) {
      calls.push(["update", patch]);
      return q;
    },
    eq(...filter) {
      calls.push(["eq", ...filter]);
      return q;
    },
    async select() {
      return { data: rows, error };
    },
  };
  const context = {
    state: { session: { user: { id: "official" } }, profile: { status: "Active" } },
    loadSession: async () => {},
    hasOfficialPermission: () => allowed,
    hydrateAll: async () => calls.push(["refresh"]),
    sb: {
      from: (table) => {
        assert.equal(table, "schedules");
        return q;
      },
    },
  };
  return { calls, update: runInNewContext(code + "\nupdateScheduleStatus", context) };
}
test("Official status changes persist only the explicit row and expected status through RLS", async () => {
  const h = harness();
  await h.update(id, "Scheduled", "Completed");
  assert.deepEqual(JSON.parse(JSON.stringify(h.calls)), [
    ["update", { status: "Completed" }],
    ["eq", "id", id],
    ["eq", "status", "Scheduled"],
    ["refresh"],
  ]);
});
test("permission denial, invalid IDs and invalid statuses cannot update", async () => {
  const h = harness({ allowed: false });
  await assert.rejects(h.update(id, "Scheduled", "Completed"), /permission/);
  await assert.rejects(h.update("invalid", "Scheduled", "Completed"), /Invalid/);
  await assert.rejects(h.update(id, "Scheduled", "Cancelled"), /Invalid/);
  assert.equal(h.calls.length, 0);
});
test("concurrent changes and backend failures never report a successful update", async () => {
  await assert.rejects(
    harness({ rows: [] }).update(id, "Scheduled", "Completed"),
    /changed or is no longer accessible/,
  );
  await assert.rejects(
    harness({ error: new Error("write failed") }).update(id, "Scheduled", "Completed"),
    /write failed/,
  );
});
