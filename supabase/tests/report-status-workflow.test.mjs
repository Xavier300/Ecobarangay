import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const resident = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const official = "00000000-0000-4000-8000-000000000003";
const denied = "00000000-0000-4000-8000-000000000004";
const report = "10000000-0000-4000-8000-000000000001";
await db.exec(`
 CREATE SCHEMA auth; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 GRANT USAGE ON SCHEMA auth TO authenticated;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE TABLE public.profiles(id uuid PRIMARY KEY,full_name text,status text);
 CREATE TABLE public.user_roles(user_id uuid,role text);
 CREATE TABLE public.official_permissions(user_id uuid,permission text);
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 CREATE FUNCTION public.has_role(uid uuid,r text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=uid AND role=r) $$;
 CREATE FUNCTION public.account_is_active() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id=auth.uid() AND status='Active') $$;
 CREATE FUNCTION public.has_official_permission(p text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.official_permissions WHERE user_id=auth.uid() AND permission=p) $$;
 CREATE TABLE public.reports(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reporter_id uuid REFERENCES auth.users(id),title text,description text,latitude numeric,longitude numeric,status text NOT NULL DEFAULT 'Pending',reviewed_by uuid REFERENCES auth.users(id),reviewed_at timestamptz,created_at timestamptz DEFAULT now(),updated_at timestamptz DEFAULT now(),rejection_reason text);
 ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
 GRANT SELECT,INSERT,UPDATE,DELETE ON public.reports TO authenticated;
 CREATE POLICY reports_owner_read ON public.reports FOR SELECT TO authenticated USING(reporter_id=auth.uid() OR public.has_official_permission('reports.view') OR public.has_official_permission('reports.manage'));
 CREATE POLICY reports_owner_update ON public.reports FOR UPDATE TO authenticated USING(reporter_id=auth.uid() AND status='Pending') WITH CHECK(reporter_id=auth.uid() AND status='Pending');
 CREATE POLICY reports_insert ON public.reports FOR INSERT TO authenticated WITH CHECK(reporter_id=auth.uid());
 CREATE FUNCTION public.updated() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.updated_at=clock_timestamp(); RETURN NEW; END $$;
 CREATE TRIGGER trg_reports_updated BEFORE UPDATE ON public.reports FOR EACH ROW EXECUTE FUNCTION public.updated();
 CREATE PUBLICATION supabase_realtime;
`);
for (const [id, role] of [
  [resident, "resident"],
  [other, "resident"],
  [official, "official"],
  [denied, "official"],
]) {
  await db.query("INSERT INTO auth.users VALUES ($1);", [id]);
  await db.query("INSERT INTO public.profiles VALUES ($1,$2,'Active');", [id, role]);
  await db.query("INSERT INTO public.user_roles VALUES ($1,$2);", [id, role]);
}
await db.query("INSERT INTO public.official_permissions VALUES ($1,'reports.manage');", [official]);
await db.query(
  "INSERT INTO public.reports(id,reporter_id,status,rejection_reason,reviewed_by,reviewed_at) VALUES ($1,$2,'Rejected','Old reason retained',$3,now());",
  [report, resident, official],
);
await db.exec(
  await readFile(
    new URL("../migrations/20261009100834_report_status_workflow.sql", import.meta.url),
    "utf8",
  ),
);
await db.exec(
  "CREATE TRIGGER guard_report_review_fields BEFORE INSERT OR UPDATE ON public.reports FOR EACH ROW EXECUTE FUNCTION public.guard_report_review_fields();",
);

