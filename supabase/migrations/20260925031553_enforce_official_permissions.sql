-- The previous policies granted every official full access by role. Preserve
-- existing official access, then allow Admin to remove individual grants.
INSERT INTO public.official_permissions (user_id, permission)
SELECT r.user_id, p.permission
FROM public.user_roles r
CROSS JOIN (VALUES
  ('reports.view'), ('reports.manage'), ('schedules.view'), ('schedules.manage'),
  ('announcements.view'), ('announcements.manage'), ('cctv.view'),
  ('analytics.view'), ('residents.view'), ('compliance.view'), ('compliance.manage')
) AS p(permission)
WHERE r.role = 'official'
ON CONFLICT (user_id, permission) DO NOTHING;

-- Previous profiles_admin_select allowed every official to read every profile.
ALTER POLICY profiles_admin_select ON public.profiles
  USING (public.has_role((SELECT auth.uid()), 'admin') OR public.has_official_permission('residents.view'));

-- Previous reports_owner_read and reports_admin_manage allowed all officials
-- to read and mutate every report, including when no grant was assigned.
ALTER POLICY reports_owner_read ON public.reports
  USING (public.account_is_active() AND (
    reporter_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin')
    OR public.has_official_permission('reports.view') OR public.has_official_permission('reports.manage')));
DROP POLICY reports_admin_manage ON public.reports;
CREATE POLICY reports_admin_manage ON public.reports FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY reports_official_update ON public.reports FOR UPDATE TO authenticated
  USING (public.has_official_permission('reports.manage'))
  WITH CHECK (public.has_official_permission('reports.manage'));
CREATE POLICY reports_official_delete ON public.reports FOR DELETE TO authenticated
  USING (public.has_official_permission('reports.manage'));

-- Previous schedules_read and schedules_manage allowed all officials to read
-- and change every schedule. Resident zone and collector assignment access stays.
ALTER POLICY schedules_read ON public.schedules
  USING (public.account_is_active() AND (
    public.has_role((SELECT auth.uid()), 'admin')
    OR public.has_official_permission('schedules.view') OR public.has_official_permission('schedules.manage')
    OR (public.has_role((SELECT auth.uid()), 'collector') AND collector_id = (SELECT auth.uid()))
    OR (public.has_role((SELECT auth.uid()), 'resident') AND public.normalized_zone(zone) =
      (SELECT public.normalized_zone(p.zone) FROM public.profiles p WHERE p.id = (SELECT auth.uid())))));
DROP POLICY schedules_manage ON public.schedules;
CREATE POLICY schedules_manage ON public.schedules FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY schedules_official_insert ON public.schedules FOR INSERT TO authenticated
  WITH CHECK (public.has_official_permission('schedules.manage'));
CREATE POLICY schedules_official_update ON public.schedules FOR UPDATE TO authenticated
  USING (public.has_official_permission('schedules.manage'))
  WITH CHECK (public.has_official_permission('schedules.manage'));
CREATE POLICY schedules_official_delete ON public.schedules FOR DELETE TO authenticated
  USING (public.has_official_permission('schedules.manage'));

-- Previous announcements_read and announcements_manage allowed all officials
-- to read drafts and edit announcements. Published resident/collector rules stay.
ALTER POLICY announcements_read ON public.announcements
  USING (public.account_is_active() AND (
    public.has_role((SELECT auth.uid()), 'admin')
    OR public.has_official_permission('announcements.view') OR public.has_official_permission('announcements.manage')
    OR (status = 'Published' AND public.has_role((SELECT auth.uid()), 'collector') AND audience NOT ILIKE 'Zone:%')
    OR (status = 'Published' AND public.has_role((SELECT auth.uid()), 'resident') AND
      (audience NOT ILIKE 'Zone:%' OR public.normalized_zone(substring(audience FROM 6)) =
        (SELECT public.normalized_zone(p.zone) FROM public.profiles p WHERE p.id = (SELECT auth.uid()))))));
DROP POLICY announcements_manage ON public.announcements;
CREATE POLICY announcements_manage ON public.announcements FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY announcements_official_insert ON public.announcements FOR INSERT TO authenticated
  WITH CHECK (public.has_official_permission('announcements.manage'));
CREATE POLICY announcements_official_update ON public.announcements FOR UPDATE TO authenticated
  USING (public.has_official_permission('announcements.manage'))
  WITH CHECK (public.has_official_permission('announcements.manage'));
CREATE POLICY announcements_official_delete ON public.announcements FOR DELETE TO authenticated
  USING (public.has_official_permission('announcements.manage'));

-- Previous compliance_owner_read and compliance_admin_manage allowed all
-- officials to read and mutate every form. Resident/collector policies stay.
ALTER POLICY compliance_owner_read ON public.compliance_forms
  USING (public.account_is_active() AND (
    resident_id = (SELECT auth.uid()) OR public.has_role((SELECT auth.uid()), 'admin')
    OR public.has_official_permission('compliance.view') OR public.has_official_permission('compliance.manage')));
DROP POLICY compliance_admin_manage ON public.compliance_forms;
CREATE POLICY compliance_admin_manage ON public.compliance_forms FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY compliance_official_update ON public.compliance_forms FOR UPDATE TO authenticated
  USING (public.has_official_permission('compliance.manage'))
  WITH CHECK (public.has_official_permission('compliance.manage'));
CREATE POLICY compliance_official_delete ON public.compliance_forms FOR DELETE TO authenticated
  USING (public.has_official_permission('compliance.manage'));

-- Previous waste read policies allowed every official to read measurements.
ALTER POLICY waste_entries_official_read ON public.waste_entries
  USING (public.account_is_active() AND (public.has_role((SELECT auth.uid()), 'admin')
    OR public.has_official_permission('compliance.view')
    OR public.has_official_permission('compliance.manage')
    OR public.has_official_permission('analytics.view')));
ALTER POLICY waste_items_official_read ON public.waste_entry_items
  USING (public.account_is_active() AND (public.has_role((SELECT auth.uid()), 'admin')
    OR public.has_official_permission('compliance.view')
    OR public.has_official_permission('compliance.manage')
    OR public.has_official_permission('analytics.view')));

-- These SECURITY DEFINER RPCs bypass table RLS. Add the matching checks inside
-- their trusted bodies without changing their data logic or signatures.
DO $$
DECLARE definition text;
BEGIN
  SELECT pg_get_functiondef('public.record_official_household_waste(uuid,jsonb,text)'::regprocedure) INTO definition;
  IF position('public.has_role(v_actor,''official'')' IN definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected household recording function body';
  END IF;
  definition := replace(definition, 'public.has_role(v_actor,''official'')',
    'public.has_official_permission(''compliance.manage'')');
  EXECUTE definition;

  SELECT pg_get_functiondef('public.get_household_waste_analytics(date,date,text,text,uuid,uuid,text)'::regprocedure) INTO definition;
  IF position('public.has_role(auth.uid(),''official'')' IN definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected waste analytics function body';
  END IF;
  definition := replace(definition, 'public.has_role(auth.uid(),''official'')',
    'public.has_official_permission(''analytics.view'')');
  EXECUTE definition;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'official_permissions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.official_permissions;
  END IF;
END;
$$;
