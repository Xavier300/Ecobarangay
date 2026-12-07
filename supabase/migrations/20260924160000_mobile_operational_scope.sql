-- Keep mobile operational reads inside the same server-side scope used by the UI.
-- Existing non-zone announcement audience values are intentionally treated as general notices.
CREATE OR REPLACE FUNCTION public.normalized_zone(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN value IS NULL THEN NULL
    WHEN lower(btrim(value)) ~ '^(zone[[:space:]]*|z[[:space:]]*)?[a-d]$' THEN
      'zone ' || substring(lower(btrim(value)) FROM '([a-d])$')
    WHEN lower(btrim(value)) ~ '^(zone[[:space:]]*|z[[:space:]]*)?[1-4]$' THEN
      'zone ' || chr(96 + substring(lower(btrim(value)) FROM '([1-4])$')::integer)
    ELSE lower(btrim(value))
  END
$$;
REVOKE ALL ON FUNCTION public.normalized_zone(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.normalized_zone(text) TO authenticated, service_role;

DROP POLICY IF EXISTS announcements_read ON public.announcements;
CREATE POLICY announcements_read ON public.announcements FOR SELECT TO authenticated
USING (
  public.account_is_active() AND (
    public.has_role((SELECT auth.uid()), 'admin') OR
    public.has_role((SELECT auth.uid()), 'staff') OR
    (
      status = 'Published' AND
      public.has_role((SELECT auth.uid()), 'collector') AND
      audience NOT ILIKE 'Zone:%'
    ) OR
    (
      status = 'Published' AND
      public.has_role((SELECT auth.uid()), 'resident') AND (
        audience NOT ILIKE 'Zone:%' OR
        public.normalized_zone(substring(audience FROM 6)) = (
          SELECT public.normalized_zone(p.zone)
          FROM public.profiles p
          WHERE p.id = (SELECT auth.uid())
        )
      )
    )
  )
);

DROP POLICY IF EXISTS schedules_read ON public.schedules;
CREATE POLICY schedules_read ON public.schedules FOR SELECT TO authenticated
USING (
  public.account_is_active() AND (
    public.has_role((SELECT auth.uid()), 'admin') OR
    public.has_role((SELECT auth.uid()), 'staff') OR
    (
      public.has_role((SELECT auth.uid()), 'collector') AND
      collector_id = (SELECT auth.uid())
    ) OR
    (
      public.has_role((SELECT auth.uid()), 'resident') AND
      public.normalized_zone(zone) = (
        SELECT public.normalized_zone(p.zone)
        FROM public.profiles p
        WHERE p.id = (SELECT auth.uid())
      )
    )
  )
);