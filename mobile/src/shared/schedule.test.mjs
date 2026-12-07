import assert from "node:assert/strict";
import { test } from "node:test";
import { collectionDate, displayTime, latestReleasedSchedule } from "./schedule.ts";
import {
  occurrenceDates,
  nextOccurrence,
  assignedUpcoming,
  manilaDateKey,
  addCalendarDays,
} from "./recurrence.ts";
import { distinctResidentCollections } from "./zones.ts";

const now = new Date("2026-10-10T07:00:00+08:00");
const weekly = {
  id: "weekly",
  day_of_week: "Tue",
  status: "Scheduled",
  collector_id: "collector",
  time_start: "06:00",
  time_end: "08:00",
  notes: null,
};
const dates = (row = weekly, from = "2026-10-01", through = "2026-10-31", at = now, options = {}) =>
  occurrenceDates(row, from, through, at, options);
test("Tuesday recurrence excludes October 6 and begins October 13, 20, 27", () => {
  assert.deepEqual(dates(), ["2026-10-13", "2026-10-20", "2026-10-27"]);
});
test("today is eligible until collection ends; overdue remains actionable only for collectors", () => {
  const row = { ...weekly, day_of_week: "Sat" };
  assert.equal(nextOccurrence(row, now), "2026-10-10");
  const late = new Date("2026-10-10T09:00:00+08:00");
  assert.equal(nextOccurrence(row, late), "2026-10-17");
  assert.equal(nextOccurrence(row, late, { includeElapsedToday: true }), "2026-10-10");
});
test("future start and configured end bound the recurrence", () => {
  assert.deepEqual(
    dates({ ...weekly, notes: '{"start_date":"2026-10-21","end_date":"2026-10-28"}' }),
    ["2026-10-27"],
  );
  assert.equal(
    nextOccurrence({ ...weekly, created_at: "2027-01-01T00:00:00Z" }, now),
    "2027-01-05",
  );
});
test("weekday stays correct over month and year boundaries", () => {
  assert.deepEqual(dates(weekly, "2026-10-28", "2026-11-10"), ["2026-11-03", "2026-11-10"]);
  assert.deepEqual(dates(weekly, "2026-12-30", "2027-01-15"), ["2027-01-05", "2027-01-12"]);
  assert.equal(addCalendarDays("2028-02-28", 1), "2028-02-29");
});
test("cancelled, completed, and missed rows never generate upcoming dots or mutate history", () => {
  for (const status of ["Cancelled", "Completed", "Missed"]) {
    const row = { ...weekly, status, notes: '{"collection_date":"2026-10-13"}' };
    assert.deepEqual(dates(row), []);
    assert.equal(row.status, status);
    assert.equal(collectionDate(row), "2026-10-13");
  }
});
test("current assignment and deduplicated IDs determine collector occurrences", () => {
  assert.equal(
    assignedUpcoming(
      [weekly, weekly, { ...weekly, id: "other", collector_id: "other" }],
      "collector",
      now,
    ).length,
    1,
  );
  assert.equal(
    assignedUpcoming([{ ...weekly, collector_id: "other" }], "collector", now).length,
    0,
  );
});
test("duplicate releases produce one resident marker for an equivalent collection", () => {
  const row = { ...weekly, zone: "Zone 1", waste_type: "Bio", created_at: "2026-10-01T00:00:00Z" };
  const occurrences = [row, { ...row, id: "duplicate" }].flatMap((schedule) =>
    dates(schedule).map((date) => ({ date, schedule })),
  );
  assert.equal(distinctResidentCollections(occurrences).length, 3);
});
test("Philippine midnight is independent of UTC and device timezone", () => {
  assert.equal(manilaDateKey(new Date("2026-10-09T16:00:00Z")), "2026-10-10");
  assert.equal(manilaDateKey(new Date("2026-10-09T15:59:59Z")), "2026-10-09");
  assert.deepEqual(dates({ ...weekly, notes: '{"start_date":"2026-02-30"}' }), []);
  assert.deepEqual(dates({ ...weekly, notes: '{"collection_date":"2026-02-30"}' }), []);
});

test("collection times explicitly label morning, afternoon, midnight and noon", () => {
  for (const [start, end, expected] of [
    ["06:00:00", "08:00:00", "6:00 AM – 8:00 AM"],
    ["13:30", "17:45", "1:30 PM – 5:45 PM"],
    ["00:00:00", "12:00:00", "12:00 AM – 12:00 PM"],
    ["11:30:00", "13:00:00", "11:30 AM – 1:00 PM"],
    ["23:59:00", null, "11:59 PM"],
    [null, null, "Time pending"],
    ["24:00", "bad time", "Time pending – Time pending"],
  ]) {
    const record = { time_start: start, time_end: end };
    assert.equal(displayTime(record), expected);
    assert.equal(record.time_start, start);
    assert.equal(record.time_end, end);
  }
});

const schedule = (id, date, released, status = "Scheduled") => ({
  id,
  zone: "Zone 1",
  waste_type: "Bio",
  day_of_week: "Mon",
  time_start: "08:00:00",
  time_end: "10:00:00",
  status,
  notes: JSON.stringify({ collection_date: date }),
  created_at: released,
});

test("collection card follows release order rather than collection date", () => {
  const old = schedule("old", "2026-12-01", "2026-10-01T08:00:00Z");
  const released = schedule("new", "2026-10-07", "2026-10-06T08:00:00Z");
  const rows = [old, released];
  assert.equal(latestReleasedSchedule(rows), released);
  assert.deepEqual(rows, [old, released]);
});

test("released dates remain after completion and outside the upcoming window", () => {
  const completed = schedule("completed", "2026-09-01", "2026-08-30T08:00:00Z", "Completed");
  assert.equal(collectionDate(latestReleasedSchedule([completed])), "2026-09-01");
  assert.equal(latestReleasedSchedule([{ ...completed, status: "Missed" }]).id, "completed");
});

test("unreleased or cancelled rows do not replace a released collection", () => {
  const released = schedule("released", "2026-10-07", "2026-10-01T08:00:00Z");
  const draft = schedule("draft", "2026-10-08", "2026-10-06T08:00:00Z", "Draft");
  const cancelled = { ...draft, id: "cancelled", status: "Cancelled" };
  assert.equal(latestReleasedSchedule([draft, cancelled, released]), released);
  assert.equal(latestReleasedSchedule([draft, cancelled]), null);
  assert.equal(latestReleasedSchedule([]), null);
});
