import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
const submitCode =
  "async function submitReportReview" +
  html.split("async function submitReportReview")[1].split("function openReportModal")[0];
const elements = new Map([
  ["rep-review-status", { value: "Hazardous" }],
  ["rep-review-notes", { value: "" }],
  ["rep-review-error", { textContent: "" }],
  ["rep-review-submit", { disabled: false }],
  ["rep-review-form", { dataset: { version: "2026-10-09T01:00:00Z" } }],
]);
const calls = [];
let closed = false;
let failure = null;
const context = {
  REPORT_STATUSES: ["Pending", "For Action", "Hazardous", "Complied / Resolved"],
  document: { getElementById: (id) => elements.get(id) },
  window: {
    EB: {
      setReportStatus: async (...args) => {
        if (failure) throw failure;
        calls.push(args);
      },
    },
  },
  closeReportModal: () => {
    closed = true;
  },
};
const submit = runInNewContext(`${submitCode}\nsubmitReportReview`, context);
for (const status of ["For Action", "Hazardous", "Complied / Resolved"]) {
  elements.get("rep-review-status").value = status;
  await submit("report-1");
  assert.equal(calls.length, 0);
  assert.match(elements.get("rep-review-error").textContent, /Additional Notes/);
  assert.equal(closed, false);
}
elements.get("rep-review-notes").value = "  Chemical waste requires specialized handling.  ";
elements.get("rep-review-status").value = "Hazardous";
await submit("report-1");
assert.deepEqual(Array.from(calls[0]), [
  "report-1",
  "Hazardous",
  "Chemical waste requires specialized handling.",
  "2026-10-09T01:00:00Z",
]);
assert.equal(closed, true);
closed = false;
elements.get("rep-review-status").value = "Pending";
elements.get("rep-review-notes").value = "";
await submit("report-1");
assert.equal(calls.length, 2);
failure = new Error("Report changed. Refresh before reviewing.");
closed = false;
await submit("report-1");
assert.equal(closed, false);
assert.match(elements.get("rep-review-error").textContent, /Report changed/);
assert.equal(elements.get("rep-review-submit").disabled, false);
