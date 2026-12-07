// Canonical calendar rules. The web build generates collection-dates.js from this file.
export type CollectionRule = {
  id?: string;
  day_of_week: string;
  status: string;
  notes?: string | null;
  created_at?: string;
  time_start?: string | null;
  time_end?: string | null;
  collector_id?: string | null;
};
export type OccurrenceOptions = { includeElapsedToday?: boolean; futureStartOnly?: boolean };
export function manilaDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return ["year", "month", "day"].map((key) => parts.find((p) => p.type === key)?.value).join("-");
}
export function validCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
export function addCalendarDays(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function scheduleMetadata(schedule: CollectionRule): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(schedule.notes || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
export function fixedCollectionDate(schedule: CollectionRule): string | null {
  const value = scheduleMetadata(schedule).collection_date;
  return validCalendarDate(value) ? value : null;
}
function clock(value: string | null | undefined): string | null {
  return value && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/.test(value)
    ? value.slice(0, 8)
    : null;
}
export function occurrenceDates(
  schedule: CollectionRule,
  from: string,
  through: string,
  now = new Date(),
  options: OccurrenceOptions = {},
): string[] {
  if (schedule.status !== "Scheduled" || !validCalendarDate(from) || !validCalendarDate(through))
    return [];
  const meta = scheduleMetadata(schedule);
  for (const key of ["collection_date", "start_date", "end_date"]) {
    if (meta[key] != null && !validCalendarDate(meta[key])) return [];
  }
  const today = manilaDateKey(now);
  const created = schedule.created_at && new Date(schedule.created_at);
  const start = validCalendarDate(meta.start_date)
    ? meta.start_date
    : created && Number.isFinite(created.getTime())
      ? manilaDateKey(created)
      : "0001-01-01";
  const end = validCalendarDate(meta.end_date) ? meta.end_date : through;
  const lower = [from, today, start].sort().at(-1)!;
  const upper = end < through ? end : through;
  if (lower > upper) return [];
  const fixed = fixedCollectionDate(schedule);
  const weekday = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(
    String(schedule.day_of_week || "")
      .trim()
      .slice(0, 3)
      .toLowerCase(),
  );
  if (!fixed && weekday < 0) return [];
  let date =
    fixed || addCalendarDays(lower, (weekday - new Date(`${lower}T00:00:00Z`).getUTCDay() + 7) % 7);
  const dates: string[] = [];
  for (; date <= upper; date = addCalendarDays(date, 7)) {
    if (date >= lower) {
      const time = options.futureStartOnly
        ? clock(schedule.time_start)
        : clock(schedule.time_end) || clock(schedule.time_start);
      const elapsed = time && new Date(`${date}T${time}+08:00`) <= now;
      if (
        (!options.futureStartOnly || time) &&
        (!elapsed || (!options.futureStartOnly && options.includeElapsedToday))
      )
        dates.push(date);
    }
    if (fixed) break;
  }
  return dates;
}
export function nextOccurrence(
  schedule: CollectionRule,
  now = new Date(),
  options: OccurrenceOptions = {},
): string | null {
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
export function assignedUpcoming<T extends CollectionRule>(
  schedules: T[],
  collectorId: string,
  now = new Date(),
): T[] {
  const seen = new Set<string>();
  return schedules.filter((schedule) => {
    if (
      !collectorId ||
      schedule.collector_id !== collectorId ||
      !nextOccurrence(schedule, now, { includeElapsedToday: true })
    )
      return false;
    const key = schedule.id || JSON.stringify(schedule);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
