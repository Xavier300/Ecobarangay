import "../public/collection-dates.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import "../public/admin-zones-data.js";
import "../public/admin-attention-data.js";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = new Date("2026-10-10T07:00:00+08:00");
const collector = { id: id(1), status: "Active", full_name: "Collector" };
const route = (changes = {}) => ({
  id: id(2),
  collector_id: collector.id,
  zone: "Zone 1",
  status: "Scheduled",
  time_start: "08:00:00",
  time_end: "10:00:00",
  day_of_week: "Sat",
  notes: '{"collection_date":"2026-10-10"}',
  ...changes,
});
const data = (changes = {}) => ({
  profiles: [collector],
  roles: [{ user_id: collector.id, role: "collector" }],
  areas: [{ id: id(3), zone: "Zone 1", active: true }],
  schedules: [route()],
  ...changes,
});
const model = (changes) => globalThis.EBAttentionData.model(data(changes), now);
test("only active collectors with valid identity and Collector role satisfy assignment", () => {
  assert.equal(model().total, 0);
  for (const changes of [
    { profiles: [] },
    { profiles: [{ ...collector, status: "Disabled" }] },
    { roles: [] },
    { schedules: [route({ collector_id: "invalid" })] },
    { schedules: [route({ collector_id: null })] },
  ]) {
    const result = model(changes);
    assert.ok(result.total >= 1);
    assert.equal(result.records[0].priority, "Critical");
    assert.equal(result.counts.schedules, 1);
  }
});
test("Philippine dates determine today, tomorrow and upcoming urgency", () => {
  for (const [day, priority, period] of [
    ["2026-10-10", "Critical", "Collection Today"],
    ["2026-10-11", "High", "Collection Tomorrow"],
    ["2026-10-13", "Normal", "Upcoming Collection"],
  ]) {
    const result = model({
      schedules: [route({ collector_id: null, notes: JSON.stringify({ collection_date: day }) })],
    });
    assert.equal(result.records[0].priority, priority);
    assert.equal(result.records[0].period, period);
  }
  assert.equal(
    globalThis.EBAttentionData.timing(route(), new Date("2026-10-09T23:00:00Z")).period,
    "Collection Today",
  );
});
test("fixed overdue windows remain visible but completed and cancelled routes are excluded", () => {
  const result = model({ schedules: [route({ notes: '{"collection_date":"2026-10-09"}' })] });
  assert.equal(result.records[0].period, "Overdue Schedule");
  assert.match(result.records[0].description, /remains Scheduled/);
  for (const status of ["Completed", "Cancelled", "Missed"])
    assert.equal(model({ schedules: [route({ status, collector_id: null })] }).total, 0);
});
test("recurring routes include current window without inventing historical overdue occurrences", () => {
  const recurring = route({ notes: "{}", collector_id: null });
  const inProgress = globalThis.EBAttentionData.model(
    data({ schedules: [recurring] }),
    new Date("2026-10-10T09:00:00+08:00"),
  );
  assert.equal(inProgress.records[0].period, "Collection Today");
  const next = globalThis.EBAttentionData.model(
    data({ schedules: [recurring] }),
    new Date("2026-10-10T11:00:00+08:00"),
  );
  assert.equal(next.records[0].period, "Upcoming Collection");
  assert.equal(new Date(next.records[0].due).toISOString(), "2026-10-17T00:00:00.000Z");
});
test("invalid calendar dates do not silently roll into another date", () => {
  assert.equal(
    globalThis.EBAttentionData.timing(route({ notes: '{"collection_date":"2026-02-30"}' }), now),
    null,
  );
  assert.match(
    model({ schedules: [route({ notes: '{"collection_date":"2026-02-30"}' })] }).records[0]
      .description,
    /date or time/,
  );
});
test("actual status controls report inclusion and hazardous urgency, preserving history without false alerts", () => {
  const reports = ["Pending", "For Action", "Hazardous", "Complied / Resolved"].map(
    (status, i) => ({
      id: id(10 + i),
      status,
      has_hazardous_history: true,
      title: "Special",
      description: "chemical waste",
      severity: "High",
      created_at: "2026-10-01T08:00:00+08:00",
      official_notes: "Existing notes",
    }),
  );
  const result = model({ reports });
  assert.equal(result.counts.reports, 3);
  assert.equal(result.critical, 1);
  assert.equal(result.records[0].priority, "Critical");
  assert.equal(result.records.find((row) => row.id === `report:${id(10)}`).priority, "Normal");
  assert.ok(!result.records.some((row) => row.id === `report:${id(13)}`));
  assert.match(result.records[0].age, /Waiting 8 days/);
});
test("compliance uses Under Review and snapshot zone, with urgency from actual linked collection", () => {
  const form = {
    id: id(20),
    resident_id: id(21),
    status: "Under Review",
    collection_date: "2026-10-10",
    collection_zone: "Zone 1",
    schedule_id: id(2),
    created_at: "2026-10-09T08:00:00+08:00",
  };
  const result = model({
    forms: [
      form,
      { ...form, id: id(22), status: "Verified" },
      { ...form, id: id(23), status: "Rejected" },
    ],
    profiles: [collector, { id: id(21), zone: "Zone 6", status: "Active" }],
    roles: [
      { user_id: id(1), role: "collector" },
      { user_id: id(21), role: "resident" },
    ],
    areas: [
      { id: id(3), zone: "Zone 1", active: true },
      { id: id(4), zone: "Zone 6", active: true },
    ],
  });
  assert.equal(result.counts.compliance, 1);
  const issue = result.records.find((row) => row.category === "compliance");
  assert.equal(issue.zone, "Zone 1");
  assert.equal(issue.priority, "High");
  assert.equal(
    model({ forms: [{ ...form, collection_date: "2026-10-11" }] }).records.find(
      (row) => row.category === "compliance",
    ).priority,
    "Normal",
  );
});
test("assignment and zone issues share one stable route identifier and one bell count", () => {
  const result = model({
    schedules: [route({ collector_id: null }), route({ collector_id: null })],
    areas: [{ id: id(3), zone: "Zone 1", active: false }],
  });
  assert.equal(result.total, 1);
  assert.equal(result.counts.schedules, 1);
  assert.equal(result.counts.zones, 0);
  assert.match(result.records[0].description, /inactive zone/);
});
test("zone-only route issues and missing resident zone are supported; inactive accounts alone are excluded", () => {
  assert.equal(model({ areas: [] }).counts.zones, 1);
  const result = model({
    profiles: [
      collector,
      { id: id(25), status: "Disabled" },
      { id: id(26), status: "Active", zone: "invalid" },
    ],
    roles: [
      { user_id: id(1), role: "collector" },
      { user_id: id(26), role: "resident" },
    ],
  });
  assert.equal(result.total, 1);
  assert.equal(result.counts.zones, 1);
});
test("missing roles and multiple-role session ambiguity are surfaced without automatic changes", () => {
  assert.equal(
    model({ profiles: [collector, { id: id(30), status: "Active" }] }).counts.accounts,
    1,
  );
  assert.equal(
    model({
      roles: [
        { user_id: id(1), role: "collector" },
        { user_id: id(1), role: "official" },
      ],
    }).counts.accounts,
    1,
  );
});
test("no invitation failures, permission minimums, or review SLA are fabricated", () => {
  const result = model({
    profiles: [
      collector,
      { id: id(31), status: "Active", position: "other", invitation_setup_completed_at: null },
    ],
    roles: [
      { user_id: id(1), role: "collector" },
      { user_id: id(31), role: "official" },
    ],
  });
  assert.equal(result.total, 0);
  assert.equal(result.counts.invitations, 0);
});
test("resolved assignments, reports and reviewed forms disappear in a fresh snapshot", () => {
  const first = model({
    schedules: [route({ collector_id: null })],
    reports: [{ id: id(40), status: "Pending" }],
    forms: [{ id: id(41), status: "Under Review" }],
  });
  assert.equal(first.total, 3);
  const next = model({
    reports: [{ id: id(40), status: "Complied / Resolved" }],
    forms: [{ id: id(41), status: "Verified" }],
  });
  assert.equal(next.total, 0);
});
test("sorting is deterministic, priority first then actual due or oldest waiting record", () => {
  const result = model({
    reports: [
      { id: id(51), status: "Pending", created_at: "2026-10-09T00:00:00Z" },
      { id: id(50), status: "Pending", created_at: "2026-10-01T00:00:00Z" },
      { id: id(52), status: "Hazardous", created_at: "2026-10-10T00:00:00Z" },
    ],
  });
  assert.deepEqual(
    result.records.map((row) => row.id),
    [52, 50, 51].map((n) => `report:${id(n)}`),
  );
});
