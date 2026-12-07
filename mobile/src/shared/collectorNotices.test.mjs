import assert from "node:assert/strict";
import { test } from "node:test";
import { dateKey } from "./schedule.ts";
import { noticeModule } from "./notificationsHarness.mjs";
const notices = noticeModule.collectorNotices;
const form = {
  id: "f1",
  status: "Under Review",
  household_address: "Household",
  collection_date: "2026-11-01",
  created_at: "2026-10-08T10:00:00Z",
};

test("assigned pending declarations create alerts regardless of collection date", () => {
  const result = notices([], [], [form]);
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "collector-compliance:f1:Under Review");
  assert.match(result[0].body, /Household.*2026-11-01/);
});

test("reviewed declarations no longer demand collector review", () => {
  assert.equal(
    notices(
      [],
      [],
      [
        { ...form, status: "Verified" },
        { ...form, status: "Rejected" },
      ],
    ).length,
    0,
  );
});

test("existing announcement and scheduled collection alerts remain available", () => {
  const today = new Date();
  const schedule = {
    id: "s1",
    status: "Scheduled",
    zone: "Zone 1",
    waste_type: "Bio",
    notes: JSON.stringify({ collection_date: dateKey(today) }),
  };
  const result = notices(
    [schedule],
    [{ id: "a1", title: "Notice", body: "Announcement", created_at: form.created_at }],
    [form],
  );
  assert.equal(result.length, 3);
  assert.ok(result.some((item) => item.id === "announcement:a1"));
  assert.ok(result.some((item) => item.id === `collector:s1:${dateKey(today)}`));
});
