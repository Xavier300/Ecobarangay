import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

const source = readFileSync(new URL("../public/db.js", import.meta.url), "utf8");
const code = source.slice(
  source.indexOf("async function deleteOfficialRecords"),
  source.indexOf("window.EB = {"),
);
const first = "10000000-0000-4000-8000-000000000001";
const second = "10000000-0000-4000-8000-000000000002";
function harness({
  denied = false,
  pending = false,
  measured = false,
  error = null,
  partial = false,
  missing = false,
} = {}) {
  const writes = [];
  let refreshed = 0;
  const sb = {
    from(table) {
      let ids = [],
        deleting = false;
      const query = {
        select() {
          return query;
        },
        in(key, value) {
          ids = value;
          return query;
        },
        limit() {
          return query;
        },
        neq(key, value) {
          writes.push({ guard: [key, value] });
          return query;
        },
        delete() {
          deleting = true;
          return query;
        },
        then(resolve, reject) {
          if (deleting) writes.push({ table, ids });
          const data = deleting
            ? partial
              ? []
              : ids.map((id) => ({ id }))
            : table === "waste_entries"
              ? measured
                ? [{ id: first }]
                : []
              : missing
                ? []
                : ids.map((id) => ({ id, status: pending ? "Pending" : "Hazardous" }));
          return Promise.resolve({ data, error: deleting ? error : null }).then(resolve, reject);
        },
      };
      return query;
    },
  };
  const state = {
    session: { user: { id: "official" } },
    profile: { status: denied ? "Disabled" : "Active" },
  };
  const context = {
    sb,
    state,
    STANDARD_ZONES: ["Zone 1", "Zone 2"],
    loadSession: async () => {},
    hasOfficialPermission: () => !denied,
    scheduleRowsForGroup: async (name, id) =>
      missing ? [] : [{ id: id === "release-1" ? first : second }],
    hydrateAll: async () => {
      refreshed++;
    },
  };
  const remove = runInNewContext(`${code}\ndeleteOfficialRecords`, context);
  return { remove, writes, refreshed: () => refreshed };
}
test("all four bulk operations delete explicit IDs and refresh once", async () => {
  for (const kind of ["reports", "announcements", "compliance", "schedules"]) {
    const h = harness();
    const input =
      kind === "schedules"
        ? [
            { id: "release-1", name: "Zone 1" },
            { id: "release-2", name: "Zone 1" },
          ]
        : [first, second, first];
    assert.equal((await h.remove(kind, input)).deleted, 2);
    assert.deepEqual(Array.from(h.writes.find((row) => row.table).ids), [first, second]);
    assert.equal(h.refreshed(), 1);
    if (kind === "reports") assert.deepEqual(Array.from(h.writes[0].guard), ["status", "Pending"]);
  }
});
test("denied access, pending reports, measured forms and missing records prevent writes", async () => {
  for (const [options, kind, pattern] of [
    [{ denied: true }, "reports", /Active account/],
    [{ pending: true }, "reports", /Pending reports/],
    [{ measured: true }, "compliance", /recorded collection/],
    [{ missing: true }, "announcements", /no longer accessible/],
  ]) {
    const h = harness(options);
    await assert.rejects(h.remove(kind, [first]), pattern);
    assert.equal(h.writes.length, 0);
  }
});
test("invalid kinds, IDs, catalog names and empty/oversized selections fail closed", async () => {
  for (const [kind, input] of [
    ["profiles", [first]],
    ["reports", []],
    ["reports", ["bad"]],
    ["reports", Array(101).fill(first)],
    ["schedules", [{ id: "release-1", name: "Zone 7" }]],
  ]) {
    const h = harness();
    await assert.rejects(h.remove(kind, input));
    assert.equal(h.writes.length, 0);
  }
});
test("server failures and partial RLS deletion never report success", async () => {
  const h = harness({ error: new Error("FK protected") });
  await assert.rejects(h.remove("compliance", [first]), /FK protected/);
  const partial = harness({ partial: true });
  await assert.rejects(partial.remove("reports", [first]), /Only 0 of 1/);
  assert.equal(partial.refreshed(), 1);
});
test("missing schedule groups prevent deletion of other selected groups", async () => {
  const h = harness({ missing: true });
  await assert.rejects(
    h.remove("schedules", [{ id: "release-1", name: "Zone 1" }]),
    /no longer available/,
  );
  assert.equal(h.writes.length, 0);
});
