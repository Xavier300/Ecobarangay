import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";

const source = readFileSync(new URL("./collector.ts", import.meta.url), "utf8");
const script = ts.transpileModule(
  source.slice(
    source.indexOf("export async function loadCollectorData"),
    source.indexOf("export async function reviewComplianceForm"),
  ),
  {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  },
).outputText;

function harness(formError = null) {
  const calls = [];
  const manual = {
    id: "manual",
    schedule_id: null,
    collection_zone: "zone 1",
    status: "Under Review",
  };
  const context = {
    exports: {},
    supabase: {
      from(table) {
        const result =
          table === "compliance_forms"
            ? { data: [manual], error: formError }
            : { data: [], error: null };
        const query = {
          then(resolve) {
            return Promise.resolve(result).then(resolve);
          },
        };
        for (const method of ["select", "eq", "order", "not", "limit", "in"])
          query[method] = (...args) => {
            calls.push({ table, method, args });
            return query;
          };
        return query;
      },
    },
  };
  runInNewContext(script, context);
  return { load: context.exports.loadCollectorData, calls };
}

test("collector inbox retains RLS-authorized manual forms without a schedule-ID filter", async () => {
  const fixture = harness();
  const result = await fixture.load("collector");
  assert.equal(result.forms[0].id, "manual");
  assert.equal(result.forms[0].schedule_id, null);
  assert.ok(
    fixture.calls.some(
      (call) =>
        call.table === "schedules" &&
        call.method === "eq" &&
        call.args[0] === "collector_id" &&
        call.args[1] === "collector",
    ),
  );
  assert.equal(
    fixture.calls.filter((call) => call.table === "compliance_forms" && call.method === "in")
      .length,
    0,
  );
});

test("collector inbox failures cannot be mistaken for an empty inbox", async () => {
  const error = new Error("Database unavailable");
  await assert.rejects(harness(error).load("collector"), /Database unavailable/);
});
