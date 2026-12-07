-- Residents may browse released collections in this application's six-zone
-- barangay catalog. Existing official/admin and collector policies remain intact.
CREATE POLICY schedules_resident_released_catalog_read
ON public.schedules FOR SELECT TO authenticated
USING (
  public.account_is_active()
  AND public.has_role((SELECT auth.uid()), 'resident')
  AND status IN ('Scheduled', 'Completed', 'Missed')
  AND public.normalized_zone(zone) ~ '^zone [1-6]$'
  AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = (SELECT auth.uid())
      AND public.normalized_zone(p.zone) ~ '^zone [1-6]$'
  )
);

-- Browsing other zones must not allow submitting a household declaration
-- against another zone's collection. Restrictive policies also guard older
-- permissive resident insert policies present in hosted environments.
CREATE POLICY compliance_resident_own_schedule_zone_insert
ON public.compliance_forms AS RESTRICTIVE FOR INSERT TO authenticated
WITH CHECK (
  NOT public.has_role((SELECT auth.uid()), 'resident')
  OR schedule_id IS NULL
  OR EXISTS (
    SELECT 1 FROM public.schedules s
    JOIN public.profiles p ON p.id = (SELECT auth.uid())
    WHERE s.id = compliance_forms.schedule_id
      AND public.normalized_zone(s.zone) = public.normalized_zone(p.zone)
  )
);
