-- Household waste recording: normalized storage, resident-only mutation and aggregate analytics.
-- Apply using the normal Supabase migration workflow. No existing records or roles are changed.

-- Never trust a role selected in signup metadata. Privileged roles require trusted provisioning.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, zone, position)
  VALUES (NEW.id, NEW.email, COALESCE(meta->>'full_name', NEW.email),
          meta->>'phone', meta->>'zone', meta->>'position');
  INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'resident');
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
CREATE TABLE public.waste_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL,
  sort_order integer NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.waste_subcategories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.waste_categories(id),
  parent_group text,
  name text NOT NULL,
  description text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL,
  requires_custom boolean NOT NULL DEFAULT false,
  UNIQUE (id, category_id)
);
CREATE INDEX waste_subcategories_category_idx ON public.waste_subcategories(category_id, sort_order);
INSERT INTO public.waste_categories (slug, name, description, sort_order) VALUES
  ('biodegradable', 'Biodegradables', 'Food and organic waste', 1),
  ('recyclable', 'Recyclables', 'Paper, plastic, glass and metals', 2),
  ('potentially-recyclable', 'Residuals with potential for recycling', 'Flexible plastics and materials that may be recovered', 3),
  ('residual', 'Residuals for disposal', 'Waste intended for safe disposal', 4),
  ('special', 'Special wastes', 'Hazardous, healthcare and bulky waste', 5);
INSERT INTO public.waste_subcategories
  (category_id, parent_group, name, description, requires_custom, sort_order)
