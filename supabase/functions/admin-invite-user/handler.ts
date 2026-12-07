import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.110.8";

type Table<Row> = { Row: Row; Insert: Partial<Row>; Update: Partial<Row>; Relationships: [] };
type InvitationDatabase = {
  public: {
    Tables: {
      profiles: Table<{ id: string; email: string; status: string; position: string | null }>;
      user_roles: Table<{ id: string; user_id: string; role: string }>;
      official_permissions: Table<{ user_id: string; permission: string; created_by: string }>;
      system_logs: Table<{
        actor_id: string | undefined;
        level: string;
        category: string;
        action: string;
        details: Record<string, unknown>;
      }>;
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
  };
};

const templates: Record<string, string[]> = {
  barangay_official: [
    "reports.view",
    "schedules.view",
    "announcements.view",
    "compliance.view",
    "residents.view",
    "analytics.view",
  ],
  secretary: ["reports.view", "announcements.view", "residents.view", "compliance.view"],
  waste_coordinator: ["schedules.view", "compliance.view", "reports.view", "analytics.view"],
  cctv_operator: ["cctv.view", "reports.view"],
  other: [],
};
const policy = "fixed-position-v1";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Dependencies = {
  env: (name: string) => string | undefined;
  client?: typeof createClient;
  now?: () => number;
  log?: (details: Record<string, unknown>) => void;
};
type Attempt = { at: number; fingerprint: string; result?: Record<string, unknown> };
function originOf(value: string) {
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    if (
      url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}

// This guard is bounded and isolate-local. Durable idempotency/rate limits need
// an approved database migration; do not describe this as a global guarantee.
export function createInvitationHandler(deps: Dependencies) {
  const client = deps.client || createClient,
    now = deps.now || Date.now;
  const log = deps.log || ((details) => console.error(JSON.stringify(details)));
  const attempts = new Map<string, Attempt>(),
    rates = new Map<string, number[]>();
  return async function handle(request: Request): Promise<Response> {
    const site = originOf(deps.env("INVITATION_SITE_URL") || "");
    const configured = (deps.env("INVITATION_ALLOWED_ORIGINS") || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);
    const origins = configured.map(originOf);
    const source = request.headers.get("Origin");
    const headers: Record<string, string> = {
      Vary: "Origin",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    };
    if (source && origins.includes(source)) headers["Access-Control-Allow-Origin"] = source;
    const reply = (body: Record<string, unknown>, status = 200) =>
      Response.json(body, { status, headers });
    const fail = (code: string, status: number) => reply({ ok: false, code }, status);
    const project = deps.env("SUPABASE_URL"),
      publicKey = deps.env("SUPABASE_ANON_KEY"),
      serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
    if (
      !site ||
      !origins.length ||
      origins.includes(null) ||
      !origins.includes(site) ||
      !project ||
      !publicKey ||
      !serviceKey
    )
      return fail("SERVICE_UNAVAILABLE", 503);
    if (source && !origins.includes(source)) return fail("ORIGIN_NOT_ALLOWED", 403);
    if (request.method === "OPTIONS") return reply({ ok: true });
    if (!["GET", "POST"].includes(request.method)) return fail("METHOD_NOT_ALLOWED", 405);
    const auth = request.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ") || !auth.slice(7).trim()) return fail("AUTH_REQUIRED", 401);
    let actor: string | undefined, target: string | undefined, key: string | undefined;
    let providerStarted = false,
      stage = "authorization";
    let trusted: SupabaseClient<InvitationDatabase> | undefined;
    try {
      const caller = client(project, publicKey, {
        global: { headers: { Authorization: auth } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      trusted = client<InvitationDatabase>(project, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const identity = await caller.auth.getUser(auth.slice(7));
      if (identity.error || !identity.data.user) return fail("AUTH_REQUIRED", 401);
      actor = identity.data.user.id;
      const authorized = async () => {
        const [profile, roles] = await Promise.all([
          trusted!.from("profiles").select("id,status").eq("id", actor!).maybeSingle(),
          trusted!.from("user_roles").select("role").eq("user_id", actor!),
        ]);
        if (profile.error || roles.error) throw new Error("verification_failed");
        return (
          profile.data?.id === actor &&
          profile.data?.status === "Active" &&
          roles.data?.length === 1 &&
          roles.data[0].role === "admin"
        );
      };
      if (!(await authorized())) return fail("ADMIN_REQUIRED", 403);
      if (request.method === "GET")
        return reply({ ok: true, permission_policy: policy, templates });
      stage = "validation";
      const raw = await request.text();
      if (raw.length > 4096) return fail("INVALID_REQUEST", 400);
      let body: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || Array.isArray(parsed) || typeof parsed !== "object")
          return fail("INVALID_REQUEST", 400);
        body = parsed as Record<string, unknown>;
      } catch {
        return fail("INVALID_REQUEST", 400);
      }
      if (
        Object.keys(body).some(
          (name) => !["email", "role", "position", "permission_policy"].includes(name),
        )
      )
        return fail("INVALID_REQUEST", 400);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return fail("INVALID_EMAIL", 400);
      const role = body.role;
      if (role !== "official" && role !== "collector") return fail("INVALID_ROLE", 400);
      const position =
        role === "official" && typeof body.position === "string" ? body.position : null;
      if (
        role === "official" &&
        (typeof position !== "string" || !Object.hasOwn(templates, position))
      )
        return fail("INVALID_POSITION", 400);
      if (role === "collector" && body.position != null) return fail("INVALID_POSITION", 400);
      if (body.permission_policy != null && body.permission_policy !== policy)
        return fail("INVALID_PERMISSIONS", 400);
      const grants = typeof position === "string" ? templates[position] : [];
      key = `${actor}:${email}`;
      const fingerprint = `${role}:${position || ""}`;
      for (const [entryKey, attempt] of attempts)
        if (attempt.result && now() - attempt.at > 86400000) attempts.delete(entryKey);
      const previous = attempts.get(key);
      if (previous)
        return previous.result && previous.fingerprint === fingerprint
          ? reply({ ...previous.result, replayed: true })
          : fail("INVITATION_UNCERTAIN", 409);
      for (const [id, values] of rates)
        if (values.every((value) => now() - value >= 60000)) rates.delete(id);
      const configuredLimit = Number(deps.env("INVITATION_RATE_LIMIT_PER_MINUTE") || 5);
      const limit =
        Number.isInteger(configuredLimit) && configuredLimit >= 1 && configuredLimit <= 100
          ? configuredLimit
          : 5;
      const recent = (rates.get(actor) || []).filter((value) => now() - value < 60000);
      if (
        recent.length >= limit ||
        attempts.size >= 2000 ||
        (!rates.has(actor) && rates.size >= 2000)
      )
        return fail("RATE_LIMITED", 429);
      rates.set(actor, [...recent, now()]);
      attempts.set(key, { at: now(), fingerprint });
      stage = "existing_account";
      const existing = await trusted
        .from("profiles")
        .select("id")
        .ilike("email", email.replace(/[\\%_]/g, "\\$&"))
        .limit(1);
      if (existing.error) throw new Error("existing_check_failed");
      if (existing.data?.length) {
        attempts.delete(key);
        return fail("EMAIL_EXISTS", 409);
      }
      if (!(await authorized())) {
        attempts.delete(key);
        return fail("ADMIN_REQUIRED", 403);
      }
      stage = "provider";
      providerStarted = true;
      const started = now();
      const invitation = await trusted.auth.admin.inviteUserByEmail(email, {
        redirectTo: `${site}/signin.html${role === "official" ? "?portal=official" : ""}`,
      });
      if (invitation.error) {
        if (["email_exists", "user_already_exists"].includes(invitation.error.code || "")) {
          attempts.delete(key);
          return fail("EMAIL_EXISTS", 409);
        }
        if (invitation.error.status === 429) {
          attempts.delete(key);
          return fail("RATE_LIMITED", 429);
        }
        throw new Error("provider_failed");
      }
      const user = invitation.data.user;
      // Never quarantine an existing user returned unexpectedly by a provider.
      if (
        !user ||
        !uuid.test(user.id) ||
        user.email?.toLowerCase() !== email ||
        !user.invited_at ||
        !Number.isFinite(Date.parse(user.created_at)) ||
        Date.parse(user.created_at) < started - 5000
      )
        throw new Error("unverified_new_account");
      target = user.id;
      const setStatus = async (status: string) => {
        const result = await trusted!
          .from("profiles")
          .update({ status })
          .eq("id", target!)
          .select("id,status");
        if (result.error || result.data?.length !== 1 || result.data[0].status !== status)
          throw new Error("profile_status_failed");
      };
      stage = "restrict_account";
      await setStatus("Disabled");
      stage = "role_assignment";
      const roleUpdate = await trusted
        .from("user_roles")
        .update({ role })
        .eq("user_id", target)
        .eq("role", "resident")
        .select("id");
      if (roleUpdate.error || roleUpdate.data?.length !== 1)
        throw new Error("role_assignment_failed");
      const verifiedRoles = await trusted.from("user_roles").select("role").eq("user_id", target);
      if (
        verifiedRoles.error ||
        verifiedRoles.data?.length !== 1 ||
        verifiedRoles.data[0].role !== role
      )
        throw new Error("role_verification_failed");
      if (role === "official") {
        stage = "position_assignment";
        const assigned = await trusted
          .from("profiles")
          .update({ position })
          .eq("id", target)
          .select("id,position");
        if (assigned.error || assigned.data?.length !== 1 || assigned.data[0].position !== position)
          throw new Error("position_assignment_failed");
        stage = "permission_assignment";
        if (grants.length) {
          const assignedGrants = await trusted.from("official_permissions").upsert(
            grants.map((permission) => ({ user_id: target!, permission, created_by: actor! })),
            { onConflict: "user_id,permission" },
          );
          if (assignedGrants.error) throw new Error("permission_assignment_failed");
        }
        const verifiedGrants = await trusted
          .from("official_permissions")
          .select("permission")
          .eq("user_id", target);
        if (
          verifiedGrants.error ||
          verifiedGrants.data?.length !== grants.length ||
          verifiedGrants.data.some((value) => !grants.includes(value.permission))
        )
          throw new Error("permission_verification_failed");
      }
      stage = "audit";
      const audit = await trusted.from("system_logs").insert({
        actor_id: actor,
        level: "INFO",
        category: "User",
        action: `Account invited as ${role}`,
        details: {
          invited_user_id: target,
          position,
          initial_permissions: grants,
          configuration_state: "configured",
        },
      });
      if (audit.error) throw new Error("audit_failed");
      stage = "activate_account";
      await setStatus("Active");
      const result = {
        ok: true,
        account_id: target,
        email,
        role,
        position,
        initial_permissions: grants,
        permission_policy: policy,
        provider_accepted: true,
        message:
          "Invitation request accepted. Email delivery and account setup completion are not confirmed.",
      };
      attempts.set(key, { at: now(), fingerprint, result });
      return reply(result);
    } catch {
      let profileBlocked = false,
        authBlocked = false;
      if (target && trusted) {
        try {
          const blocked = await trusted
            .from("profiles")
            .update({ status: "Disabled" })
            .eq("id", target)
            .select("id,status");
          profileBlocked =
            !blocked.error && blocked.data?.length === 1 && blocked.data[0].status === "Disabled";
        } catch {
          /* Report only verified outcomes. */
        }
        try {
          const banned = await trusted.auth.admin.updateUserById(target, {
            ban_duration: "876000h",
          });
          authBlocked = !banned.error;
        } catch {
          /* No account deletion or automatic enable. */
        }
        try {
          const audit = await trusted.from("system_logs").insert({
            actor_id: actor,
            level: "ERROR",
            category: "User",
            action: "Invitation configuration failed",
            details: {
              invited_user_id: target,
              stage,
              profile_blocked: profileBlocked,
              auth_blocked: authBlocked,
            },
          });
          if (audit.error)
            log({ event: "invitation_failure_audit_unavailable", actor, target, stage });
        } catch {
          log({ event: "invitation_failure_audit_unavailable", actor, target, stage });
        }
      }
      log({
        event: "invitation_failed",
        actor,
        target,
        stage,
        profile_blocked: profileBlocked,
        auth_blocked: authBlocked,
      });
      if (key && !providerStarted) attempts.delete(key);
      return fail(
        target
          ? "CONFIGURATION_FAILED"
          : providerStarted
            ? "INVITATION_UNCERTAIN"
            : "SERVICE_UNAVAILABLE",
        503,
      );
    }
  };
}
