-- No persistent rows or permission changes: verify registration's anonymous lookup.
BEGIN;
INSERT INTO public.service_areas(zone,purok,active) VALUES ('Zone registration inactive fixture','',false);
SET LOCAL ROLE anon;
DO $$ DECLARE zones text[]; BEGIN
  SELECT array_agg(zone ORDER BY zone) INTO zones FROM public.service_areas WHERE active=true;
  IF zones IS DISTINCT FROM ARRAY['Zone 1','Zone 2','Zone 3','Zone 4','Zone 5','Zone 6']
    THEN RAISE EXCEPTION 'Public signup did not receive the six active zones'; END IF;
  IF EXISTS(SELECT 1 FROM public.service_areas WHERE active=false)
    THEN RAISE EXCEPTION 'Public signup could read inactive zones'; END IF;
  IF has_function_privilege('anon','public.has_role(uuid,public.app_role)','EXECUTE')
    THEN RAISE EXCEPTION 'Private role helper was exposed to anonymous users'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Anonymous active zones readable; inactive zones hidden; role helper remains restricted; fixtures rolled back' AS result;
