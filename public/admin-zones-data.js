/* Shared, side-effect-free zone calculations for the existing Admin portal. */
(function (root) {
  const permanentZones = ["Zone 1", "Zone 2", "Zone 3", "Zone 4", "Zone 5", "Zone 6"];
  const canonicalZone = (value) => {
    const raw = String(value || "").trim();
    const match = /^(?:Zone\s*|Z\s*)?([A-F]|[1-6])$/i.exec(raw);
    return match
      ? `Zone ${/^[1-6]$/.test(match[1]) ? Number(match[1]) : match[1].toUpperCase().charCodeAt(0) - 64}`
      : raw;
  };
  function nextCollection(schedule, now = new Date()) {
    const key = root.EBCollectionDates.nextOccurrence(schedule, now, { futureStartOnly: true });
    return key ? new Date(`${key}T${schedule.time_start}+08:00`) : null;
  }

  function model({ areas, profiles, roles, schedules }, now = new Date()) {
    const roleMap = new Map();
    for (const item of roles) {
      if (!roleMap.has(item.user_id)) roleMap.set(item.user_id, new Set());
      roleMap.get(item.user_id).add(item.role);
    }
    const residents = profiles.filter(
      (profile) => roleMap.get(profile.id)?.size === 1 && roleMap.get(profile.id).has("resident"),
    );
    const groups = new Map();
    for (const area of areas) {
      const name = canonicalZone(area.zone);
      if (!groups.has(name)) groups.set(name, { name, records: [], active: false });
      groups.get(name).records.push(area);
      groups.get(name).active ||= area.active === true;
    }
    return [...groups.values()]
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
      .map((zone) => {
        const registered = residents.filter((profile) => canonicalZone(profile.zone) === zone.name);
        const upcoming = schedules
          .flatMap((schedule) => {
            if (canonicalZone(schedule.zone) !== zone.name) return [];
            const date = nextCollection(schedule, now);
            if (!date) return [];
            const collector = profiles.find(
              (profile) =>
                profile.id === schedule.collector_id && roleMap.get(profile.id)?.has("collector"),
            );
            return [
              {
                ...schedule,
                nextDate: date,
                collectorName:
                  collector?.full_name ||
                  (schedule.collector_id ? "Assigned collector unavailable" : "Unassigned"),
              },
            ];
          })
          .filter(
            (schedule, index, rows) => rows.findIndex((row) => row.id === schedule.id) === index,
          )
          .sort((a, b) => a.nextDate - b.nextDate || a.id.localeCompare(b.id));
        return {
          ...zone,
          registered: registered.length,
          residents: registered.filter((profile) => profile.status === "Active").length,
          disabled: registered.filter((profile) => profile.status === "Disabled").length,
          otherStatus: registered.filter(
            (profile) => !["Active", "Disabled"].includes(profile.status),
          ).length,
          upcoming,
          reports: null,
        };
      });
  }
  function integrity(areas) {
    const grouped = new Map();
    for (const area of areas) {
      const name = canonicalZone(area.zone);
      if (!grouped.has(name)) grouped.set(name, []);
      grouped.get(name).push(area);
    }
    const messages = [];
    const missing = permanentZones.filter((zone) => !grouped.has(zone));
    if (missing.length)
      messages.push(
        `Missing configured zones: ${missing.join(", ")}. Existing records have not been recreated.`,
      );
    for (const [zone, records] of grouped) {
      if (!permanentZones.includes(zone))
        messages.push(
          `Unexpected legacy zone: ${zone || "(blank)"}. Review its existing record before changing it.`,
        );
      if (records.length > 1)
        messages.push(
          `${zone} has ${records.length} catalog records. No records were merged or deleted.`,
        );
      if (new Set(records.map((row) => row.active)).size > 1)
        messages.push(`${zone} has inconsistent activation values; at least one record is active.`);
    }
    return messages;
  }
  async function readAll(factory) {
    const rows = [];
    for (let start = 0; ; start += 500) {
      const result = await factory().range(start, start + 499);
      if (result.error) throw new Error(result.error.message || "Could not load zone data.");
      rows.push(...(result.data || []));
      if (!result.data || result.data.length < 500) return { data: rows, error: null };
    }
  }
  root.EBZonesData = { canonicalZone, nextCollection, model, readAll, permanentZones, integrity };
})(globalThis);
