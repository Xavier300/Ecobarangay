import {
  manilaDateKey,
  fixedCollectionDate,
  occurrenceDates,
  addCalendarDays,
} from "./recurrence.ts";
export type Schedule = {
  id: string;
  zone: string;
  waste_type: string;
  day_of_week: string;
  time_start: string | null;
  time_end: string | null;
  status: string;
  notes: string | null;
  created_at?: string;
  updated_at?: string;
  collector_id?: string | null;
};

// Release order is independent of today's date or the calendar's selected month.
export function latestReleasedSchedule(schedules: Schedule[]): Schedule | null {
  return (
    schedules
      .filter((schedule) => ["Scheduled", "Completed", "Missed"].includes(schedule.status))
      .sort(
        (left, right) =>
          (right.created_at || "").localeCompare(left.created_at || "") ||
          (collectionDate(right) || "").localeCompare(collectionDate(left) || "") ||
          left.id.localeCompare(right.id),
      )[0] || null
  );
}

export function collectionDate(schedule: Schedule): string | null {
  return fixedCollectionDate(schedule);
}

export const dateKey = manilaDateKey;

export function isInPeriod(
  schedule: Schedule,
  period: "today" | "week",
  today = new Date(),
): boolean {
  const key = dateKey(today);
  return (
    occurrenceDates(schedule, key, addCalendarDays(key, period === "today" ? 0 : 6), today, {
      includeElapsedToday: true,
    }).length > 0
  );
}

export function displayDate(schedule: Schedule): string {
  const exactDate = collectionDate(schedule);
  if (!exactDate) return `Every ${schedule.day_of_week}`;
  return new Date(`${exactDate}T12:00:00`).toLocaleDateString("en-PH", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function displayTime(schedule: Schedule): string {
  return `${displayClockTime(schedule.time_start)}${schedule.time_end ? ` – ${displayClockTime(schedule.time_end)}` : ""}`;
}

function displayClockTime(value: string | null): string {
  const match = value && /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(value);
  if (!match) return "Time pending";
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
}
