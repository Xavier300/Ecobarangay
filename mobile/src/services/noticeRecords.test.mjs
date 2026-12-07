import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";
import { trustedRole } from "../auth/roles.ts";
const script = ts.transpileModule(
  readFileSync(new URL("./noticeRecords.ts", import.meta.url), "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
function harness({
  role = "resident",
  identity = "user",
  status = "Active",
  zone = "Zone 1",
  record = { id: "r", zone: "Zone 1", audience: "All" },
  error = null,
} = {}) {
  const calls = [];
  const exports = {};
  const supabase = {
    auth: { getUser: async () => ({ data: { user: { id: identity } }, error: null }) },
    from(table) {
      const filters = [];
      const result = () => ({
        data:
          table === "user_roles" ? [{ role }] : table === "profiles" ? { status, zone } : record,
        error: table === "user_roles" || table === "profiles" ? null : error,
      });
      const q = {
        select(columns) {
          calls.push({ table, columns, filters });
          return q;
        },
        eq(key, value) {
          filters.push([key, value]);
          return q;
        },
        maybeSingle: async () => result(),
        then(resolve) {
          return Promise.resolve(result()).then(resolve);
        },
      };
      return q;
    },
  };
  runInNewContext(script, {
    exports,
    require(name) {
      if (name === "../supabase/client") return { supabase };
      if (name === "../auth/roles") return { trustedRole };
      if (name === "./resident")
        return {
          announcementVisibleToResident: (a, z) =>
            a.audience === "All" || a.audience === `Zone:${z}`,
        };
      if (name === "../shared/serviceAreas") return { canonicalServiceZone: (value) => value };
      throw new Error(name);
    },
  });
  return { api: exports, calls };
}
test("Online destination lookup verifies identity and role before operational reads", async () => {
  for (const options of [{ identity: "another" }, { role: "collector" }, { status: "Disabled" }]) {
    const h = harness(options);
    if (options.identity)
      await assert.rejects(
        h.api.loadNoticeRecord({ type: "report", recordId: "r" }, "user", "resident", "Zone 1"),
      );
    else
      assert.equal(
        await h.api.loadNoticeRecord(
          { type: "report", recordId: "r" },
          "user",
          "resident",
          "Zone 1",
        ),
        null,
      );
    assert.ok(!h.calls.some((call) => call.table === "reports"));
  }
});
test("Resident records retain owner filters and Collector records use existing RLS plus assignment filter", async () => {
  for (const type of ["report", "form"]) {
    const h = harness();
    await h.api.loadNoticeRecord({ type, recordId: "r" }, "user", "resident", "Zone 1");
    const call = h.calls.at(-1);
    assert.ok(
      call.filters.some(
        ([key, value]) =>
          key === (type === "report" ? "reporter_id" : "resident_id") && value === "user",
      ),
    );
  }
  const h = harness({ role: "collector" });
  await h.api.loadNoticeRecord({ type: "collection", recordId: "r" }, "user", "collector", "");
  assert.ok(
    h.calls.at(-1).filters.some(([key, value]) => key === "collector_id" && value === "user"),
  );
});
test("Unavailable and out-of-zone records never open; backend errors are not treated as success", async () => {
  assert.equal(
    await harness({ record: null }).api.loadNoticeRecord(
      { type: "form", recordId: "r" },
      "user",
      "resident",
      "Zone 1",
    ),
    null,
  );
  assert.equal(
    await harness({ record: { id: "r", zone: "Zone 2" } }).api.loadNoticeRecord(
      { type: "collection", recordId: "r" },
      "user",
      "resident",
      "Zone 1",
    ),
    null,
  );
  assert.equal(
    await harness({ record: { id: "r", audience: "Zone:Zone 2" } }).api.loadNoticeRecord(
      { type: "announcement", recordId: "r" },
      "user",
      "resident",
      "Zone 1",
    ),
    null,
  );
  await assert.rejects(
    harness({ error: new Error("Network error") }).api.loadNoticeRecord(
      { type: "form", recordId: "r" },
      "user",
      "resident",
      "Zone 1",
    ),
    /Network error/,
  );
});
test("Offline resolution only uses supplied role-authorized cache; collectors never receive report details", () => {
  const h = harness();
  const cache = { reports: [{ id: "r" }], forms: [], schedules: [], announcements: [] };
  assert.equal(
    h.api.cachedNoticeRecord({ type: "report", recordId: "r" }, "collector", cache),
    null,
  );
  assert.equal(
    h.api.cachedNoticeRecord({ type: "report", recordId: "other" }, "resident", cache),
    null,
  );
  assert.equal(
    h.api.cachedNoticeRecord({ type: "report", recordId: "r" }, "resident", cache).record.id,
    "r",
  );
  assert.equal(h.calls.length, 0);
});
