-- A resident may only attach an existing photo from their own private folder.
CREATE FUNCTION public.guard_report_photo_owner()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('postgres','service_role') OR
     public.has_role((SELECT auth.uid()),'admin') OR public.has_role((SELECT auth.uid()),'staff') OR
     NEW.photo_url IS NULL THEN RETURN NEW; END IF;
  IF NEW.photo_url NOT LIKE (SELECT auth.uid())::text || '/%' OR NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = 'report-photos' AND name = NEW.photo_url
  ) THEN
    RAISE EXCEPTION 'Use a photo uploaded to your own report folder.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_report_photo_owner() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_report_photo_owner BEFORE INSERT OR UPDATE OF photo_url ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.guard_report_photo_owner();

-- Submission and announcement activity is recorded by Postgres, not the browser.
CREATE FUNCTION public.audit_submission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_category text; v_action text; v_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'reports' THEN
    v_category := 'Report'; v_action := 'Report submitted'; v_id := NEW.id;
  ELSIF TG_TABLE_NAME = 'compliance_forms' THEN
    v_category := 'Compliance'; v_action := 'Household form submitted'; v_id := NEW.id;
  ELSIF TG_TABLE_NAME = 'announcements' THEN
    IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    v_category := 'Announcement'; v_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
    v_action := CASE TG_OP WHEN 'INSERT' THEN 'Announcement created'
      WHEN 'UPDATE' THEN 'Announcement status changed' ELSE 'Announcement deleted' END;
  ELSE RETURN COALESCE(NEW,OLD); END IF;
  INSERT INTO public.system_logs(actor_id,level,category,action,details)
  VALUES ((SELECT auth.uid()),'INFO',v_category,v_action,
    jsonb_build_object('record_id',v_id,'source','database'));
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION public.audit_submission() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER audit_report_submission AFTER INSERT ON public.reports FOR EACH ROW
EXECUTE FUNCTION public.audit_submission();
CREATE TRIGGER audit_household_submission AFTER INSERT ON public.compliance_forms FOR EACH ROW
EXECUTE FUNCTION public.audit_submission();
CREATE TRIGGER audit_announcement_insert AFTER INSERT ON public.announcements FOR EACH ROW
EXECUTE FUNCTION public.audit_submission();
CREATE TRIGGER audit_announcement_update AFTER UPDATE OF status ON public.announcements FOR EACH ROW
EXECUTE FUNCTION public.audit_submission();
CREATE TRIGGER audit_announcement_delete AFTER DELETE ON public.announcements FOR EACH ROW
EXECUTE FUNCTION public.audit_submission();

;
