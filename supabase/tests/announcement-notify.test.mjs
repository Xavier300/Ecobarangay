import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const ids = Array.from(
  { length: 8 },
  (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
);
const [admin, official, viewer, resident, other, collector, disabled, ambiguous] = ids;
const notice = "10000000-0000-4000-8000-000000000001";
const zoneNotice = "10000000-0000-4000-8000-000000000002";
const emptyNotice = "10000000-0000-4000-8000-000000000003";
const fixture = await readFile(new URL("./push-notifications.test.mjs", import.meta.url), "utf8");
await db.exec(fixture.slice(fixture.indexOf("await db.exec(`") + 15, fixture.indexOf("`);")));
await db.exec(`CREATE TABLE public.official_permissions(user_id uuid,permission text);
CREATE FUNCTION public.has_official_permission(value text) RETURNS boolean LANGUAGE sql AS
$$ SELECT public.has_role(auth.uid(),'official') AND EXISTS(SELECT 1 FROM public.official_permissions WHERE user_id=auth.uid() AND permission=value) $$;
CREATE TABLE public.system_logs(actor_id uuid,level text,category text,action text,details jsonb);`);
await db.exec(
  await readFile(
    new URL("../migrations/20261009160000_mobile_push_notifications.sql", import.meta.url),
    "utf8",
  ),
);
await db.exec(
  await readFile(
    new URL("../migrations/20261010180000_announcement_notify.sql", import.meta.url),
    "utf8",
  ),
);
for (let i = 0; i < ids.length; i++) {
  await db.query("INSERT INTO auth.users VALUES($1)", [ids[i]]);
  await db.query("INSERT INTO public.profiles(id,zone,status) VALUES($1,$2,$3)", [
    ids[i],
    i === 4 ? "Zone 2" : "Zone 1",
    i === 6 ? "Disabled" : "Active",
  ]);
  await db.query("INSERT INTO public.user_roles VALUES($1,$2)", [
    ids[i],
    ["admin", "official", "official", "resident", "resident", "collector", "resident", "resident"][
      i
    ],
  ]);
}
await db.query("INSERT INTO public.user_roles VALUES($1,'collector')", [ambiguous]);
await db.query("INSERT INTO public.official_permissions VALUES($1,'announcements.manage')", [
  official,
]);
await db.query(
  "INSERT INTO public.push_tokens(user_id,expo_push_token,platform) VALUES($1,'ExpoPushToken[residentsdevice]','android'),($2,'ExpoPushToken[collectorsdevice]','android')",
  [resident, collector],
);
for (const [id, audience] of [
  [notice, "All"],
  [zoneNotice, "Zone: Zone 1"],
  [emptyNotice, "Zone: Zone 6"],
])
  await db.query(
    "INSERT INTO public.announcements(id,title,body,audience,status) VALUES($1,'Title','Body',$2,'Published')",
    [id, audience],
  );
const attempt = (n) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
async function notify(actor, id, send) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [actor || ""]);
  return (
    await db.query("SELECT public.notify_published_announcement($1,$2) AS result", [id, send])
  ).rows[0].result;
}
test("manager and Admin queue scoped jobs with aggregate counts and safe navigation metadata", async () => {
  const result = await notify(official, notice, attempt(1));
  assert.deepEqual(result, {
    eligible_accounts: 3,
    registered_accounts: 2,
    jobs_queued: 3,
    already_accepted: false,
  });
  const jobs = (
    await db.query(
      "SELECT recipient_id,data,title,body FROM public.push_notification_jobs WHERE event_key LIKE 'announcement-notify:%' ORDER BY recipient_id",
    )
  ).rows;
  assert.deepEqual(
    jobs.map((r) => r.recipient_id),
    [resident, other, collector],
  );
  assert.deepEqual(jobs[0].data, {
    kind: "announcement",
    record_id: notice,
    notice_id: `announcement:${notice}`,
    screen: "notifications",
  });
  assert.equal(jobs[0].title, "Title");
  assert.equal(jobs[0].body, "Body");
  assert.deepEqual(await notify(admin, zoneNotice, attempt(2)), {
    eligible_accounts: 1,
    registered_accounts: 1,
    jobs_queued: 1,
    already_accepted: false,
  });
});
test("same attempt is idempotent after content changes; a new attempt intentionally resends", async () => {
  await db.query("UPDATE public.announcements SET body='Edited body' WHERE id=$1", [notice]);
  assert.equal((await notify(official, notice, attempt(1))).already_accepted, true);
  assert.equal((await notify(official, notice, attempt(3))).jobs_queued, 3);
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int AS count FROM public.system_logs WHERE action='Announcement push queued'",
      )
    ).rows[0].count,
    3,
  );
  await assert.rejects(() => notify(admin, notice, attempt(1)), /belongs to another request/);
  await assert.rejects(
    () => notify(official, zoneNotice, attempt(1)),
    /belongs to another request/,
  );
});
test("zero recipients remains idempotent even if an eligible account later joins", async () => {
  assert.equal((await notify(admin, emptyNotice, attempt(4))).jobs_queued, 0);
  await db.query("UPDATE public.profiles SET zone='Zone 6' WHERE id=$1", [other]);
  const retry = await notify(admin, emptyNotice, attempt(4));
  assert.equal(retry.jobs_queued, 0);
  assert.equal(retry.already_accepted, true);
});
test("viewer, mobile, disabled, ambiguous and signed-out identities cannot enqueue", async () => {
  for (const actor of [viewer, resident, collector, disabled, ambiguous, null])
    await assert.rejects(() => notify(actor, notice, attempt(5)), /manager access/);
  await db.query("UPDATE public.profiles SET status='Disabled' WHERE id=$1", [official]);
  await assert.rejects(() => notify(official, notice, attempt(5)), /manager access/);
  await db.query("UPDATE public.profiles SET status='Active' WHERE id=$1", [official]);
  await db.query("INSERT INTO public.user_roles VALUES($1,'resident')", [official]);
  await assert.rejects(() => notify(official, notice, attempt(5)), /manager access/);
  await db.query("DELETE FROM public.user_roles WHERE user_id=$1 AND role='resident'", [official]);
});
test("missing, unpublished and null inputs fail; private tables and anon RPC are not granted", async () => {
  await db.query("UPDATE public.announcements SET status='Scheduled' WHERE id=$1", [zoneNotice]);
  for (const id of [zoneNotice, attempt(20)])
    await assert.rejects(() => notify(official, id, attempt(5)), /published announcement/);
  await assert.rejects(() => notify(official, null, attempt(5)), /IDs are required/);
  await assert.rejects(() => notify(official, notice, null), /IDs are required/);
  const rights = (
    await db.query(`SELECT has_table_privilege('authenticated','public.announcement_push_attempts','SELECT') AS ledger,
    has_table_privilege('authenticated','public.push_tokens','SELECT') AS tokens,
    has_function_privilege('anon','public.notify_published_announcement(uuid,uuid)','EXECUTE') AS anon,
    has_function_privilege('authenticated','public.notify_published_announcement(uuid,uuid)','EXECUTE') AS rpc`)
  ).rows[0];
  assert.deepEqual(rights, { ledger: false, tokens: false, anon: false, rpc: true });
});
