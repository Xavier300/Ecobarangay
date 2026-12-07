import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

// PGlite is installed with the root development dependencies.
const { PGlite } =
  await import("@electric-sql/pglite");
const db = new PGlite();
let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log("PASS " + name);
}
async function asUser(id, fn, role = "authenticated") {
  await db.exec("BEGIN");
  try {
    await db.exec("SET LOCAL ROLE " + role);
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [id ?? ""]);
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
async function denied(
  fn,
  pattern = /permission denied|Only authenticated|Only authorized|unavailable|no longer/i,
) {
  await assert.rejects(fn, pattern);
}
const a = "10000000-0000-4000-8000-000000000001";
const b = "10000000-0000-4000-8000-000000000002";
const official = "10000000-0000-4000-8000-000000000003";
const forged = "10000000-0000-4000-8000-000000000004";
const collector = "10000000-0000-4000-8000-000000000005";
const baseline =
  "../../supabase/migrations/20260725111200_d4a7c5db-ba4f-4ac8-a559-142c5ce8435f.sql";
const roleMigration =
  "../../supabase/migrations/20260725111603_9f765773-1c6a-4c3c-b969-40b5ca1f57c8.sql";
const migration = "../../supabase/migrations/20260910090000_household_waste_recording.sql";
const officialRoleMigration =
  "../../supabase/migrations/20260924190000_rename_staff_role_to_official.sql";

try {
  // Only Supabase-owned infrastructure is stubbed. All public tables/functions/policies
  // are created by the real project migrations, and PostgreSQL itself enforces RLS.
  await db.exec(`
    CREATE PUBLICATION supabase_realtime;
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      $$ SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO authenticated,anon,service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,anon,service_role;
    CREATE SCHEMA storage;
    CREATE TABLE storage.buckets (id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text REFERENCES storage.buckets(id),name text,UNIQUE(bucket_id,name));
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION storage.foldername(name text) RETURNS text[] LANGUAGE sql IMMUTABLE AS
      $$ SELECT (string_to_array(name,'/'))[1:array_length(string_to_array(name,'/'),1)-1] $$;
    GRANT USAGE ON SCHEMA storage TO authenticated,anon,service_role;
    GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO authenticated;
    GRANT ALL ON storage.objects,storage.buckets TO service_role;
  `);
  await db.exec(await readFile(new URL(baseline, import.meta.url), "utf8"));
  // The historical role-metadata migration is applied where present, but not unrelated Realtime DDL.
  const legacyRoleSql = await readFile(new URL(roleMigration, import.meta.url), "utf8");
  if (legacyRoleSql.includes("req_role")) await db.exec(legacyRoleSql);
  await test("actual household migration applies on the existing schema", async () => {
    await db.exec(await readFile(new URL(migration, import.meta.url), "utf8"));
  });
  await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)", [
    official,
    official + "@example.test",
    { full_name: "Legacy official", role: "resident" },
  ]);
  await db.query("UPDATE public.user_roles SET role='staff' WHERE user_id=$1", [official]);
  await db.query("UPDATE public.profiles SET position='barangay_staff' WHERE id=$1", [official]);
  await db.exec(`
    CREATE POLICY staff_read_all_photos ON storage.objects FOR SELECT TO authenticated
    USING (public.has_role(auth.uid(), 'staff'));
  `);
  await test("official role migration applies after the existing schema", async () => {
    await db.exec(await readFile(new URL(officialRoleMigration, import.meta.url), "utf8"));
  });
  await test("existing staff role and position data are renamed", async () => {
    assert.equal(
      await scalar("SELECT role::text FROM public.user_roles WHERE user_id=$1", [official]),
      "official",
    );
    assert.equal(
      await scalar("SELECT position FROM public.profiles WHERE id=$1", [official]),
      "barangay_official",
    );
  });
  await test("managed storage policy keeps its historical name but authorizes officials", async () => {
    const expression = await scalar(`
      SELECT pg_get_expr(polqual, polrelid)
      FROM pg_policy
      WHERE polrelid = 'storage.objects'::regclass
        AND polname = 'staff_read_all_photos'
    `);
    assert.match(expression, /official/);
    assert.doesNotMatch(expression, /staff/);
    await db.exec("DROP POLICY staff_read_all_photos ON storage.objects");
  });
  for (const [id, role] of [
    [a, "resident"],
    [b, "resident"],
    [forged, "admin"],
    [collector, "collector"],
  ]) {
    await db.query("INSERT INTO auth.users(id,email,raw_user_meta_data) VALUES ($1,$2,$3)", [
      id,
      id + "@example.test",
      { full_name: "Private name " + id, role },
    ]);
  }
  await db.query("DELETE FROM public.user_roles WHERE user_id=$1", [collector]);
  await db.query(
    "INSERT INTO public.user_roles(user_id,role) VALUES ($1,'collector')",
    [collector],
  );
  await test("untrusted signup metadata never grants administrative roles", async () => {
    assert.equal(
      await scalar("SELECT role::text FROM public.user_roles WHERE user_id = $1", [forged]),
      "resident",
    );
  });
  await test("all 5 categories, 43 subcategories and 3 Others options seeded", async () => {
    assert.equal(await scalar("SELECT count(*)::int FROM public.waste_categories"), 5);
    assert.equal(await scalar("SELECT count(*)::int FROM public.waste_subcategories"), 43);
    assert.equal(
      await scalar("SELECT count(*)::int FROM public.waste_subcategories WHERE requires_custom"),
      3,
    );
  });
  const rows = (
    await db.query(
      "SELECT s.*,c.slug FROM public.waste_subcategories s JOIN public.waste_categories c ON c.id = s.category_id",
    )
  ).rows;
  const food = rows.find((r) => r.name === "Food / kitchen waste");
  const pet = rows.find((r) => r.name === "PET");
  const soiled = rows.find((r) => r.name === "Soiled plastic films");
  const other = rows.find((r) => r.requires_custom && r.slug === "recyclable");
  const item = (row, weight, extra = {}) => ({
    category_id: row.category_id,
    subcategory_id: row.id,
    weight_kg: weight,
    ...extra,
  });
  const today = await scalar("SELECT CURRENT_DATE::text");
  const entry = (extra = {}) => ({
    client_request_id: randomUUID(),
    measurement_date: today,
    measurement_days: 2,
    household_address: "Private street address",
    zone: "Zone 1",
    purok: "Purok 1",
    household_members: 4,
    notes: "Private household note",
    ...extra,
  });
  const items = [item(food, 3.2), item(pet, 1.5), item(soiled, 0.4)];
  const save = (details, values = items, id = null) =>
    scalar("SELECT public.save_household_waste_entry($1,$2,$3)", [details, values, id]);
  const payload = entry({
    user_id: b,
    total_weight: 999999,
    average_per_day: 9999,
    status: "verified",
  });
  let id;
  await test("atomic creation derives resident ownership, totals, averages and status on server", async () => {
    id = await asUser(a, () => save(payload));
    const record = (await db.query("SELECT * FROM public.waste_entries WHERE id=$1", [id])).rows[0];
    assert.equal(record.user_id, a);
    assert.equal(Number(record.total_weight), 5.1);
    assert.equal(Number(record.average_per_day), 2.55);
    assert.equal(record.status, "recorded");
    assert.equal(
      await scalar("SELECT count(*)::int FROM public.waste_entry_items WHERE waste_entry_id=$1", [
        id,
      ]),
      3,
    );
  });
  await test("retry request token returns original record without duplication", async () => {
    assert.equal(await asUser(a, () => save(payload)), id);
    assert.equal(await scalar("SELECT count(*)::int FROM public.waste_entries"), 1);
  });
  await test("resident can read only their own records/items/household", async () => {
    assert.equal(
      await asUser(a, () => scalar("SELECT count(*)::int FROM public.waste_entries")),
      1,
    );
    for (const table of ["waste_entries", "waste_entry_items", "households"]) {
      assert.equal(await asUser(b, () => scalar("SELECT count(*)::int FROM public." + table)), 0);
      assert.equal(
        await asUser(official, () => scalar("SELECT count(*)::int FROM public." + table)),
        0,
      );
    }
  });
  await test("direct inserts, updates and deletes cannot bypass atomic RPC validation", async () => {
    await denied(() =>
      asUser(a, () => db.exec("UPDATE public.waste_entries SET total_weight=999")),
    );
    await denied(() => asUser(a, () => db.exec("DELETE FROM public.waste_entry_items")));
    await denied(() =>
      asUser(a, () => db.exec("INSERT INTO public.households(user_id) VALUES ('" + a + "')")),
    );
    await denied(() =>
      asUser(a, () => db.exec("UPDATE public.waste_recording_settings SET max_weight_kg=999999")),
    );
  });
  for (const [name, details, values, pattern] of [
    ["empty items", entry(), [], /between 1 and 50/],
    [
      "missing category",
      entry(),
      [{ subcategory_id: pet.id, weight_kg: 1 }],
      /category and subcategory/,
    ],
    [
      "missing subcategory",
      entry(),
      [{ category_id: pet.category_id, weight_kg: 1 }],
      /category and subcategory/,
    ],
    ["missing measurement date", entry({ measurement_date: null }), items, /measurement date/],
    ["zero weight", entry(), [item(pet, 0)], /Weight/],
    ["negative weight", entry(), [item(pet, -1)], /Weight/],
    ["excessive weight", entry(), [item(pet, 1000.001)], /Weight/],
    ["four-decimal precision", entry(), [item(pet, 0.0001)], /Weight/],
    ["string numeric weight", entry(), [item(pet, "2.5")], /numeric value/],
    [
      "category mismatch",
      entry(),
      [item(pet, 2, { category_id: food.category_id })],
      /subcategory belonging/,
    ],
    ["Others without custom text", entry(), [item(other, 2)], /Specify the waste type/],
    [
      "blank Others text",
      entry(),
      [item(other, 2, { custom_subcategory: "   " })],
      /Specify the waste type/,
    ],
    ["zero measurement days", entry({ measurement_days: 0 }), items, /Measurement days/],
    ["too many measurement days", entry({ measurement_days: 367 }), items, /Measurement days/],
    ["invalid household size", entry({ household_members: 0 }), items, /Household members/],
    ["too-long note", entry({ notes: "x".repeat(2001) }), items, /check constraint/],
    ["nonexistent photo", entry({ photo_path: a + "/missing.jpg" }), items, /Upload a photo/],
  ]) {
    await test("rejects " + name + " without partial records", async () => {
      await assert.rejects(() => asUser(a, () => save(details, values)), pattern);
      assert.equal(await scalar("SELECT count(*)::int FROM public.waste_entries"), 1);
    });
  }
  await test("configurable maximum is enforced by the database", async () => {
    await db.exec("UPDATE public.waste_recording_settings SET max_weight_kg=3");
    await assert.rejects(() => asUser(a, () => save(entry(), [item(pet, 3.001)])), /Weight/);
    await db.exec("UPDATE public.waste_recording_settings SET max_weight_kg=1000");
  });
  await test("inactive taxonomy cannot receive new records", async () => {
    await db.query("UPDATE public.waste_subcategories SET active=false WHERE id=$1", [pet.id]);
    await assert.rejects(
      () => asUser(a, () => save(entry(), [item(pet, 1)])),
      /active subcategory/,
    );
    await db.query("UPDATE public.waste_subcategories SET active=true WHERE id=$1", [pet.id]);
  });
  await test("invalid item edit rolls back previous items and household changes", async () => {
    await assert.rejects(
      () =>
        asUser(a, () =>
          save(
            entry({ household_address: "Should roll back" }),
            [item(pet, 4), item(other, 1)],
            id,
          ),
        ),
      /Specify the waste type/,
    );
    assert.equal(
      Number(await scalar("SELECT total_weight FROM public.waste_entries WHERE id=$1", [id])),
      5.1,
    );
    assert.equal(
      await scalar("SELECT address FROM public.households WHERE user_id=$1", [a]),
      "Private street address",
    );
  });
  await test("another resident cannot edit or delete an owned record", async () => {
    await denied(() => asUser(b, () => save(entry(), items, id)));
    await asUser(b, () => scalar("SELECT public.delete_household_waste_entry($1)", [id]));
    assert.equal(
      await scalar("SELECT count(*)::int FROM public.waste_entries WHERE id=$1", [id]),
      1,
    );
  });
  await test("officials and collectors cannot invoke resident mutation RPCs", async () => {
    for (const user of [official, collector]) {
      await denied(() => asUser(user, () => save(entry())));
      await denied(() =>
        asUser(user, () => scalar("SELECT public.delete_household_waste_entry($1)", [id])),
      );
    }
  });
  await test("anonymous callers cannot read or invoke waste RPCs", async () => {
    await denied(() =>
      asUser(null, () => scalar("SELECT count(*) FROM public.waste_entries"), "anon"),
    );
    await denied(() => asUser(null, () => save(entry()), "anon"));
    await denied(() =>
      asUser(null, () => scalar("SELECT public.get_household_waste_analytics()"), "anon"),
    );
  });
  let otherId;
  await test("Others accepts a description and history supports SQL pagination and search", async () => {
    otherId = await asUser(a, () =>
      save(entry(), [item(other, 2, { custom_subcategory: "Reusable plastic mesh" })]),
    );
    const page = await asUser(a, () => scalar("SELECT public.resident_waste_history(p_limit=>1)"));
    assert.equal(page.total, 2);
    assert.equal(page.entries.length, 1);
    const search = await asUser(a, () =>
      scalar("SELECT public.resident_waste_history(p_search=>'PET')"),
    );
    assert.equal(search.total, 1);
    assert.equal(search.entries[0].items.length, 3);
    const custom = await asUser(a, () =>
      scalar("SELECT public.resident_waste_history(p_search=>'plastic mesh')"),
    );
    assert.equal(custom.total, 1);
    const category = await asUser(a, () =>
      scalar("SELECT public.resident_waste_history(p_category_id=>$1)", [food.category_id]),
    );
    assert.equal(category.total, 1);
    assert.equal(category.entries[0].items.length, 3);
    const empty = await asUser(b, () => scalar("SELECT public.resident_waste_history()"));
    assert.deepEqual(empty, { total: 0, entries: [] });
  });
  await test("monthly statistics sum all records and report recyclable-only diversion", async () => {
    const stats = await asUser(a, () => scalar("SELECT public.resident_waste_stats($1)", [today]));
    assert.equal(stats.total_weight, 7.1);
    assert.equal(stats.measurement_days, 4);
    assert.equal(stats.average_per_day, 1.775);
    assert.equal(stats.entry_count, 2);
    assert.equal(stats.recyclable_weight, 3.5);
    assert.equal(stats.diversion_rate, 49.3);
    assert.equal(stats.categories.length, 5);
    const empty = await asUser(b, () => scalar("SELECT public.resident_waste_stats($1)", [today]));
    assert.equal(empty.total_weight, 0);
    assert.equal(empty.diversion_rate, 0);
  });
  await test("official analytics expose aggregates and support date/zone/category/subcategory/granularity filters", async () => {
    await denied(() => asUser(a, () => scalar("SELECT public.get_household_waste_analytics()")));
    for (const granularity of ["day", "week", "month", "year"]) {
      const result = await asUser(official, () =>
        scalar("SELECT public.get_household_waste_analytics(p_granularity=>$1)", [granularity]),
      );
      assert.equal(result.summary.total_weight, 7.1);
      assert.equal(result.summary.total_participating_households, 1);
      assert.equal(result.summary.recyclable_total, 3.5);
      assert.equal(result.summary.measurement_days, 4);
      assert.equal(result.summary.average_per_day, 1.775);
      const serialized = JSON.stringify(result);
      for (const privateValue of [
        a,
        "Private street address",
        "Private household note",
        "Reusable plastic mesh",
        "user_id",
        "household_id",
        "photo_path",
      ]) {
        assert.equal(
          serialized.includes(privateValue),
          false,
          privateValue + " must remain private",
        );
      }
    }
    const filtered = await asUser(official, () =>
      scalar(
        "SELECT public.get_household_waste_analytics(p_date_from=>$1,p_date_to=>$1,p_zone=>$2,p_purok=>$3,p_category_id=>$4,p_subcategory_id=>$5)",
        [today, "Zone 1", "Purok 1", pet.category_id, pet.id],
      ),
    );
    assert.equal(filtered.summary.total_weight, 1.5);
    const empty = await asUser(official, () =>
      scalar("SELECT public.get_household_waste_analytics(p_zone=>'Other zone')"),
    );
    assert.equal(empty.summary.total_weight, 0);
  });
  const photo = a + "/" + randomUUID() + ".jpg";
  await test("private photo policies prevent cross-resident access and remove only unreferenced photos", async () => {
    assert.equal(
      await scalar("SELECT public FROM storage.buckets WHERE id='household-waste-photos'"),
      false,
    );
    await asUser(a, () =>
      db.query("INSERT INTO storage.objects(bucket_id,name) VALUES ('household-waste-photos',$1)", [
        photo,
      ]),
    );
    await denied(
      () =>
        asUser(b, () =>
          db.query(
            "INSERT INTO storage.objects(bucket_id,name) VALUES ('household-waste-photos',$1)",
            [a + "/attack.jpg"],
          ),
        ),
      /row-level security/,
    );
    assert.equal(await asUser(b, () => scalar("SELECT count(*)::int FROM storage.objects")), 0);
    assert.equal(await asUser(official, () => scalar("SELECT count(*)::int FROM storage.objects")), 0);
    await assert.rejects(
      () => asUser(b, () => save(entry({ photo_path: photo }))),
      /own private waste photo/,
    );
    await asUser(a, () => save(entry({ photo_path: photo }), items, id));
    const removed = await asUser(a, () =>
      db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING id", [photo]),
    );
    assert.equal(removed.rows.length, 0);
    await asUser(a, () => save(entry({ photo_path: null }), items, id));
    const unreferenced = await asUser(a, () =>
      db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING id", [photo]),
    );
    assert.equal(unreferenced.rows.length, 1);
  });
  await test("valid edit atomically replaces items and recalculates totals/average", async () => {
    await asUser(a, () => save(entry({ measurement_days: 4 }), [item(food, 8)], id));
    const result = await asUser(a, () =>
      scalar("SELECT public.resident_waste_history(p_category_id=>$1)", [food.category_id]),
    );
    assert.equal(result.entries[0].items.length, 1);
    assert.equal(result.entries[0].total_weight, 8);
    assert.equal(result.entries[0].average_per_day, 2);
  });
  await test("verified records reject resident edits and deletion", async () => {
    await db.query("UPDATE public.waste_entries SET status='verified' WHERE id=$1", [id]);
    await denied(() => asUser(a, () => save(entry(), items, id)));
    await denied(() =>
      asUser(a, () => scalar("SELECT public.delete_household_waste_entry($1)", [id])),
    );
    await db.query("UPDATE public.waste_entries SET status='recorded' WHERE id=$1", [id]);
  });
  await test("deferred constraint prevents an empty committed waste record", async () => {
    await assert.rejects(
      () =>
        asUser(
          null,
          () => db.query("DELETE FROM public.waste_entry_items WHERE waste_entry_id=$1", [id]),
          "postgres",
        ),
      /at least one waste item/,
    );
    assert.equal(
      await scalar("SELECT count(*)::int FROM public.waste_entry_items WHERE waste_entry_id=$1", [
        id,
      ]),
      1,
    );
  });
  await test("delete cascades items and is safe to retry", async () => {
    await asUser(a, () => scalar("SELECT public.delete_household_waste_entry($1)", [id]));
    await asUser(a, () => scalar("SELECT public.delete_household_waste_entry($1)", [id]));
    assert.equal(
      await scalar("SELECT count(*)::int FROM public.waste_entry_items WHERE waste_entry_id=$1", [
        id,
      ]),
      0,
    );
    await asUser(a, () => scalar("SELECT public.delete_household_waste_entry($1)", [otherId]));
  });
  console.log("\n" + passed + " database behavior tests passed.");
} catch (error) {
  console.error("Database test failed:", error.message, error.code ?? "");
  process.exitCode = 1;
} finally {
  await db.close();
}
