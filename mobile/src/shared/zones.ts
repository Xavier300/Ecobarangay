import type { Schedule } from "./schedule";

// Presentation only: retain all source records for linked declarations/history.
// Repeated releases of the same route should offer one collection choice.
export function distinctResidentCollections(occurrences: { date: string; schedule: Schedule }[]) {
  const distinct = new Map<string, { date: string; schedule: Schedule }>();
  for (const occurrence of occurrences) {
    const schedule = occurrence.schedule;
    let notes: unknown = schedule.notes;
    try {
      const parsed: unknown = JSON.parse(schedule.notes || "null");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        // Group IDs and colors describe a release, not a separate collection.
        notes = Object.entries(parsed)
          .filter(([key]) => !["orig_id", "color", "waste"].includes(key))
          .sort(([left], [right]) => left.localeCompare(right));
      }
    } catch {
      /* Preserve meaningful legacy notes as part of the identity. */
    }
    const key = JSON.stringify([
      occurrence.date,
      normalizedZone(schedule.zone),
      schedule.day_of_week,
      schedule.time_start,
      schedule.time_end,
      schedule.waste_type
        .split(",")
        .map((value) => value.trim())
        .sort(),
      schedule.collector_id || null,
      schedule.status,
      notes,
    ]);
    const previous = distinct.get(key);
    if (
      !previous ||
      (schedule.created_at || "").localeCompare(previous.schedule.created_at || "") > 0 ||
      (schedule.created_at === previous.schedule.created_at &&
        schedule.id.localeCompare(previous.schedule.id) > 0)
    )
      distinct.set(key, occurrence);
  }
  return [...distinct.values()];
}

export function schedulesForResidentZone(schedules: Schedule[], zone: string): Schedule[] {
  return schedules.filter((schedule) => normalizedZone(schedule.zone) === normalizedZone(zone));
}

export function normalizedZone(value: string) {
  const raw = value.trim().toLowerCase();
  const match = /^(?:zone\s*|z\s*)?([a-f]|[1-6])$/.exec(raw);
  if (!match) return raw;
  const number = /^[1-6]$/.test(match[1]) ? Number(match[1]) : match[1].charCodeAt(0) - 96;
  return `zone ${number}`;
}

export function equivalentZoneLabels(value: string) {
  const normalized = normalizedZone(value);
  const number = Number(/^zone ([1-6])$/.exec(normalized)?.[1]);
  if (!number) return [value.trim()];
  const labels = [`Zone ${number}`, `Z${number}`];
  if (number <= 4) {
    const letter = String.fromCharCode(64 + number);
    labels.push(`Zone ${letter}`, `Z${letter}`);
  }
  return labels;
}

export function isZoneAudienceVisible(audience: string, zone: string) {
  if (!audience.toLowerCase().startsWith("zone:")) return true;
  return normalizedZone(audience.slice(5)) === normalizedZone(zone);
}
