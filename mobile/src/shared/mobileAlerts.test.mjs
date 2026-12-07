import assert from "node:assert/strict";
import { test } from "node:test";
import { noticeModule as notices } from "./notificationsHarness.mjs";
import {
  pushNoticeTarget,
  requestNotificationsScreen,
  consumeNotificationsScreenRequest,
  subscribeNotificationsScreen,
} from "../notifications/navigation.ts";
const now = new Date("2026-10-09T04:00:00Z");
const base = { reports: [], forms: [], schedules: [], announcements: [], formWeights: {} };
test("Reviewed form uses actual review time and comments while preserving stable local notice IDs", () => {
  const result = notices.residentNotices(
    {
      ...base,
      forms: [
        {
          id: "f",
          status: "Rejected",
          created_at: "2026-10-01T00:00:00Z",
          updated_at: "2026-10-09T03:00:00Z",
          reviewed_at: "2026-10-09T02:00:00Z",
          review_comment: "Separate batteries.",
          collection_zone: "Zone 1",
          collection_date: "2026-10-10",
        },
      ],
    },
    now,
  )[0];
  assert.equal(result.id, "compliance:f:Rejected");
  assert.equal(result.at, Date.parse("2026-10-09T02:00:00Z"));
  assert.match(result.body, /Separate batteries/);
  assert.equal(result.destination.recordId, "f");
  assert.equal(result.priority, "important");
});
test("Historical Hazardous classification is retained without pretending a resolved issue is urgent", () => {
  const report = {
    id: "r",
    title: "Waste",
    status: "Complied / Resolved",
    location: "Riverside",
    history: [
      {
        id: "h",
        status: "Hazardous",
        notes: "Stay away.",
        reviewer_id: "official",
        changed_at: "2026-10-08T01:00:00Z",
      },
    ],
  };
  const result = notices.residentNotices({ ...base, reports: [report] }, now)[0];
  assert.equal(result.priority, "important");
  assert.match(result.body, /Hazardous.*\nOfficial Notes: Stay away/);
  assert.ok(result.details.some((field) => field.value === "Complied / Resolved"));
  const urgent = notices.residentNotices(
    { ...base, reports: [{ ...report, status: "Hazardous" }] },
    now,
  )[0];
  assert.equal(urgent.priority, "urgent");
});
test("Today/tomorrow collections use verified dates and status, not words in titles", () => {
  const data = [
    {
      id: "today",
      zone: "Zone 1",
      waste_type: "Bio",
      status: "Scheduled",
      notes: JSON.stringify({ collection_date: "2026-10-09" }),
      created_at: "2026-10-08T03:00:00Z",
    },
    {
      id: "tomorrow",
      zone: "Zone 1",
      waste_type: "Bio",
      status: "Scheduled",
      notes: JSON.stringify({ collection_date: "2026-10-10" }),
    },
    {
      id: "cancel",
      zone: "Zone 1",
      waste_type: "Bio",
      status: "Cancelled",
      notes: JSON.stringify({ collection_date: "2026-10-09" }),
      updated_at: "2026-10-09T02:00:00Z",
    },
  ];
  const result = notices.collectionNotices(data, false, now);
  assert.equal(result.find((item) => item.destination.recordId === "today").priority, "urgent");
  assert.equal(
    result.find((item) => item.destination.recordId === "tomorrow").priority,
    "important",
  );
  assert.equal(
    result.find((item) => item.destination.recordId === "cancel").title,
    "Collection cancelled",
  );
  const announcement = notices.announcementNotice({
    id: "a",
    title: "URGENT WARNING",
    body: "Warning",
    created_at: now.toISOString(),
    audience: "All",
  });
  assert.equal(announcement.priority, "informational");
});
test("Date groups respect Philippine midnight and Monday week boundaries", () => {
  assert.equal(notices.noticeDateGroup(Date.parse("2026-10-08T16:00:00Z"), now.getTime()), "Today");
  assert.equal(
    notices.noticeDateGroup(Date.parse("2026-10-07T16:00:00Z"), now.getTime()),
    "Yesterday",
  );
  assert.equal(
    notices.noticeDateGroup(Date.parse("2026-10-05T01:00:00Z"), now.getTime()),
    "This Week",
  );
  assert.equal(
    notices.noticeDateGroup(Date.parse("2026-10-04T01:00:00Z"), now.getTime()),
    "Earlier",
  );
  assert.match(notices.exactNoticeTime(now.getTime()), /PHT/);
  assert.equal(
    notices.relativeNoticeTime(now.getTime() - 20 * 60000, now.getTime()),
    "20 minutes ago",
  );
});
test("Push destinations accept supported structured UUID metadata only and pending events consume once", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  for (const kind of ["report", "compliance", "collector-compliance", "schedule", "announcement"])
    assert.equal(pushNoticeTarget({ kind, record_id: id }).recordId, id);
  for (const value of [
    null,
    {},
    { kind: "admin", record_id: id },
    { kind: "toString", record_id: id },
    { kind: "__proto__", record_id: id },
    { kind: "report", record_id: "../../../admin" },
    { url: "https://evil.example" },
  ])
    assert.equal(pushNoticeTarget(value), undefined);
  let calls = 0;
  const unsubscribe = subscribeNotificationsScreen(() => calls++);
  requestNotificationsScreen({ kind: "report", record_id: id });
  assert.equal(calls, 1);
  assert.equal(consumeNotificationsScreenRequest().target.type, "report");
  assert.equal(consumeNotificationsScreenRequest(), false);
  unsubscribe();
  requestNotificationsScreen();
  assert.equal(calls, 1);
  assert.deepEqual(consumeNotificationsScreenRequest(), { target: undefined });
});
