-- Signup is anonymous. Its zone lookup must not invoke restricted role helpers.
-- Preserve the authenticated read/admin policy and keep has_role private to signed-in users.
ALTER POLICY service_areas_read ON public.service_areas TO authenticated;
CREATE POLICY service_areas_public_active_read ON public.service_areas
FOR SELECT TO anon USING (active = true);
GRANT SELECT ON public.service_areas TO anon;
