import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as native from "../mobile/src/shared/recurrence.ts";
import "../public/collection-dates.js";
const web = globalThis.EBCollectionDates;
test("generated web and mobile calendar rules agree for all statuses and boundaries", () => {
  for (const status of ["Scheduled", "Completed", "Cancelled", "Missed"]) {
    for (const notes of [
      null,
      '{"start_date":"2026-10-21"}',
      '{"start_date":"2026-10-13","end_date":"2026-10-20"}',
      '{"collection_date":"2026-10-13"}',
    ]) {
      const row = {
        id: "record",
        status,
        notes,
        day_of_week: "Tue",
        time_start: "06:00",
        time_end: "08:00",
      };
      const now = new Date("2026-10-10T00:00:00Z");
      assert.deepEqual(
        web.occurrenceDates(row, "2026-10-01", "2027-01-10", now),
        native.occurrenceDates(row, "2026-10-01", "2027-01-10", now),
      );
    }
  }
});
test("Official generator uses authorized raw status rows, future dates, and intact historical references", () => {
  const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
  const code = html.slice(
    html.indexOf("function generateWeek(){"),
    html.indexOf("function renderWeek(){"),
  );
  const now = new Date("2026-10-10T07:00:00+08:00");
  class Clock extends Date {
    constructor(...args) {
      super(...(args.length ? args : [now]));
    }
  }
  const row = {
    id: "tuesday",
    day_of_week: "Tue",
    status: "Scheduled",
    notes: null,
    time_start: "06:00",
    time_end: "08:00",
    created_at: "2026-10-01T00:00:00Z",
  };
  const context = {
    Date: Clock,
    window: { EBCollectionDates: web },
    WEEK: [],
    fmtTime: (value) => value,
    ZONES: [
      {
        id: "zone",
        name: "Zone 1",
        waste: ["Bio"],
        collector: "Collector",
        rows: [
          row,
          {
            ...row,
            id: "completed",
            status: "Completed",
            notes: '{"collection_date":"2026-10-06"}',
          },
        ],
      },
    ],
  };
  runInNewContext(code + "\ngenerateWeek();", context);
  assert.equal(context.WEEK.filter((item) => item.status === "Scheduled").length, 1);
  assert.equal(
    web.manilaDateKey(context.WEEK.find((item) => item.status === "Scheduled").date),
    "2026-10-13",
  );
  assert.equal(context.WEEK.find((item) => item.status === "Completed").recordId, "completed");
});
