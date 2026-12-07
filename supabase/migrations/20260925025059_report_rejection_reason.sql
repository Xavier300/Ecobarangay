-- Keep an official's explanation with a rejected illegal-dumping report.
-- Existing rejected reports remain readable even if they predate this field.
ALTER TABLE public.reports ADD COLUMN rejection_reason text;
ALTER TABLE public.reports ADD CONSTRAINT reports_rejection_reason_length
  CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 1000);

CREATE FUNCTION public.guard_report_rejection_reason()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.rejection_reason IS NOT NULL THEN
      RAISE EXCEPTION 'A new report cannot have a rejection reason.' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
       AND NOT (public.has_role((SELECT auth.uid()), 'official') OR public.has_role((SELECT auth.uid()), 'admin')) THEN
      RAISE EXCEPTION 'Only an official may change a report rejection reason.' USING ERRCODE = '42501';
    END IF;
    IF NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
      NEW.rejection_reason := nullif(btrim(NEW.rejection_reason), '');
    END IF;
    IF NEW.status <> 'Rejected' AND NEW.rejection_reason IS NOT NULL THEN
      RAISE EXCEPTION 'Only rejected reports may have a rejection reason.' USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'Rejected'
       AND (OLD.status IS DISTINCT FROM 'Rejected' OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason)
       AND (NEW.rejection_reason IS NULL OR char_length(btrim(NEW.rejection_reason)) < 10) THEN
      RAISE EXCEPTION 'A rejected report needs a reason of at least 10 characters.' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_report_rejection_reason() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_report_rejection_reason BEFORE INSERT OR UPDATE OF status, rejection_reason ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.guard_report_rejection_reason();
