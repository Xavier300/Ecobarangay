-- Allow the assigned collector to review a resident declaration without granting
-- access to declarations for another route or permission to edit resident data.
CREATE POLICY compliance_collector_review ON public.compliance_forms
FOR UPDATE TO authenticated
USING (
  public.account_is_active()
  AND public.has_role((SELECT auth.uid()), 'collector')
  AND EXISTS (
    SELECT 1
    FROM public.schedules AS assigned
    WHERE assigned.id = compliance_forms.schedule_id
      AND assigned.collector_id = (SELECT auth.uid())
  )
)
WITH CHECK (
  public.account_is_active()
  AND public.has_role((SELECT auth.uid()), 'collector')
  AND EXISTS (
    SELECT 1
    FROM public.schedules AS assigned
    WHERE assigned.id = compliance_forms.schedule_id
      AND assigned.collector_id = (SELECT auth.uid())
  )
);

CREATE OR REPLACE FUNCTION public.guard_compliance_review_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_is_admin boolean;
  v_is_official_manager boolean;
  v_is_assigned_collector boolean;
BEGIN
  IF current_user IN ('postgres', 'service_role') THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'Under Review' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL THEN
      RAISE EXCEPTION 'A new household form must be under review.' USING ERRCODE = '42501';
    END IF;
    NEW.created_at := now();
    RETURN NEW;
  END IF;

  v_is_admin := public.has_role(v_actor, 'admin');
  v_is_official_manager := public.has_official_permission('compliance.manage');
  v_is_assigned_collector := public.has_role(v_actor, 'collector') AND EXISTS (
    SELECT 1
    FROM public.schedules AS assigned
    WHERE assigned.id = OLD.schedule_id
      AND assigned.collector_id = v_actor
  );

  IF v_is_assigned_collector AND NOT v_is_admin AND NOT v_is_official_manager THEN
    IF OLD.status <> 'Under Review'
       OR NEW.status NOT IN ('Verified', 'Rejected')
       OR NEW.status IS NOT DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Collectors may only approve or disapprove an assigned form that is under review.'
        USING ERRCODE = '42501';
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'reviewed_by' - 'reviewed_at' - 'updated_at') IS DISTINCT FROM
       (to_jsonb(OLD) - 'status' - 'reviewed_by' - 'reviewed_at' - 'updated_at') THEN
      RAISE EXCEPTION 'Collectors cannot change resident compliance details.' USING ERRCODE = '42501';
    END IF;
    NEW.reviewed_by := v_actor;
    NEW.reviewed_at := now();
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (v_is_admin OR v_is_official_manager)
       OR NEW.status NOT IN ('Under Review', 'Verified', 'Rejected') THEN
      RAISE EXCEPTION 'Only an authorized official or assigned collector may review a household form.'
        USING ERRCODE = '42501';
    END IF;
    NEW.reviewed_by := v_actor;
    NEW.reviewed_at := now();
  ELSIF NOT (v_is_admin OR v_is_official_manager) THEN
    RAISE EXCEPTION 'Only an authorized official may change a reviewed household form.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_compliance_review_fields() FROM PUBLIC, anon, authenticated;
