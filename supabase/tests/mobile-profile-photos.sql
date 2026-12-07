-- Policy verification only: storage metadata/profile fixtures all roll back.
BEGIN;
CREATE TEMP TABLE profile_photo_fixture (owner_id uuid, other_id uuid, own_path text, other_path text) ON COMMIT DROP;
GRANT SELECT ON profile_photo_fixture TO authenticated, anon;
INSERT INTO profile_photo_fixture
SELECT p.id, gen_random_uuid(), p.id::text || '/policy-test.jpg', gen_random_uuid()::text || '/policy-test.jpg'
FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id AND r.role='resident'
WHERE p.status <> 'Disabled' LIMIT 1;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM profile_photo_fixture) THEN RAISE EXCEPTION 'Active resident required'; END IF;
END $$;
INSERT INTO storage.objects (bucket_id,name)
SELECT 'profile-photos',own_path FROM profile_photo_fixture
UNION ALL SELECT 'profile-photos',other_path FROM profile_photo_fixture;
DO $$ DECLARE uid uuid; BEGIN
  SELECT owner_id INTO uid FROM profile_photo_fixture;
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
END $$;
SET LOCAL ROLE authenticated;
DO $$ DECLARE n integer; blocked boolean:=false; BEGIN
  SELECT count(*) INTO n FROM storage.objects WHERE bucket_id='profile-photos'
    AND name IN (SELECT own_path FROM profile_photo_fixture UNION ALL SELECT other_path FROM profile_photo_fixture);
  IF n <> 1 THEN RAISE EXCEPTION 'Photo read scope failed'; END IF;
  INSERT INTO storage.objects(bucket_id,name) VALUES ('profile-photos',auth.uid()::text || '/upload-test.png');
  BEGIN
    INSERT INTO storage.objects(bucket_id,name) VALUES ('profile-photos','another-user/blocked-test.png');
  EXCEPTION WHEN insufficient_privilege THEN blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Cross-account upload was allowed'; END IF;
  UPDATE public.profiles SET avatar_url=(SELECT own_path FROM profile_photo_fixture) WHERE id=auth.uid();
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Own profile photo update failed'; END IF;
END $$;
RESET ROLE;
-- Storage API sets this flag for supported delete operations.
SET LOCAL storage.allow_delete_query = 'true';
SET LOCAL ROLE authenticated;
DO $$ DECLARE n integer; BEGIN
  DELETE FROM storage.objects WHERE bucket_id='profile-photos' AND name=(SELECT other_path FROM profile_photo_fixture);
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'Cross-account delete was allowed'; END IF;
  DELETE FROM storage.objects WHERE bucket_id='profile-photos' AND name=(SELECT own_path FROM profile_photo_fixture);
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Own photo delete failed'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='profile-photos'
    AND name IN (SELECT own_path FROM profile_photo_fixture UNION ALL SELECT other_path FROM profile_photo_fixture))
  THEN RAISE EXCEPTION 'Anonymous photo read was allowed'; END IF;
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
DO $$ DECLARE n integer; BEGIN
  INSERT INTO storage.objects(bucket_id,name) VALUES ('profile-photos',auth.uid()::text || '/collector-test.png');
  UPDATE public.profiles SET avatar_url=auth.uid()::text || '/collector-test.png' WHERE id=auth.uid();
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'Collector profile photo update failed'; END IF;
END $$;
RESET ROLE;
UPDATE public.profiles SET status='Disabled' WHERE id=(SELECT owner_id FROM profile_photo_fixture);
DO $$ DECLARE uid uuid; BEGIN
  SELECT owner_id INTO uid FROM profile_photo_fixture;
  PERFORM set_config('request.jwt.claim.sub',uid::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role','authenticated')::text,true);
END $$;
SET LOCAL ROLE authenticated;
DO $$ DECLARE blocked boolean:=false; BEGIN
  IF EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='profile-photos' AND name=auth.uid()::text || '/upload-test.png')
  THEN RAISE EXCEPTION 'Disabled account could read photo'; END IF;
  BEGIN
    INSERT INTO storage.objects(bucket_id,name) VALUES ('profile-photos',auth.uid()::text || '/disabled-test.png');
  EXCEPTION WHEN insufficient_privilege THEN blocked:=true;
  END;
  IF NOT blocked THEN RAISE EXCEPTION 'Disabled account could upload photo'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'Profile photo ownership/profile update checks passed; fixtures rolled back' AS result;
