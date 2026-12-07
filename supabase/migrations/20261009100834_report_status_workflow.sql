-- Four-status report review, with immutable per-decision history.
ALTER TABLE public.reports ADD COLUMN official_notes text;
ALTER TABLE public.reports ADD COLUMN has_hazardous_history boolean NOT NULL DEFAULT false;
CREATE TABLE public.report_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid REFERENCES public.reports(id) ON DELETE SET NULL,
  report_reference uuid NOT NULL,
  previous_status text,
  status text NOT NULL,
  notes text,
  reviewer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewer_name text,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  hazardous boolean NOT NULL DEFAULT false,
  legacy boolean NOT NULL DEFAULT false
);
CREATE INDEX report_history_report_time_idx ON public.report_status_history(report_id, changed_at, id);
ALTER TABLE public.report_status_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.report_status_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.report_status_history TO authenticated;
GRANT ALL ON public.report_status_history TO service_role;
CREATE POLICY report_history_read ON public.report_status_history FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.reports r WHERE r.id = report_id));

-- Preserve the actual legacy decision before converting current statuses.
INSERT INTO public.report_status_history(report_id,report_reference,status,notes,reviewer_id,reviewer_name,changed_at,hazardous,legacy)
SELECT r.id,r.id,r.status,r.rejection_reason,r.reviewed_by,p.full_name,
       coalesce(r.reviewed_at,r.created_at),r.status='Hazardous',true
FROM public.reports r LEFT JOIN public.profiles p ON p.id=r.reviewed_by;
DROP TRIGGER IF EXISTS guard_report_rejection_reason ON public.reports;
UPDATE public.reports SET official_notes=rejection_reason,
  status=CASE WHEN status='Approved' THEN 'For Action'
              WHEN status IN ('Resolved','Complied','Complied / Resolved') THEN 'Complied / Resolved'
              WHEN status='Hazardous' THEN 'Hazardous' ELSE 'Pending' END,
  has_hazardous_history=status='Hazardous';
ALTER TABLE public.reports ADD CONSTRAINT reports_workflow_status
  CHECK (status IN ('Pending','For Action','Hazardous','Complied / Resolved'));
ALTER TABLE public.reports ADD CONSTRAINT reports_official_notes_length
  CHECK (official_notes IS NULL OR char_length(official_notes)<=2000);

-- Reuse the existing account/permission model. Resident detail edits remain pending-only.
DROP POLICY IF EXISTS reports_admin_manage ON public.reports;
CREATE POLICY reports_admin_manage ON public.reports FOR ALL TO authenticated
USING (public.account_is_active() AND public.has_role((SELECT auth.uid()),'admin'))
WITH CHECK (public.account_is_active() AND public.has_role((SELECT auth.uid()),'admin'));
DROP POLICY IF EXISTS reports_official_update ON public.reports;
CREATE POLICY reports_official_update ON public.reports FOR UPDATE TO authenticated
USING (public.account_is_active() AND public.has_official_permission('reports.manage'))
WITH CHECK (public.account_is_active() AND public.has_official_permission('reports.manage'));
DROP POLICY IF EXISTS reports_official_delete ON public.reports;
CREATE POLICY reports_official_delete ON public.reports FOR DELETE TO authenticated
USING (public.account_is_active() AND public.has_official_permission('reports.manage'));
ALTER POLICY reports_owner_read ON public.reports USING (
  public.account_is_active() AND (reporter_id=(SELECT auth.uid())
    OR public.has_role((SELECT auth.uid()),'admin')
    OR public.has_official_permission('reports.view') OR public.has_official_permission('reports.manage')));

