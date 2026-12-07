-- An edited schedule may replace its row. The FK clears schedule_id, while
-- the household's submitted declaration remains available to officials.
ALTER TABLE public.compliance_forms
  DROP CONSTRAINT IF EXISTS compliance_precollection_ready_check;

ALTER TABLE public.compliance_forms
  ADD CONSTRAINT compliance_precollection_ready_check
  CHECK (collection_date IS NULL OR ready_for_pickup = true);
