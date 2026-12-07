-- Store reviewer feedback separately from resident remarks. Existing decisions
-- remain unchanged; every new disapproval requires a comment.
ALTER TABLE public.compliance_forms ADD COLUMN review_comment text;
ALTER TABLE public.compliance_forms ADD CONSTRAINT compliance_review_comment_length
  CHECK (review_comment IS NULL OR char_length(review_comment) BETWEEN 1 AND 1000);
COMMENT ON COLUMN public.compliance_forms.review_comment IS
  'Official or assigned collector disapproval comment, visible to the resident.';

-- Restore the repository's assigned-collector review policy and field protections
-- on installations that still have the older official-only guard.
-- Allow the assigned collector to review a resident declaration without granting
-- access to declarations for another route or permission to edit resident data.
DROP POLICY IF EXISTS compliance_collector_review ON public.compliance_forms;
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
    IF NEW.status <> 'Under Review' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL OR NEW.review_comment IS NOT NULL THEN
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
