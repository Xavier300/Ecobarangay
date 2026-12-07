import { test } from "node:test";
import assert from "node:assert/strict";
import {
  barangayToday,
  formatCollectionDateInput,
  validateCollectionDate,
} from "./complianceDate.ts";

test("manual dates accept today and future dates, rejecting past and invalid dates", () => {
  assert.equal(validateCollectionDate("2026-10-08", "2026-10-08"), "2026-10-08");
  assert.equal(validateCollectionDate("2026-10-09", "2026-10-08"), "2026-10-09");
  assert.throws(() => validateCollectionDate("2026-10-07", "2026-10-08"), /today or a future/);
  for (const value of ["2026-02-30", "2026-13-01", "2026-10", "", "2026-1-08"])
    assert.throws(() => validateCollectionDate(value, "2026-01-01"), /collection date/);
});

test("manual date input inserts separators and follows barangay timezone", () => {
  assert.equal(formatCollectionDateInput("20261009"), "2026-10-09");
  assert.equal(formatCollectionDateInput("2026-10-09"), "2026-10-09");
  assert.equal(formatCollectionDateInput("20261009123"), "2026-10-09");
  assert.equal(barangayToday(new Date("2026-10-07T16:01:00Z")), "2026-10-08");
  assert.equal(barangayToday(new Date("2026-10-07T15:59:00Z")), "2026-10-07");
});
