-- Disabled accounts keep their saved role for restoration, but receive no app access.
CREATE OR REPLACE FUNCTION public.account_is_active()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid()) AND status <> 'Disabled'
  );
$$;
REVOKE ALL ON FUNCTION public.account_is_active() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_is_active() TO authenticated;
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles r
    JOIN public.profiles p ON p.id = r.user_id
    WHERE r.user_id = _user_id AND r.role = _role AND p.status <> 'Disabled'
  );
$$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
-- Client updates to a profile must never be able to restore a disabled account.
CREATE OR REPLACE FUNCTION public.protect_account_status()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status
     AND current_user NOT IN ('service_role', 'postgres') THEN
    RAISE EXCEPTION 'Account status can only be changed by the admin account service'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER protect_account_status_before_update
BEFORE UPDATE ON public.profiles FOR EACH ROW
EXECUTE FUNCTION public.protect_account_status();
REVOKE ALL ON FUNCTION public.protect_account_status() FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS profiles_self_update ON public.profiles;
CREATE POLICY profiles_self_update ON public.profiles FOR UPDATE TO authenticated
USING (id = (SELECT auth.uid()) AND public.account_is_active())
WITH CHECK (id = (SELECT auth.uid()) AND public.account_is_active());
DROP POLICY IF EXISTS user_roles_self_read ON public.user_roles;
CREATE POLICY user_roles_self_read ON public.user_roles FOR SELECT TO authenticated
USING (public.account_is_active() AND
  (user_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin')));
DROP POLICY IF EXISTS announcements_read ON public.announcements;
CREATE POLICY announcements_read ON public.announcements FOR SELECT TO authenticated
USING (public.account_is_active() AND
  (status = 'Published' OR public.has_role((SELECT auth.uid()), 'admin') OR public.has_role((SELECT auth.uid()), 'staff')));
DROP POLICY IF EXISTS reports_owner_read ON public.reports;
CREATE POLICY reports_owner_read ON public.reports FOR SELECT TO authenticated
USING (public.account_is_active() AND
  (reporter_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin') OR public.has_role((SELECT auth.uid()), 'staff')));
DROP POLICY IF EXISTS reports_insert ON public.reports;
CREATE POLICY reports_insert ON public.reports FOR INSERT TO authenticated
WITH CHECK (public.account_is_active() AND reporter_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS reports_owner_update ON public.reports;
CREATE POLICY reports_owner_update ON public.reports FOR UPDATE TO authenticated
USING (public.account_is_active() AND reporter_id = (SELECT auth.uid()))
WITH CHECK (public.account_is_active() AND reporter_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS compliance_owner_read ON public.compliance_forms;
CREATE POLICY compliance_owner_read ON public.compliance_forms FOR SELECT TO authenticated
USING (public.account_is_active() AND
  (resident_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin') OR public.has_role((SELECT auth.uid()), 'staff')));
DROP POLICY IF EXISTS compliance_insert ON public.compliance_forms;
CREATE POLICY compliance_insert ON public.compliance_forms FOR INSERT TO authenticated
WITH CHECK (public.account_is_active() AND resident_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS schedules_collector_update ON public.schedules;
CREATE POLICY schedules_collector_update ON public.schedules FOR UPDATE TO authenticated
USING (public.account_is_active() AND collector_id = (SELECT auth.uid()))
WITH CHECK (public.account_is_active() AND collector_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS logs_insert ON public.system_logs;
CREATE POLICY logs_insert ON public.system_logs FOR INSERT TO authenticated
WITH CHECK (public.account_is_active() AND actor_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS waste_categories_read ON public.waste_categories;
CREATE POLICY waste_categories_read ON public.waste_categories FOR SELECT TO authenticated USING (public.account_is_active());
DROP POLICY IF EXISTS waste_subcategories_read ON public.waste_subcategories;
CREATE POLICY waste_subcategories_read ON public.waste_subcategories FOR SELECT TO authenticated USING (public.account_is_active());
DROP POLICY IF EXISTS waste_settings_read ON public.waste_recording_settings;
CREATE POLICY waste_settings_read ON public.waste_recording_settings FOR SELECT TO authenticated USING (public.account_is_active());
DROP POLICY IF EXISTS residents_upload_own_photos ON storage.objects;
CREATE POLICY residents_upload_own_photos ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'report-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND public.account_is_active());
DROP POLICY IF EXISTS residents_read_own_photos ON storage.objects;
CREATE POLICY residents_read_own_photos ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'report-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND public.account_is_active());
-- Keep the role-management RPC from changing disabled or admin accounts.
CREATE OR REPLACE FUNCTION public.admin_set_user_role(target_user uuid, new_role public.app_role)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  IF EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = target_user AND role = 'admin') THEN
    RAISE EXCEPTION 'Admin roles must be managed separately' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = target_user AND status = 'Disabled') THEN
    RAISE EXCEPTION 'Enable this account before changing its role' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.user_roles WHERE user_id = target_user;
  INSERT INTO public.user_roles (user_id, role) VALUES (target_user, new_role);
END;
$$;
