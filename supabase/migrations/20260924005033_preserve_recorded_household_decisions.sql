-- Keep an official measurement linked to the approved form that authorized it.
ALTER TABLE public.waste_entries
  DROP CONSTRAINT IF EXISTS waste_entries_compliance_form_id_fkey;
ALTER TABLE public.waste_entries
  ADD CONSTRAINT waste_entries_compliance_form_id_fkey
  FOREIGN KEY (compliance_form_id) REFERENCES public.compliance_forms(id) ON DELETE RESTRICT;

CREATE FUNCTION public.preserve_recorded_compliance_decision()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'Verified'
     AND EXISTS (SELECT 1 FROM public.waste_entries WHERE compliance_form_id = OLD.id) THEN
    RAISE EXCEPTION 'This form has a recorded collection and must remain approved.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.preserve_recorded_compliance_decision() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER preserve_recorded_compliance_decision
BEFORE UPDATE OF status ON public.compliance_forms
FOR EACH ROW EXECUTE FUNCTION public.preserve_recorded_compliance_decision();

;
