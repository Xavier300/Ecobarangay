-- Enforce status and ownership transitions in Postgres, including requests made outside the UI.
DROP POLICY IF EXISTS reports_insert ON public.reports;
CREATE POLICY reports_insert ON public.reports FOR INSERT TO authenticated
WITH CHECK (public.account_is_active() AND public.has_role((SELECT auth.uid()),'resident')
  AND reporter_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS reports_owner_update ON public.reports;
CREATE POLICY reports_owner_update ON public.reports FOR UPDATE TO authenticated
USING (public.account_is_active() AND public.has_role((SELECT auth.uid()),'resident')
  AND reporter_id = (SELECT auth.uid()) AND status = 'Pending')
WITH CHECK (public.account_is_active() AND public.has_role((SELECT auth.uid()),'resident')
  AND reporter_id = (SELECT auth.uid()) AND status = 'Pending');
DROP POLICY IF EXISTS compliance_insert ON public.compliance_forms;
CREATE POLICY compliance_insert ON public.compliance_forms FOR INSERT TO authenticated
WITH CHECK (public.account_is_active() AND public.has_role((SELECT auth.uid()),'resident')
  AND resident_id = (SELECT auth.uid()) AND status = 'Under Review'
  AND reviewed_by IS NULL AND reviewed_at IS NULL);

CREATE FUNCTION public.guard_report_review_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('postgres','service_role') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'Pending' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'A new report must be pending review.' USING ERRCODE = '42501';
    END IF;
    NEW.created_at := now();
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (public.has_role((SELECT auth.uid()),'staff') OR public.has_role((SELECT auth.uid()),'admin'))
       OR NEW.status NOT IN ('Pending','Under Review','Review','Approved','Rejected') THEN
      RAISE EXCEPTION 'Only an official may review a report.' USING ERRCODE = '42501';
    END IF;
    NEW.reviewed_by := (SELECT auth.uid());
    NEW.reviewed_at := now();
  ELSIF NOT (public.has_role((SELECT auth.uid()),'staff') OR public.has_role((SELECT auth.uid()),'admin')) THEN
    IF NEW.reporter_id IS DISTINCT FROM OLD.reporter_id OR
       NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by OR
       NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at OR
       NEW.created_at IS DISTINCT FROM OLD.created_at OR OLD.status <> 'Pending' THEN
      RAISE EXCEPTION 'Residents may only edit their own pending report details.' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_report_review_fields() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_report_review_fields BEFORE INSERT OR UPDATE ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.guard_report_review_fields();

CREATE FUNCTION public.guard_compliance_review_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('postgres','service_role') THEN RETURN NEW; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'Under Review' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'A new household form must be under review.' USING ERRCODE = '42501';
    END IF;
    NEW.created_at := now();
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (public.has_role((SELECT auth.uid()),'staff') OR public.has_role((SELECT auth.uid()),'admin'))
       OR NEW.status NOT IN ('Under Review','Verified','Rejected') THEN
      RAISE EXCEPTION 'Only an official may review a household form.' USING ERRCODE = '42501';
    END IF;
    NEW.reviewed_by := (SELECT auth.uid());
    NEW.reviewed_at := now();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_compliance_review_fields() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_compliance_review_fields BEFORE INSERT OR UPDATE ON public.compliance_forms
FOR EACH ROW EXECUTE FUNCTION public.guard_compliance_review_fields();

CREATE FUNCTION public.guard_collector_schedule_update()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('postgres','service_role') OR
     public.has_role((SELECT auth.uid()),'admin') OR public.has_role((SELECT auth.uid()),'staff') THEN
    RETURN NEW;
  END IF;
  IF NOT public.has_role((SELECT auth.uid()),'collector') OR
     OLD.collector_id IS DISTINCT FROM (SELECT auth.uid()) OR
     OLD.status <> 'Scheduled' OR NEW.status <> 'Completed' OR
     (to_jsonb(NEW) - 'status' - 'updated_at') IS DISTINCT FROM
     (to_jsonb(OLD) - 'status' - 'updated_at') THEN
    RAISE EXCEPTION 'Collectors may only mark their assigned scheduled route completed.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_collector_schedule_update() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER guard_collector_schedule_update BEFORE UPDATE ON public.schedules
FOR EACH ROW EXECUTE FUNCTION public.guard_collector_schedule_update();

-- Client-supplied log text is not reliable evidence. Record sensitive changes from table triggers.
DROP POLICY IF EXISTS logs_insert ON public.system_logs;
REVOKE INSERT ON public.system_logs FROM authenticated;
CREATE FUNCTION public.audit_sensitive_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid; v_category text; v_action text; v_before text; v_after text;
BEGIN
  IF TG_TABLE_NAME = 'user_roles' THEN
    v_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
    v_category := 'User';
    v_action := CASE WHEN TG_OP = 'DELETE' THEN 'Role removed' ELSE 'Role assigned' END;
    v_before := CASE WHEN TG_OP = 'DELETE' THEN OLD.role::text ELSE NULL END;
    v_after := CASE WHEN TG_OP = 'INSERT' THEN NEW.role::text ELSE NULL END;
  ELSIF TG_TABLE_NAME = 'profiles' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    v_id := NEW.id; v_category := 'User'; v_action := 'Account status changed';
    v_before := OLD.status; v_after := NEW.status;
  ELSIF TG_TABLE_NAME = 'reports' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    v_id := NEW.id; v_category := 'Report'; v_action := 'Report status changed';
    v_before := OLD.status; v_after := NEW.status;
  ELSIF TG_TABLE_NAME = 'compliance_forms' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    v_id := NEW.id; v_category := 'Compliance'; v_action := 'Household form status changed';
    v_before := OLD.status; v_after := NEW.status;
  ELSIF TG_TABLE_NAME = 'schedules' THEN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
    v_id := NEW.id; v_category := 'Schedule'; v_action := 'Collection status changed';
    v_before := OLD.status; v_after := NEW.status;
  ELSE RETURN COALESCE(NEW,OLD); END IF;
  INSERT INTO public.system_logs(actor_id,level,category,action,details)
  VALUES ((SELECT auth.uid()),'INFO',v_category,v_action,
    jsonb_build_object('record_id',v_id,'before',v_before,'after',v_after,'source','database'));
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION public.audit_sensitive_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER audit_role_insert AFTER INSERT ON public.user_roles FOR EACH ROW
EXECUTE FUNCTION public.audit_sensitive_change();
CREATE TRIGGER audit_role_delete AFTER DELETE ON public.user_roles FOR EACH ROW
EXECUTE FUNCTION public.audit_sensitive_change();
CREATE TRIGGER audit_account_status AFTER UPDATE OF status ON public.profiles FOR EACH ROW
EXECUTE FUNCTION public.audit_sensitive_change();
CREATE TRIGGER audit_report_status AFTER UPDATE OF status ON public.reports FOR EACH ROW
EXECUTE FUNCTION public.audit_sensitive_change();
CREATE TRIGGER audit_compliance_status AFTER UPDATE OF status ON public.compliance_forms FOR EACH ROW
EXECUTE FUNCTION public.audit_sensitive_change();
CREATE TRIGGER audit_collection_status AFTER UPDATE OF status ON public.schedules FOR EACH ROW
EXECUTE FUNCTION public.audit_sensitive_change();

;