CREATE OR REPLACE FUNCTION public.guard_report_review_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE can_review boolean; review_changed boolean;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.status<>'Pending' OR NEW.reviewed_by IS NOT NULL OR NEW.reviewed_at IS NOT NULL
       OR NEW.official_notes IS NOT NULL OR NEW.rejection_reason IS NOT NULL OR NEW.has_hazardous_history THEN
      RAISE EXCEPTION 'A new report must be pending and cannot contain official review fields.' USING ERRCODE='42501';
    END IF;
    NEW.created_at:=clock_timestamp();
    RETURN NEW;
  END IF;
  -- Auth-user deletion may null FK references; it must not rewrite the stored decision.
  IF pg_trigger_depth()>1 AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.official_notes IS NOT DISTINCT FROM OLD.official_notes
     AND NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at
     AND NEW.has_hazardous_history IS NOT DISTINCT FROM OLD.has_hazardous_history
     AND (NEW.reviewed_by IS NULL OR NEW.reviewed_by IS NOT DISTINCT FROM OLD.reviewed_by)
     AND (NEW.reporter_id IS NULL OR NEW.reporter_id IS NOT DISTINCT FROM OLD.reporter_id) THEN
    RETURN NEW;
  END IF;
  can_review:=public.account_is_active() AND (public.has_role((SELECT auth.uid()),'admin')
    OR public.has_official_permission('reports.manage'));
  review_changed:=NEW.status IS DISTINCT FROM OLD.status OR NEW.official_notes IS DISTINCT FROM OLD.official_notes
    OR NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at OR NEW.reviewed_by IS DISTINCT FROM OLD.reviewed_by;
  IF NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason THEN
    RAISE EXCEPTION 'Legacy review notes cannot be overwritten.' USING ERRCODE='42501';
  END IF;
  IF NEW.has_hazardous_history IS DISTINCT FROM OLD.has_hazardous_history THEN
    RAISE EXCEPTION 'Hazardous history is maintained by the database.' USING ERRCODE='42501';
  END IF;
  IF review_changed THEN
    IF NOT coalesce(can_review,false) THEN
      RAISE EXCEPTION 'Report management permission is required.' USING ERRCODE='42501';
    END IF;
    NEW.official_notes:=nullif(btrim(NEW.official_notes),'');
    IF NEW.status<>'Pending' AND NEW.official_notes IS NULL THEN
      RAISE EXCEPTION 'Additional Notes / Reason is required for this status.' USING ERRCODE='23514';
    END IF;
    NEW.reviewed_by:=(SELECT auth.uid());
    NEW.reviewed_at:=clock_timestamp();
    NEW.has_hazardous_history:=OLD.has_hazardous_history OR NEW.status='Hazardous';
  ELSIF NOT coalesce(can_review,false) AND (NEW.reporter_id IS DISTINCT FROM OLD.reporter_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at OR OLD.status<>'Pending') THEN
    RAISE EXCEPTION 'Residents may only edit their own pending report details.' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_report(p_report_id uuid,p_status text,p_notes text,p_expected_updated_at timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF NOT public.account_is_active() OR NOT (public.has_role((SELECT auth.uid()),'admin')
    OR public.has_official_permission('reports.manage')) THEN
    RAISE EXCEPTION 'Report management permission is required.' USING ERRCODE='42501';
  END IF;
  UPDATE public.reports SET status=p_status,official_notes=p_notes,reviewed_at=clock_timestamp()
  WHERE id=p_report_id AND updated_at=p_expected_updated_at;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report changed or is unavailable. Refresh before reviewing.' USING ERRCODE='40001'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.review_report(uuid,text,text,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_report(uuid,text,text,timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_report_status_history()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE event_id uuid; reviewer text;
BEGIN
  IF TG_OP='UPDATE' AND NEW.reviewed_at IS NOT DISTINCT FROM OLD.reviewed_at THEN RETURN NEW; END IF;
  SELECT full_name INTO reviewer FROM public.profiles WHERE id=NEW.reviewed_by;
  INSERT INTO public.report_status_history(report_id,report_reference,previous_status,status,notes,reviewer_id,reviewer_name,changed_at,hazardous)
  VALUES (NEW.id,NEW.id,CASE WHEN TG_OP='UPDATE' THEN OLD.status ELSE NULL END,NEW.status,NEW.official_notes,
    NEW.reviewed_by,reviewer,coalesce(NEW.reviewed_at,NEW.created_at),NEW.status='Hazardous') RETURNING id INTO event_id;
  -- Work with an installed push outbox, without requiring deployment of unrelated push features.
  IF TG_OP='UPDATE' AND NEW.reporter_id IS NOT NULL AND to_regprocedure('public.enqueue_push(uuid,text,text,text,jsonb)') IS NOT NULL THEN
    EXECUTE 'SELECT public.enqueue_push($1,$2,$3,$4,$5)' USING NEW.reporter_id,'report-history:'||event_id,
      'Report Status Updated',left(coalesce(nullif(NEW.title,''),'Report #'||NEW.id),100)||E'\nReference: '||NEW.id||E'\nStatus: '||NEW.status||
        E'\nUpdated: '||NEW.reviewed_at::text||E'\nOfficial Notes: '||left(coalesce(NEW.official_notes,'No additional note.'),240),
      jsonb_build_object('kind','report','record_id',NEW.id,'notice_id','report-history:'||event_id,
        'status',NEW.status,'notes',NEW.official_notes,'updated_at',NEW.reviewed_at);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.record_report_status_history() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER record_report_status_history AFTER INSERT OR UPDATE ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.record_report_status_history();
ALTER PUBLICATION supabase_realtime ADD TABLE public.report_status_history;
