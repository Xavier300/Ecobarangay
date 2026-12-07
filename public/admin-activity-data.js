/* Authorized, bounded reads and allowlisted presentation for Admin audit history. */
(function (root) {
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const FIELDS = "id,actor_id,level,category,action,details,created_at";
  const EXPORT_LIMIT = 5000;
  const lookup = (map, key) =>
    typeof key === "string" && Object.hasOwn(map, key) ? map[key] : undefined;
  const positions = {
    barangay_official: "Barangay Official",
    secretary: "Secretary",
    waste_coordinator: "Waste Coordinator",
    cctv_operator: "CCTV Operator",
    other: "Other approved position",
  };
  const roleLabels = {
    admin: "Admin",
    official: "Official",
    resident: "Resident",
    collector: "Collector",
  };
  const categories = {
    accounts: "Accounts",
    invitations: "Invitations",
    roles: "Roles & Permissions",
    zones: "Zones",
    schedules: "Schedules",
    reports: "Reports",
    compliance: "Compliance",
    announcements: "Announcements",
    system: "System",
  };
  const permissions = {
    "reports.view": "View reports",
    "reports.manage": "Manage reports",
    "schedules.view": "View schedules",
    "schedules.manage": "Manage schedules",
    "compliance.view": "View compliance",
    "compliance.manage": "Manage compliance",
    "residents.view": "View residents",
    "cctv.view": "View CCTV",
    "cctv.manage": "Manage CCTV",
    "analytics.view": "View analytics",
    "announcements.view": "View announcements",
    "announcements.manage": "Manage announcements",
  };
  const actions = new Set([
    "Account invited as collector",
    "Account invited as official",
    "Account status changed",
    "Account disabled",
    "Account enabled",
    "Role assigned",
    "Role removed",
    "Official permission granted",
    "Official permission revoked",
    "Report submitted",
    "Report status changed",
    "Report approved",
    "Report disapproved",
    "Household form submitted",
    "Household form status changed",
    "Collection status changed",
    "Announcement created",
    "Announcement status changed",
    "Announcement deleted",
    "Announcement push queued",
  ]);
  const values = new Set([
    "Active",
    "Disabled",
    "Pending",
    "For Action",
    "Hazardous",
    "Complied / Resolved",
    "Approved",
    "Disapproved",
    "Verified",
    "Rejected",
    "Scheduled",
    "Completed",
    "Cancelled",
    "Draft",
    "Published",
    "Archived",
    "admin",
    "official",
    "resident",
    "collector",
    "barangay_official",
    "secretary",
    "waste_coordinator",
    "cctv_operator",
    "other",
  ]);
  const validId = (value) => typeof value === "string" && UUID.test(value);
  const day = (date) =>
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  function shiftDay(date, offset) {
    return new Date(Date.parse(date + "T00:00:00Z") + offset * 86400000).toISOString().slice(0, 10);
  }
  function validDate(value) {
    const timestamp = Date.parse(value + "T00:00:00Z");
    return (
      /^\d{4}-\d{2}-\d{2}$/.test(value || "") &&
      Number.isFinite(timestamp) &&
      new Date(timestamp).toISOString().slice(0, 10) === value
    );
  }
  function dateBounds(filters, now = new Date()) {
    const today = day(now);
    let first, last;
    if (filters.date === "today") first = last = today;
    else if (filters.date === "7" || filters.date === "30") {
      first = shiftDay(today, 1 - Number(filters.date));
      last = today;
    } else if (filters.date === "custom") {
      if (!validDate(filters.start) || !validDate(filters.end) || filters.start > filters.end)
        throw new Error("Choose a valid start and end date.");
      first = filters.start;
      last = filters.end;
    } else return {};
    return {
      start: new Date(first + "T00:00:00+08:00").toISOString(),
      end: new Date(shiftDay(last, 1) + "T00:00:00+08:00").toISOString(),
    };
  }
  function category(log) {
    if (log.category === "User") {
      if (/^Account invited/.test(log.action || "")) return "invitations";
      if (/^(Role |Official permission )/.test(log.action || "")) return "roles";
      return "accounts";
    }
    return (
      lookup(
        {
          Zone: "zones",
          Schedule: "schedules",
          Report: "reports",
          Compliance: "compliance",
          Announcement: "announcements",
          System: "system",
        },
        log.category,
      ) || ""
    );
  }
  function target(log) {
    const details =
      log.details && typeof log.details === "object" && !Array.isArray(log.details)
        ? log.details
        : {};
    const id = (
      log.category === "User"
        ? [details.target_user_id, details.invited_user_id, details.user_id, details.record_id]
        : [details.record_id]
    ).find(validId);
    if (!id) return null;
    const table = lookup(
      {
        User: "profiles",
        Report: "reports",
        Compliance: "compliance_forms",
        Schedule: "schedules",
        Announcement: "announcements",
        Zone: "service_areas",
      },
      log.category,
    );
    return table
      ? {
          id,
          table,
          type: {
            profiles: "account",
            reports: "report",
            compliance_forms: "form",
            schedules: "schedule",
            announcements: "announcement",
            service_areas: "zone",
          }[table],
        }
      : null;
  }
  function profileName(profiles, id) {
    const profile = profiles.get(id);
    // Current profile labels are not historical actor snapshots. Never use details.user as an actor.
    return typeof profile?.full_name === "string" && profile.full_name.trim()
      ? profile.full_name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 160)
      : `Account ${id}`;
  }
  function present(log, profiles = new Map()) {
    const referenced = target(log);
    const details = log.details || {};
    const title = actions.has(log.action)
      ? log.action
      : /^Announcement created:/.test(log.action || "")
        ? "Announcement created"
        : "Activity recorded";
    const actor = validId(log.actor_id) ? profileName(profiles, log.actor_id) : "Unknown actor";
    const affected = referenced
      ? referenced.type === "account"
        ? profileName(profiles, referenced.id)
        : `${referenced.type.charAt(0).toUpperCase() + referenced.type.slice(1)} #${referenced.id}`
      : "Reference not recorded";
    // Never render arbitrary JSON or free-form metadata. Display only recorded, known values.
    const changeValue = (value) =>
      value === null
        ? "Not set"
        : values.has(value)
          ? positions[value] || roleLabels[value] || value
          : "";
    const before = Object.hasOwn(details, "before") ? changeValue(details.before) : "";
    const after = Object.hasOwn(details, "after") ? changeValue(details.after) : "";
    const timestamp = new Date(log.created_at);
    const validTime = Number.isFinite(timestamp.getTime());
    return {
      id: log.id,
      title,
      actor,
      affected,
      referenced,
      category: categories[category(log)] || "Other activity",
      level: ["INFO", "WARNING", "ERROR", "SECURITY"].includes(log.level) ? log.level : "OTHER",
      before,
      after,
      permission: lookup(permissions, details.permission) || "",
      position: lookup(positions, details.position) || "",
      date: validTime
        ? new Intl.DateTimeFormat("en-PH", {
            timeZone: "Asia/Manila",
            year: "numeric",
            month: "short",
            day: "numeric",
          }).format(timestamp)
        : "Date not recorded",
      time: validTime
        ? new Intl.DateTimeFormat("en-PH", {
            timeZone: "Asia/Manila",
            hour: "numeric",
            minute: "2-digit",
            second: "2-digit",
            hour12: true,
          }).format(timestamp)
        : "",
      localDay: validTime ? day(timestamp) : "",
    };
  }
  function group(localDay, now = new Date()) {
    return localDay === day(now)
      ? "Today"
      : localDay === shiftDay(day(now), -1)
        ? "Yesterday"
        : "Earlier";
  }
  async function authorize(db) {
    const identity = await db.auth.getUser();
    if (identity.error || !identity.data?.user?.id)
      throw new Error("Admin authorization required. Sign in again.");
    const id = identity.data.user.id;
    const [profile, roles] = await Promise.all([
      db.from("profiles").select("status").eq("id", id).maybeSingle(),
      db.from("user_roles").select("role").eq("user_id", id),
    ]);
    if (
      profile.error ||
      roles.error ||
      !profile.data ||
      profile.data.status === "Disabled" ||
      !roles.data?.some((entry) => entry.role === "admin")
    )
      throw new Error("Active Admin authorization required.");
    return id;
  }
  function quotedPattern(search) {
    const literal = search.replace(/[\\%_*]/g, (match) => "\\" + match);
    return '"%' + literal.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '%"';
  }
  async function prepare(db, filters, now = new Date()) {
    const search = String(filters.search || "").trim();
    if (search.length > 100) throw new Error("Keep the search to 100 characters or fewer.");
    const bounds = dateBounds(filters, now);
    let ids = [];
    if (search) {
      const match = await db
        .from("profiles")
        .select("id")
        .ilike("full_name", "%" + search.replace(/[\\%_]/g, (x) => "\\" + x) + "%")
        .limit(101);
      if (match.error) throw new Error("Could not search account names. Retry.");
      if (match.data?.length > 100)
        throw new Error("Too many matching account names. Use a more specific search.");
      ids = (match.data || []).map((profile) => profile.id).filter(validId);
      if (validId(search) && !ids.includes(search)) ids.push(search);
    }
    return { ...filters, search, ids, bounds };
  }
  function query(db, prepared, { page = 1, size = 20, cutoff } = {}) {
    if (![20, 50, 200].includes(size) || !Number.isInteger(page) || page < 1)
      throw new Error("Invalid activity page.");
    let q = db.from("system_logs").select(FIELDS, { count: "exact" });
    const { category: filter, level, search, ids = [], bounds = {} } = prepared;
    if (["accounts", "invitations", "roles"].includes(filter)) {
      q = q.eq("category", "User");
      if (filter === "invitations") q = q.like("action", "Account invited%");
      if (filter === "roles") q = q.or("action.like.Role *,action.like.Official permission *");
      if (filter === "accounts")
        q = q
          .not("action", "like", "Account invited%")
          .not("action", "like", "Role %")
          .not("action", "like", "Official permission %");
    } else if (filter) {
      const raw = lookup(
        {
          zones: "Zone",
          schedules: "Schedule",
          reports: "Report",
          compliance: "Compliance",
          announcements: "Announcement",
          system: "System",
        },
        filter,
      );
      if (!raw) throw new Error("Unsupported category.");
      q = q.eq("category", raw);
    }
    if (level) {
      if (!["INFO", "WARNING", "ERROR", "SECURITY"].includes(level))
        throw new Error("Unsupported level.");
      q = q.eq("level", level);
    }
    if (bounds.start) q = q.gte("created_at", bounds.start).lt("created_at", bounds.end);
    if (cutoff) q = q.lte("created_at", cutoff);
    if (search) {
      const pattern = quotedPattern(search);
      const parts = [
        "action",
        "details->>record_id",
        "details->>target_user_id",
        "details->>invited_user_id",
        "details->>user_id",
      ].map((field) => `${field}.ilike.${pattern}`);
      if (ids.length)
        for (const field of [
          "actor_id",
          "details->>record_id",
          "details->>target_user_id",
          "details->>invited_user_id",
          "details->>user_id",
        ])
          parts.push(`${field}.in.(${ids.join(",")})`);
      q = q.or(parts.join(","));
    }
    return q
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range((page - 1) * size, page * size - 1);
  }
  async function profilesFor(db, logs) {
    const ids = [
      ...new Set(
        logs
          .flatMap((log) => [
            log.actor_id,
            target(log)?.table === "profiles" ? target(log).id : null,
          ])
          .filter(validId),
      ),
    ];
    const profiles = new Map();
    for (let start = 0; start < ids.length; start += 100) {
      const result = await db
        .from("profiles")
        .select("id,full_name")
        .in("id", ids.slice(start, start + 100));
      if (result.error) throw new Error("Could not load activity account labels. Retry.");
      for (const profile of result.data || []) profiles.set(profile.id, profile);
    }
    return profiles;
  }
  function csvCell(value) {
    let text = String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
    if (/^[\s\uFEFF]*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }
  function csv(rows) {
    return (
      "\uFEFF" +
      [
        [
          "Date (Asia/Manila)",
          "Time (Asia/Manila)",
          "Level",
          "Category",
          "Action",
          "Actor (current name)",
          "Affected User/Record (current name)",
          "Previous Value",
          "New Value",
        ],
        ...rows.map((row) => [
          row.date,
          row.time,
          row.level,
          row.category,
          row.title,
          row.actor,
          row.affected,
          row.before,
          row.after,
        ]),
      ]
        .map((row) => row.map(csvCell).join(","))
        .join("\r\n")
    );
  }
  async function exportCsv(db, filters, { isCurrent = () => true } = {}) {
    await authorize(db);
    const cutoff = new Date().toISOString();
    const prepared = await prepare(db, filters);
    const rows = [];
    let expected;
    for (let page = 1; ; page++) {
      if (!isCurrent()) throw new Error("Export cancelled because the session or filters changed.");
      const result = await query(db, prepared, { page, size: 200, cutoff });
      if (result.error || typeof result.count !== "number")
        throw new Error("Export failed. Retry.");
      expected ??= result.count;
      if (expected > EXPORT_LIMIT)
        throw new Error(
          `Export limit is ${EXPORT_LIMIT.toLocaleString()} records. Narrow the filters first.`,
        );
      if (result.count !== expected) throw new Error("Activity changed during export. Retry.");
      const profiles = await profilesFor(db, result.data || []);
      rows.push(...(result.data || []).map((log) => present(log, profiles)));
      if (rows.length >= expected) break;
      if (!result.data?.length) throw new Error("Activity changed during export. Retry.");
    }
    if (rows.length !== expected || new Set(rows.map((row) => row.id)).size !== expected)
      throw new Error("Activity changed during export. Retry.");
    await authorize(db);
    if (!isCurrent()) throw new Error("Export cancelled because the session or filters changed.");
    return { csv: csv(rows), count: rows.length };
  }
  root.EBActivityData = {
    categories,
    validId,
    dateBounds,
    category,
    target,
    present,
    group,
    authorize,
    prepare,
    query,
    profilesFor,
    csvCell,
    csv,
    exportCsv,
    EXPORT_LIMIT,
  };
})(typeof window === "undefined" ? globalThis : window);