SELECT c.id, s.parent_group, s.name, s.description, s.requires_custom, s.sort_order
FROM (VALUES
  ('biodegradable', NULL, 'Food / kitchen waste', 'Food scraps and kitchen organics', false, 1),
  ('biodegradable', NULL, 'Garden / park waste', 'Leaves, grass clippings and garden plants', false, 2),
  ('biodegradable', NULL, 'Agri / farm waste', 'Crop residues and farm organics', false, 3),
  ('biodegradable', NULL, 'Livestock waste', 'Animal manure and organic bedding', false, 4),
  ('recyclable', 'Paper', 'Selected white ledger', 'Clean white office paper', false, 5),
  ('recyclable', 'Paper', 'Old newspaper', 'Newspapers', false, 6),
  ('recyclable', 'Paper', 'Old corrugated cartons', 'Cardboard boxes', false, 7),
  ('recyclable', 'Paper', 'Mixed paper', 'Assorted clean paper', false, 8),
  ('recyclable', 'Paper', 'Used beverage cartons', 'Milk and juice cartons', false, 9),
  ('recyclable', 'Plastic', 'PET', 'Water, juice and soda bottles', false, 10),
  ('recyclable', 'Plastic', 'HDPE', 'Detergent, personal-care, soy sauce and beverage bottles', false, 11),
  ('recyclable', 'Plastic', 'PVC', 'Pipes, fittings and linoleum', false, 12),
  ('recyclable', 'Plastic', 'LDPE', 'Squeezable tubes and bottles', false, 13),
  ('recyclable', 'Plastic', 'PP', 'Bottle caps and food containers', false, 14),
  ('recyclable', 'Plastic', 'PS', 'Clear cups, cutlery and styrofoam', false, 15),
  ('recyclable', 'Plastic', 'Others (specify)', 'Describe the other plastic waste', true, 16),
  ('recyclable', 'Glass', 'Bottles', 'Glass bottles', false, 17),
  ('recyclable', 'Glass', 'Flat glass', 'Window and sheet glass', false, 18),
  ('recyclable', 'Glass', 'Cullets', 'Broken glass pieces', false, 19),
  ('recyclable', 'Metal', 'Tin', 'Tin cans and containers', false, 20),
  ('recyclable', 'Metal', 'Aluminum', 'Aluminum cans and materials', false, 21),
  ('recyclable', 'Metal', 'Steel', 'Steel materials', false, 22),
  ('recyclable', 'Metal', 'Copper', 'Copper materials', false, 23),
  ('potentially-recyclable', 'Flexible plastics', 'Grocery and food bags', 'Plastic shopping and food bags', false, 24),
  ('potentially-recyclable', 'Flexible plastics', 'Pouches / sachets / wrappers', 'Flexible packaging', false, 25),
  ('potentially-recyclable', 'Flexible plastics', 'Drinking straws', 'Used drinking straws', false, 26),
  ('potentially-recyclable', 'Flexible plastics', 'Tarpaulins', 'Plastic banners and sheets', false, 27),
  ('potentially-recyclable', 'Other', 'Leather', 'Leather goods and scraps', false, 28),
  ('potentially-recyclable', 'Other', 'Rubber', 'Rubber materials', false, 29),
  ('potentially-recyclable', 'Other', 'Textile', 'Clothing and fabric', false, 30),
  ('potentially-recyclable', 'Other', 'Others (specify)', 'Describe the other potentially recyclable waste', true, 31),
  ('residual', NULL, 'Sanitary composites', 'Diapers, sanitary products and similar materials', false, 32),
  ('residual', NULL, 'Soiled paper', 'Dirty paper that cannot be recycled', false, 33),
  ('residual', NULL, 'Soiled plastic films', 'Contaminated plastic wraps and films', false, 34),
  ('residual', NULL, 'Others (specify)', 'Describe the other disposal waste', true, 35),
  ('special', 'Hazardous waste', 'WEEE / electronic waste', 'Discarded electrical and electronic equipment', false, 36),
  ('special', 'Hazardous waste', 'Household healthcare waste', 'Household medical supplies and sharps', false, 37),
  ('special', 'Hazardous waste', 'Lighting', 'Bulbs, tubes and other lighting', false, 38),
  ('special', 'Hazardous waste', 'Chemicals and their containers', 'Household chemicals and contaminated containers', false, 39),
  ('special', 'Healthcare waste', 'Hospitals / clinics / healthcare waste', 'Waste from healthcare facilities', false, 40),
  ('special', 'Bulky wastes', 'Bulky yard waste', 'Large branches and yard materials', false, 41),
  ('special', 'Bulky wastes', 'Construction / disaster debris', 'Construction rubble and disaster debris', false, 42),
  ('special', 'Bulky wastes', 'Rubber tire', 'Used rubber tires', false, 43)
) AS s(slug, parent_group, name, description, requires_custom, sort_order)
JOIN public.waste_categories c ON c.slug = s.slug;
CREATE TABLE public.waste_recording_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  max_weight_kg numeric(12,3) NOT NULL DEFAULT 1000
    CHECK (max_weight_kg > 0 AND max_weight_kg <= 1000000)
);
INSERT INTO public.waste_recording_settings DEFAULT VALUES;
CREATE TABLE public.households (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  address text CHECK (char_length(address) <= 300),
  zone text CHECK (char_length(zone) <= 100),
  purok text CHECK (char_length(purok) <= 100),
  members integer CHECK (members BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, user_id)
);
CREATE TABLE public.waste_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  household_id uuid NOT NULL,
  client_request_id uuid NOT NULL,
  measurement_date date NOT NULL,
  measurement_days integer NOT NULL DEFAULT 1 CHECK (measurement_days BETWEEN 1 AND 366),
  total_weight numeric(14,3) NOT NULL DEFAULT 0 CHECK (total_weight >= 0),
  average_per_day numeric GENERATED ALWAYS AS (round(total_weight / measurement_days, 3)) STORED,
  notes text CHECK (char_length(notes) <= 2000),
  photo_path text CHECK (char_length(photo_path) <= 500),
  -- Location snapshots keep historical zone/purok analytics stable when a household moves.
  zone text CHECK (char_length(zone) <= 100),
  purok text CHECK (char_length(purok) <= 100),
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'verified')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (household_id, user_id) REFERENCES public.households(id, user_id) ON DELETE CASCADE,
  UNIQUE (user_id, client_request_id)
);
CREATE TABLE public.waste_entry_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  waste_entry_id uuid NOT NULL REFERENCES public.waste_entries(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.waste_categories(id),
  subcategory_id uuid NOT NULL,
  weight_kg numeric(12,3) NOT NULL CHECK (weight_kg > 0 AND weight_kg <= 1000000),
  custom_subcategory text CHECK (char_length(custom_subcategory) <= 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (subcategory_id, category_id)
    REFERENCES public.waste_subcategories(id, category_id)
);
CREATE INDEX waste_entries_resident_date_idx ON public.waste_entries(user_id, measurement_date DESC, created_at DESC);
CREATE INDEX waste_entries_analytics_idx ON public.waste_entries(measurement_date, zone, purok);
CREATE INDEX waste_entry_items_entry_idx ON public.waste_entry_items(waste_entry_id);
CREATE INDEX waste_entry_items_category_idx ON public.waste_entry_items(category_id, subcategory_id, waste_entry_id);
CREATE TRIGGER households_updated BEFORE UPDATE ON public.households
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER waste_entries_updated BEFORE UPDATE ON public.waste_entries
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
-- Item triggers keep totals authoritative even when a trusted maintenance client changes items.
CREATE FUNCTION public.validate_waste_item()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_custom boolean; v_max numeric;
BEGIN
  SELECT s.requires_custom INTO v_custom FROM public.waste_subcategories s
  JOIN public.waste_categories c ON c.id = s.category_id
  WHERE s.id = NEW.subcategory_id AND s.category_id = NEW.category_id AND s.active AND c.active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Select an active subcategory belonging to the selected category.' USING ERRCODE = '22023'; END IF;
  SELECT max_weight_kg INTO v_max FROM public.waste_recording_settings WHERE id;
  IF NEW.weight_kg IS NULL OR NEW.weight_kg <= 0 OR NEW.weight_kg > v_max
     OR NEW.weight_kg::text IN ('NaN','Infinity','-Infinity') THEN
    RAISE EXCEPTION 'Weight must be greater than zero and no more than % kg.', v_max USING ERRCODE = '22023';
  END IF;
  NEW.custom_subcategory := NULLIF(btrim(NEW.custom_subcategory), '');
  IF v_custom AND NEW.custom_subcategory IS NULL THEN
    RAISE EXCEPTION 'Specify the waste type when selecting Others.' USING ERRCODE = '22023';
  END IF;
  IF NOT v_custom THEN NEW.custom_subcategory := NULL; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER waste_item_validate BEFORE INSERT OR UPDATE ON public.waste_entry_items
FOR EACH ROW EXECUTE FUNCTION public.validate_waste_item();
CREATE FUNCTION public.refresh_waste_entry_total()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP IN ('DELETE','UPDATE') THEN
    UPDATE public.waste_entries e SET total_weight =
      (SELECT COALESCE(sum(i.weight_kg),0) FROM public.waste_entry_items i WHERE i.waste_entry_id = OLD.waste_entry_id)
    WHERE e.id = OLD.waste_entry_id;
  END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN
    UPDATE public.waste_entries e SET total_weight =
      (SELECT COALESCE(sum(i.weight_kg),0) FROM public.waste_entry_items i WHERE i.waste_entry_id = NEW.waste_entry_id)
    WHERE e.id = NEW.waste_entry_id;
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER waste_item_total AFTER INSERT OR UPDATE OR DELETE ON public.waste_entry_items
FOR EACH ROW EXECUTE FUNCTION public.refresh_waste_entry_total();
-- A record may temporarily be empty while its items are replaced within one transaction.
CREATE FUNCTION public.require_waste_entry_items()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'waste_entries' THEN v_id := NEW.id;
  ELSE v_id := OLD.waste_entry_id;
  END IF;
  IF EXISTS (SELECT 1 FROM public.waste_entries WHERE id = v_id)
     AND NOT EXISTS (SELECT 1 FROM public.waste_entry_items WHERE waste_entry_id = v_id) THEN
    RAISE EXCEPTION 'A waste record must contain at least one waste item.' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER waste_entry_requires_items AFTER INSERT OR UPDATE ON public.waste_entries
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.require_waste_entry_items();
CREATE CONSTRAINT TRIGGER waste_item_removal_requires_items AFTER DELETE OR UPDATE ON public.waste_entry_items
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.require_waste_entry_items();
REVOKE ALL ON FUNCTION public.validate_waste_item(), public.refresh_waste_entry_total(), public.require_waste_entry_items()
FROM PUBLIC, anon, authenticated;
ALTER TABLE public.waste_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waste_subcategories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waste_recording_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.households ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waste_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waste_entry_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.waste_categories, public.waste_subcategories, public.waste_recording_settings,
  public.households, public.waste_entries, public.waste_entry_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.waste_categories, public.waste_subcategories, public.waste_recording_settings,
  public.households, public.waste_entries, public.waste_entry_items TO authenticated;
GRANT ALL ON public.waste_categories, public.waste_subcategories, public.waste_recording_settings,
  public.households, public.waste_entries, public.waste_entry_items TO service_role;
CREATE POLICY waste_categories_read ON public.waste_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY waste_subcategories_read ON public.waste_subcategories FOR SELECT TO authenticated USING (true);
CREATE POLICY waste_settings_read ON public.waste_recording_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY households_owner_read ON public.households FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) AND public.has_role((SELECT auth.uid()), 'resident'));
CREATE POLICY waste_entries_owner_read ON public.waste_entries FOR SELECT TO authenticated
USING (user_id = (SELECT auth.uid()) AND public.has_role((SELECT auth.uid()), 'resident'));
CREATE POLICY waste_items_owner_read ON public.waste_entry_items FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.waste_entries e WHERE e.id = waste_entry_id AND e.user_id = (SELECT auth.uid())));
-- Mutations are RPC-only: callers cannot forge totals, ownership, status, or incomplete records.
CREATE FUNCTION public.save_household_waste_entry(p_entry jsonb, p_items jsonb, p_entry_id uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid(); v_id uuid; v_household uuid; v_request uuid;
  v_date date; v_days integer; v_members integer; v_max numeric; v_weight numeric;
  v_item jsonb; v_photo text; v_zone text; v_purok text;
BEGIN
  IF v_user IS NULL OR NOT public.has_role(v_user, 'resident') THEN
    RAISE EXCEPTION 'Only authenticated residents may record household waste.' USING ERRCODE = '42501';
  END IF;
  -- Serializes same-resident retries and prevents duplicate records after a lost response.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  IF jsonb_typeof(p_entry) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Waste record details are required.' USING ERRCODE = '22023';
  END IF;
  IF p_entry_id IS NULL THEN
    v_request := NULLIF(p_entry->>'client_request_id', '')::uuid;
    IF v_request IS NULL THEN RAISE EXCEPTION 'A submission request ID is required.' USING ERRCODE = '22023'; END IF;
    SELECT id INTO v_id FROM public.waste_entries WHERE user_id = v_user AND client_request_id = v_request;
    IF FOUND THEN RETURN v_id; END IF;
  ELSE
    SELECT id INTO v_id FROM public.waste_entries
    WHERE id = p_entry_id AND user_id = v_user AND status = 'recorded' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'This record is unavailable or can no longer be edited.' USING ERRCODE = '42501'; END IF;
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Add at least one waste item.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Add between 1 and 50 waste items.' USING ERRCODE = '22023';
  END IF;
  v_date := NULLIF(p_entry->>'measurement_date', '')::date;
  IF v_date IS NULL OR NOT isfinite(v_date) OR v_date > (now() AT TIME ZONE 'Asia/Manila')::date THEN
    RAISE EXCEPTION 'A valid measurement date is required and cannot be in the future.' USING ERRCODE = '22023';
  END IF;
  v_days := COALESCE(NULLIF(p_entry->>'measurement_days', '')::integer, 1);
  IF v_days NOT BETWEEN 1 AND 366 THEN RAISE EXCEPTION 'Measurement days must be between 1 and 366.' USING ERRCODE = '22023'; END IF;
  v_members := NULLIF(p_entry->>'household_members','')::integer;
  IF v_members IS NOT NULL AND v_members NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Household members must be between 1 and 100.' USING ERRCODE = '22023';
  END IF;
  SELECT max_weight_kg INTO v_max FROM public.waste_recording_settings WHERE id;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
       OR NULLIF(v_item->>'category_id','') IS NULL OR NULLIF(v_item->>'subcategory_id','') IS NULL THEN
      RAISE EXCEPTION 'Every waste item requires a category and subcategory.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_item->'weight_kg') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Weight must be a numeric value.' USING ERRCODE = '22023';
    END IF;
    v_weight := (v_item->>'weight_kg')::numeric;
    IF v_weight <= 0 OR v_weight > v_max OR v_weight <> round(v_weight,3) THEN
      RAISE EXCEPTION 'Weight must be greater than zero, at most % kg, and use at most 3 decimal places.', v_max USING ERRCODE = '22023';
    END IF;
  END LOOP;
  v_photo := NULLIF(btrim(p_entry->>'photo_path'),'');
  IF v_photo IS NOT NULL AND (
      split_part(v_photo,'/',1) <> v_user::text
      OR NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'household-waste-photos' AND name = v_photo)
    ) THEN RAISE EXCEPTION 'Upload a photo to your own private waste photo folder.' USING ERRCODE = '42501'; END IF;
  v_zone := NULLIF(btrim(p_entry->>'zone'),'');
  v_purok := NULLIF(btrim(p_entry->>'purok'),'');
  INSERT INTO public.households (user_id, address, zone, purok, members)
  VALUES (v_user, NULLIF(btrim(p_entry->>'household_address'),''), v_zone, v_purok, v_members)
  ON CONFLICT (user_id) DO UPDATE SET address = EXCLUDED.address, zone = EXCLUDED.zone,
    purok = EXCLUDED.purok, members = EXCLUDED.members
  RETURNING id INTO v_household;
  IF p_entry_id IS NULL THEN
    INSERT INTO public.waste_entries
      (user_id,household_id,client_request_id,measurement_date,measurement_days,notes,photo_path,zone,purok)
    VALUES (v_user,v_household,v_request,v_date,v_days,NULLIF(btrim(p_entry->>'notes'),''),v_photo,v_zone,v_purok)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.waste_entries SET measurement_date = v_date, measurement_days = v_days,
      notes = NULLIF(btrim(p_entry->>'notes'),''), photo_path = v_photo, zone = v_zone, purok = v_purok
    WHERE id = v_id;
    DELETE FROM public.waste_entry_items WHERE waste_entry_id = v_id;
  END IF;
  INSERT INTO public.waste_entry_items (waste_entry_id,category_id,subcategory_id,weight_kg,custom_subcategory)
  SELECT v_id,(value->>'category_id')::uuid,(value->>'subcategory_id')::uuid,
    (value->>'weight_kg')::numeric,NULLIF(btrim(value->>'custom_subcategory'),'')
  FROM jsonb_array_elements(p_items);
  RETURN v_id;