async function asUser(id, fn) {
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("SET ROLE authenticated");
  try {
    return await fn();
  } finally {
    await db.exec("RESET ROLE");
  }
}
async function review(status, notes) {
  const {
    rows: [row],
  } = await db.query("SELECT updated_at::text FROM public.reports WHERE id=$1", [report]);
  return asUser(official, () =>
    db.query("SELECT public.review_report($1,$2,$3,$4)", [report, status, notes, row.updated_at]),
  );
}
test("legacy decision and note survive conversion", async () => {
  const {
    rows: [row],
  } = await db.query("SELECT status,rejection_reason FROM reports WHERE id=$1", [report]);
  assert.equal(row.status, "Pending");
  assert.equal(row.rejection_reason, "Old reason retained");
  const {
    rows: [event],
  } = await db.query("SELECT * FROM report_status_history WHERE report_id=$1", [report]);
  assert.equal(event.status, "Rejected");
  assert.equal(event.notes, "Old reason retained");
  assert.equal(event.legacy, true);
});
test("required explanations, invalid statuses and permission denial are enforced", async () => {
  for (const status of ["For Action", "Hazardous", "Complied / Resolved"])
    await assert.rejects(() => review(status, "  "), /Additional Notes/);
  await assert.rejects(() => review("Approved", "Explained"), /reports_workflow_status/);
  await assert.rejects(
    () =>
      asUser(denied, () =>
        db.query("SELECT public.review_report($1,'Hazardous','Unsafe',now())", [report]),
      ),
    /permission/,
  );
});
test("Hazardous to Resolved preserves both events and hazardous classification", async () => {
  await review("Hazardous", "Possible chemical waste needs special handling.");
  await review("Complied / Resolved", "Specialist team removed the waste.");
  const {
    rows: [row],
  } = await db.query("SELECT * FROM reports WHERE id=$1", [report]);
  assert.equal(row.has_hazardous_history, true);
  assert.equal(row.reviewed_by, official);
  const { rows } = await db.query(
    "SELECT * FROM report_status_history WHERE report_id=$1 ORDER BY changed_at",
    [report],
  );
  assert.equal(rows.length, 3);
  assert.equal(rows[1].hazardous, true);
  assert.equal(rows[1].notes, "Possible chemical waste needs special handling.");
  assert.equal(rows[2].notes, "Specialist team removed the waste.");
  assert.equal(rows[2].reviewer_name, "official");
});
test("same-status reviews append distinct entries and stale concurrent reviews fail", async () => {
  const {
    rows: [old],
  } = await db.query("SELECT updated_at::text FROM reports WHERE id=$1", [report]);
  await review("Complied / Resolved", "Follow-up inspection confirms the site is clear.");
  await assert.rejects(
    () =>
      asUser(official, () =>
        db.query("SELECT public.review_report($1,'Pending',null,$2)", [report, old.updated_at]),
      ),
    /Report changed/,
  );
  const {
    rows: [count],
  } = await db.query("SELECT count(*)::integer n FROM report_status_history WHERE report_id=$1", [
    report,
  ]);
  assert.equal(count.n, 4);
});
test("Pending accepts an optional note, without clearing Hazardous history", async () => {
  await review("Pending", null);
  const {
    rows: [row],
  } = await db.query("SELECT official_notes,has_hazardous_history FROM reports WHERE id=$1", [
    report,
  ]);
  assert.equal(row.official_notes, null);
  assert.equal(row.has_hazardous_history, true);
});
test("resident sees only own history and cannot forge review fields or erase notes", async () => {
  await asUser(resident, async () => {
    assert.equal((await db.query("SELECT * FROM report_status_history")).rows.length, 5);
    for (const sql of [
      "UPDATE reports SET official_notes='Forged'",
      "UPDATE reports SET reviewed_by='" + other + "'",
      "UPDATE reports SET has_hazardous_history=false",
      "UPDATE reports SET rejection_reason=null",
    ])
      await assert.rejects(() => db.exec(sql), /permission|maintained|overwritten/i);
    await assert.rejects(
      () => db.exec("UPDATE report_status_history SET notes='Forged'"),
      /permission denied/,
    );
    await assert.rejects(() => db.exec("DELETE FROM report_status_history"), /permission denied/);
    await db.exec("UPDATE reports SET description='Resident corrected description'");
  });
  assert.equal(
    (await asUser(other, () => db.query("SELECT * FROM report_status_history"))).rows.length,
    0,
  );
  assert.equal(
    (await db.query("SELECT count(*)::integer n FROM report_status_history")).rows[0].n,
    5,
  );
});
test("new reports start Pending and forged insert review notes are rejected", async () => {
  await asUser(resident, async () => {
    await assert.rejects(
      () =>
        db.query("INSERT INTO reports(reporter_id,official_notes) VALUES($1,'Forged')", [resident]),
      /official review fields/,
    );
    const {
      rows: [row],
    } = await db.query("INSERT INTO reports(reporter_id) VALUES($1) RETURNING id", [resident]);
    const {
      rows: [event],
    } = await db.query("SELECT * FROM report_status_history WHERE report_id=$1", [row.id]);
    assert.equal(event.status, "Pending");
    assert.equal(event.reviewer_id, null);
  });
});

test("stored GPS coordinates are visible to the owner and authorized Official, not other residents or denied Officials", async () => {
  const {
    rows: [created],
  } = await asUser(resident, () =>
    db.query("INSERT INTO reports(reporter_id,latitude,longitude) VALUES($1,$2,$3) RETURNING id", [
      resident,
      13.635123456,
      124.163876543,
    ]),
  );
  for (const actor of [resident, official]) {
    const {
      rows: [gps],
    } = await asUser(actor, () =>
      db.query("SELECT latitude,longitude FROM reports WHERE id=$1", [created.id]),
    );
    assert.equal(Number(gps.latitude), 13.635123456);
    assert.equal(Number(gps.longitude), 124.163876543);
  }
  for (const actor of [other, denied]) {
    assert.equal(
      (
        await asUser(actor, () =>
          db.query("SELECT latitude,longitude FROM reports WHERE id=$1", [created.id]),
        )
      ).rows.length,
      0,
    );
  }
  await db.exec("SET ROLE anon");
  try {
    await assert.rejects(db.query("SELECT latitude,longitude FROM reports"), /permission denied/);
  } finally {
    await db.exec("RESET ROLE");
  }
});
test("an installed push outbox receives a unique event and complete review payload", async () => {
  await db.exec(`CREATE TABLE public.test_push_jobs(recipient uuid,event text,title text,body text,data jsonb);
    CREATE FUNCTION public.enqueue_push(uuid,text,text,text,jsonb) RETURNS void LANGUAGE sql AS
    $$ INSERT INTO public.test_push_jobs VALUES ($1,$2,$3,$4,$5) $$;`);
  const note = "Specialist handling required. ".repeat(40);
  await review("Hazardous", note);
  await review("Hazardous", "Updated handling instructions.");
  const { rows } = await db.query("SELECT * FROM test_push_jobs");
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].event, rows[1].event);
  assert.equal(rows[0].data.notes, note.trim());
  assert.equal(rows[0].title, "Report Status Updated");
  assert.ok(rows[0].body.includes("Updated:"));
  assert.ok(rows[0].body.includes(report));
  assert.ok(rows[0].body.length <= 500);
});
test("authorized report deletion retains archived history and original reference", async () => {
  await asUser(official, () => db.query("DELETE FROM reports WHERE id=$1", [report]));
  const { rows } = await db.query("SELECT * FROM report_status_history WHERE report_reference=$1", [
    report,
  ]);
  assert.ok(rows.length >= 5);
  assert.ok(rows.every((row) => row.report_id === null));
  assert.ok(rows.some((row) => row.hazardous && row.notes.includes("chemical waste")));
});
