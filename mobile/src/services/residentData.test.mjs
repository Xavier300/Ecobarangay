import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";
const source = readFileSync(new URL("./resident.ts", import.meta.url), "utf8");
const script = ts.transpileModule(
  source.slice(
    source.indexOf("export async function loadResidentData"),
    source.indexOf("export function announcementVisibleToResident"),
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
function harness(household) {
  const calls = [];
  const exports = {};
  const supabase = {
    from(table) {
      const call = { table, filters: [] };
      calls.push(call);
      const q = {
        select(columns) {
          call.columns = columns;
          return q;
        },
        eq(...args) {
          call.filters.push(args);
          return q;
        },
        in() {
          return q;
        },
        order() {
          return q;
        },
        limit() {
          return q;
        },
        not() {
          return q;
        },
        maybeSingle() {
          return q;
        },
        then(resolve) {
          return Promise.resolve({
            error: null,
            data:
              table === "households" ? household : table === "profiles" ? { purok: "Purok 1" } : [],
          }).then(resolve);
        },
      };
      return q;
    },
  };
  runInNewContext(script, {
    exports,
    supabase,
    canonicalServiceZone: (value) => value,
    standardZones: ["Zone 1"],
  });
  return { load: exports.loadResidentData, calls };
}
test("Household/profile reads remain owner-filtered and do not change household or profile records", async () => {
  const h = harness({ address: "Saved household", purok: "Purok 1" });
  const data = await h.load("resident");
  assert.equal(data.household.address, "Saved household");
  assert.equal(data.profilePurok, "Purok 1");
  assert.deepEqual(h.calls.find((call) => call.table === "households").filters, [
    ["user_id", "resident"],
  ]);
  assert.deepEqual(h.calls.find((call) => call.table === "profiles").filters, [["id", "resident"]]);
  assert.equal(h.calls.find((call) => call.table === "profiles").columns, "purok");
  assert.ok(
    h.calls
      .find((call) => call.table === "compliance_forms")
      .filters.some(([key, value]) => key === "resident_id" && value === "resident"),
  );
});
test("A resident without a registered household still loads existing histories", async () => {
  const data = await harness(null).load("resident");
  assert.equal(data.household, null);
  assert.equal(data.forms.length, 0);
});
