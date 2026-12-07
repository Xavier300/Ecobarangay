import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const source = readFileSync(
  new URL("../supabase/functions/admin-invite-user/handler.ts", import.meta.url),
  "utf8",
).replace(/import .*createClient.*\n/, "const createClient = globalThis.fixtureClient;\n");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const admin = "00000000-0000-4000-8000-000000000001",
  account = "00000000-0000-4000-8000-000000000002";
function fixture(options = {}) {
  const state = {
    calls: [],
    profiles: [{ id: admin, status: options.disabled ? "Disabled" : "Active" }],
    roles: [{ user_id: admin, role: options.nonadmin ? "resident" : "admin" }],
    grants: [],
    logs: [],
    diagnostics: [],
  };
  if (options.multirole) state.roles.push({ user_id: admin, role: "official" });
  const env = {
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_ANON_KEY: "public",
    SUPABASE_SERVICE_ROLE_KEY: "private",
    INVITATION_SITE_URL: "https://ecobarangay-web.pages.dev",
    INVITATION_ALLOWED_ORIGINS: "https://ecobarangay-web.pages.dev,http://localhost:5173",
    ...options.env,
  };
  const sdk = {
    auth: {
      getUser: async () => ({
        data: { user: options.unauthenticated ? null : { id: admin } },
        error: null,
      }),
      admin: {
        async inviteUserByEmail(email, settings) {
          state.calls.push({ email, ...settings });
          if (options.providerError)
            return {
              data: { user: null },
              error: {
                code: options.providerError,
                status: options.providerError === "rate" ? 429 : 400,
                message: "SECRET-provider-detail",
              },
            };
          if (options.network) throw new Error("SECRET-provider-detail");
          const user = {
            id: account,
            email,
            created_at: options.oldAccount ? "2000-01-01" : new Date().toISOString(),
            invited_at: new Date().toISOString(),
          };
          state.profiles.push({ id: account, email, status: "Active" });
          state.roles.push({ user_id: account, role: "resident", id: "role-new" });
          return { data: { user }, error: null };
        },
        async updateUserById(id, patch) {
          state.ban = { id, ...patch };
          return { error: options.banFailure ? { message: "SECRET" } : null };
        },
      },
    },
    from(table) {
      const filters = [];
      let mutation,
        patch,
        single = false;
      const query = {
        select() {
          return this;
        },
        eq(key, value) {
          filters.push((row) => row[key] === value);
          return this;
        },
        ilike(key, value) {
          filters.push(
            (row) => row[key]?.toLowerCase() === value.replace(/\\([%_\\])/g, "$1").toLowerCase(),
          );
          return this;
        },
        limit() {
          return this;
        },
        maybeSingle() {
          single = true;
          return this;
        },
        update(value) {
          mutation = "update";
          patch = value;
          return this;
        },
        insert(value) {
          mutation = "insert";
          patch = value;
          return this;
        },
        upsert(value) {
          mutation = "upsert";
          patch = value;
          return this;
        },
        then(resolve, reject) {
          return Promise.resolve()
            .then(() => {
              const rows =
                table === "profiles"
                  ? state.profiles
                  : table === "user_roles"
                    ? state.roles
                    : table === "official_permissions"
                      ? state.grants
                      : state.logs;
              if (
                (options.failure === "role" && table === "user_roles" && mutation === "update") ||
                (options.failure === "position" && patch?.position) ||
                (options.failure === "permissions" && mutation === "upsert") ||
                (options.failure === "audit" &&
                  table === "system_logs" &&
                  patch?.level === "INFO") ||
                (options.failure === "restrict" && patch?.status === "Disabled")
              )
                return { data: null, error: { message: "SECRET-database-detail" } };
              let data = rows.filter((row) => filters.every((filter) => filter(row)));
              if (mutation === "update") {
                data.forEach((row) => Object.assign(row, patch));
                if (options.extraRole && table === "user_roles")
                  state.roles.push({ user_id: account, role: "admin" });
              }
              if (mutation === "insert" || mutation === "upsert") {
                rows.push(...(Array.isArray(patch) ? patch : [patch]));
                data = null;
              }
              return { data: single ? data[0] || null : structuredClone(data), error: null };
            })
            .then(resolve, reject);
        },
      };
      return query;
    },
  };
  const context = { exports: {}, fixtureClient: () => sdk, Response, Request, URL, console };
  runInNewContext(code, context);
  const handle = context.exports.createInvitationHandler({
    env: (name) => env[name],
    client: () => sdk,
    log: (details) => state.diagnostics.push(details),
  });
  const send = async (
    body = { email: "Person@example.test", role: "official", position: "secretary" },
    config = {},
  ) => {
    const response = await handle(
      new Request("https://example.test/invite", {
        method: config.method || "POST",
        headers: {
          Authorization: "Bearer test",
          Origin: config.origin || env.INVITATION_SITE_URL,
          "Content-Type": "application/json",
        },
        ...(config.method === "GET"
          ? {}
          : { body: typeof body === "string" ? body : JSON.stringify(body) }),
      }),
    );
    return { status: response.status, data: await response.json(), headers: response.headers };
  };
  return { state, send, handle };
}

