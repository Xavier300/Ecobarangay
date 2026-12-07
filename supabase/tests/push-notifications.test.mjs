import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const residentOne = "00000000-0000-4000-8000-000000000001";
const residentTwo = "00000000-0000-4000-8000-000000000002";
const collector = "00000000-0000-4000-8000-000000000003";
const report = "10000000-0000-4000-8000-000000000001";
const form = "20000000-0000-4000-8000-000000000001";
const schedule = "30000000-0000-4000-8000-000000000001";

await db.exec(`
  CREATE SCHEMA auth; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TYPE public.app_role AS ENUM ('admin','official','collector','resident');
  CREATE TABLE auth.users(id uuid PRIMARY KEY);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
    $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id), zone text, status text NOT NULL DEFAULT 'Active');
  CREATE TABLE public.user_roles(user_id uuid REFERENCES auth.users(id), role public.app_role);
  CREATE TABLE public.announcements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text, body text, audience text NOT NULL DEFAULT 'All', waste_types text[] NOT NULL DEFAULT '{}', status text NOT NULL DEFAULT 'Draft', updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.schedules(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), zone text NOT NULL, waste_type text NOT NULL, collector_id uuid REFERENCES auth.users(id), day_of_week text NOT NULL, time_start time, status text NOT NULL DEFAULT 'Scheduled', notes text, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.reports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reporter_id uuid REFERENCES auth.users(id), location text, status text NOT NULL DEFAULT 'Pending', rejection_reason text);
  CREATE TABLE public.compliance_forms(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), resident_id uuid REFERENCES auth.users(id), schedule_id uuid REFERENCES public.schedules(id), collection_date date, collection_zone text, household_address text, status text NOT NULL DEFAULT 'Under Review');
  CREATE TABLE public.collector_zone_assignments(collector_id uuid REFERENCES auth.users(id), zone text);
  CREATE FUNCTION public.account_is_active() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
  CREATE FUNCTION public.has_role(p_user uuid, p_role public.app_role) RETURNS boolean LANGUAGE sql AS
    $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id=p_user AND role=p_role) $$;
  CREATE FUNCTION public.normalized_zone(value text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT lower(btrim(value)) $$;
`);
await db.exec(
  await readFile(
    new URL("../migrations/20261009160000_mobile_push_notifications.sql", import.meta.url),
    "utf8",
  ),
);
await db.exec(await readFile(new URL("../migrations/20261011142041_collector_all_zone_compliance.sql", import.meta.url), "utf8"));
await db.query("INSERT INTO auth.users(id) VALUES ($1),($2),($3)", [
  residentOne,
  residentTwo,
  collector,
]);
await db.query(
  "INSERT INTO public.profiles(id,zone) VALUES ($1,'Zone 1'),($2,'Zone 2'),($3,'Zone 2')",
  [residentOne, residentTwo, collector],
);
await db.query(
  "INSERT INTO public.user_roles(user_id,role) VALUES ($1,'resident'),($2,'resident'),($3,'collector')",
  [residentOne, residentTwo, collector],
);

async function rows(sql, params = []) {
  return (await db.query(sql, params)).rows;
}

test("valid Expo tokens are accepted and malformed tokens are rejected", async () => {
  await db.query(
    "INSERT INTO public.push_tokens(user_id,expo_push_token,platform) VALUES($1,$2,'android')",
    [residentOne, "ExpoPushToken[abcdefghijklmnopqrstuv]"],
  );
  await assert.rejects(
    () =>
      db.query(
        "INSERT INTO public.push_tokens(user_id,expo_push_token,platform) VALUES($1,'not-a-token','android')",
        [residentTwo],
      ),
    /push_tokens_expo_push_token_check/,
  );
});

test("zone announcements reach only matching residents while general announcements reach collectors", async () => {
  await db.query(
    "INSERT INTO public.announcements(title,body,audience,status) VALUES('Zone notice','Zone body','Zone: Zone 1','Published')",
  );
  assert.deepEqual(
    (
      await rows(
        "SELECT recipient_id::text FROM public.push_notification_jobs ORDER BY recipient_id",
      )
    ).map((row) => row.recipient_id),
    [residentOne],
  );
  await db.query(
    "INSERT INTO public.announcements(title,body,audience,status) VALUES('General','General body','All','Published')",
  );
  assert.deepEqual(
    (
      await rows(
        "SELECT recipient_id::text FROM public.push_notification_jobs WHERE title='General' ORDER BY recipient_id",
      )
    ).map((row) => row.recipient_id),
    [residentOne, residentTwo, collector],
  );
});

