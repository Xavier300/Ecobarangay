-- Invitation onboarding is completed by the invited account, never by metadata.
ALTER TABLE public.profiles ADD COLUMN invitation_setup_completed_at timestamptz;

CREATE FUNCTION public.guard_invitation_setup_completion()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'service_role')
     AND NEW.invitation_setup_completed_at IS DISTINCT FROM OLD.invitation_setup_completed_at THEN
    RAISE EXCEPTION 'Invitation setup can only be completed through the approved operation'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_invitation_setup_completion() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_invitation_setup_completion
  BEFORE UPDATE OF invitation_setup_completed_at ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_invitation_setup_completion();

CREATE FUNCTION public.complete_invited_account(p_name text, p_phone text, p_accept_terms boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
BEGIN
  IF v_user_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM auth.users WHERE id = v_user_id AND invited_at IS NOT NULL)
     OR NOT EXISTS (
       SELECT 1 FROM public.user_roles r
       JOIN public.profiles p ON p.id = r.user_id
       WHERE r.user_id = v_user_id AND r.role IN ('official', 'collector')
         AND p.status IS DISTINCT FROM 'Disabled'
     ) THEN
    RAISE EXCEPTION 'An active invited official or collector account is required'
      USING ERRCODE = '42501';
  END IF;
  IF p_accept_terms IS DISTINCT FROM true
     OR char_length(btrim(coalesce(p_name, ''))) NOT BETWEEN 2 AND 120
     OR coalesce(p_phone, '') !~ '^[0-9]{7,12}$' THEN
    RAISE EXCEPTION 'Enter a valid name and phone number and accept the terms'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.profiles
  SET full_name = btrim(p_name), phone = p_phone,
      invitation_setup_completed_at = coalesce(invitation_setup_completed_at, now())
  WHERE id = v_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'P0002';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.complete_invited_account(text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_invited_account(text,text,boolean) TO authenticated;
