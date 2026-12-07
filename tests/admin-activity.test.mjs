import assert from "node:assert/strict";
import test from "node:test";
await import("../public/admin-activity-data.js");
const audit = globalThis.EBActivityData;
const admin = "11111111-1111-4111-8111-111111111111";
const resident = "22222222-2222-4222-8222-222222222222";
const log = {
  id: resident,
  actor_id: admin,
  action: "Account disabled",
  category: "User",
  level: "INFO",
  created_at: "2026-10-09T16:30:00Z",
  details: {
    target_user_id: resident,
    before: "Active",
    after: "Disabled",
    password: "NEVER_RENDER",
    token: "NEVER_RENDER",
    user: "FALSE_ACTOR",
  },
};
function database({
  role = "admin",
  status = "Active",
  logs = [log],
  count = logs.length,
  names = [],
} = {}) {
  const calls = [];
  return {
    calls,
    auth: { getUser: async () => ({ data: { user: { id: admin } } }) },
    from(table) {
      const call = { table, operations: [], start: 0, end: 199, filters: [] };
      calls.push(call);
      const query = {};
      for (const method of [
        "select",
        "eq",
        "in",
        "order",
        "like",
        "ilike",
        "or",
        "not",
        "gte",
        "lt",
        "lte",
        "limit",
        "range",
      ])
        query[method] = (...args) => {
          call.operations.push([method, ...args]);
          if (method === "range") [call.start, call.end] = args;
          if (method === "eq") call.filters.push(args);
          return query;
        };
      const result = () =>
        table === "system_logs"
          ? { data: logs.slice(call.start, call.end + 1), count, error: null }
          : table === "user_roles"
            ? { data: [{ role }], error: null }
            : {
                data: names.length
                  ? names
                  : [
                      { id: admin, status, full_name: "Admin Maria" },
                      { id: resident, full_name: "Resident Juan" },
                    ],
                error: null,
              };
      query.maybeSingle = async () => ({ data: { id: admin, status }, error: null });
      query.then = (resolve, reject) => Promise.resolve(result()).then(resolve, reject);
      return query;
    },
  };
}
test("Philippine inclusive date ranges use UTC midnight boundaries, including leap dates", () => {
  const now = new Date("2026-10-09T16:30:00Z");
  assert.deepEqual(audit.dateBounds({ date: "today" }, now), {
    start: "2026-10-09T16:00:00.000Z",
    end: "2026-10-10T16:00:00.000Z",
  });
  assert.equal(audit.dateBounds({ date: "7" }, now).start, "2026-10-03T16:00:00.000Z");
  assert.equal(audit.dateBounds({ date: "30" }, now).start, "2026-09-10T16:00:00.000Z");
  assert.deepEqual(audit.dateBounds({ date: "custom", start: "2024-02-29", end: "2024-03-01" }), {
    start: "2024-02-28T16:00:00.000Z",
    end: "2024-03-01T16:00:00.000Z",
  });
  for (const filters of [
    { date: "custom", start: "2026-02-29", end: "2026-03-01" },
    { date: "custom", start: "2026-13-01", end: "2026-13-02" },
    { date: "custom", start: "2026-10-10", end: "2026-10-09" },
  ])
    assert.throws(() => audit.dateBounds(filters), /valid start/);
});
test("actor and affected account remain distinct; arbitrary details and fabricated changes stay hidden", () => {
  const profiles = new Map([
    [admin, { full_name: "Admin Maria" }],
    [resident, { full_name: "Resident Juan" }],
  ]);
  const shown = audit.present(log, profiles);
  assert.equal(shown.actor, "Admin Maria");
  assert.equal(shown.affected, "Resident Juan");
  assert.equal(shown.before, "Active");
  assert.equal(shown.after, "Disabled");
  assert.equal(shown.level, "INFO");
  assert.equal(audit.present({ ...log, actor_id: null }, profiles).actor, "Unknown actor");
  assert.equal(
    audit.present({
      ...log,
      details: {
        target_user_id: resident,
        after: "https://private/token",
        before: { password: "secret" },
      },
    }).after,
    "",
  );
  assert.equal(
    audit.present({
      ...log,
      action: "Official permission granted",
      details: { user_id: resident, permission: "reports.manage" },
    }).before,
    "",
  );
  assert.ok(!JSON.stringify(shown).includes("NEVER_RENDER"));
  assert.ok(!JSON.stringify(shown).includes("FALSE_ACTOR"));
  assert.equal(
    audit.present({ ...log, action: "Announcement created: sensitive private title" }).title,
    "Announcement created",
  );
  assert.equal(audit.present({ ...log, action: "token=secret" }).title, "Activity recorded");
  assert.equal(
    audit.present({ ...log, details: { position: "constructor", permission: "__proto__" } })
      .permission,
    "",
  );
  assert.equal(audit.present({ ...log, category: "constructor" }).referenced, null);
  assert.equal(audit.target({ ...log, category: "Report", details: { user_id: resident } }), null);
  assert.equal(
    audit.present({
      ...log,
      details: { before: "resident", after: "collector", position: "secretary" },
    }).after,
    "Collector",
  );
  assert.equal(audit.present({ ...log, details: { position: "secretary" } }).position, "Secretary");
});
test("presentation retains real record reference and Manila date grouping", () => {
  assert.equal(
    audit.target({ ...log, category: "Report", details: { record_id: resident } }).table,
    "reports",
  );
  assert.equal(audit.target({ ...log, details: { record_id: "javascript:alert(1)" } }), null);
  const shown = audit.present(log);
  assert.equal(shown.localDay, "2026-10-10");
  assert.equal(audit.group(shown.localDay, new Date("2026-10-10T00:00:00Z")), "Today");
  assert.equal(audit.group("2026-10-09", new Date("2026-10-10T00:00:00Z")), "Yesterday");
});
test("all reads are server paginated, counted, and ordered deterministically", async () => {
  const db = database();
  await audit.query(db, { category: "accounts", level: "INFO", bounds: {} }, { page: 3, size: 20 });
  const operations = db.calls[0].operations;
  assert.deepEqual(
    operations.find((op) => op[0] === "range"),
    ["range", 40, 59],
  );
  assert.deepEqual(
    operations.filter((op) => op[0] === "order"),
    [
      ["order", "created_at", { ascending: false }],
      ["order", "id", { ascending: false }],
    ],
  );
  assert.equal(operations[0][2].count, "exact");
  assert.equal(operations.filter((op) => op[0] === "not").length, 3);
  assert.throws(() => audit.query(db, {}, { page: 0 }), /Invalid/);
  assert.throws(() => audit.query(db, {}, { size: 10000 }), /Invalid/);
});
test("name and reference search use bounded lookup and safely quoted PostgREST expressions", async () => {
  const db = database();
  const prepared = await audit.prepare(db, { search: 'Maria",category.eq.User,(%_*' });
  await audit.query(db, prepared);
  assert.deepEqual(
    db.calls[0].operations.find((op) => op[0] === "limit"),
    ["limit", 101],
  );
  const expression = db.calls
    .find((call) => call.table === "system_logs")
    .operations.find((op) => op[0] === "or")[1];
  assert.match(expression, /action\.ilike\."/);
  assert.match(expression, /\\"/);
  assert.match(expression, /actor_id\.in/);
  await assert.rejects(
    audit.prepare(database({ names: Array.from({ length: 101 }, () => ({ id: admin })) }), {
      search: "a",
    }),
    /more specific/,
  );
});
test("Admin checks fail closed for every other role, disabled profiles and signed-out sessions", async () => {
  for (const role of ["official", "resident", "collector"])
    await assert.rejects(audit.authorize(database({ role })), /Admin authorization/);
  await assert.rejects(audit.authorize(database({ status: "Disabled" })), /Admin authorization/);
  const db = database();
  db.auth.getUser = async () => ({ data: { user: null } });
  await assert.rejects(audit.authorize(db), /authorization required/);
  assert.equal(await audit.authorize(database()), admin);
});
test("CSV neutralizes formulas, controls, embedded quotes and separators", () => {
  for (const value of ["=SUM(1,2)", " +cmd", "\t@evil", "-2", "\uFEFF=cmd"])
    assert.match(audit.csvCell(value), /^"'/);
  assert.equal(audit.csvCell('a"b,c'), '"a""b,c"');
  assert.ok(!audit.csvCell("a\0b").includes("\0"));
  assert.ok(!audit.csv([audit.present(log)]).includes("NEVER_RENDER"));
});
test("export reads the entire authorized filter result in chunks, without exporting raw details", async () => {
  const logs = Array.from({ length: 450 }, (_, i) => ({ ...log, id: `event-${i}` }));
  const db = database({ logs });
  const output = await audit.exportCsv(db, { category: "accounts" });
  assert.equal(output.count, 450);
  assert.equal(output.csv.split("\r\n").length, 451);
  const reads = db.calls.filter((call) => call.table === "system_logs");
  assert.equal(reads.length, 3);
  assert.ok(reads.every((call) => call.operations.some((op) => op[0] === "lte")));
  assert.ok(
    reads.every((call) =>
      call.operations.some((op) => op[0] === "eq" && op[1] === "category" && op[2] === "User"),
    ),
  );
  assert.ok(!output.csv.includes("NEVER_RENDER"));
});
test("export fails before download for revoked authorization, excessive result counts and changed sessions", async () => {
  const denied = database({ role: "resident" });
  await assert.rejects(audit.exportCsv(denied, {}), /Admin/);
  assert.ok(!denied.calls.some((call) => call.table === "system_logs"));
  await assert.rejects(audit.exportCsv(database({ count: 5001 }), {}), /Export limit/);
  await assert.rejects(audit.exportCsv(database(), {}, { isCurrent: () => false }), /cancelled/);
});
