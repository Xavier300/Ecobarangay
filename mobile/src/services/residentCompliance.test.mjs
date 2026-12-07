import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";
import { barangayToday, validateCollectionDate } from "../shared/complianceDate.ts";
import {
  readDeclaration,
  declarationRemarks,
  validateDeclarationPayload,
} from "../shared/wasteDeclaration.ts";

const source = readFileSync(new URL("./resident.ts", import.meta.url), "utf8");
const functionSource = source.slice(
  source.indexOf("export async function submitComplianceForm"),
  source.indexOf("export async function reportPhotoUrl"),
);
const script = ts.transpileModule(functionSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function harness(result = { data: { id: "form" }, error: null }) {
  const calls = [];
  const context = {
    exports: {},
    validateCollectionDate,
    readDeclaration,
    validateDeclarationPayload,
    Error,
    supabase: {
      from(table) {
        assert.equal(table, "compliance_forms");
        return {
          insert(payload) {
            calls.push(payload);
            return this;
          },
          select() {
            return this;
          },
          async single() {
            return result;
          },
        };
      },
    },
  };
  runInNewContext(script, context);
  return { submit: context.exports.submitComplianceForm, calls };
}
const input = {
  userId: "resident",
  address: "  My address  ",
  scheduleId: null,
  date: barangayToday(),
  wasteTypes: ["Bio"],
  remarks: "Biodegradable Waste: Leaves",
  ready: true,
};
test("versioned quantities use the existing remarks column and invalid counts never write", async () => {
  const remarks = declarationRemarks(
    ["Recyc"],
    { Recyc: ["Plastic bottles", "Cardboard"] },
    "At the gate",
    {},
    { Recyc: { "Plastic bottles": "5", Cardboard: "3" } },
  );
  const h = harness();
  await h.submit({ ...input, wasteTypes: ["Recyc"], remarks });
  assert.equal(h.calls[0].remarks, remarks);
  assert.equal(
    readDeclaration(h.calls[0].remarks).items.find((i) => i.item === "Plastic bottles").quantity,
    5,
  );
  const invalid = JSON.stringify({
    ecobarangay_declaration: 1,
    items: [{ category: "Recyc", item: "Cardboard", quantity: 0 }],
    remarks: "",
  });
  const rejected = harness();
  await assert.rejects(
    rejected.submit({ ...input, wasteTypes: ["Recyc"], remarks: invalid }),
    /whole numbers/,
  );
  await assert.rejects(
    rejected.submit({ ...input, wasteTypes: ["Bio"], remarks }),
    /selected waste categories/,
  );
  assert.equal(rejected.calls.length, 0);
});

test("manual-date declarations submit a null schedule for normal review", async () => {
  const h = harness();
  await h.submit(input);
  assert.equal(h.calls[0].schedule_id, null);
  assert.equal(h.calls[0].collection_date, input.date);
  assert.equal(h.calls[0].resident_id, "resident");
  assert.equal(h.calls[0].status, "Under Review");
  assert.equal(h.calls[0].ready_for_pickup, true);
  assert.equal(h.calls[0].household_address, "My address");
});
test("linked declarations preserve schedule reference", async () => {
  const h = harness();
  await h.submit({ ...input, scheduleId: "own-schedule" });
  assert.equal(h.calls[0].schedule_id, "own-schedule");
});

test("outbox declarations preserve their stable operation ID", async () => {
  const h = harness();
  await h.submit(input, "saved-operation");
  assert.equal(h.calls[0].id, "saved-operation");
});
test("manual declarations still validate date, address, waste and readiness", async () => {
  const h = harness();
  for (const values of [
    { date: "2000-01-01" },
    { date: "2026-02-30" },
    { address: "" },
    { wasteTypes: [] },
    { ready: false },
  ])
    await assert.rejects(h.submit({ ...input, ...values }));
  assert.equal(h.calls.length, 0);
});
test("duplicate manual-date declarations retain helpful existing error", async () => {
  const h = harness({ data: null, error: { code: "23505" } });
  await assert.rejects(h.submit(input), /already submitted a form/);
});
