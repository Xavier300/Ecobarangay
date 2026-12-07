ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS purok text CHECK (char_length(purok) <= 100);
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, zone, purok, position)
  VALUES (NEW.id, NEW.email, COALESCE(meta->>'full_name', NEW.email),
          meta->>'phone', meta->>'zone', NULLIF(btrim(meta->>'purok'),''), meta->>'position');
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'resident');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS public.service_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  zone text NOT NULL CHECK (char_length(zone) BETWEEN 1 AND 100),
  purok text NOT NULL DEFAULT '' CHECK (char_length(purok) <= 100),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (zone,purok)
);
ALTER TABLE public.service_areas ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.service_areas TO anon, authenticated;
GRANT INSERT,UPDATE,DELETE ON public.service_areas TO authenticated;
CREATE POLICY service_areas_read ON public.service_areas FOR SELECT TO anon, authenticated USING (active = true OR public.has_role((SELECT auth.uid()),'admin'));
CREATE POLICY service_areas_admin_insert ON public.service_areas FOR INSERT TO authenticated WITH CHECK (public.has_role((SELECT auth.uid()),'admin'));
CREATE POLICY service_areas_admin_update ON public.service_areas FOR UPDATE TO authenticated USING (public.has_role((SELECT auth.uid()),'admin')) WITH CHECK (public.has_role((SELECT auth.uid()),'admin'));
CREATE POLICY service_areas_admin_delete ON public.service_areas FOR DELETE TO authenticated USING (public.has_role((SELECT auth.uid()),'admin'));
INSERT INTO public.service_areas(zone,purok) VALUES ('Zone A',''),('Zone B',''),('Zone C',''),('Zone D','') ON CONFLICT (zone,purok) DO NOTHING;