test("report status pushes are deduplicated by report and status", async () => {
  await db.query(
    "INSERT INTO public.reports(id,reporter_id,location,status) VALUES($1,$2,'Market road','Pending')",
    [report, residentOne],
  );
  await db.query("UPDATE public.reports SET status='Verified' WHERE id=$1", [report]);
  await db.query("UPDATE public.reports SET status='Pending' WHERE id=$1", [report]);
  await db.query("UPDATE public.reports SET status='Verified' WHERE id=$1", [report]);
  assert.equal(
    Number(
      (
        await rows(
          "SELECT count(*)::int AS count FROM public.push_notification_jobs WHERE event_key=$1",
          [`report:${report}:Verified`],
        )
      )[0].count,
    ),
    1,
  );
});

test("new compliance forms notify eligible collectors and decisions notify the resident", async () => {
  await db.query(
    "INSERT INTO public.collector_zone_assignments(collector_id,zone) VALUES($1,'zone 1')",
    [collector],
  );
  await db.query(
    "INSERT INTO public.compliance_forms(id,resident_id,collection_date,collection_zone,household_address) VALUES($1,$2,current_date,'zone 1','Rizal Street')",
    [form, residentOne],
  );
  assert.equal(
    Number(
      (
        await rows(
          "SELECT count(*)::int AS count FROM public.push_notification_jobs WHERE recipient_id=$1 AND event_key=$2",
          [collector, `collector-compliance:${form}:Under Review`],
        )
      )[0].count,
    ),
    1,
  );
  await db.query("UPDATE public.compliance_forms SET status='Verified' WHERE id=$1", [form]);
  assert.equal(
    Number(
      (
        await rows(
          "SELECT count(*)::int AS count FROM public.push_notification_jobs WHERE recipient_id=$1 AND event_key=$2",
          [residentOne, `compliance:${form}:Verified`],
        )
      )[0].count,
    ),
    1,
  );
});

test("schedule reminders enqueue today and tomorrow only once per recipient", async () => {
  const tomorrow = (
    await rows("SELECT ((now() AT TIME ZONE 'Asia/Manila')::date + 1)::text AS day")
  )[0].day;
  await db.query(
    "INSERT INTO public.schedules(id,zone,waste_type,collector_id,day_of_week,time_start,notes) VALUES($1,'Zone 1','Recyclable',$2,'Mon','08:00',$3)",
    [schedule, collector, JSON.stringify({ collection_date: tomorrow })],
  );
  await db.query("SELECT public.enqueue_due_schedule_reminders()");
  await db.query("SELECT public.enqueue_due_schedule_reminders()");
  assert.equal(
    Number(
      (
        await rows(
          "SELECT count(*)::int AS count FROM public.push_notification_jobs WHERE event_key=$1",
          [`schedule:${schedule}:${tomorrow}`],
        )
      )[0].count,
    ),
    1,
  );
  assert.equal(
    Number(
      (
        await rows(
          "SELECT count(*)::int AS count FROM public.push_notification_jobs WHERE event_key=$1",
          [`collector:${schedule}:${tomorrow}`],
        )
      )[0].count,
    ),
    1,
  );
});

test("all six zones notify new active collectors without assignments and exclude disabled or ambiguous accounts", async () => {
  const invited = "00000000-0000-4000-8000-000000000004";
  const disabled = "00000000-0000-4000-8000-000000000005";
  const ambiguous = "00000000-0000-4000-8000-000000000006";
  await db.query("INSERT INTO auth.users(id) VALUES($1),($2),($3)", [invited, disabled, ambiguous]);
  await db.query("INSERT INTO public.profiles(id,status) VALUES($1,'Active'),($2,'Disabled'),($3,'Active')", [invited, disabled, ambiguous]);
  await db.query("INSERT INTO public.user_roles(user_id,role) VALUES($1,'collector'),($2,'collector'),($3,'collector'),($3,'resident')", [invited, disabled, ambiguous]);
  for (let zone = 1; zone <= 6; zone++) {
    for (const scheduleId of [null, schedule]) {
      const id = (await rows("INSERT INTO public.compliance_forms(resident_id,schedule_id,collection_zone,household_address) VALUES($1,$2,$3,'Test household') RETURNING id", [residentOne, scheduleId, `zone ${zone}`]))[0].id;
      assert.deepEqual((await rows("SELECT recipient_id::text FROM public.push_notification_jobs WHERE event_key=$1 ORDER BY recipient_id", [`collector-compliance:${id}:Under Review`])).map(row => row.recipient_id), [collector, invited]);
      const payloads = await rows("SELECT data FROM public.push_notification_jobs WHERE event_key=$1", [`collector-compliance:${id}:Under Review`]);
      assert.ok(payloads.every(row => row.data.kind === 'collector-compliance' && row.data.record_id === id));
    }
  }
  const invalid = (await rows("INSERT INTO public.compliance_forms(resident_id,collection_zone) VALUES($1,'zone 7') RETURNING id", [residentOne]))[0].id;
  assert.equal((await rows("SELECT recipient_id FROM public.push_notification_jobs WHERE event_key=$1", [`collector-compliance:${invalid}:Under Review`])).length, 0);
});

test.after(async () => db.close());
