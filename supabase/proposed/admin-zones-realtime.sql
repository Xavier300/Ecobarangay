-- PROPOSED ONLY: requires the user's approval before executing on hosted Supabase.
-- Existing Admin-only service_areas RLS remains unchanged.
-- Publishes zone status changes so existing eb-live subscriptions can refetch.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public' AND tablename = 'service_areas'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.service_areas;
  END IF;
END;
$$;
