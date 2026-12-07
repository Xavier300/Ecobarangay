-- Only an authenticated admin may assign an existing account a non-admin role.
-- New auth users continue to receive resident in the signup trigger.
CREATE OR REPLACE FUNCTION public.admin_set_user_role(target_user uuid, new_role public.app_role)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.has_role((SELECT auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  IF new_role NOT IN ('resident', 'collector', 'staff') THEN
    RAISE EXCEPTION 'This role cannot be assigned here' USING ERRCODE = '22023';
  END IF;
  IF target_user = (SELECT auth.uid()) THEN
    RAISE EXCEPTION 'An admin cannot change their own role' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = target_user) THEN
    RAISE EXCEPTION 'Account not found' USING ERRCODE = '22023';
  END IF;
  IF public.has_role(target_user, 'admin') THEN
    RAISE EXCEPTION 'Admin roles must be managed separately' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.user_roles WHERE user_id = target_user;
  INSERT INTO public.user_roles (user_id, role) VALUES (target_user, new_role);
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_user_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, public.app_role) TO authenticated;
-- Collectors only read schedules assigned to them. Residents still see the
-- published collection schedule; officials manage all schedules.
DROP POLICY IF EXISTS schedules_read ON public.schedules;
CREATE POLICY schedules_read ON public.schedules FOR SELECT TO authenticated
USING (
  public.has_role((SELECT auth.uid()), 'resident')
  OR public.has_role((SELECT auth.uid()), 'admin')
  OR public.has_role((SELECT auth.uid()), 'staff')
  OR (public.has_role((SELECT auth.uid()), 'collector') AND collector_id = (SELECT auth.uid()))
);
