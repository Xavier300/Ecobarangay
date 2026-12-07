-- Run through an authorized SQL connection. All fixture writes roll back.
BEGIN;
CREATE TEMP TABLE schedule_catalog_fixture_ids (id uuid, zone text, status text) ON COMMIT DROP;
GRANT SELECT ON schedule_catalog_fixture_ids TO authenticated, anon;
WITH fixture AS (
  INSERT INTO public.schedules (zone, waste_type, day_of_week, time_start, time_end, status, notes)
  SELECT 'Zone ' || number, 'Bio', 'Mon', '08:00', '10:00', 'Scheduled', '{}'
  FROM generate_series(1, 6) AS number
  UNION ALL SELECT 'Zone 2', 'Bio', 'Mon', '08:00'::time, '10:00'::time, 'Draft', '{}'
  UNION ALL SELECT 'Zone 2', 'Bio', 'Mon', '08:00'::time, '10:00'::time, 'Cancelled', '{}'
  UNION ALL SELECT 'Zone 7', 'Bio', 'Mon', '08:00'::time, '10:00'::time, 'Scheduled', '{}'
  RETURNING id, zone, status
)
INSERT INTO schedule_catalog_fixture_ids SELECT * FROM fixture;

DO $$
DECLARE resident uuid;
BEGIN
  SELECT p.id INTO resident FROM public.profiles p
  JOIN public.user_roles r ON r.user_id = p.id AND r.role = 'resident'
  WHERE p.status <> 'Disabled' AND public.normalized_zone(p.zone) = 'zone 1'
  LIMIT 1;
  IF resident IS NULL THEN RAISE EXCEPTION 'A Zone 1 resident is required for this test.'; END IF;
  PERFORM set_config('request.jwt.claim.sub', resident::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub',resident,'role','authenticated')::text, true);
END;
$$;
SET LOCAL ROLE authenticated;
DO $$
DECLARE visible integer; blocked boolean := false;
BEGIN
  SELECT count(*) INTO visible FROM public.schedules s
  JOIN schedule_catalog_fixture_ids f ON f.id = s.id
  WHERE f.status = 'Scheduled' AND f.zone <> 'Zone 7';
  IF visible <> 6 THEN RAISE EXCEPTION 'Resident could not read all six released zone schedules: %', visible; END IF;
  IF EXISTS (
    SELECT 1 FROM public.schedules s JOIN schedule_catalog_fixture_ids f ON f.id = s.id
    WHERE f.status IN ('Draft','Cancelled') OR f.zone = 'Zone 7'
  ) THEN RAISE EXCEPTION 'Resident read an unreleased/outside-zone fixture.'; END IF;

  INSERT INTO public.compliance_forms (resident_id, household_address, schedule_id, collection_date, waste_types, ready_for_pickup, status)
  VALUES ((SELECT auth.uid()), 'Catalog verification fixture',
    (SELECT id FROM schedule_catalog_fixture_ids WHERE zone = 'Zone 1' AND status = 'Scheduled'),
    '2030-01-07', ARRAY['Bio'], true, 'Under Review');
  BEGIN
    INSERT INTO public.compliance_forms (resident_id, household_address, schedule_id, collection_date, waste_types, ready_for_pickup, status)
    VALUES ((SELECT auth.uid()), 'Catalog verification fixture',
      (SELECT id FROM schedule_catalog_fixture_ids WHERE zone = 'Zone 2' AND status = 'Scheduled'),
      '2030-01-07', ARRAY['Bio'], true, 'Under Review');
  EXCEPTION WHEN insufficient_privilege THEN blocked := true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Cross-zone household submission was not blocked.'; END IF;
END;
$$;
RESET ROLE;
DO $$
DECLARE collector uuid;
BEGIN
  SELECT p.id INTO collector FROM public.profiles p
  JOIN public.user_roles r ON r.user_id = p.id AND r.role = 'collector'
  WHERE p.status <> 'Disabled' LIMIT 1;
  IF collector IS NULL THEN RAISE EXCEPTION 'An active collector is required for this test.'; END IF;
  UPDATE public.schedules SET collector_id = collector
  WHERE id = (SELECT id FROM schedule_catalog_fixture_ids WHERE zone = 'Zone 1' AND status = 'Scheduled');
  PERFORM set_config('request.jwt.claim.sub', collector::text, true);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub',collector,'role','authenticated')::text, true);
END;
$$;
SET LOCAL ROLE authenticated;
DO $$
DECLARE visible integer;
BEGIN
  SELECT count(*) INTO visible FROM public.schedules s JOIN schedule_catalog_fixture_ids f ON f.id = s.id;
  IF visible <> 1 THEN RAISE EXCEPTION 'Collector read scope changed: % fixtures visible.', visible; END IF;
END;
$$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$
DECLARE visible integer := 0;
BEGIN
  BEGIN
    SELECT count(*) INTO visible FROM public.schedules s JOIN schedule_catalog_fixture_ids f ON f.id = s.id;
  EXCEPTION WHEN insufficient_privilege THEN visible := 0;
  END;
  IF visible <> 0 THEN RAISE EXCEPTION 'Unauthenticated schedule reads were allowed.'; END IF;
END;
$$;
RESET ROLE;
ROLLBACK;
SELECT 'Resident six-zone read, own-zone form submission, collector assignment and anonymous access checks passed; fixtures rolled back.' AS result;
