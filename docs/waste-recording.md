# Household waste recording

The feature extends the existing resident dashboard and keeps TanStack Start, React, TypeScript, Tailwind, Radix/shadcn, React Hook Form, Zod, React Query, Recharts, and the existing Supabase client.

## Entry points

- Existing resident dashboard: `/resident.html`.
- Record or review waste: `/residential/waste/record`.
- Edit a permitted record: `/residential/waste/record?entry=<record UUID>`.
- Search/filter history: `/residential/waste/history`.
- Embedded monthly statistics: `/residential/waste/overview`.

The dashboard embeds the same React statistics component used by history. It uses the existing Supabase session, rather than a separate account or duplicated database client. React verifies the current user and resident role; the database independently verifies access. The legacy and React clients must point to the same Supabase project.

## Apply the database migration

Migration: `supabase/migrations/20260910090000_household_waste_recording.sql`.

The migration has been tested locally. It has **not been applied to the hosted Supabase project**. The connected Supabase account did not expose the configured project. The interface shows an unavailable message if the migration has not been installed.

Using an authorized Supabase CLI login, link the intended project and inspect the pending migrations before pushing:

```sh
supabase link --project-ref woqlyjvotgzifrdpidfh
supabase db push --dry-run
supabase db push
```

The existing migrations must already be applied or be included in that push. Alternatively, execute the new migration in the intended project's Supabase SQL editor. It creates new tables, functions, policies, and a private photo bucket; do not run it twice as standalone SQL. Review and back up the database according to the project's deployment process.

The migration also fixes an existing signup vulnerability: user-supplied signup metadata can no longer grant official or admin roles. New signups receive `resident`; existing users and their roles are preserved. Privileged roles require provisioning by a trusted administrator using the database/service backend. A public registration form is not an authorization source. Existing privileged accounts should be reviewed by their administrator because this migration does not revoke previously assigned roles.

## Data and business rules

- Five categories and all 43 requested subcategories are seeded, including three required-description `Others` choices.
- Categories, subcategories, households, entry headers, and entry items have separate normalized tables. JSON is used only for RPC transport and aggregate responses.
- One household belongs to one resident account. This version does not merge different residents into a shared household.
- Category/subcategory compatibility, active catalog items, positive weight, custom descriptions, measurement date, and item limits are enforced in both Zod and PostgreSQL.
- Weights support three decimal places (grams). Default maximum is 1,000 kg per item, configurable by trusted database administration:

```sql
update public.waste_recording_settings set max_weight_kg = 500 where id;
```

- Each entry accepts 1–50 items and 1–366 measurement days. Its date is the last measurement day. The server rejects dates after the current date in `Asia/Manila`.
- Entry totals are maintained by database triggers; the daily average is a generated column. Invalid multi-item saves roll back the entire transaction, including household changes.
- Monthly totals use the measurement date. Monthly average is total weight divided by the sum of recorded measurement days. Overlapping measurement periods are treated as separate reported samples; no claim is made that all calendar days were measured.
- Diversion rate is the weight classified as Recyclables divided by total recorded weight. Potentially recyclable residuals remain separate and are not counted as confirmed recycling.
- Household address, zone, and household size are remembered for later forms. Zone is also recorded on each entry to preserve historical analytics.
- New records use a stable client request UUID. Retrying a submission after an uncertain connection result cannot create duplicate entries.

## Access and photos

Authenticated residents can read their own household, entries, and items. Mutations use `save_household_waste_entry` and `delete_household_waste_entry`; direct client writes are revoked to prevent forged totals, statuses, or incomplete records. Residents may edit/delete records with `recorded` status. `verified` records are locked. Status changes require trusted backend administration.

Photos are optional JPG, PNG, or WebP files up to 5 MB. The `household-waste-photos` bucket is private. Every object is stored beneath its owner's UUID, read through a short-lived signed URL, and protected by storage RLS. Referenced photos cannot be deleted before their record is changed. Failed cleanup is retried on a later mutation; connectivity failures can leave unreferenced uploads that a scheduled storage cleanup may eventually need to remove.

Admins/officials receive aggregate statistics through `get_household_waste_analytics`, without resident names, user IDs, household IDs, addresses, notes, photos, or custom waste descriptions. It supports date, zone, category, subcategory, and day/week/month/year grouping. The legacy purok argument remains accepted only for compatibility and should be left null:

```sql
select public.get_household_waste_analytics(
  p_date_from => '2026-09-01',
  p_date_to => '2026-09-30',
  p_zone => 'Zone 1',
  p_granularity => 'week'
);
```

Call this RPC with an authenticated `official`/`admin` JWT. The response includes category totals, participating households, heaviest category, daily measured average, calendar average, recyclable share, and period/location/category/subcategory buckets. It reports resident-recorded waste generation; a physical collection is not confirmed by this feature.

## Verification

Use Node.js 24 or newer for native TypeScript test execution:

```sh
npm run test:waste
npx tsc --noEmit
npm run build
```

Database tests execute the actual project SQL in PostgreSQL through PGlite. Install the isolated development runner once; this is not an application dependency:

```sh
npm install --prefix .tmp-waste-db-test --no-save --package-lock=false @electric-sql/pglite@0.5.8
npm run test:waste:db
```

The database suite verifies taxonomy completeness, server validation, totals, mutation atomicity, idempotency, resident isolation, privileged-role denial, aggregate privacy, storage policies, and edit/delete locks. Only Supabase-owned authentication/storage infrastructure is stubbed. Hosted Auth, Storage upload services, and a real signed-in browser still require a deployed project for final integration verification.

Additional API recovery tests use Bun's module mocks:

```sh
npm run test:waste:api
```

Browser tests use a fresh headless Chrome context and mocked Supabase HTTP responses. They exercise the real rendered forms, validation messages, multiple items, edits, removal confirmations, profile defaults, automatic totals, success/history, filters, and role gates at mobile and desktop sizes. They never use a real resident account or the user's browser profile:

```sh
npm install --prefix .tmp-waste-browser-tests --no-save --package-lock=false playwright-core@1.58.2
npm run dev -- --host 127.0.0.1 --port 5175
npm run test:waste:browser
```

Set `WASTE_TEST_URL` if the development server uses another port. Set `CHROME_PATH` if Chrome is not installed at the default Windows location. Screenshots are written beneath `.tmp-waste-browser-tests/artifacts/`.

After deployment, verify with two resident accounts and one official account: record multiple categories, attach a photo, review history and monthly totals, edit/delete a record, verify cross-resident denial, and confirm the official can access aggregate analytics without raw household records.
