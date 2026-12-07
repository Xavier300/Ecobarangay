-- A household declaration is made for an upcoming collection, not a missed one.
-- Keep missed_date only so older records retain their original meaning.
ALTER TABLE public.compliance_forms
  ADD COLUMN IF NOT EXISTS collection_date date,
  ADD COLUMN IF NOT EXISTS ready_for_pickup boolean NOT NULL DEFAULT false;

ALTER TABLE public.compliance_forms
  ADD CONSTRAINT compliance_precollection_ready_check
  CHECK (collection_date IS NULL OR ready_for_pickup = true);

CREATE UNIQUE INDEX IF NOT EXISTS compliance_one_declaration_per_household_collection
  ON public.compliance_forms (resident_id, collection_date)
  WHERE collection_date IS NOT NULL;