test("Official gets only the verified fixed read template and trusted redirect", async () => {
  const { state, send } = fixture();
  const result = await send();
  assert.equal(result.status, 200);
  assert.equal(state.calls.length, 1);
  assert.equal(state.calls[0].email, "person@example.test");
  assert.equal(
    state.calls[0].redirectTo,
    "https://ecobarangay-web.pages.dev/signin.html?portal=official",
  );
  assert.equal(result.data.initial_permissions.length, 4);
  assert.ok(result.data.initial_permissions.every((key) => key.endsWith(".view")));
  assert.equal(state.profiles[1].status, "Active");
  assert.equal(state.roles[1].role, "official");
  assert.equal(state.logs[0].action, "Account invited as official");
});
test("Collector has no Official grants and GET previews cannot send an email", async () => {
  const { state, send } = fixture();
  assert.equal((await send(null, { method: "GET" })).data.templates.waste_coordinator.length, 4);
  assert.equal(state.calls.length, 0);
  const result = await send({ email: "collector@example.test", role: "collector", position: null });
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.initial_permissions, []);
  assert.equal(state.grants.length, 0);
  assert.equal(state.roles[1].role, "collector");
});
test("inactive, non-Admin, ambiguous role and unauthenticated identities cannot invite", async () => {
  for (const option of ["disabled", "nonadmin", "multirole", "unauthenticated"]) {
    const { state, send } = fixture({ [option]: true });
    assert.ok([401, 403].includes((await send()).status));
    assert.equal(state.calls.length, 0);
  }
});
test("untrusted origins and missing configured redirects fail closed", async () => {
  const f = fixture();
  const refused = await f.send(undefined, { origin: "https://attacker.example" });
  assert.equal(refused.status, 403);
  assert.equal(refused.headers.get("access-control-allow-origin"), null);
  assert.equal(f.state.calls.length, 0);
  const missing = fixture({ env: { INVITATION_SITE_URL: "" } });
  assert.equal((await missing.send()).status, 503);
  assert.equal(missing.state.calls.length, 0);
});
test("malformed input, unsupported roles, positions, custom grants are rejected", async () => {
  for (const body of [
    "bad json",
    null,
    [],
    { email: "invalid", role: "collector" },
    { email: "p@example.test", role: "admin" },
    { email: "p@example.test", role: "official" },
    { email: "p@example.test", role: "official", position: "constructor" },
    { email: "p@example.test", role: "collector", position: "secretary" },
    {
      email: "p@example.test",
      role: "official",
      position: "secretary",
      permissions: ["reports.manage"],
    },
  ]) {
    const f = fixture();
    assert.equal((await f.send(body)).status, 400);
    assert.equal(f.state.calls.length, 0);
  }
});
test("duplicate and concurrent operations send once; changed assignment cannot reuse success", async () => {
  const f = fixture();
  const results = await Promise.all([f.send(), f.send()]);
  assert.equal(f.state.calls.length, 1);
  assert.ok(results.some((result) => result.status === 200));
  assert.equal((await f.send()).data.replayed, true);
  assert.equal((await f.send({ email: "person@example.test", role: "collector" })).status, 409);
});
test("existing profile and provider duplicate do not modify account roles", async () => {
  const f = fixture();
  f.state.profiles.push({ id: account, email: "person@example.test", status: "Active" });
  assert.equal((await f.send()).data.code, "EMAIL_EXISTS");
  assert.equal(f.state.calls.length, 0);
  const provider = fixture({ providerError: "email_exists" });
  assert.equal((await provider.send()).data.code, "EMAIL_EXISTS");
  assert.equal(provider.state.ban, undefined);
});
test("configuration failures quarantine the new account without automatic recovery or repeat email", async () => {
  for (const failure of ["role", "position", "permissions", "audit", "restrict"]) {
    const f = fixture({ failure });
    const result = await f.send();
    assert.equal(result.data.code, "CONFIGURATION_FAILED");
    assert.ok(!JSON.stringify(result).includes("SECRET"));
    assert.equal(f.state.ban.ban_duration, "876000h");
    assert.equal((await f.send()).status, 409);
    assert.equal(f.state.calls.length, 1);
    if (failure !== "restrict") assert.equal(f.state.profiles[1].status, "Disabled");
    else assert.equal(f.state.roles[1].role, "resident");
  }
});
test("quarantine failures are logged honestly; ambiguous provider responses never disable existing users", async () => {
  const f = fixture({ failure: "restrict", banFailure: true });
  await f.send();
  assert.equal(f.state.diagnostics.at(-1).auth_blocked, false);
  assert.equal(f.state.diagnostics.at(-1).profile_blocked, false);
  const old = fixture({ oldAccount: true });
  assert.equal((await old.send()).data.code, "INVITATION_UNCERTAIN");
  assert.equal(old.state.ban, undefined);
  assert.equal(old.state.roles[1].role, "resident");
  const network = fixture({ network: true });
  assert.equal((await network.send()).data.code, "INVITATION_UNCERTAIN");
  assert.equal((await network.send()).status, 409);
  assert.equal(network.state.calls.length, 1);
});
test("rate guard bounds provider calls without exposing provider details", async () => {
  const f = fixture({ env: { INVITATION_RATE_LIMIT_PER_MINUTE: "1" } });
  await f.send();
  assert.equal((await f.send({ email: "different@example.test", role: "collector" })).status, 429);
  assert.equal(f.state.calls.length, 1);
  const provider = fixture({ providerError: "rate" });
  assert.equal((await provider.send()).data.code, "RATE_LIMITED");
});
