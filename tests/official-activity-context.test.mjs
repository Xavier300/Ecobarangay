import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";
const html = await readFile(new URL("../public/official.html", import.meta.url), "utf8");
const bridge = html.slice(
  html.indexOf("  let activityContextOpened=false;"),
  html.indexOf("  function boot(){", html.indexOf("  let activityContextOpened=false;")),
);
const id = "22222222-2222-4222-8222-222222222222";
const dbSource = await readFile(new URL("../public/db.js", import.meta.url), "utf8");
const hydration = dbSource.slice(
  dbSource.indexOf("async function readExportRecords("),
  dbSource.indexOf("// ---------- realtime ----------"),
);
function hydrationFixture({ role = "admin", available = true, tables = {} } = {}) {
  const writes = new Map(),
    calls = [];
  const record = {
    id,
    title: "Existing incident",
    status: "Hazardous",
    reporter_id: "resident",
    created_at: "2026-10-09T08:00:00Z",
    location: "Verified location",
  };
  const context = {
    state: {
      role,
      profile: { id: "admin", email: "admin@example.test" },
      session: { user: { id: "admin" } },
    },
    sb: {
      from(table) {
        calls.push(table);
        let range;
        return {
          select() {
            return this;
          },
          order() {
            return this;
          },
          limit() {
            return this;
          },
          range(start, end) {
            range = [start, end];
            return this;
          },
          eq() {
            return this;
          },
          maybeSingle: async () => ({ data: available ? record : null, error: null }),
          then(resolve) {
            const result = tables[table] || { data: [], error: null };
            const data = range ? result.data.slice(range[0], range[1] + 1) : result.data.slice(0, 1000);
            return Promise.resolve({ ...result, data }).then(resolve);
          },
        };
      },
    },
    safeSet: (key, value) => writes.set(key, value),
    canonicalZone: (value) => value || "",
    canonicalServiceAreas: (rows) => rows,
    fmtDate: () => "",
    shortDate: () => "",
    document: { dispatchEvent() {} },
    CustomEvent: class {
      constructor(type) {
        this.type = type;
      }
    },
  };
  return {
    writes,
    calls,
    state: context.state,
    read: (target) =>
      runInNewContext(`${hydration}\nhydrateAll(${JSON.stringify({ target })});`, context),
  };
}
test("portal refresh retains its last snapshot on failure and recovers older records after retry", async () => {
  const tables = { schedules: { data: [{ id: "saved" }], count: 1 } };
  const f = hydrationFixture({ tables });
  await f.read();
  const previous = f.state.lastPortalRefresh;
  tables.schedules = { data: [], error: new Error("Network unavailable") };
  await assert.rejects(f.read(), /Network unavailable/);
  assert.equal(f.state.portalRefreshFailed, true);
  assert.equal(f.state.lastPortalRefresh, previous);
  assert.deepEqual(f.writes.get("eb_schedules"), [{ id: "saved" }]);
  tables.schedules = { data: Array.from({ length: 1001 }, (_, i) => ({ id: String(i) })), count: 1001 };
  await f.read();
  assert.equal(f.state.portalRefreshFailed, false);
  assert.equal(f.writes.get("eb_schedules").length, 1001);
  assert.ok(f.writes.get("eb_schedules").some(row => row.id === "1000"));
});
test("targeted hydration opens an older authorized report through the original portal mapping", async () => {
  const f = hydrationFixture();
  await f.read({ table: "reports", id });
  const mapped = f.writes.get("eb_reports")[0];
  assert.equal(mapped.id, id);
  assert.equal(mapped.status, "Hazardous");
  assert.equal(mapped.location, "Verified location");
  assert.equal(
    f.calls.filter((table) => table === "reports").length,
    2,
    "normal hydration plus targeted RLS read",
  );
});
test("targeted hydration denies invalid/admin-only contexts and does not cache missing records", async () => {
  for (const [options, target] of [
    [{ role: "official" }, { table: "reports", id }],
    [{}, { table: "auth.users", id }],
    [{}, { table: "reports", id: "bad-id" }],
  ]) {
    const f = hydrationFixture(options);
    await assert.rejects(f.read(target), /Admin record access/);
    assert.equal(f.writes.size, 0);
  }
  const f = hydrationFixture({ available: false });
  await assert.rejects(f.read({ table: "reports", id }), /no longer available/);
  assert.equal(f.writes.size, 0);
});
function fixture(
  type,
  {
    role = "admin",
    error,
    changeSession = false,
    recordId = id,
    source = "",
    canAssign = true,
  } = {},
) {
  const calls = [],
    messages = [];
  const highlight = {
    style: {},
    dataset: { activitySchedule: "release-id" },
    scrollIntoView() {
      calls.push("scroll");
    },
  };
  const context = {
    URLSearchParams,
    location: {
      search: `?activity=${type}&record=${recordId}${source ? "&source=attention&operation=assign" : ""}`,
    },
    window: {
      EB: {
        state: { role, session: { user: { id: "admin" } } },
        hydrateAll: async (options) => {
          calls.push(options);
          if (error) throw new Error(error);
          if (changeSession) context.window.EB.state.session.user.id = "other";
        },
      },
    },
    document: {
      createElement: () => ({ style: {}, setAttribute() {}, append() {}, textContent: "" }),
      querySelector: (selector) =>
        selector === ".a-topbar" ? { after: (node) => messages.push(node) } : highlight,
      querySelectorAll: () => [highlight],
      getElementById: () => ({ focus: () => calls.push("focus-collector") }),
    },
    rebuildAll: () => calls.push("rebuild"),
    gotoAdmin: (screen) => calls.push(screen),
    viewReport: (target) => calls.push(["report", target]),
    openCompModal: (target) => calls.push(["form", target]),
    officialCan: () => canAssign,
    openZoneModal: (target) => calls.push(["assign", target]),
    loadJSON: () => [{ id, zone: "Zone 1", notes: '{"orig_id":"release-id"}' }],
  };
  return {
    calls,
    messages,
    open: () => runInNewContext(`${bridge}\nopenActivityContext();`, context),
  };
}
test("audit links reuse real report/compliance dialogs and existing operational modules", async () => {
  for (const [type, table, screen] of [
    ["report", "reports", "a-reports"],
    ["form", "compliance_forms", "a-compliance"],
    ["schedule", "schedules", "a-schedule"],
    ["announcement", "announcements", "a-announce"],
  ]) {
    const f = fixture(type);
    await f.open();
    assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0])), { target: { table, id } });
    assert.ok(f.calls.includes(screen));
    if (["report", "form"].includes(type))
      assert.ok(f.calls.some((call) => Array.isArray(call) && call[0] === type && call[1] === id));
    else assert.ok(f.calls.includes("scroll"));
  }
});
test("context navigation rejects invalid targets and other roles, and hides private error payloads", async () => {
  for (const options of [
    { role: "official" },
    { role: "resident" },
    { recordId: "javascript:alert(1)" },
  ]) {
    const f = fixture("report", options);
    await f.open();
    assert.equal(f.calls.length, 0);
    assert.match(f.messages[0].textContent, /Admin record access/);
  }
  const missing = fixture("report", { error: "This record is no longer available." });
  await missing.open();
  assert.match(missing.messages[0].textContent, /no longer available/);
  assert.ok(!missing.calls.includes("a-reports"));
  const failed = fixture("report", { error: "private postgres stack / password=secret" });
  await failed.open();
  assert.ok(!failed.messages[0].textContent.includes("secret"));
  const switched = fixture("report", { changeSession: true });
  await switched.open();
  assert.ok(!switched.calls.includes("a-reports"));
});
test("attention assignment opens the existing schedule editor and respects operational permission", async () => {
  const allowed = fixture("schedule", { source: "attention" });
  await allowed.open();
  assert.ok(
    allowed.calls.some(
      (call) => Array.isArray(call) && call[0] === "assign" && call[1] === "release-id",
    ),
  );
  assert.ok(allowed.calls.includes("focus-collector"));
  for (const options of [{ canAssign: false }, { role: "resident" }, { role: "official" }]) {
    const denied = fixture("schedule", { source: "attention", ...options });
    await denied.open();
    assert.ok(!denied.calls.some((call) => Array.isArray(call) && call[0] === "assign"));
  }
});
