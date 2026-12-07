-- New declarations must reference the scheduled route they prepare for.
-- Legacy missed-collection records have neither field and remain readable.
ALTER TABLE public.compliance_forms
  DROP CONSTRAINT IF EXISTS compliance_precollection_ready_check;

ALTER TABLE public.compliance_forms
  ADD CONSTRAINT compliance_precollection_ready_check
  CHECK (
    (collection_date IS NULL AND schedule_id IS NULL)
    OR (collection_date IS NOT NULL AND schedule_id IS NOT NULL AND ready_for_pickup = true)
  );
