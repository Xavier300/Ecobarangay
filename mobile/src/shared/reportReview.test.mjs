import assert from "node:assert/strict";
import test from "node:test";
import { reportStatusHistory, reportUpdateBody } from "./reportReview.ts";
import { noticeModule } from "./notificationsHarness.mjs";
const report = {
  id: "report-1",
  title: "Dumping beside the river",
  status: "Complied / Resolved",
  history: [
    {
      id: "hazard",
      status: "Hazardous",
      notes: "Possible chemical waste.",
      reviewer_id: "official",
      changed_at: "2026-10-09T02:00:00Z",
      hazardous: true,
    },
    {
      id: "resolve",
      status: "Complied / Resolved",
      notes: "Specialist team cleared the site.",
      reviewer_id: "official",
      changed_at: "2026-10-09T03:00:00Z",
      hazardous: false,
    },
  ],
};
test("history orders latest first without losing Hazardous classification or mutating cache", () => {
  const ordered = reportStatusHistory(report);
  assert.equal(ordered[0].id, "resolve");
  assert.equal(ordered[1].hazardous, true);
  assert.equal(report.history[0].id, "hazard");
});
test("notification includes report title/reference, status, official explanation and update time", () => {
  const body = reportUpdateBody(report, report.history[0]);
  for (const text of [
    "Dumping beside the river",
    "report-1",
    "Status: Hazardous",
    "Official Notes: Possible chemical waste.",
    "Updated:",
    "PHT",
  ])
    assert.ok(body.includes(text));
});
const context = { exports: noticeModule };
test("resident notifications keep each review, including repeat status decisions", () => {
  const repeated = {
    ...report,
    history: [
      ...report.history,
      { ...report.history[0], id: "hazard-again", changed_at: "2026-10-09T04:00:00Z" },
    ],
  };
  const notices = context.exports.residentNotices({
    reports: [repeated],
    announcements: [],
    forms: [],
    schedules: [],
  });
  assert.equal(notices.length, 3);
  assert.equal(new Set(notices.map((item) => item.id)).size, 3);
  assert.equal(notices[0].id, "report-history:hazard-again");
});
test("submission alone does not create an Official status update notice", () => {
  const pending = {
    ...report,
    history: [
      {
        id: "submission",
        status: "Pending",
        notes: null,
        reviewer_id: null,
        legacy: false,
        changed_at: "2026-10-09T02:00:00Z",
      },
    ],
  };
  assert.equal(
    context.exports.residentNotices({
      reports: [pending],
      announcements: [],
      forms: [],
      schedules: [],
    }).length,
    0,
  );
});
