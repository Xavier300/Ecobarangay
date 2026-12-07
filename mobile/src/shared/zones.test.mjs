import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canonicalServiceZone,
  normalizeServiceAreas,
  standardZones,
  zoneColor,
  zoneColorName,
} from "./serviceAreas.ts";
import {
  equivalentZoneLabels,
  distinctResidentCollections,
  isZoneAudienceVisible,
  normalizedZone,
  schedulesForResidentZone,
} from "./zones.ts";

const recurring = (id, created_at, overrides = {}) => ({
  id,
  created_at,
  zone: "Zone 1",
  waste_type: "Recyc",
  day_of_week: "Tue",
  time_start: "06:00:00",
  time_end: "08:00:00",
  collector_id: "collector-1",
  status: "Scheduled",
  notes: JSON.stringify({ orig_id: id, collection_date: null }),
  ...overrides,
});
test("four repeated Tuesday releases produce one October 13 collection, retaining the latest actual ID", () => {
  const rows = [1, 4, 2, 3].map((number) => ({
    date: "2026-10-13",
    schedule: recurring(`release-${number}`, `2026-10-09T07:11:3${number}Z`),
  }));
  const original = structuredClone(rows);
  assert.deepEqual(
    distinctResidentCollections(rows).map((row) => row.schedule.id),
    ["release-4"],
  );
  assert.deepEqual(rows, original);
  assert.equal(distinctResidentCollections([...rows].reverse())[0].schedule.id, "release-4");
});
test("different collection details and history statuses remain separate", () => {
  const base = recurring("base", "2026-10-09T00:00:00Z");
  const variations = [
    { time_start: "09:00:00" },
    { waste_type: "Bio" },
    { collector_id: "collector-2" },
    { status: "Completed" },
    { status: "Missed" },
    { zone: "Zone 2" },
    { notes: '{"collection_date":"2026-10-13"}' },
    { notes: "Separate route instructions" },
  ].map((values, index) => recurring(`different-${index}`, base.created_at, values));
  const occurrences = [base, ...variations].map((schedule) => ({ date: "2026-10-13", schedule }));
  occurrences.push({ date: "2026-10-20", schedule: base });
  assert.equal(distinctResidentCollections(occurrences).length, occurrences.length);
});
test("zone aliases, waste ordering and release colors do not duplicate the same route", () => {
  const rows = [
    recurring("old", "2026-10-08", {
      waste_type: "Bio,Recyc",
      notes: '{"orig_id":"old","color":"#fff","collection_date":null}',
    }),
    recurring("new", "2026-10-09", {
      zone: "Zone A",
      waste_type: "Recyc, Bio",
      notes: '{"collection_date":null,"color":"#000","orig_id":"new"}',
    }),
  ].map((schedule) => ({ date: "2026-10-13", schedule }));
  assert.deepEqual(
    distinctResidentCollections(rows).map((row) => row.schedule.id),
    ["new"],
  );
});

test("equivalent zone labels normalize to the same service area", () => {
  for (const value of ["Zone A", "Zone 1", "Z1", "ZA", "A", "1"]) {
    assert.equal(normalizedZone(value), "zone 1");
  }
  assert.deepEqual(equivalentZoneLabels("Z1"), ["Zone 1", "Z1", "Zone A", "ZA"]);
  assert.equal(normalizedZone("Zone 6"), "zone 6");
  assert.deepEqual(equivalentZoneLabels("Z6"), ["Zone 6", "Z6"]);
});

test("resident announcement visibility honors zone audiences", () => {
  assert.equal(isZoneAudienceVisible("All", "Zone A"), true);
  assert.equal(isZoneAudienceVisible("📌 Info", "Zone A"), true);
  assert.equal(isZoneAudienceVisible("Zone:Zone 1", "Zone A"), true);
  assert.equal(isZoneAudienceVisible("Zone:Z2", "Zone A"), false);
});

test("own-zone tasks remain scoped when residents browse the complete schedule catalog", () => {
  const rows = [
    { id: "one", zone: "Zone A" },
    { id: "two", zone: "Zone 2" },
    { id: "other-one", zone: "Z1" },
    { id: "six", zone: "Zone 6" },
  ];
  assert.deepEqual(
    schedulesForResidentZone(rows, "Zone 1").map((row) => row.id),
    ["one", "other-one"],
  );
  assert.deepEqual(
    schedulesForResidentZone(rows, "Z6").map((row) => row.id),
    ["six"],
  );
});

test("account service areas always use the Zone 1 through Zone 6 catalog", () => {
  assert.equal(canonicalServiceZone("Zone D"), "Zone 4");
  assert.equal(canonicalServiceZone("Z6"), "Zone 6");
  const areas = normalizeServiceAreas([{ zone: "Zone A" }, { zone: "Zone 1" }, { zone: "Zone D" }]);
  assert.deepEqual(
    areas.map((area) => area.zone),
    standardZones,
  );
});

test("zone colors are distinct and consistent for equivalent zone names", () => {
  assert.equal(new Set(standardZones.map((zone) => zoneColor(zone))).size, 6);
  assert.equal(zoneColor("Zone A"), zoneColor("Zone 1"));
  assert.equal(zoneColor("Z6"), zoneColor("Zone 6"));
  assert.equal(zoneColor("Unknown zone"), "#94a3b8");
});

test("valid official schedule colors override zone defaults", () => {
  assert.equal(zoneColor("Zone 1", '{"color":"#FF8800"}'), "#FF8800");
  assert.equal(zoneColor("Zone 1", '{"color":"#abc"}'), "#aabbcc");
  assert.equal(zoneColorName("Zone 1"), "Green");
  assert.equal(zoneColorName("Zone 1", '{"color":"#ef4444"}'), "Red");
  assert.equal(zoneColorName("Zone 1", '{"color":"#abc"}'), "Custom (#aabbcc)");
});

test("legacy and invalid schedule colors safely use zone defaults", () => {
  for (const notes of [
    null,
    "",
    "Legacy notes",
    "null",
    "[]",
    "42",
    '{"color":42}',
    '{"color":"red"}',
    '{"color":"#12345678"}',
  ]) {
    assert.equal(zoneColor("Zone 2", notes), zoneColor("Zone 2"));
  }
});
