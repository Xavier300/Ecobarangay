import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";

const source = readFileSync(new URL("../public/db.js", import.meta.url), "utf8");
const code =
  source.slice(
    source.indexOf("function canonicalZone("),
    source.indexOf("function canonicalServiceAreas("),
  ) +
  source.slice(
    source.indexOf("async function announcementAudienceResidents("),
    source.indexOf("// ---------- realtime ----------"),
  );
function fixture(role = "admin", options = {}) {
  const profiles = [
    { id: "r1", status: "Active", zone: "Zone 1" },
    { id: "r2", status: "Active", zone: "Zone A" },
    { id: "r3", status: "Active", zone: "Zone 2" },
    { id: "disabled", status: "Disabled", zone: "Zone 1" },
    { id: "collector", status: "Active", zone: "Zone 1" },
    { id: "official", status: "Active", zone: "Zone 1" },
    { id: "unknown", status: "Active", zone: "Zone 1" },
  ];
  const roles = [
    ...["r1", "r2", "r3", "disabled"].map((user_id) => ({ user_id, role: "resident" })),
    { user_id: "collector", role: "collector" },
    { user_id: "official", role: "official" },
  ];
  const calls = [],
    context = {
      state: { role, profile: { status: "Active" }, session: { user: { id: "viewer" } } },
      sb: {
        async rpc(name, args) {
          calls.push({ name, args });
          if (options.revoked) context.state.role = "resident";
          return {
            data: roles.some((row) => row.user_id === args._user_id && row.role === args._role),
            error: options.rpcError ? { message: "denied" } : null,
          };
        },
        from(table) {
          let start, end;
          return {
            select() {
              return this;
            },
            order() {
              return this;
            },
            range(a, b) {
              start = a;
              end = b;
              return this;
            },
            then(resolve) {
              const all = table === "profiles" ? options.fullProfiles : options.fullRoles;
              calls.push({ table, start, end });
              return Promise.resolve({
                data: all.slice(start, end + 1),
                count: options.changedCount ? all.length + 1 : all.length,
                error: null,
              }).then(resolve);
            },
          };
        },
      },
    };
  runInNewContext(code, context);
  return {
    context,
    calls,
    profiles,
    roles,
    read: (
      p = { data: profiles, count: profiles.length, error: null },
      r = { data: roles, count: roles.length, error: null },
    ) => context.announcementAudienceResidents(p, r, "viewer"),
    reach: context.announcementResidentReach,
  };
}
test("all/zone audiences count active verified Residents, excluding staff, disabled and unknown roles", async () => {
  const f = fixture(),
    residents = await f.read();
  assert.equal(f.reach("Info", residents), 3);
  assert.equal(f.reach("Zone:Zone 1", residents), 2);
  assert.equal(f.reach("Zone:Zone A", residents), 2);
  assert.equal(f.reach("Zone:Zone 2", residents), 1);
  assert.equal(f.reach("Zone:Zone 6", residents), 0);
  assert.equal(f.reach("Zone:invalid", residents), null);
  assert.equal(f.calls.length, 0);
});
test("Officials use the existing backend role check rather than incomplete self-only role rows", async () => {
  const f = fixture("official"),
    residents = await f.read(undefined, {
      data: [{ user_id: "viewer", role: "official" }],
      count: 1,
    });
  assert.equal(f.reach("Info", residents), 3);
  assert.equal(f.calls.length, 6);
  assert.ok(f.calls.every((call) => call.name === "has_role" && call.args._role === "resident"));
  assert.ok(!f.calls.some((call) => call.args._user_id === "disabled"));
});
test("Official collector choices verify roles despite self-only role rows, with safe failure states", async () => {
  for (const portal of ["official", "admin"]) {
    const f = fixture(portal);
    const result = await f.context.authorizedRoleProfiles(
      { data: f.profiles, count: f.profiles.length },
      {
        data: portal === "admin" ? f.roles : [{ user_id: "viewer", role: "official" }],
        count: portal === "admin" ? f.roles.length : 1,
      },
      "viewer",
      "collector",
    );
    assert.deepEqual(
      Array.from(result, (row) => row.id),
      ["collector"],
    );
  }
  for (const options of [{ rpcError: true }, { revoked: true }]) {
    const f = fixture("official", options);
    assert.equal(
      await f.context.authorizedRoleProfiles(
        { data: f.profiles, count: f.profiles.length },
        { data: [], count: 0 },
        "viewer",
        "collector",
      ),
      null,
    );
  }
  const f = fixture("admin");
  f.roles.push({ user_id: "collector", role: "resident" });
  assert.equal(
    (
      await f.context.authorizedRoleProfiles(
        { data: f.profiles, count: f.profiles.length },
        { data: f.roles, count: f.roles.length },
        "viewer",
        "collector",
      )
    ).length,
    0,
  );
});
test("role/profile read failure and restricted or revoked access display unavailable", async () => {
  for (const role of ["resident", "collector", null])
    assert.equal(await fixture(role).read(), null);
  const f = fixture();
  assert.equal(await f.read({ data: [], error: { message: "denied" } }), null);
  assert.equal(await f.read(undefined, { data: [], error: { message: "denied" } }), null);
  assert.equal(await fixture("official", { rpcError: true }).read(), null);
  assert.equal(await fixture("official", { revoked: true }).read(), null);
  assert.equal(f.reach("Info", null), null);
});
test("exact pagination includes residents beyond the first response and rejects changing totals", async () => {
  const fullProfiles = Array.from({ length: 1005 }, (_, i) => ({
      id: "r" + i,
      status: "Active",
      zone: i < 1000 ? "Zone 1" : "Zone 2",
    })),
    fullRoles = fullProfiles.map((row) => ({ user_id: row.id, role: "resident" }));
  const f = fixture("admin", { fullProfiles, fullRoles });
  const residents = await f.read(
    { data: fullProfiles.slice(0, 1000), count: 1005 },
    { data: fullRoles.slice(0, 1000), count: 1005 },
  );
  assert.equal(f.reach("Info", residents), 1005);
  assert.equal(f.reach("Zone:Zone 2", residents), 5);
  assert.equal(f.calls.length, 2);
  const changed = fixture("admin", { fullProfiles, fullRoles, changedCount: true });
  assert.equal(
    await changed.read(
      { data: fullProfiles.slice(0, 1000), count: 1005 },
      { data: fullRoles, count: 1005 },
    ),
    null,
  );
});
test("zero remains zero and duplicate profiles/roles do not inflate audience", async () => {
  const f = fixture();
  assert.equal(f.reach("Info", await f.read({ data: [], count: 0 }, { data: [], count: 0 })), 0);
  f.profiles.push(f.profiles[0]);
  f.roles.push(f.roles[0]);
  assert.equal(f.reach("Info", await f.read()), 3);
  const html = readFileSync(new URL("../public/official.html", import.meta.url), "utf8");
  assert.ok(!source.includes("reach: 342"));
  assert.ok(!html.includes("reach: 342"));
  assert.ok(!html.includes("a.reach || 342"));
  assert.match(html, /Resident audience/);
  const normalizer = html.slice(
    html.indexOf("  function normAnn("),
    html.indexOf("  function normLog("),
  );
  const normalize = runInNewContext(normalizer + "\nnormAnn", {});
  assert.equal(normalize({ reach: 0 }).reach, 0);
  assert.equal(normalize({}).reach, null);
});
