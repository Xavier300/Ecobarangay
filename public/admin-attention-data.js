/* Current operational conditions; no writes, historical alerts, or invented SLAs. */
(function (root) {
  const categories = {
    schedules: "Schedules",
    reports: "Reports",
    compliance: "Compliance",
    accounts: "Accounts",
    invitations: "Invitations",
    zones: "Zones",
  };
  const validId = (value) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value || "");
  const day = (date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  const date = (value) => {
    const d = new Date(value);
    return value && Number.isFinite(+d) ? d : null;
  };
  function calendar(value) {
    return (
      /^\d{4}-\d{2}-\d{2}$/.test(value || "") &&
      date(`${value}T00:00:00Z`)?.toISOString().slice(0, 10) === value
    );
  }
  const display = (value) =>
    date(value)?.toLocaleString("en-PH", {
      timeZone: "Asia/Manila",
      dateStyle: "medium",
      timeStyle: "short",
    }) || "Unavailable";
  function duration(milliseconds) {
    const minutes = Math.floor(Math.abs(milliseconds) / 60000);
    return minutes < 60
      ? `${minutes} min`
      : minutes < 1440
        ? `${Math.floor(minutes / 60)} hr`
        : `${Math.floor(minutes / 1440)} days`;
  }
  function timing(schedule, now) {
    let meta = {};
    try {
      meta = JSON.parse(schedule.notes || "{}") || {};
    } catch {
      /* Legacy notes remain valid. */
    }
    const timePattern = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;
    if (
      !timePattern.test(schedule.time_start || "") ||
      !timePattern.test(schedule.time_end || "") ||
      schedule.time_end <= schedule.time_start
    )
      return null;
    let start;
    if (meta.collection_date) {
      if (!calendar(meta.collection_date)) return null;
      start = date(`${meta.collection_date}T${schedule.time_start}+08:00`);
    } else {
      // Include a recurring route currently in progress, then move to its next real occurrence.
      start = root.EBZonesData.nextCollection(
        schedule,
        new Date(+new Date(`${day(now)}T00:00:00+08:00`) - 1),
      );
      if (!start) return null;
      const end = date(`${day(start)}T${schedule.time_end}+08:00`);
      if (end < now) start = root.EBZonesData.nextCollection(schedule, now);
    }
    if (!start) return null;
    const end = date(`${day(start)}T${schedule.time_end}+08:00`);
    const today = day(now),
      tomorrow = day(new Date(+new Date(`${today}T00:00:00+08:00`) + 86400000));
    const period =
      end < now
        ? "Overdue Schedule"
        : day(start) === today
          ? "Collection Today"
          : day(start) === tomorrow
            ? "Collection Tomorrow"
            : "Upcoming Collection";
    return {
      start: +start,
      end: +end,
      period,
      label: `${display(start)} – ${end.toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" })}`,
      age:
        end < now
          ? `Overdue by ${duration(+now - +end)}`
          : start <= now
            ? "Collection in progress"
            : `Collection in ${duration(+start - +now)}`,
    };
  }
  function model(
    { profiles = [], roles = [], schedules = [], reports = [], forms = [], areas = [] },
    now = new Date(),
  ) {
    const users = new Map(profiles.map((row) => [row.id, row]));
    const roleMap = new Map();
    for (const row of roles) {
      if (!roleMap.has(row.user_id)) roleMap.set(row.user_id, new Set());
      roleMap.get(row.user_id).add(row.role);
    }
    const zones = new Map();
    for (const row of areas) {
      const key = root.EBZonesData.canonicalZone(row.zone);
      const old = zones.get(key);
      zones.set(key, { id: old?.id || row.id, active: Boolean(old?.active || row.active) });
    }
    const issues = new Map();
    const add = (issue) => {
      if (!issues.has(issue.id)) issues.set(issue.id, issue);
    };
    const action = (type, id, label, assign = false) => ({
      label,
      href: validId(id)
        ? `/official.html?activity=${type}&record=${id}&source=attention${assign ? "&operation=assign" : ""}`
        : null,
    });
    const account = (id, label = "View Account") => ({
      label,
      href: validId(id) ? `/admin.html?view=users&account=${id}` : null,
    });
    const waiting = (created) =>
      date(created)
        ? `Waiting ${duration(Math.max(0, +now - +date(created)))}`
        : "Submission time unavailable";
    for (const schedule of schedules) {
      if (schedule.status !== "Scheduled") continue;
      const reasons = [],
        collector = users.get(schedule.collector_id),
        assignedRoles = roleMap.get(schedule.collector_id);
      if (!schedule.collector_id) reasons.push("No collector assigned.");
      else if (!validId(schedule.collector_id)) reasons.push("Invalid collector reference.");
      else if (!collector) reasons.push("Collector profile is missing.");
      else {
        if (collector.status !== "Active") reasons.push("Collector account is not active.");
        if (!assignedRoles?.has("collector"))
          reasons.push("Assigned account does not have the Collector role.");
      }
      const invalidAssignment = reasons.length > 0,
        when = timing(schedule, now);
      if (!when) reasons.push("Collection date or time needs verification.");
      if (when?.period === "Overdue Schedule")
        reasons.push("One-time route remains Scheduled after its collection window.");
      const zone = root.EBZonesData.canonicalZone(schedule.zone),
        area = zones.get(zone);
      if (!area) reasons.push("Schedule references an unconfigured zone.");
      else if (!area.active) reasons.push("Schedule references an inactive zone.");
      if (!reasons.length) continue;
      const category =
        invalidAssignment || !when || when.period === "Overdue Schedule" ? "schedules" : "zones";
      const priority =
        when?.period === "Collection Today"
          ? "Critical"
          : ["Collection Tomorrow", "Overdue Schedule"].includes(when?.period)
            ? "High"
            : "Normal";
      const actions = [action("schedule", schedule.id, "View Schedule")];
      if (invalidAssignment)
        actions.unshift(
          action(
            "schedule",
            schedule.id,
            schedule.collector_id ? "Reassign Collector" : "Assign Collector",
            true,
          ),
        );
      if (area && validId(area.id))
        actions.push({ label: "View Zone", href: `/admin.html?view=zones&zone=${area.id}` });
      add({
        id: `schedule:${schedule.id}`,
        category,
        priority,
        title: `${zone || "Unknown zone"} collection`,
        zone,
        description: reasons.join(" "),
        created: schedule.created_at,
        due: when?.start,
        period: when?.period || "Date unavailable",
        age: when?.age || "Collection timing unavailable",
        details: [
          ["Collection", when?.label || "Unavailable"],
          ["Waste type", schedule.waste_type || "Unavailable"],
          [
            "Collector",
            collector?.full_name || (schedule.collector_id ? "Account unavailable" : "Unassigned"),
          ],
          ["Status", schedule.status],
        ],
        actions,
      });
    }
    for (const report of reports) {
      if (!["Pending", "For Action", "Hazardous"].includes(report.status)) continue;
      add({
        id: `report:${report.id}`,
        category: "reports",
        priority: report.status === "Hazardous" ? "Critical" : "Normal",
        title: `Report #${report.id}`,
        zone: report.location || "Location unavailable",
        description:
          report.status === "Pending"
            ? "Awaiting Official review or verification."
            : report.status === "Hazardous"
              ? "Current hazardous classification requires urgent handling."
              : "Confirmed issue remains For Action.",
        created: report.created_at,
        age: waiting(report.created_at),
        details: [
          ["Category", report.title || "Unavailable"],
          ["Status", report.status],
          ["Severity", report.severity || "Unavailable"],
          ["Submitted", display(report.created_at)],
          ["Official notes", report.official_notes || "No review notes recorded."],
        ],
        actions: [action("report", report.id, "View Report")],
      });
    }
    const scheduleMap = new Map(schedules.map((row) => [row.id, row]));
    for (const form of forms) {
      if (form.status !== "Under Review") continue;
      const schedule = scheduleMap.get(form.schedule_id),
        when = schedule ? timing(schedule, now) : null;
      const collection = calendar(form.collection_date) ? form.collection_date : null;
      const collectionSoon =
        when &&
        (!collection || day(new Date(when.start)) === collection) &&
        ["Collection Today", "Collection Tomorrow"].includes(when.period);
      add({
        id: `form:${form.id}`,
        category: "compliance",
        priority: collectionSoon ? "High" : "Normal",
        title: `Compliance form #${form.id}`,
        zone: form.collection_zone || users.get(form.resident_id)?.zone || "Zone unavailable",
        description: "Self-Compliance verification is awaiting review.",
        created: form.created_at,
        due: collectionSoon ? when.start : null,
        age: waiting(form.created_at),
        details: [
          ["Resident", users.get(form.resident_id)?.full_name || "Account unavailable"],
          ["Collection date", collection || "Unavailable"],
          ["Related schedule", form.schedule_id || "Not linked"],
          ["Status", form.status],
          ["Submitted", display(form.created_at)],
        ],
        actions: [action("form", form.id, "Review Form")],
      });
    }
    for (const profile of profiles) {
      if (profile.status !== "Active") continue;
      const assigned = [...(roleMap.get(profile.id) || [])],
        invalid =
          !assigned.length ||
          assigned.some((role) => !["admin", "official", "resident", "collector"].includes(role));
      // The current web/mobile session resolver expects one role; multiple roles need explicit review.
      const reasons = invalid
        ? ["Active account has a missing or invalid role."]
        : assigned.length > 1
          ? ["Multiple roles require review: the current session resolver selects one role."]
          : [];
      const zone = root.EBZonesData.canonicalZone(profile.zone);
      if (assigned.length === 1 && assigned[0] === "resident" && !zones.has(zone))
        reasons.push("Resident zone is missing or unconfigured.");
      if (!reasons.length) continue;
      add({
        id: `account:${profile.id}`,
        category: invalid || assigned.length > 1 ? "accounts" : "zones",
        priority: "Normal",
        title: profile.full_name || "Account requires review",
        zone,
        description: reasons.join(" "),
        created: profile.created_at,
        age: "Account consistency review",
        details: [
          ["Role", assigned.join(", ") || "Missing"],
          ["Created", display(profile.created_at)],
        ],
        actions: [account(profile.id)],
      });
    }
    const rank = { Critical: 0, High: 1, Normal: 2 };
    const records = [...issues.values()].sort(
      (a, b) =>
        rank[a.priority] - rank[b.priority] ||
        (a.due || +date(a.created) || Infinity) - (b.due || +date(b.created) || Infinity) ||
        (+date(b.created) || 0) - (+date(a.created) || 0) ||
        a.id.localeCompare(b.id),
    );
    const counts = Object.fromEntries(
      Object.keys(categories).map((key) => [
        key,
        records.filter((row) => row.category === key).length,
      ]),
    );
    return {
      records,
      counts,
      total: records.length,
      critical: records.filter((row) => row.priority === "Critical").length,
    };
  }
  root.EBAttentionData = { model, timing, display, categories, validId };
})(globalThis);
