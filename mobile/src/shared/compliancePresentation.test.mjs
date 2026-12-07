import assert from "node:assert/strict";
import { test } from "node:test";
import { presentation as view } from "./compliancePresentationHarness.mjs";
const draft = {
  date: "2026-10-12",
  scheduled: false,
  hasSchedule: false,
  address: "Home",
  categories: ["Bio"],
  selections: { Bio: ["Leaves"] },
  others: {},
  ready: true,
  confirmed: true,
};
test("Declaration validation assigns errors to the correct step and preserves canonical specific-item/Others rules", () => {
  for (let step = 1; step <= 4; step++)
    assert.deepEqual(Object.keys(view.declarationErrors(draft, step, "2026-10-09")), []);
  assert.ok(view.declarationErrors({ ...draft, date: "2026-10-08" }, 1, "2026-10-09").date);
  assert.ok(view.declarationErrors({ ...draft, date: "2026-02-30" }, 1, "2026-01-01").date);
  assert.ok(view.declarationErrors({ ...draft, scheduled: true }, 1).date);
  assert.ok(view.declarationErrors({ ...draft, address: " " }, 2).address);
  assert.ok(view.declarationErrors({ ...draft, selections: {} }, 3).Bio);
  assert.ok(view.declarationErrors({ ...draft, selections: { Bio: ["Others"] } }, 3).Bio);
  assert.ok(view.declarationErrors({ ...draft, ready: false }, 3).ready);
  assert.ok(view.declarationErrors({ ...draft, confirmed: false }, 4).confirmed);
});
test("Display labels change without converting compliance into report statuses", () => {
  assert.equal(view.complianceStatus("Under Review"), "Awaiting Review");
  assert.equal(view.complianceStatus("Rejected"), "Needs Correction");
  assert.equal(view.complianceStatus("Verified"), "Verified");
  assert.equal(
    view.wasteCategoryLabels(["Bio", "Recyc", "Resid", "Spec"]),
    "Biodegradable, Recyclable, Residual, Special Waste",
  );
  assert.equal(view.friendlyCollectionDate("2026-10-12"), "October 12, 2026");
});
test("Verification does not fabricate pickup or weight events; only a real weight adds measurement", () => {
  const form = {
    status: "Verified",
    created_at: "2026-10-09T01:00:00Z",
    reviewed_at: "2026-10-09T02:00:00Z",
  };
  const events = view.complianceEvents(form);
  assert.equal(events.length, 2);
  assert.ok(!events.some((event) => /Collection|Weight/.test(event.label)));
  assert.equal(events[1].at, form.reviewed_at);
  assert.equal(view.complianceEvents(form, 0)[2].label, "Weight Recorded: 0.00 kg");
  assert.equal(view.complianceEvents(form, NaN).length, 2);
});
