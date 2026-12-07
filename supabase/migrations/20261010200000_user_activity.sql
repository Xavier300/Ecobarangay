-- Foreground usage, not online presence or a last-login proxy. No historical backfill.
CREATE TABLE public.user_activity (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  last_active_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.user_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_activity TO authenticated;
GRANT ALL ON public.user_activity TO service_role;
CREATE POLICY user_activity_admin_read ON public.user_activity FOR SELECT TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.status = 'Active')
  AND public.has_role((SELECT auth.uid()), 'admin')
  AND (SELECT count(*) FROM public.user_roles r WHERE r.user_id = (SELECT auth.uid())) = 1
);

-- No user ID, client timestamp or client-controlled metadata is accepted.
CREATE FUNCTION public.record_user_activity()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_actor uuid := (SELECT auth.uid());
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = v_actor AND p.status = 'Active'
  ) OR (SELECT count(*) FROM public.user_roles r WHERE r.user_id = v_actor) <> 1 THEN
    RAISE EXCEPTION 'An active authenticated account with one role is required' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.user_activity AS activity(user_id, last_active_at)
  VALUES (v_actor, now())
  ON CONFLICT (user_id) DO UPDATE SET last_active_at = EXCLUDED.last_active_at
  WHERE activity.last_active_at <= EXCLUDED.last_active_at - interval '60 seconds';
END;
$$;
REVOKE ALL ON FUNCTION public.record_user_activity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_user_activity() TO authenticated;