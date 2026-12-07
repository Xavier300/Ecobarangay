import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("activity RPC uses server time, enforces identity, throttles and exposes rows only to Admin", async () => {
  const db = new PGlite();
  await db.exec(`CREATE SCHEMA auth; CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE TABLE public.profiles(id uuid PRIMARY KEY, status text);
    CREATE TABLE public.user_roles(user_id uuid, role text);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    CREATE FUNCTION public.has_role(id uuid, requested text) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=id AND role=requested) $$;
    GRANT USAGE ON SCHEMA auth TO authenticated,anon;
    GRANT SELECT ON public.profiles, public.user_roles TO authenticated;
    INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002'),('00000000-0000-4000-8000-000000000003');
    INSERT INTO public.profiles SELECT id,'Active' FROM auth.users;
    INSERT INTO public.user_roles VALUES ('00000000-0000-4000-8000-000000000001','admin'),('00000000-0000-4000-8000-000000000002','resident'),('00000000-0000-4000-8000-000000000003','official');`);
  await db.exec(
    await readFile(
      new URL("../migrations/20261010200000_user_activity.sql", import.meta.url),
      "utf8",
    ),
  );
  const resident = "00000000-0000-4000-8000-000000000002";
  const admin = "00000000-0000-4000-8000-000000000001";
  async function login(id, role = "authenticated") {
    await db.exec("RESET ROLE");
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec(`SET ROLE ${role}`);
  }
  await login(resident);
  await db.query("SELECT public.record_user_activity()");
  assert.equal((await db.query("SELECT * FROM public.user_activity")).rows.length, 0);
  await assert.rejects(
    db.query("INSERT INTO public.user_activity VALUES ($1,now())", [admin]),
    /permission denied/,
  );
  await assert.rejects(
    db.query("UPDATE public.user_activity SET last_active_at=now()"),
    /permission denied/,
  );
  await login(admin);
  const first = (await db.query("SELECT * FROM public.user_activity")).rows[0];
  assert.equal(first.user_id, resident);
  assert.ok(Math.abs(Date.now() - new Date(first.last_active_at).getTime()) < 10000);
  await login(resident);
  await db.query("SELECT public.record_user_activity()");
  await login(admin);
  assert.equal(
    String((await db.query("SELECT * FROM public.user_activity")).rows[0].last_active_at),
    String(first.last_active_at),
  );
  await db.exec("RESET ROLE");
  await db.exec("UPDATE public.user_activity SET last_active_at=now()-interval '2 minutes'");
  await login(resident);
  await db.query("SELECT public.record_user_activity()");
  await login(admin);
  assert.ok(
    Math.abs(
      Date.now() -
        new Date(
          (await db.query("SELECT * FROM public.user_activity")).rows[0].last_active_at,
        ).getTime(),
    ) < 10000,
  );
  await login("00000000-0000-4000-8000-000000000003");
  assert.equal((await db.query("SELECT * FROM public.user_activity")).rows.length, 0);
  await db.exec("RESET ROLE");
  await db.query("UPDATE public.profiles SET status='Disabled' WHERE id=$1", [resident]);
  await login(resident);
  await assert.rejects(db.query("SELECT public.record_user_activity()"), /active authenticated/);
  await db.exec("RESET ROLE");
  await db.query("INSERT INTO public.user_roles VALUES ($1,'official')", [admin]);
  await login(admin);
  assert.equal((await db.query("SELECT * FROM public.user_activity")).rows.length, 0);
  await assert.rejects(db.query("SELECT public.record_user_activity()"), /active authenticated/);
  await login("", "anon");
  await assert.rejects(db.query("SELECT public.record_user_activity()"), /permission denied/);
  await db.close();
});
