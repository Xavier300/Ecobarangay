import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("existing setup RPC protects the completion marker; documents the authorization and phone gaps", async () => {
  const db = new PGlite(),
    id = "00000000-0000-4000-8000-000000000001";
  try {
    await db.exec(`CREATE SCHEMA auth;CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;GRANT USAGE ON SCHEMA auth TO authenticated;
   CREATE TYPE public.app_role AS ENUM('admin','official','resident','collector');
   CREATE TABLE auth.users(id uuid PRIMARY KEY,invited_at timestamptz);
   CREATE TABLE public.profiles(id uuid PRIMARY KEY,status text,full_name text,phone text);
   CREATE TABLE public.user_roles(user_id uuid,role public.app_role);
   CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   GRANT SELECT,UPDATE ON public.profiles TO authenticated;
   INSERT INTO auth.users VALUES('${id}',now());INSERT INTO public.profiles VALUES('${id}','Active',null,null);INSERT INTO public.user_roles VALUES('${id}','official');`);
    const authorization = readFileSync(
      new URL("../supabase/migrations/20260923113809_disable_accounts.sql", import.meta.url),
      "utf8",
    ).split("-- Client updates")[0];
    await db.exec(authorization);
    await db.exec(
      readFileSync(
        new URL("../supabase/migrations/20260925030258_invited_account_setup.sql", import.meta.url),
        "utf8",
      ),
    );
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]);
    await db.exec("SET ROLE authenticated");
    const pending = await db.query(
      `SELECT public.has_role('${id}','official') AS access,public.account_is_active() AS active,invitation_setup_completed_at FROM public.profiles WHERE id='${id}'`,
    );
    assert.equal(pending.rows[0].invitation_setup_completed_at, null);
    assert.equal(
      pending.rows[0].access,
      true,
      "known blocker: existing backend still allows an invited Official before setup",
    );
    assert.equal(pending.rows[0].active, true);
    await assert.rejects(
      db.query(`UPDATE public.profiles SET invitation_setup_completed_at=now() WHERE id='${id}'`),
      /approved operation/,
    );
    await assert.rejects(
      db.query("SELECT public.complete_invited_account('Official','09123456789',false)"),
      /accept the terms/,
    );
    await db.query("SELECT public.complete_invited_account('Official','09123456789',true)");
    assert.ok(
      (await db.query(`SELECT invitation_setup_completed_at FROM public.profiles WHERE id='${id}'`))
        .rows[0].invitation_setup_completed_at,
    );
    await db.query("SELECT public.complete_invited_account('Official','0912345678',true)");
    assert.equal(
      (await db.query(`SELECT phone FROM public.profiles WHERE id='${id}'`)).rows[0].phone,
      "0912345678",
      "known blocker: existing backend accepts 10 digits while UI requires 11",
    );
    await db.exec("RESET ROLE");
    await db.exec(`UPDATE public.profiles SET status='Disabled' WHERE id='${id}'`);
    await db.exec("SET ROLE authenticated");
    await assert.rejects(
      db.query("SELECT public.complete_invited_account('Official','09123456789',true)"),
      /active invited/,
    );
    assert.equal(
      (await db.query(`SELECT public.has_role('${id}','official') AS access`)).rows[0].access,
      false,
    );
    await db.exec("RESET ROLE");
    await db.exec(
      `UPDATE public.profiles SET status='Active' WHERE id='${id}';UPDATE public.user_roles SET role='resident' WHERE user_id='${id}'`,
    );
    await db.exec("SET ROLE authenticated");
    await assert.rejects(
      db.query("SELECT public.complete_invited_account('Resident','09123456789',true)"),
      /active invited/,
    );
  } finally {
    await db.close();
  }
});
