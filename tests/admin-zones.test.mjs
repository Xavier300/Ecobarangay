import "../public/collection-dates.js";
import assert from "node:assert/strict";
import test from "node:test";
import "../public/admin-zones-data.js";

const { model, nextCollection, readAll, integrity } = globalThis.EBZonesData;
test("configured records determine totals; aliases share metrics, ambiguous roles excluded", () => {
  const zones = model({
    areas: [
      { id: "one", zone: "Zone 1", active: true },
      { id: "alias", zone: "Zone A", active: false },
      { id: "two", zone: "Zone 2", active: false },
    ],
    profiles: [
      { id: "a", zone: "Z1", status: "Active" },
      { id: "b", zone: "Zone 1", status: "Disabled" },
      { id: "c", zone: "Zone 2", status: "Active" },
      { id: "d", zone: "Zone 1", status: "Active" },
    ],
    roles: [
      { user_id: "a", role: "resident" },
      { user_id: "b", role: "resident" },
      { user_id: "c", role: "collector" },
      { user_id: "d", role: "resident" },
      { user_id: "d", role: "official" },
    ],
    schedules: [],
  });
  assert.equal(zones.length, 2);
  assert.equal(zones[0].active, true);
  assert.equal(zones[0].registered, 2);
  assert.equal(zones[0].residents, 1);
  assert.equal(zones[0].disabled, 1);
  assert.equal(zones[1].active, false);
  assert.equal(zones[1].residents, 0);
  assert.equal(zones[0].reports, null);
});
test("permanent catalog integrity detects missing, duplicate, conflicting and unknown records without inventing rows", () => {
  const complete = Array.from({ length: 6 }, (_, i) => ({
    id: String(i),
    zone: `Zone ${i + 1}`,
    active: true,
  }));
  assert.deepEqual(integrity(complete), []);
  assert.match(integrity(complete.slice(0, 5)).join(" "), /Missing configured zones: Zone 6/);
  const issues = integrity([
    ...complete,
    { id: "alias", zone: "Zone A", active: false },
    { id: "unknown", zone: "Zone 7", active: true },
  ]).join(" ");
  assert.match(issues, /2 catalog records/);
  assert.match(issues, /inconsistent activation/);
  assert.match(issues, /Unexpected legacy zone: Zone 7/);
  assert.equal(complete.length, 6);
});
test("duplicate transport rows do not inflate upcoming occurrence counts", () => {
  const schedule = {
    id: "schedule",
    zone: "Zone 1",
    status: "Scheduled",
    time_start: "08:00",
    notes: '{"collection_date":"2099-01-01"}',
  };
  const result = model({
    areas: [{ id: "zone", zone: "Zone 1", active: true }],
    profiles: [],
    roles: [],
    schedules: [schedule, { ...schedule }],
  });
  assert.equal(result[0].upcoming.length, 1);
});
test("dated and recurring collections use Philippine time and exclude past or invalid dates", () => {
  const now = new Date("2026-10-09T01:00:00Z"); // Friday, 9 AM PHT
  const schedule = {
    status: "Scheduled",
    day_of_week: "Friday",
    time_start: "08:00:00",
    notes: "{}",
  };
  assert.equal(nextCollection(schedule, now).toISOString(), "2026-10-16T00:00:00.000Z");
  assert.equal(
    nextCollection({ ...schedule, day_of_week: "Fri" }, now).toISOString(),
    "2026-10-16T00:00:00.000Z",
  );
  assert.equal(
    nextCollection({ ...schedule, time_start: "10:00" }, now).toISOString(),
    "2026-10-09T02:00:00.000Z",
  );
  assert.equal(
    nextCollection({ ...schedule, notes: JSON.stringify({ collection_date: "2026-10-09" }) }, now),
    null,
  );
  assert.equal(
    nextCollection(
      { ...schedule, notes: JSON.stringify({ collection_date: "2026-10-10" }) },
      now,
    ).toISOString(),
    "2026-10-10T00:00:00.000Z",
  );
  assert.equal(
    nextCollection({ ...schedule, notes: JSON.stringify({ collection_date: "2027-02-30" }) }, now),
    null,
  );
  assert.equal(nextCollection({ ...schedule, status: "Completed" }, now), null);
  assert.equal(nextCollection({ ...schedule, time_start: null }, now), null);
  assert.equal(nextCollection({ ...schedule, day_of_week: "Unknown" }, now), null);
});
test("distinct schedule IDs are counted and sorted only inside their configured zone", () => {
  const schedule = {
    zone: "Zone 2",
    status: "Scheduled",
    day_of_week: "Monday",
    time_start: "10:00",
    notes: "{}",
    collector_id: "c",
    waste_type: "Recyclable",
  };
  const zones = model(
    {
      areas: [{ id: "a", zone: "Zone 2", active: true }],
      profiles: [{ id: "c", full_name: "Collector", zone: "Zone 1" }],
      roles: [{ user_id: "c", role: "collector" }],
      schedules: [
        { ...schedule, id: "one" },
        { ...schedule, id: "two" },
        { ...schedule, id: "other", zone: "Zone 1" },
      ],
    },
    new Date("2026-10-09T01:00:00Z"),
  );
  assert.equal(zones[0].upcoming.length, 2);
  assert.equal(zones[0].upcoming[0].collectorName, "Collector");
});
test("pagination counts all authorized records and propagates errors instead of false zeros", async () => {
  const rows = Array.from({ length: 1201 }, (_, id) => ({ id }));
  let pages = 0;
  const result = await readAll(() => ({
    range(start, end) {
      pages++;
      return Promise.resolve({ data: rows.slice(start, end + 1) });
    },
  }));
  assert.equal(result.data.length, 1201);
  assert.equal(pages, 3);
  await assert.rejects(
    readAll(() => ({
      range() {
        return Promise.resolve({ error: { message: "Not authorized" } });
      },
    })),
    /Not authorized/,
  );
});
