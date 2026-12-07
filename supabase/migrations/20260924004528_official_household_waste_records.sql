-- Officials measure collected waste for a resident's approved pre-collection form.
ALTER TABLE public.waste_entries
  ADD COLUMN IF NOT EXISTS compliance_form_id uuid REFERENCES public.compliance_forms(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS recorded_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS waste_entries_one_per_compliance_form
  ON public.waste_entries(compliance_form_id) WHERE compliance_form_id IS NOT NULL;

CREATE POLICY waste_entries_official_read ON public.waste_entries FOR SELECT TO authenticated
  USING (public.account_is_active() AND
    (public.has_role((SELECT auth.uid()), 'staff') OR public.has_role((SELECT auth.uid()), 'admin')));
CREATE POLICY waste_items_official_read ON public.waste_entry_items FOR SELECT TO authenticated
  USING (public.account_is_active() AND
    (public.has_role((SELECT auth.uid()), 'staff') OR public.has_role((SELECT auth.uid()), 'admin')));

-- Residents can read their previous records but can no longer create or change measurements.
REVOKE EXECUTE ON FUNCTION public.save_household_waste_entry(jsonb,jsonb,uuid),
  public.delete_household_waste_entry(uuid) FROM authenticated;

CREATE FUNCTION public.record_official_household_waste(p_form_id uuid, p_items jsonb, p_notes text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_form public.compliance_forms%ROWTYPE;
  v_household uuid;
  v_entry uuid;
  v_item jsonb;
BEGIN
  IF v_actor IS NULL OR NOT public.account_is_active() OR NOT
    (public.has_role(v_actor,'staff') OR public.has_role(v_actor,'admin')) THEN
    RAISE EXCEPTION 'Only an active barangay official may record collected household waste.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_form FROM public.compliance_forms WHERE id = p_form_id FOR UPDATE;
  IF NOT FOUND OR v_form.collection_date IS NULL OR v_form.status <> 'Verified' THEN
    RAISE EXCEPTION 'Approve the household pre-collection form before recording collected waste.' USING ERRCODE = '22023';
  END IF;
  IF v_form.collection_date > (now() AT TIME ZONE 'Asia/Manila')::date THEN
    RAISE EXCEPTION 'Record the waste on or after its scheduled collection date.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.waste_entries WHERE compliance_form_id = p_form_id) THEN
    RAISE EXCEPTION 'Waste has already been recorded for this household collection.' USING ERRCODE = '23505';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Add between 1 and 50 waste items.' USING ERRCODE = '22023';
  END IF;
  IF char_length(COALESCE(p_notes,'')) > 2000 THEN
    RAISE EXCEPTION 'Notes must be 2000 characters or fewer.' USING ERRCODE = '22023';
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(v_item) <> 'object' OR
       jsonb_typeof(v_item->'weight_kg') IS DISTINCT FROM 'number' OR
       NULLIF(v_item->>'category_id','') IS NULL OR
       NULLIF(v_item->>'subcategory_id','') IS NULL THEN
      RAISE EXCEPTION 'Each item needs a category, subcategory, and numeric weight.' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  INSERT INTO public.households(user_id,address,zone,purok)
  SELECT v_form.resident_id, v_form.household_address, p.zone, p.purok
  FROM public.profiles p WHERE p.id = v_form.resident_id
  ON CONFLICT (user_id) DO NOTHING;
  SELECT id INTO v_household FROM public.households WHERE user_id = v_form.resident_id;
  IF v_household IS NULL THEN
    RAISE EXCEPTION 'The resident household could not be found.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.waste_entries
    (user_id,household_id,client_request_id,measurement_date,measurement_days,notes,zone,purok,status,compliance_form_id,recorded_by)
  SELECT v_form.resident_id,v_household,gen_random_uuid(),v_form.collection_date,1,
    NULLIF(btrim(p_notes),''),p.zone,p.purok,'verified',p_form_id,v_actor
  FROM public.profiles p WHERE p.id = v_form.resident_id
  RETURNING id INTO v_entry;
  INSERT INTO public.waste_entry_items(waste_entry_id,category_id,subcategory_id,weight_kg,custom_subcategory)
  SELECT v_entry,(value->>'category_id')::uuid,(value->>'subcategory_id')::uuid,
    (value->>'weight_kg')::numeric,NULLIF(btrim(value->>'custom_subcategory'),'')
  FROM jsonb_array_elements(p_items);
  RETURN v_entry;
END;
$$;
REVOKE ALL ON FUNCTION public.record_official_household_waste(uuid,jsonb,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_official_household_waste(uuid,jsonb,text) TO authenticated;

;
