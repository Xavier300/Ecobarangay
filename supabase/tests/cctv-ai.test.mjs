import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
const users = Array.from({ length: 6 }, (_, i) => `20000000-0000-4000-8000-00000000000${i + 1}`);
const [official, other, resident, collector, disabled, admin] = users;
const id = '30000000-0000-4000-8000-000000000001';
async function asUser(user, fn) {
  await db.exec('BEGIN; SET LOCAL ROLE authenticated');
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [user]);
  try { const result = await fn(); await db.exec('COMMIT'); return result; }
  catch (error) { await db.exec('ROLLBACK'); throw error; }
}
try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, service_role;
    CREATE TYPE public.app_role AS ENUM ('admin','official','resident','collector');
    CREATE TABLE public.profiles(id uuid PRIMARY KEY, status text DEFAULT 'Active');
    CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
    CREATE TABLE public.official_permissions(user_id uuid, permission text);
    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
      SELECT EXISTS(SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
        WHERE r.user_id = _user_id AND r.role = _role AND p.status <> 'Disabled') $$;
    CREATE FUNCTION public.has_official_permission(p_permission text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
      SELECT public.has_role(auth.uid(),'official') AND EXISTS(SELECT 1 FROM public.official_permissions
        WHERE user_id = auth.uid() AND permission = p_permission) $$;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(), bucket_id text, name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT USAGE ON SCHEMA storage TO authenticated; GRANT SELECT, DELETE ON storage.objects TO authenticated;
  `);
  await db.exec(await readFile(new URL('../migrations/20261004062329_ai_garbage_detection.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../migrations/20261004070832_cctv_evidence_delete.sql', import.meta.url), 'utf8'));
  for (const [index, user] of users.entries()) {
    await db.query('INSERT INTO auth.users VALUES ($1);', [user]);
    await db.query('INSERT INTO public.profiles VALUES ($1,$2)', [user, user === disabled ? 'Disabled' : 'Active']);
    await db.query('INSERT INTO public.user_roles VALUES ($1,$2)', [user, ['official','official','resident','collector','official','admin'][index]]);
    await db.query("INSERT INTO public.official_permissions VALUES ($1,'cctv.view')", [user]);
  }
  await db.exec("INSERT INTO public.cctv_cameras(id,name) VALUES ('cam-01','Hall'),('cam-02','Market')");
  for (const user of [official, resident, collector, disabled])
    await db.query("INSERT INTO public.cctv_camera_officials VALUES ('cam-01',$1)", [user]);
  await db.query("INSERT INTO public.cctv_camera_officials VALUES ('cam-02',$1)", [other]);
  await db.query(`INSERT INTO public.ai_garbage_detections(id,camera_id,confidence,snapshot_path,boxes,detected_at)
    VALUES ($1,'cam-01',.87,$2,'[]',now())`, [id, `cam-01/${id}.jpg`]);
  await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('cctv-evidence',$1)", [`cam-01/${id}.jpg`]);
  await asUser(official, async () => {
    assert.equal((await db.query('SELECT * FROM public.cctv_cameras')).rows.length, 1);
    assert.equal((await db.query('SELECT * FROM public.ai_garbage_detections')).rows.length, 1);
    assert.equal((await db.query('SELECT * FROM storage.objects')).rows.length, 1);
    const row = (await db.query("UPDATE public.ai_garbage_detections SET status='verified' RETURNING reviewed_by,reviewed_at")).rows[0];
    assert.equal(row.reviewed_by, official); assert.ok(row.reviewed_at);
  });
  for (const user of [other, resident, collector, disabled]) await asUser(user, async () => {
    assert.equal((await db.query('SELECT * FROM public.ai_garbage_detections')).rows.length, 0);
    assert.equal((await db.query('SELECT * FROM storage.objects')).rows.length, 0);
    assert.equal((await db.query("UPDATE public.ai_garbage_detections SET status='resolved' RETURNING id")).rows.length, 0);
    assert.equal((await db.query('DELETE FROM storage.objects RETURNING id')).rows.length, 0);
    assert.equal((await db.query('DELETE FROM public.ai_garbage_detections RETURNING id')).rows.length, 0);
  });
  await assert.rejects(() => asUser(official, () => db.exec("UPDATE public.ai_garbage_detections SET confidence=.99")), /permission denied/);
  await assert.rejects(() => asUser(official, () => db.exec("INSERT INTO public.cctv_cameras(id,name) VALUES ('cam-03','Forbidden')")), /row-level security/);
  await asUser(admin, async () => assert.equal((await db.query('SELECT * FROM public.cctv_cameras')).rows.length, 2));
  await asUser(official, async () => {
    assert.equal((await db.query('DELETE FROM storage.objects RETURNING id')).rows.length, 1);
    assert.equal((await db.query('DELETE FROM public.ai_garbage_detections RETURNING id')).rows.length, 1);
  });
  await db.query('DELETE FROM public.official_permissions WHERE user_id = $1', [official]);
  await asUser(official, async () => assert.equal((await db.query('SELECT * FROM public.cctv_cameras')).rows.length, 0));
  console.log('PASS camera scope, evidence RLS, four roles, disabled/revoked access, reviews and protected fields');
} finally { await db.close(); }
