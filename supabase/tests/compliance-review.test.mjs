import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const { PGlite } =
  await import("@electric-sql/pglite");
const db = new PGlite();
let passed = 0;

async function test(name, fn) {
  await fn();
  passed++;
  console.log("PASS " + name);
}

async function asUser(id, fn) {
  await db.exec("BEGIN");
  try {
    await db.exec("SET LOCAL ROLE authenticated");
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [id]);
    const result = await fn();
    await db.exec("COMMIT");
    return result;
  } catch (error) {
    await db.exec("ROLLBACK");
    throw error;
  }
}

async function scalar(sql, params = []) {
  return Object.values((await db.query(sql, params)).rows[0])[0];
}

const resident = "20000000-0000-4000-8000-000000000001";
const assignedCollector = "20000000-0000-4000-8000-000000000002";
const otherCollector = "20000000-0000-4000-8000-000000000003";
const official = "20000000-0000-4000-8000-000000000004";
const viewer = "20000000-0000-4000-8000-000000000005";
const admin = "20000000-0000-4000-8000-000000000006";
const route = "30000000-0000-4000-8000-000000000001";
const secondRoute = "30000000-0000-4000-8000-000000000002";
const migration = "../migrations/20260928120000_collector_compliance_review.sql";

try {
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, service_role;

    CREATE TYPE public.app_role AS ENUM ('admin', 'official', 'collector', 'resident');
    CREATE TABLE public.profiles (
      id uuid PRIMARY KEY REFERENCES auth.users(id),
      status text NOT NULL DEFAULT 'Active'
    );
    CREATE TABLE public.user_roles (
      user_id uuid NOT NULL REFERENCES auth.users(id),
      role public.app_role NOT NULL,
      UNIQUE (user_id, role)
    );
    CREATE TABLE public.official_permissions (
      user_id uuid NOT NULL REFERENCES auth.users(id),
      permission text NOT NULL,
      UNIQUE (user_id, permission)
    );
    CREATE TABLE public.schedules (
      id uuid PRIMARY KEY,
      collector_id uuid REFERENCES auth.users(id),
      status text NOT NULL DEFAULT 'Scheduled'
    );
    CREATE TABLE public.compliance_forms (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      resident_id uuid REFERENCES auth.users(id),
      household_address text,
      collection_date date,
      schedule_id uuid REFERENCES public.schedules(id),
      waste_types text[] NOT NULL DEFAULT '{}',
      remarks text,
      ready_for_pickup boolean NOT NULL DEFAULT false,
      status text NOT NULL DEFAULT 'Under Review',
      reviewed_by uuid REFERENCES auth.users(id),
      reviewed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.system_logs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      actor_id uuid,
      category text,
      action text,
      details jsonb,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    GRANT SELECT ON public.profiles, public.user_roles, public.official_permissions, public.schedules TO authenticated;
    GRANT SELECT, UPDATE ON public.compliance_forms TO authenticated;
    GRANT SELECT ON public.system_logs TO authenticated;
    ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.compliance_forms ENABLE ROW LEVEL SECURITY;

    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
      SELECT EXISTS (
        SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
        WHERE r.user_id = _user_id AND r.role = _role AND p.status <> 'Disabled'
      )
    $$;
    CREATE FUNCTION public.account_is_active()
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
      SELECT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = (SELECT auth.uid()) AND p.status <> 'Disabled'
      )
    $$;
    CREATE FUNCTION public.has_official_permission(p_permission text)
    RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
      SELECT public.has_role((SELECT auth.uid()), 'official') AND EXISTS (
        SELECT 1 FROM public.official_permissions op
        WHERE op.user_id = (SELECT auth.uid()) AND op.permission = p_permission
      )
    $$;
    GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
    GRANT EXECUTE ON FUNCTION public.account_is_active() TO authenticated;
    GRANT EXECUTE ON FUNCTION public.has_official_permission(text) TO authenticated;

    CREATE POLICY schedules_read ON public.schedules FOR SELECT TO authenticated USING (
      public.has_role((SELECT auth.uid()), 'admin') OR
      (public.has_role((SELECT auth.uid()), 'collector') AND collector_id = (SELECT auth.uid()))
    );
    CREATE POLICY compliance_owner_read ON public.compliance_forms FOR SELECT TO authenticated USING (
      resident_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin') OR
      public.has_official_permission('compliance.view') OR public.has_official_permission('compliance.manage')
    );
    CREATE POLICY compliance_collector_route_read ON public.compliance_forms FOR SELECT TO authenticated USING (
      public.account_is_active() AND public.has_role((SELECT auth.uid()), 'collector') AND EXISTS (
        SELECT 1 FROM public.schedules assigned
        WHERE assigned.id = compliance_forms.schedule_id AND assigned.collector_id = (SELECT auth.uid())
      )
    );
    CREATE POLICY compliance_admin_manage ON public.compliance_forms FOR ALL TO authenticated
      USING (public.has_role((SELECT auth.uid()), 'admin'))
      WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
    CREATE POLICY compliance_official_update ON public.compliance_forms FOR UPDATE TO authenticated
      USING (public.has_official_permission('compliance.manage'))
      WITH CHECK (public.has_official_permission('compliance.manage'));

    CREATE FUNCTION public.guard_compliance_review_fields()
    RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
    CREATE TRIGGER guard_compliance_review_fields BEFORE INSERT OR UPDATE ON public.compliance_forms
      FOR EACH ROW EXECUTE FUNCTION public.guard_compliance_review_fields();
    CREATE FUNCTION public.audit_compliance_status()
    RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
    BEGIN
      IF NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO public.system_logs(actor_id, category, action, details)
        VALUES ((SELECT auth.uid()), 'Compliance', 'Household form status changed',
          jsonb_build_object('record_id', NEW.id, 'before', OLD.status, 'after', NEW.status));
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER audit_compliance_status AFTER UPDATE OF status ON public.compliance_forms
      FOR EACH ROW EXECUTE FUNCTION public.audit_compliance_status();
  `);

  for (const [id, role] of [
    [resident, "resident"],
    [assignedCollector, "collector"],
    [otherCollector, "collector"],
    [official, "official"],
    [viewer, "official"],
    [admin, "admin"],
  ]) {
    await db.query("INSERT INTO auth.users(id) VALUES ($1)", [id]);
    await db.query("INSERT INTO public.profiles(id) VALUES ($1)", [id]);
    await db.query("INSERT INTO public.user_roles(user_id, role) VALUES ($1, $2)", [id, role]);
  }
  await db.query("INSERT INTO public.official_permissions(user_id, permission) VALUES ($1, 'compliance.manage')", [official]);
  await db.query("INSERT INTO public.official_permissions(user_id, permission) VALUES ($1, 'compliance.view')", [viewer]);
  await db.query("INSERT INTO public.schedules(id, collector_id) VALUES ($1, $2), ($3, $4)", [
    route,
    assignedCollector,
    secondRoute,
    otherCollector,
  ]);
  await db.exec(await readFile(new URL(migration, import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../migrations/20261008114308_compliance_disapproval_comment.sql", import.meta.url), "utf8"));

  await db.exec(`
    ALTER TABLE public.profiles ADD COLUMN zone text DEFAULT 'Zone 1';
    ALTER TABLE public.schedules ADD COLUMN zone text DEFAULT 'Zone 1';
    UPDATE public.schedules SET zone='Zone 2' WHERE id='${secondRoute}';
    CREATE FUNCTION public.normalized_zone(value text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT lower(btrim(value)) $$;
    GRANT INSERT ON public.compliance_forms TO authenticated;
    CREATE POLICY compliance_insert ON public.compliance_forms FOR INSERT TO authenticated WITH CHECK(resident_id=auth.uid());
  `);
  await db.exec(await readFile(new URL("../migrations/20261008132307_collector_manual_compliance_zone.sql", import.meta.url), "utf8"));

  async function createForm(scheduleId = route) {
    return scalar(
      `INSERT INTO public.compliance_forms
        (resident_id, household_address, collection_date, schedule_id, waste_types, remarks, ready_for_pickup)
       VALUES ($1, 'Main Street', current_date + 1, $2, ARRAY['Bio'], 'At the gate', true)
       RETURNING id`,
      [resident, scheduleId],
    );
  }

  await test("assigned collector can approve an under-review form", async () => {
    const id = await createForm();
    await asUser(assignedCollector, () =>
      db.query("UPDATE public.compliance_forms SET status='Verified' WHERE id=$1", [id]),
    );
    const row = (await db.query("SELECT status, reviewed_by, reviewed_at FROM public.compliance_forms WHERE id=$1", [id])).rows[0];
    assert.equal(row.status, "Verified");
    assert.equal(row.reviewed_by, assignedCollector);
    assert.ok(row.reviewed_at);
    assert.equal(
      await scalar("SELECT count(*)::int FROM public.system_logs WHERE actor_id=$1 AND details->>'record_id'=$2", [assignedCollector, id]),
      1,
    );
  });

  await test("assigned collector can disapprove an under-review form", async () => {
    const id = await createForm();
    await asUser(assignedCollector, () =>
      db.query("UPDATE public.compliance_forms SET status='Rejected', review_comment='  Separate the recyclables.  ' WHERE id=$1", [id]),
    );
    assert.equal(await scalar("SELECT status FROM public.compliance_forms WHERE id=$1", [id]), "Rejected");
    assert.equal(await scalar("SELECT review_comment FROM public.compliance_forms WHERE id=$1", [id]), "Separate the recyclables.");
    assert.equal(await scalar("SELECT remarks FROM public.compliance_forms WHERE id=$1", [id]), "At the gate");
    assert.equal(await scalar("SELECT reviewed_by FROM public.compliance_forms WHERE id=$1", [id]), assignedCollector);
  });

  await test("official and collector disapproval requires a meaningful comment", async () => {
    for (const actor of [official, assignedCollector]) {
      for (const comment of [null, "", " \n\t ", "x".repeat(1001)]) {
        const id = await createForm();
        await assert.rejects(() => asUser(actor, () => db.query(
          "UPDATE public.compliance_forms SET status='Rejected', review_comment=$2 WHERE id=$1", [id, comment],
        )), /disapproval comment/i);
        assert.equal(await scalar("SELECT status FROM public.compliance_forms WHERE id=$1", [id]), "Under Review");
      }
    }
  });

  await test("official comment is visible to its resident and cleared on reset", async () => {
    const id = await createForm();
    await asUser(official, () => db.query(
      "UPDATE public.compliance_forms SET status='Rejected', review_comment='Please separate hazardous waste.' WHERE id=$1", [id],
    ));
    assert.equal(await asUser(resident, () => scalar("SELECT review_comment FROM public.compliance_forms WHERE id=$1", [id])), "Please separate hazardous waste.");
    await asUser(official, () => db.query("UPDATE public.compliance_forms SET status='Under Review' WHERE id=$1", [id]));
    assert.equal(await scalar("SELECT review_comment FROM public.compliance_forms WHERE id=$1", [id]), null);
  });

  await test("review comments cannot be overwritten after a decision", async () => {
    const id = await createForm();
    await asUser(assignedCollector, () => db.query(
      "UPDATE public.compliance_forms SET status='Rejected', review_comment='Use separate bags.' WHERE id=$1", [id],
    ));
    await assert.rejects(() => asUser(assignedCollector, () => db.query(
      "UPDATE public.compliance_forms SET review_comment='Changed reason' WHERE id=$1", [id],
    )), /review comment can only be changed/i);
  });

  await test("unassigned collector cannot review another route", async () => {
    const id = await createForm();
    const result = await asUser(otherCollector, () =>
      db.query("UPDATE public.compliance_forms SET status='Verified' WHERE id=$1 RETURNING id", [id]),
    );
    assert.equal(result.rows.length, 0);
    assert.equal(await scalar("SELECT status FROM public.compliance_forms WHERE id=$1", [id]), "Under Review");
  });

  await test("collector cannot alter resident compliance details while reviewing", async () => {
    const id = await createForm();
    await assert.rejects(
      () => asUser(assignedCollector, () =>
        db.query("UPDATE public.compliance_forms SET status='Verified', household_address='Changed' WHERE id=$1", [id]),
      ),
      /cannot change resident compliance details/i,
    );
  });

  await test("collector cannot reset or re-review a decided form", async () => {
    const id = await createForm();
    await asUser(assignedCollector, () =>
      db.query("UPDATE public.compliance_forms SET status='Verified' WHERE id=$1", [id]),
    );
    await assert.rejects(
      () => asUser(assignedCollector, () =>
        db.query("UPDATE public.compliance_forms SET status='Under Review' WHERE id=$1", [id]),
      ),
      /only approve or disapprove.*under review/i,
    );
  });

  await test("official manager can review but view-only official cannot", async () => {
    const managed = await createForm();
    await asUser(official, () =>
      db.query("UPDATE public.compliance_forms SET status='Verified' WHERE id=$1", [managed]),
    );
    assert.equal(await scalar("SELECT reviewed_by FROM public.compliance_forms WHERE id=$1", [managed]), official);

    const readOnly = await createForm();
    const result = await asUser(viewer, () =>
      db.query("UPDATE public.compliance_forms SET status='Rejected' WHERE id=$1 RETURNING id", [readOnly]),
    );
    assert.equal(result.rows.length, 0);
  });

  await test("resident cannot approve their own form", async () => {
    const id = await createForm();
    const result = await asUser(resident, () =>
      db.query("UPDATE public.compliance_forms SET status='Verified' WHERE id=$1 RETURNING id", [id]),
    );
    assert.equal(result.rows.length, 0);
  });

  await test("manual declarations capture the resident zone and reach its assigned collector", async () => {
    const id = await asUser(resident, () => scalar(`INSERT INTO public.compliance_forms (resident_id,schedule_id,collection_zone) VALUES ($1,NULL,'zone 2') RETURNING id`, [resident]));
    assert.equal(await scalar('SELECT collection_zone FROM public.compliance_forms WHERE id=$1', [id]), 'zone 1');
    assert.equal(await asUser(assignedCollector, () => scalar('SELECT count(*)::int FROM public.compliance_forms WHERE id=$1', [id])), 1);
    assert.equal(await asUser(otherCollector, () => scalar('SELECT count(*)::int FROM public.compliance_forms WHERE id=$1', [id])), 0);
    await asUser(assignedCollector, () => db.query("UPDATE public.compliance_forms SET status='Verified' WHERE id=$1", [id]));
    assert.equal(await scalar('SELECT reviewed_by FROM public.compliance_forms WHERE id=$1', [id]), assignedCollector);
  });
  await test("manual form decisions require comments and preserve resident zone/details", async () => {
    const id = await asUser(resident, () => createForm(null));
    await assert.rejects(() => asUser(assignedCollector, () => db.query("UPDATE public.compliance_forms SET status='Rejected' WHERE id=$1", [id])), /disapproval comment/);
    await assert.rejects(() => asUser(assignedCollector, () => db.query("UPDATE public.compliance_forms SET status='Verified',collection_zone='zone 2' WHERE id=$1", [id])), /resident compliance details/);
    await asUser(assignedCollector, () => db.query("UPDATE public.compliance_forms SET status='Rejected',review_comment='Separate waste' WHERE id=$1", [id]));
    assert.equal(await asUser(resident, () => scalar('SELECT review_comment FROM public.compliance_forms WHERE id=$1', [id])), 'Separate waste');
  });
  await test("cancelled, disabled and unassigned zone collectors cannot receive manual forms", async () => {
    const id = await asUser(resident, () => createForm(null));
    await db.query("UPDATE public.schedules SET status='Cancelled' WHERE id=$1", [route]);
    assert.equal(await asUser(assignedCollector, () => scalar('SELECT count(*)::int FROM public.compliance_forms WHERE id=$1', [id])), 0);
    await db.query("UPDATE public.schedules SET status='Scheduled' WHERE id=$1", [route]);
    await db.query("UPDATE public.profiles SET status='Disabled' WHERE id=$1", [assignedCollector]);
    assert.equal(await asUser(assignedCollector, () => scalar('SELECT count(*)::int FROM public.compliance_forms WHERE id=$1', [id])), 0);
    await db.query("UPDATE public.profiles SET status='Active' WHERE id=$1", [assignedCollector]);
    await db.query("UPDATE public.compliance_forms SET collection_zone='zone 6' WHERE id=$1", [id]);
    assert.equal(await asUser(assignedCollector, () => scalar('SELECT count(*)::int FROM public.compliance_forms WHERE id=$1', [id])), 0);
  });
  await db.exec('CREATE PUBLICATION supabase_realtime');
  await db.exec(await readFile(new URL("../migrations/20261008134043_collector_zone_compliance_assignments.sql", import.meta.url), "utf8"));
  await test("explicit review zones deliver manual forms without inventing a schedule", async () => {
    const id = await asUser(resident, () => createForm(null));
    await db.query("UPDATE public.compliance_forms SET collection_zone='zone 6' WHERE id=$1", [id]);
    assert.equal(await asUser(assignedCollector, () => scalar('SELECT count(*)::int FROM public.compliance_forms WHERE id=$1', [id])), 0);
    await db.query("INSERT INTO public.collector_zone_assignments(collector_id,zone) VALUES($1,'zone 6')", [assignedCollector]);
    assert.equal(await asUser(assignedCollector, () => scalar('SELECT count(*)::int FROM public.compliance_forms WHERE id=$1', [id])), 1);
    assert.equal(await asUser(otherCollector, () => scalar('SELECT count(*)::int FROM public.compliance_forms WHERE id=$1', [id])), 0);
    await asUser(assignedCollector, () => db.query("UPDATE public.compliance_forms SET status='Rejected',review_comment='Separate recyclables' WHERE id=$1", [id]));
    assert.equal(await asUser(resident, () => scalar('SELECT review_comment FROM public.compliance_forms WHERE id=$1', [id])), 'Separate recyclables');
    assert.equal(await scalar('SELECT schedule_id FROM public.compliance_forms WHERE id=$1', [id]), null);
  });
  await test("collectors cannot assign themselves zones or take linked forms from another route", async () => {
    await assert.rejects(() => asUser(assignedCollector, () => db.query("INSERT INTO public.collector_zone_assignments(collector_id,zone) VALUES($1,'zone 5')", [assignedCollector])), /row-level security/);
    await assert.rejects(() => db.query("INSERT INTO public.collector_zone_assignments(collector_id,zone) VALUES($1,'zone 1')", [resident]), /Collector account/);
    const id = await createForm(secondRoute);
    await db.query("UPDATE public.compliance_forms SET collection_zone='zone 6' WHERE id=$1", [id]);
    assert.equal(await asUser(assignedCollector, () => scalar('SELECT count(*)::int FROM public.compliance_forms WHERE id=$1', [id])), 0);
  });
  await db.exec(await readFile(new URL("../migrations/20261011142041_collector_all_zone_compliance.sql", import.meta.url), "utf8"));
  await test("new collectors automatically receive manual and linked forms in every zone", async () => {
    const invited = "20000000-0000-4000-8000-000000000007";
    await db.query("INSERT INTO auth.users(id) VALUES($1)", [invited]);
    await db.query("INSERT INTO public.profiles(id,status) VALUES($1,'Disabled')", [invited]);
    await db.query("INSERT INTO public.user_roles(user_id,role) VALUES($1,'resident')", [invited]);
    await db.query("UPDATE public.user_roles SET role='collector' WHERE user_id=$1", [invited]);
    const ids = [];
    for (let zone = 1; zone <= 6; zone++) {
      for (const scheduleId of [null, route]) {
        const id = await createForm(scheduleId);
        await db.query("UPDATE public.compliance_forms SET collection_zone=$2 WHERE id=$1", [id, `zone ${zone}`]);
        ids.push(id);
      }
    }
    assert.equal(await asUser(invited, () => scalar("SELECT count(*)::int FROM public.compliance_forms WHERE id=ANY($1::uuid[])", [ids])), 0);
    await db.query("UPDATE public.profiles SET status='Active' WHERE id=$1", [invited]);
    assert.equal(await scalar("SELECT count(*)::int FROM public.collector_zone_assignments WHERE collector_id=$1", [invited]), 0);
    assert.equal(await asUser(invited, () => scalar("SELECT count(*)::int FROM public.compliance_forms WHERE id=ANY($1::uuid[])", [ids])), 12);
    await asUser(invited, () => db.query("UPDATE public.compliance_forms SET status='Verified' WHERE id=$1", [ids[11]]));
    assert.equal(await scalar("SELECT reviewed_by FROM public.compliance_forms WHERE id=$1", [ids[11]]), invited);
    await assert.rejects(() => asUser(invited, () => db.query("UPDATE public.compliance_forms SET status='Rejected' WHERE id=$1", [ids[0]])), /disapproval comment/);
    await assert.rejects(() => asUser(invited, () => db.query("UPDATE public.compliance_forms SET status='Verified',remarks='Changed' WHERE id=$1", [ids[0]])), /resident compliance details/);
    await asUser(invited, () => db.query("UPDATE public.compliance_forms SET status='Rejected',review_comment='Separate waste.' WHERE id=$1", [ids[0]]));
    await assert.rejects(() => asUser(otherCollector, () => db.query("UPDATE public.compliance_forms SET status='Verified' WHERE id=$1", [ids[0]])), /under review/);
    assert.equal(await asUser(invited, () => scalar("SELECT count(*)::int FROM public.schedules WHERE id=$1", [route])), 0);
    await db.query("INSERT INTO public.user_roles(user_id,role) VALUES($1,'resident')", [invited]);
    assert.equal(await asUser(invited, () => scalar("SELECT public.collector_can_review_compliance(NULL,'zone 1')")), false);
    await db.query("DELETE FROM public.user_roles WHERE user_id=$1 AND role='resident'", [invited]);
    await db.query("UPDATE public.profiles SET status='Disabled' WHERE id=$1", [invited]);
    assert.equal(await asUser(invited, () => scalar("SELECT count(*)::int FROM public.compliance_forms WHERE id=ANY($1::uuid[])", [ids])), 0);
  });
  await test("all-zone review excludes invalid zones and non-collector accounts", async () => {
    for (const zone of [null, 'zone 0', 'zone 7', 'other barangay']) {
      assert.equal(await asUser(otherCollector, () => scalar("SELECT public.collector_can_review_compliance($1,$2)", [secondRoute, zone])), false);
    }
    assert.equal(await asUser(resident, () => scalar("SELECT public.collector_can_review_compliance(NULL,'zone 6')")), false);
    assert.equal(await asUser(viewer, () => scalar("SELECT public.collector_can_review_compliance(NULL,'zone 6')")), false);
  });
  console.log(`Completed ${passed} compliance review database tests.`);
} finally {
  await db.close();
}
