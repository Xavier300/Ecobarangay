-- Position describes an approved staff job. It never grants permissions.
CREATE FUNCTION public.guard_profile_position()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role') THEN RETURN NEW; END IF;
  IF (TG_OP = 'INSERT' AND NEW.position IS NOT NULL) OR
     (TG_OP = 'UPDATE' AND NEW.position IS DISTINCT FROM OLD.position) THEN
    RAISE EXCEPTION 'Staff position can only be changed by an admin operation'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_profile_position() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_profile_position
  BEFORE INSERT OR UPDATE OF position ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_position();

-- Replace the sign-up trigger so user-controlled metadata never sets position.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, zone, purok)
  VALUES (NEW.id, NEW.email, COALESCE(meta->>'full_name', NEW.email),
          meta->>'phone', meta->>'zone', NULLIF(btrim(meta->>'purok'),''));
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'resident');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.admin_set_staff_position(p_user_id uuid, p_position text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_old text;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.has_role((SELECT auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR NOT public.has_role(p_user_id, 'staff') THEN
    RAISE EXCEPTION 'Target must be an active staff account' USING ERRCODE = '22023';
  END IF;
  IF p_position IS NOT NULL AND p_position NOT IN (
    'secretary', 'barangay_staff', 'waste_coordinator', 'cctv_operator', 'other'
  ) THEN
    RAISE EXCEPTION 'Invalid staff position' USING ERRCODE = '22023';
  END IF;
  SELECT position INTO v_old FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF v_old IS NOT DISTINCT FROM p_position THEN RETURN; END IF;
  UPDATE public.profiles SET position = p_position WHERE id = p_user_id;
  INSERT INTO public.system_logs (actor_id, level, category, action, details)
  VALUES ((SELECT auth.uid()), 'INFO', 'User', 'Staff position changed',
    jsonb_build_object('user_id', p_user_id, 'before', v_old,
                       'after', p_position, 'source', 'database'));
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_staff_position(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_staff_position(uuid,text) TO authenticated;

;
