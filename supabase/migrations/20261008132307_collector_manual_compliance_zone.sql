-- Snapshot the resident's registered zone; never infer assignment from free-text addresses.
ALTER TABLE public.compliance_forms ADD COLUMN collection_zone text;
COMMENT ON COLUMN public.compliance_forms.collection_zone IS 'Resident zone captured by the server for assigned-collector routing of manual-date declarations.';
UPDATE public.compliance_forms f SET collection_zone = public.normalized_zone(p.zone)
FROM public.profiles p WHERE p.id = f.resident_id;
CREATE INDEX compliance_forms_manual_zone_idx ON public.compliance_forms(collection_zone) WHERE schedule_id IS NULL;

-- Invoker rights retain schedule RLS. No profile lookup or elevated privileges are needed on reads.
CREATE FUNCTION public.collector_can_review_compliance(p_schedule_id uuid, p_zone text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.account_is_active()
    AND public.has_role((SELECT auth.uid()), 'collector')
    AND EXISTS (
      SELECT 1 FROM public.schedules assigned
      WHERE assigned.collector_id = (SELECT auth.uid()) AND (
        (p_schedule_id IS NOT NULL AND assigned.id = p_schedule_id) OR
        (p_schedule_id IS NULL AND p_zone ~ '^zone [1-6]$'
          AND public.normalized_zone(assigned.zone) = p_zone
          AND assigned.status = 'Scheduled')
      )
    );
$$;
REVOKE ALL ON FUNCTION public.collector_can_review_compliance(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.collector_can_review_compliance(uuid, text) TO authenticated, service_role;

DROP POLICY compliance_collector_route_read ON public.compliance_forms;
CREATE POLICY compliance_collector_route_read ON public.compliance_forms FOR SELECT TO authenticated
USING (public.collector_can_review_compliance(schedule_id, collection_zone));
DROP POLICY compliance_collector_review ON public.compliance_forms;
CREATE POLICY compliance_collector_review ON public.compliance_forms FOR UPDATE TO authenticated
USING (public.collector_can_review_compliance(schedule_id, collection_zone))
WITH CHECK (public.collector_can_review_compliance(schedule_id, collection_zone));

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
    IF NEW.status <> 'Under Review' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.review_comment IS NOT NULL THEN
      RAISE EXCEPTION 'A new household form must be under review.' USING ERRCODE = '42501';
    END IF;
    SELECT public.normalized_zone(p.zone) INTO NEW.collection_zone
    FROM public.profiles p WHERE p.id = NEW.resident_id;
    NEW.created_at := now();
    RETURN NEW;
  END IF;

  v_is_admin := public.has_role(v_actor, 'admin');
  v_is_official_manager := public.has_official_permission('compliance.manage');
  v_is_assigned_collector := public.collector_can_review_compliance(OLD.schedule_id, OLD.collection_zone);

  IF NEW.review_comment IS DISTINCT FROM OLD.review_comment
     AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'A review comment can only be changed with a review decision.' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'Rejected' THEN
      NEW.review_comment := btrim(NEW.review_comment, E' \t\n\r');
      IF NEW.review_comment IS NULL OR NEW.review_comment = '' OR char_length(NEW.review_comment) > 1000 THEN
        RAISE EXCEPTION 'Please enter a disapproval comment (up to 1,000 characters).' USING ERRCODE = '23514';
      END IF;
    ELSE
      NEW.review_comment := NULL;
    END IF;
  END IF;

  IF v_is_assigned_collector AND NOT v_is_admin AND NOT v_is_official_manager THEN
    IF OLD.status <> 'Under Review'
       OR NEW.status NOT IN ('Verified', 'Rejected')
       OR NEW.status IS NOT DISTINCT FROM OLD.status THEN
      RAISE EXCEPTION 'Collectors may only approve or disapprove an assigned form that is under review.'
        USING ERRCODE = '42501';
    END IF;
    IF (to_jsonb(NEW) - 'status' - 'review_comment' - 'reviewed_by' - 'reviewed_at' - 'updated_at') IS DISTINCT FROM
       (to_jsonb(OLD) - 'status' - 'review_comment' - 'reviewed_by' - 'reviewed_at' - 'updated_at') THEN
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
