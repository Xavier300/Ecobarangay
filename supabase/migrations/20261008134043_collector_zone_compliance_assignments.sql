-- Manual-form review coverage is independent of confirmed collection schedules.
CREATE TABLE public.collector_zone_assignments (
  collector_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  zone text NOT NULL CHECK (zone ~ '^zone [1-6]$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collector_id, zone)
);
ALTER TABLE public.collector_zone_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.collector_zone_assignments FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.collector_zone_assignments TO authenticated;
GRANT ALL ON public.collector_zone_assignments TO service_role;
CREATE POLICY collector_zone_own_read ON public.collector_zone_assignments
FOR SELECT TO authenticated USING (
  public.account_is_active() AND public.has_role((SELECT auth.uid()), 'collector')
  AND collector_id = (SELECT auth.uid())
);
CREATE POLICY collector_zone_manage ON public.collector_zone_assignments
FOR ALL TO authenticated
USING (public.account_is_active() AND (public.has_role((SELECT auth.uid()), 'admin') OR public.has_official_permission('schedules.manage')))
WITH CHECK (public.account_is_active() AND (public.has_role((SELECT auth.uid()), 'admin') OR public.has_official_permission('schedules.manage')));

CREATE FUNCTION public.validate_collector_zone_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_role(NEW.collector_id, 'collector') THEN
    RAISE EXCEPTION 'Choose an active Collector account.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_collector_zone_assignment() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER validate_collector_zone_assignment BEFORE INSERT OR UPDATE ON public.collector_zone_assignments
FOR EACH ROW EXECUTE FUNCTION public.validate_collector_zone_assignment();

CREATE OR REPLACE FUNCTION public.collector_can_review_compliance(p_schedule_id uuid, p_zone text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.account_is_active()
    AND public.has_role((SELECT auth.uid()), 'collector')
    AND (
      EXISTS (
        SELECT 1 FROM public.schedules assigned
        WHERE assigned.collector_id = (SELECT auth.uid()) AND (
          (p_schedule_id IS NOT NULL AND assigned.id = p_schedule_id) OR
          (p_schedule_id IS NULL AND p_zone ~ '^zone [1-6]$'
            AND public.normalized_zone(assigned.zone) = p_zone
            AND assigned.status = 'Scheduled')
        )
      ) OR (
        p_schedule_id IS NULL AND p_zone ~ '^zone [1-6]$' AND EXISTS (
          SELECT 1 FROM public.collector_zone_assignments coverage
          WHERE coverage.collector_id = (SELECT auth.uid()) AND coverage.zone = p_zone
        )
      )
    );
$$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='collector_zone_assignments') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.collector_zone_assignments;
  END IF;
END $$;
