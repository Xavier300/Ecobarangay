// Generated from mobile/src/shared/recurrence.ts; run npm run sync:schedules.
(function(root) { const exports = {};
"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.manilaDateKey = manilaDateKey;
exports.validCalendarDate = validCalendarDate;
exports.addCalendarDays = addCalendarDays;
exports.scheduleMetadata = scheduleMetadata;
exports.fixedCollectionDate = fixedCollectionDate;
exports.occurrenceDates = occurrenceDates;
exports.nextOccurrence = nextOccurrence;
exports.assignedUpcoming = assignedUpcoming;
function manilaDateKey(date = new Date()) {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Manila",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);
    return ["year", "month", "day"].map((key) => parts.find((p) => p.type === key)?.value).join("-");
}
function validCalendarDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
        return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function addCalendarDays(key, days) {
    const date = new Date(`${key}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}
function scheduleMetadata(schedule) {
    try {
        const parsed = JSON.parse(schedule.notes || "{}");
        return parsed && typeof parsed === "object" && !Array.isArray(parsed)
            ? parsed
            : {};
    }
    catch {
        return {};
    }
}
function fixedCollectionDate(schedule) {
    const value = scheduleMetadata(schedule).collection_date;
    return validCalendarDate(value) ? value : null;
}
function clock(value) {
    return value && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(value)
        ? value.slice(0, 8)
        : null;
}
function occurrenceDates(schedule, from, through, now = new Date(), options = {}) {
    if (schedule.status !== "Scheduled" || !validCalendarDate(from) || !validCalendarDate(through))
        return [];
    const meta = scheduleMetadata(schedule);
    for (const key of ["collection_date", "start_date", "end_date"]) {
        if (meta[key] != null && !validCalendarDate(meta[key]))
            return [];
    }
    const today = manilaDateKey(now);
    const created = schedule.created_at && new Date(schedule.created_at);
    const start = validCalendarDate(meta.start_date)
        ? meta.start_date
        : created && Number.isFinite(created.getTime())
            ? manilaDateKey(created)
            : "0001-01-01";
    const end = validCalendarDate(meta.end_date) ? meta.end_date : through;
    const lower = [from, today, start].sort().at(-1);
    const upper = end < through ? end : through;
    if (lower > upper)
        return [];
    const fixed = fixedCollectionDate(schedule);
    const weekday = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(String(schedule.day_of_week || "")
        .trim()
        .slice(0, 3)
        .toLowerCase());
    if (!fixed && weekday < 0)
        return [];
    let date = fixed || addCalendarDays(lower, (weekday - new Date(`${lower}T00:00:00Z`).getUTCDay() + 7) % 7);
    const dates = [];
    for (; date <= upper; date = addCalendarDays(date, 7)) {
        if (date >= lower) {
            const time = options.futureStartOnly
                ? clock(schedule.time_start)
                : clock(schedule.time_end) || clock(schedule.time_start);
            const elapsed = time && new Date(`${date}T${time}+08:00`) <= now;
            if ((!options.futureStartOnly || time) &&
                (!elapsed || (!options.futureStartOnly && options.includeElapsedToday)))
                dates.push(date);
        }
        if (fixed)
            break;
    }
    return dates;
}
function nextOccurrence(schedule, now = new Date(), options = {}) {
    const today = manilaDateKey(now);
    const meta = scheduleMetadata(schedule);
    const created = schedule.created_at && new Date(schedule.created_at);
    const lower = validCalendarDate(meta.start_date)
        ? meta.start_date
        : created && Number.isFinite(created.getTime())
            ? manilaDateKey(created)
            : today;
    const from = lower > today ? lower : today;
    const fixed = fixedCollectionDate(schedule);
    const through = fixed && fixed > from ? fixed : addCalendarDays(from, 14);
    return occurrenceDates(schedule, from, through, now, options)[0] || null;
}
function assignedUpcoming(schedules, collectorId, now = new Date()) {
    const seen = new Set();
    return schedules.filter((schedule) => {
        if (!collectorId ||
            schedule.collector_id !== collectorId ||
            !nextOccurrence(schedule, now, { includeElapsedToday: true }))
            return false;
        const key = schedule.id || JSON.stringify(schedule);
        if (seen.has(key))
            return false;
        seen.add(key);
        return true;
    });
}

root.EBCollectionDates = exports;
})(typeof window === "undefined" ? globalThis : window);