END;
$$;
CREATE FUNCTION public.delete_household_waste_entry(p_entry_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_user uuid := auth.uid(); v_status text;
BEGIN
  IF v_user IS NULL OR NOT public.has_role(v_user,'resident') THEN
    RAISE EXCEPTION 'Only authenticated residents may delete household waste records.' USING ERRCODE = '42501';
  END IF;
  SELECT status INTO v_status FROM public.waste_entries WHERE id = p_entry_id AND user_id = v_user FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF; -- Safe to retry after a lost response; reveals no other household data.
  IF v_status <> 'recorded' THEN RAISE EXCEPTION 'Verified records can no longer be deleted.' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.waste_entries WHERE id = p_entry_id AND user_id = v_user;
END;
$$;
-- Resident history is paginated in SQL and searches item labels without truncating the record's items.
CREATE FUNCTION public.resident_waste_history(
  p_category_id uuid DEFAULT NULL, p_date_from date DEFAULT NULL, p_date_to date DEFAULT NULL,
  p_search text DEFAULT NULL, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_result jsonb; v_user uuid := auth.uid();
BEGIN
  IF v_user IS NULL OR NOT public.has_role(v_user,'resident') THEN
    RAISE EXCEPTION 'Only authenticated residents may view household waste history.' USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset < 0 THEN
    RAISE EXCEPTION 'Invalid history page.' USING ERRCODE = '22023';
  END IF;
  IF p_date_from > p_date_to THEN RAISE EXCEPTION 'The start date must precede the end date.' USING ERRCODE = '22023'; END IF;
  WITH matching AS (
    SELECT e.* FROM public.waste_entries e WHERE e.user_id = v_user
      AND (p_date_from IS NULL OR e.measurement_date >= p_date_from)
      AND (p_date_to IS NULL OR e.measurement_date <= p_date_to)
      AND (p_category_id IS NULL OR EXISTS (SELECT 1 FROM public.waste_entry_items i WHERE i.waste_entry_id = e.id AND i.category_id = p_category_id))
      AND (NULLIF(btrim(p_search),'') IS NULL
        OR strpos(lower(COALESCE(e.notes,'')), lower(btrim(p_search))) > 0
        OR EXISTS (
          SELECT 1 FROM public.waste_entry_items i
          JOIN public.waste_categories c ON c.id = i.category_id
          JOIN public.waste_subcategories s ON s.id = i.subcategory_id
          WHERE i.waste_entry_id = e.id AND strpos(lower(concat_ws(' ',c.name,s.name,s.description,s.parent_group,i.custom_subcategory)),lower(btrim(p_search))) > 0))
  ), page AS (SELECT * FROM matching ORDER BY measurement_date DESC, created_at DESC, id DESC LIMIT p_limit OFFSET p_offset)
  SELECT jsonb_build_object('total',(SELECT count(*) FROM matching),'entries',COALESCE((
    SELECT jsonb_agg(to_jsonb(p) || jsonb_build_object('items',(
      SELECT COALESCE(jsonb_agg(to_jsonb(i) ORDER BY i.created_at,i.id),'[]'::jsonb)
      FROM public.waste_entry_items i WHERE i.waste_entry_id = p.id
    )) ORDER BY p.measurement_date DESC,p.created_at DESC,p.id DESC) FROM page p
  ),'[]'::jsonb)) INTO v_result;
  RETURN v_result;
END;
$$;
CREATE FUNCTION public.resident_waste_stats(p_month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_result jsonb; v_user uuid := auth.uid(); v_start date;
BEGIN
  IF v_user IS NULL OR NOT public.has_role(v_user,'resident') THEN
    RAISE EXCEPTION 'Only authenticated residents may view household waste statistics.' USING ERRCODE = '42501';
  END IF;
  IF p_month IS NULL OR NOT isfinite(p_month) THEN RAISE EXCEPTION 'A valid month is required.' USING ERRCODE = '22023'; END IF;
  v_start := date_trunc('month',p_month)::date;
  WITH entries AS (
    SELECT * FROM public.waste_entries WHERE user_id = v_user AND measurement_date >= v_start AND measurement_date < v_start + interval '1 month'
  ), categories AS (
    SELECT c.id,c.slug,c.name,c.sort_order,COALESCE(sum(i.weight_kg),0) AS weight_kg
    FROM public.waste_categories c LEFT JOIN public.waste_entry_items i ON i.category_id = c.id AND i.waste_entry_id IN (SELECT id FROM entries)
    GROUP BY c.id
  ), summary AS (
    SELECT COALESCE(sum(total_weight),0) AS weight, COALESCE(sum(measurement_days),0) AS days, count(*) AS entries FROM entries
  )
  SELECT jsonb_build_object(
    'total_weight',s.weight,'measurement_days',s.days,'entry_count',s.entries,
    'average_per_day',COALESCE(round(s.weight/NULLIF(s.days,0),3),0),
    'recyclable_weight',(SELECT weight_kg FROM categories WHERE slug = 'recyclable'),
    'diversion_rate',COALESCE(round(100*(SELECT weight_kg FROM categories WHERE slug = 'recyclable')/NULLIF(s.weight,0),2),0),
    'categories',(SELECT jsonb_agg(jsonb_build_object('category_id',id,'category_slug',slug,'category_name',name,'weight_kg',weight_kg) ORDER BY sort_order) FROM categories)
  ) INTO v_result FROM summary s;
  RETURN v_result;
END;
$$;
-- Staff receive aggregates only: no IDs, names, addresses, notes, photos or custom descriptions.
CREATE FUNCTION public.get_household_waste_analytics(
  p_date_from date DEFAULT NULL,p_date_to date DEFAULT NULL,p_zone text DEFAULT NULL,p_purok text DEFAULT NULL,
  p_category_id uuid DEFAULT NULL,p_subcategory_id uuid DEFAULT NULL,p_granularity text DEFAULT 'month')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'staff')) THEN
    RAISE EXCEPTION 'Only authorized barangay personnel may view waste analytics.' USING ERRCODE = '42501';
  END IF;
  IF p_granularity IS NULL OR p_granularity NOT IN ('day','week','month','year') THEN
    RAISE EXCEPTION 'Choose day, week, month or year for analytics.' USING ERRCODE = '22023';
  END IF;
  IF p_date_from > p_date_to THEN RAISE EXCEPTION 'The start date must precede the end date.' USING ERRCODE = '22023'; END IF;
  WITH filtered AS (
    SELECT e.id AS entry_id,e.household_id,e.measurement_date,e.measurement_days,e.zone,e.purok,
      i.category_id,c.slug AS category_slug,c.name AS category_name,i.subcategory_id,
      s.name AS subcategory_name,s.parent_group,i.weight_kg
    FROM public.waste_entries e JOIN public.waste_entry_items i ON i.waste_entry_id = e.id
    JOIN public.waste_categories c ON c.id = i.category_id JOIN public.waste_subcategories s ON s.id = i.subcategory_id
    WHERE (p_date_from IS NULL OR e.measurement_date >= p_date_from) AND (p_date_to IS NULL OR e.measurement_date <= p_date_to)
      AND (p_zone IS NULL OR e.zone = p_zone) AND (p_purok IS NULL OR e.purok = p_purok)
      AND (p_category_id IS NULL OR i.category_id = p_category_id) AND (p_subcategory_id IS NULL OR i.subcategory_id = p_subcategory_id)
  ), categories AS (
    SELECT category_id,category_slug,category_name,sum(weight_kg) AS weight_kg FROM filtered GROUP BY category_id,category_slug,category_name
  ), buckets AS (
    SELECT date_trunc(p_granularity,measurement_date)::date AS period,zone,purok,category_id,category_slug,category_name,
      subcategory_id,subcategory_name,parent_group,sum(weight_kg) AS weight_kg,count(DISTINCT household_id) AS participating_households
    FROM filtered GROUP BY period,zone,purok,category_id,category_slug,category_name,subcategory_id,subcategory_name,parent_group
  ), measured_entries AS (
    SELECT DISTINCT entry_id, measurement_days FROM filtered
  ), summary AS (
    SELECT COALESCE(sum(weight_kg),0) AS total_weight,count(DISTINCT household_id) AS households,count(DISTINCT entry_id) AS entries,
      COALESCE(sum(weight_kg) FILTER (WHERE category_slug = 'biodegradable'),0) AS biodegradable,
      COALESCE(sum(weight_kg) FILTER (WHERE category_slug = 'recyclable'),0) AS recyclable,
      COALESCE(sum(weight_kg) FILTER (WHERE category_slug IN ('potentially-recyclable','residual')),0) AS residual,
      COALESCE(sum(weight_kg) FILTER (WHERE category_slug = 'special'),0) AS special,
      GREATEST(COALESCE(p_date_to,max(measurement_date))-COALESCE(p_date_from,min(measurement_date))+1,1) AS calendar_days
    FROM filtered
  )
  SELECT jsonb_build_object('summary',jsonb_build_object(
    'total_weight',total_weight,'total_participating_households',households,'entry_count',entries,
    'biodegradable_total',biodegradable,'recyclable_total',recyclable,'residual_total',residual,'special_total',special,
    'measurement_days',(SELECT COALESCE(sum(measurement_days),0) FROM measured_entries),
    'average_per_day',COALESCE(round(total_weight/NULLIF((SELECT sum(measurement_days) FROM measured_entries),0),3),0),
    'calendar_average_per_day',round(total_weight/calendar_days,3),'calendar_days',calendar_days,
    'diversion_rate',COALESCE(round(100*recyclable/NULLIF(total_weight,0),2),0),
    'most_common_category',(SELECT category_name FROM categories ORDER BY weight_kg DESC,category_name LIMIT 1)),
    'categories',COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY weight_kg DESC) FROM categories c),'[]'::jsonb),
    'buckets',COALESCE((SELECT jsonb_agg(to_jsonb(b) ORDER BY period,zone,purok,category_name,subcategory_name) FROM buckets b),'[]'::jsonb)
  ) INTO v_result FROM summary;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.save_household_waste_entry(jsonb,jsonb,uuid), public.delete_household_waste_entry(uuid),
  public.resident_waste_history(uuid,date,date,text,integer,integer), public.resident_waste_stats(date),
  public.get_household_waste_analytics(date,date,text,text,uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_household_waste_entry(jsonb,jsonb,uuid), public.delete_household_waste_entry(uuid),
  public.resident_waste_history(uuid,date,date,text,integer,integer), public.resident_waste_stats(date),
  public.get_household_waste_analytics(date,date,text,text,uuid,uuid,text) TO authenticated;
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('household-waste-photos','household-waste-photos',false,5242880,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false,file_size_limit = EXCLUDED.file_size_limit,allowed_mime_types = EXCLUDED.allowed_mime_types;
CREATE POLICY household_waste_photos_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'household-waste-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND public.has_role((SELECT auth.uid()),'resident'));
CREATE POLICY household_waste_photos_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'household-waste-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND public.has_role((SELECT auth.uid()),'resident'));
-- Upload a fresh random path for replacements. Referenced photos cannot be removed prematurely.
CREATE POLICY household_waste_photos_delete ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'household-waste-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND public.has_role((SELECT auth.uid()),'resident')
  AND NOT EXISTS (SELECT 1 FROM public.waste_entries e WHERE e.photo_path = name));
