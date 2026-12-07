import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";
import { validateReportLocation } from "../shared/reportMap.ts";
const source = readFileSync(new URL("./resident.ts", import.meta.url), "utf8");
const script = ts.transpileModule(
  source.slice(
    source.indexOf("export async function submitResidentReport"),
    source.indexOf("export async function submitComplianceForm"),
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
).outputText;
function harness({ uploadError = null, insertError = null } = {}) {
  const calls = [];
  const context = {
    exports: {},
    Error,
    validateReportLocation,
    randomUUID: () => "new-photo",
    File: class {
      size = 100;
      type = "image/jpeg";
      async arrayBuffer() {
        return new ArrayBuffer(100);
      }
    },
    supabase: {
      storage: {
        from(bucket) {
          assert.equal(bucket, "report-photos");
          return {
            async upload(path, bytes, options) {
              calls.push(["upload", path, options]);
              assert.equal(bytes.byteLength, 100);
              return { error: uploadError };
            },
            async remove(paths) {
              calls.push(["remove", paths]);
              return { error: null };
            },
          };
        },
      },
      from(table) {
        assert.equal(table, "reports");
        return {
          insert(payload) {
            calls.push(["insert", payload]);
            return this;
          },
          select() {
            return this;
          },
          async single() {
            return { data: insertError ? null : { id: "saved" }, error: insertError };
          },
        };
      },
    },
  };
  runInNewContext(script, context);
  return { submit: context.exports.submitResidentReport, calls };
}
const input = {
  userId: "resident",
  wasteType: "Plastic",
  severity: "Medium",
  description: " Waste ",
  location: " Zone 1 ",
  latitude: null,
  longitude: null,
  photo: { uri: "file:///photo.jpg", mimeType: "image/jpeg" },
};
test("saved report IDs also provide a deterministic photo path for retries", async () => {
  const h = harness();
  await h.submit(input, "saved-operation");
  assert.equal(h.calls[0][1], "resident/saved-operation.jpg");
  assert.equal(h.calls[1][1].id, "saved-operation");
  assert.equal(h.calls[1][1].reporter_id, "resident");
  assert.equal(h.calls[1][1].photo_url, "resident/saved-operation.jpg");
  assert.equal(h.calls[1][1].severity, "Med");
});

test("GPS incident coordinates survive the real submission payload alongside photo and description", async () => {
  const h = harness();
  await h.submit({ ...input, latitude: 13.635123456, longitude: 124.163876543 }, "gps-report");
  const payload = h.calls.find((call) => call[0] === "insert")[1];
  assert.equal(payload.latitude, 13.635123456);
  assert.equal(payload.longitude, 124.163876543);
  assert.equal(payload.description, "Waste");
  assert.equal(payload.location, "Zone 1");
  assert.equal(payload.photo_url, "resident/gps-report.jpg");
});

test("invalid GPS is rejected before photo upload or report insertion", async () => {
  const h = harness();
  for (const [latitude, longitude] of [
    [0, 0],
    [91, 124],
    [13, null],
    [NaN, 124],
  ]) {
    await assert.rejects(h.submit({ ...input, latitude, longitude }), /valid incident location/);
  }
  assert.deepEqual(h.calls, []);
});
test("a retry can reuse its already uploaded photo without overwriting it", async () => {
  const h = harness({ uploadError: { message: "The resource already exists" } });
  await h.submit(input, "saved-operation");
  assert.equal(h.calls[0][2].upsert, false);
  assert.equal(h.calls[1][0], "insert");
});
test("uncertain outbox insert failures retain the photo for retry", async () => {
  const h = harness({ insertError: new Error("Network request failed") });
  await assert.rejects(h.submit(input, "saved-operation"), /Network request failed/);
  assert.equal(
    h.calls.some((call) => call[0] === "remove"),
    false,
  );
});
test("ordinary uploads still clean up a failed insert and reject upload errors", async () => {
  const h = harness({ insertError: new Error("Failed insert") });
  await assert.rejects(h.submit(input), /Failed insert/);
  assert.equal(h.calls.at(-1)[0], "remove");
  const failed = harness({ uploadError: new Error("Permission denied") });
  await assert.rejects(failed.submit(input, "saved-operation"), /Permission denied/);
  assert.equal(
    failed.calls.some((call) => call[0] === "insert"),
    false,
  );
});
