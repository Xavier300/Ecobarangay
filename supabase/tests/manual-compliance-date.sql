-- Authenticated policy/trigger verification. All fixtures roll back.
BEGIN;
CREATE TEMP TABLE manual_form_fixture (resident_id uuid, route_id uuid, today date, tomorrow date) ON COMMIT DROP;
GRANT SELECT ON manual_form_fixture TO authenticated;
INSERT INTO manual_form_fixture(resident_id,today,tomorrow)
SELECT p.id, (now() AT TIME ZONE 'Asia/Manila')::date, (now() AT TIME ZONE 'Asia/Manila')::date + 1
FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id AND r.role='resident'
WHERE p.status <> 'Disabled' AND NOT EXISTS (
  SELECT 1 FROM public.compliance_forms f WHERE f.resident_id=p.id AND f.collection_date IN
    ((now() AT TIME ZONE 'Asia/Manila')::date,(now() AT TIME ZONE 'Asia/Manila')::date+1)
) LIMIT 1;
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM manual_form_fixture) THEN RAISE EXCEPTION 'Active resident without today/tomorrow declarations required'; END IF;
END $$;
WITH route AS (
  INSERT INTO public.schedules(zone,waste_type,day_of_week,time_start,time_end,status,notes)
  SELECT p.zone,'Bio',to_char(f.tomorrow,'Dy'),'08:00','10:00','Scheduled',
    jsonb_build_object('collection_date',f.tomorrow)::text
  FROM manual_form_fixture f JOIN public.profiles p ON p.id=f.resident_id RETURNING id
)
UPDATE manual_form_fixture SET route_id=(SELECT id FROM route);
DO $$ DECLARE uid uuid; BEGIN
  SELECT resident_id INTO uid FROM manual_form_fixture;
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
END $$;
SET LOCAL ROLE authenticated;
DO $$ DECLARE blocked boolean:=false; BEGIN
  INSERT INTO public.compliance_forms(resident_id,household_address,collection_date,waste_types,ready_for_pickup,status)
  SELECT resident_id,'Manual date fixture',today,ARRAY['Bio'],true,'Under Review' FROM manual_form_fixture;
  INSERT INTO public.compliance_forms(resident_id,household_address,collection_date,waste_types,ready_for_pickup,status)
  SELECT resident_id,'Manual future fixture',tomorrow,ARRAY['Recyc'],true,'Under Review' FROM manual_form_fixture;
  BEGIN
    INSERT INTO public.compliance_forms(resident_id,household_address,collection_date,waste_types,ready_for_pickup,status)
    SELECT resident_id,'Manual past fixture',today-1,ARRAY['Bio'],true,'Under Review' FROM manual_form_fixture;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'The collection date has already passed.' THEN RAISE; END IF;
    blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Manual past date was allowed'; END IF;
  blocked:=false;
  BEGIN
    INSERT INTO public.compliance_forms(resident_id,household_address,schedule_id,collection_date,waste_types,ready_for_pickup,status)
    SELECT resident_id,'Wrong schedule date fixture',route_id,tomorrow+1,ARRAY['Bio'],true,'Under Review' FROM manual_form_fixture;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Choose the date assigned to this collection.' THEN RAISE; END IF;
    blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Linked schedule date validation was bypassed'; END IF;
  blocked:=false;
  BEGIN
    INSERT INTO public.compliance_forms(resident_id,household_address,collection_date,waste_types,ready_for_pickup,status)
    SELECT resident_id,'Duplicate fixture',today,ARRAY['Bio'],true,'Under Review' FROM manual_form_fixture;
  EXCEPTION WHEN unique_violation THEN blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Duplicate declaration was allowed'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE uid uuid; BEGIN
  SELECT p.id INTO uid FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id AND r.role='collector'
  WHERE p.status <> 'Disabled' LIMIT 1;
  IF uid IS NULL THEN RAISE EXCEPTION 'Active collector required'; END IF;
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
END $$;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.compliance_forms WHERE resident_id=(SELECT resident_id FROM manual_form_fixture)
    AND household_address IN ('Manual date fixture','Manual future fixture'))
  THEN RAISE EXCEPTION 'Unassigned collector could read manual forms'; END IF;
END $$;
RESET ROLE;
DO $$ DECLARE uid uuid; BEGIN
  SELECT p.id INTO uid FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id AND r.role IN ('official','admin')
  WHERE p.status <> 'Disabled' ORDER BY (r.role='official') DESC LIMIT 1;
  IF uid IS NULL THEN RAISE EXCEPTION 'Active authorized reviewer required'; END IF;
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
END $$;
SET LOCAL ROLE authenticated;
DO $$ DECLARE n integer; BEGIN
  UPDATE public.compliance_forms SET status='Verified' WHERE resident_id=(SELECT resident_id FROM manual_form_fixture)
    AND household_address='Manual date fixture' AND collection_date=(SELECT today FROM manual_form_fixture);
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Official could not approve a manual-date declaration'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Manual today/future accepted; past/duplicate/wrong schedule date blocked; unassigned collector excluded; authorized review passed; fixtures rolled back' AS result;
