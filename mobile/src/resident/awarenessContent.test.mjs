import assert from "node:assert/strict";
import { test } from "node:test";
import {
  awarenessCategories,
  wasteItems,
  searchWasteItems,
  weeklyTip,
  weeklyTips,
  lawSources,
  legalGuides,
  legalQualification,
  guidanceReminder,
} from "./awarenessContent.ts";
import { wasteCategories } from "../shared/wasteDeclaration.ts";

test("Five educational groups preserve the existing four submission codes", () => {
  assert.deepEqual(
    awarenessCategories.map((category) => category.title),
    [
      "Biodegradables",
      "Recyclables",
      "Residuals with Potential for Recycling",
      "Residuals for Disposal",
      "Special Wastes",
    ],
  );
  assert.equal(awarenessCategories.filter((category) => category.code === "Resid").length, 2);
  for (const category of awarenessCategories)
    assert.ok(wasteCategories.some((existing) => existing.code === category.code));
  for (const item of wasteItems)
    assert.ok(awarenessCategories.some((category) => category.id === item.category));
});
test("All requested household items have deterministic local results with preparation guidance", () => {
  for (const name of [
    "Food scraps",
    "Leaves",
    "Plastic bottles",
    "Sachets",
    "Cardboard",
    "Glass bottles",
    "Aluminum cans",
    "Batteries",
    "Light bulbs",
    "Mobile phones",
    "Diapers",
    "Sanitary pads",
    "Broken glass",
    "Paint containers",
  ]) {
    const result = searchWasteItems(name).find((item) => item.name === name);
    assert.ok(result, name);
    assert.ok(result.preparation.length > 30);
  }
});
test("Search handles case, spaces, spelling aliases and unknown items without classifying them", () => {
  for (const [query, name] of [
    ["  PLASTIC   BOTTLES  ", "Plastic bottles"],
    ["aluminium", "Aluminum cans"],
    ["batery", "Batteries"],
    ["cardbord", "Cardboard"],
    ["e-waste", "Mobile phones"],
    ["sachhet", "Sachets"],
  ])
    assert.ok(searchWasteItems(query).some((item) => item.name === name));
  assert.deepEqual(searchWasteItems(""), []);
  assert.deepEqual(searchWasteItems("   "), []);
  assert.deepEqual(searchWasteItems("unknown chemical mixture"), []);
});
test("Recovery depends on local acceptance; hazardous and sharp items retain warnings", () => {
  assert.match(searchWasteItems("sachets")[0].preparation, /confirmed recovery program/);
  assert.match(searchWasteItems("sachets")[0].warning, /soiled wrappers/);
  for (const name of [
    "Batteries",
    "Light bulbs",
    "Mobile phones",
    "Paint containers",
    "Expired medicines",
    "Construction debris",
    "Broken glass",
  ])
    assert.ok(searchWasteItems(name).find((item) => item.name === name).warning);
  assert.match(searchWasteItems("broken glass")[0].warning, /Broken bulbs|chemically contaminated/);
});
test("Weekly tip is stable through the Philippine week and changes exactly at Monday midnight", () => {
  const start = new Date("2026-10-04T16:00:00Z"); // October 5, Monday, PHT.
  const current = weeklyTip(start);
  assert.equal(weeklyTip(new Date("2026-10-09T04:00:00Z")), current);
  assert.equal(weeklyTip(new Date("2026-10-11T15:59:59.999Z")), current);
  assert.notEqual(weeklyTip(new Date("2026-10-11T16:00:00Z")), current);
  assert.equal(weeklyTip(new Date(start.getTime() + weeklyTips.length * 7 * 86400000)), current);
  assert.ok(weeklyTips.includes(weeklyTip(new Date("1969-12-01T00:00:00Z"))));
  assert.ok(weeklyTips.includes(weeklyTip(new Date("invalid"))));
});
test("Legal summaries keep statutory base penalties qualified and use vetted HTTPS source pages", () => {
  assert.match(legalQualification, /not today's assessed fines/);
  assert.match(legalQualification, /10% every three years/);
  for (const guide of legalGuides) assert.ok(lawSources[guide.source]);
  for (const source of Object.values(lawSources)) {
    const url = new URL(source.url);
    assert.equal(url.protocol, "https:");
    assert.equal(url.hostname, "lawphil.net");
  }
  assert.match(
    legalGuides.find((guide) => guide.source === "cleanWater").penalty,
    /no current fine/,
  );
  assert.equal(
    guidanceReminder,
    "Check with your Barangay/LGU for current disposal guidelines and regulations.",
  );
});
