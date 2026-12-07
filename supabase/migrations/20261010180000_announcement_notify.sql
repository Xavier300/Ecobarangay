-- Intentional resends use a durable, private attempt ledger, including zero-recipient sends.
CREATE TABLE public.announcement_push_attempts (
  attempt_id uuid PRIMARY KEY,
  announcement_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  eligible_accounts integer NOT NULL DEFAULT 0,
  registered_accounts integer NOT NULL DEFAULT 0,
  jobs_queued integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.announcement_push_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.announcement_push_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.announcement_push_attempts TO service_role;

CREATE FUNCTION public.notify_published_announcement(p_announcement_id uuid, p_attempt_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := (SELECT auth.uid());
  v_notice public.announcements%ROWTYPE;
  v_attempt public.announcement_push_attempts%ROWTYPE;
  v_recipient record;
  v_eligible integer := 0;
  v_registered integer := 0;
  v_jobs integer := 0;
  v_event text;
BEGIN
  IF v_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=v_actor AND status='Active')
     OR (SELECT count(*) FROM public.user_roles WHERE user_id=v_actor) <> 1
     OR NOT (public.has_role(v_actor,'admin') OR public.has_official_permission('announcements.manage')) THEN
    RAISE EXCEPTION 'Active announcement manager access required.' USING ERRCODE='42501';
  END IF;
  IF p_announcement_id IS NULL OR p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'Announcement and attempt IDs are required.' USING ERRCODE='22023';
  END IF;
  -- Serializes concurrent retries even if no eligible recipients exist.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_attempt_id::text,0));
  SELECT * INTO v_notice FROM public.announcements WHERE id=p_announcement_id FOR SHARE;
  IF NOT FOUND OR v_notice.status <> 'Published' THEN
    RAISE EXCEPTION 'Only an existing published announcement can be notified.' USING ERRCODE='22023';
  END IF;
  SELECT * INTO v_attempt FROM public.announcement_push_attempts WHERE attempt_id=p_attempt_id;
  IF FOUND THEN
    IF v_attempt.actor_id <> v_actor OR v_attempt.announcement_id <> p_announcement_id THEN
      RAISE EXCEPTION 'Attempt ID already belongs to another request.' USING ERRCODE='22023';
    END IF;
    RETURN jsonb_build_object('eligible_accounts',v_attempt.eligible_accounts,
      'registered_accounts',v_attempt.registered_accounts,'jobs_queued',v_attempt.jobs_queued,'already_accepted',true);
  END IF;
  v_event := 'announcement-notify:'||p_announcement_id||':'||p_attempt_id;
  FOR v_recipient IN
    SELECT p.id, EXISTS(SELECT 1 FROM public.push_tokens t WHERE t.user_id=p.id) AS registered
    FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id
    WHERE p.status='Active' AND r.role IN ('resident','collector')
      AND (SELECT count(*) FROM public.user_roles roles WHERE roles.user_id=p.id)=1
      AND ((r.role='collector' AND v_notice.audience NOT ILIKE 'Zone:%')
        OR (r.role='resident' AND (v_notice.audience NOT ILIKE 'Zone:%'
          OR public.normalized_zone(substring(v_notice.audience FROM 6))=public.normalized_zone(p.zone))))
  LOOP
    v_eligible := v_eligible + 1;
    IF v_recipient.registered THEN v_registered := v_registered + 1; END IF;
    PERFORM public.enqueue_push(v_recipient.id,v_event,
      coalesce(nullif(v_notice.title,''),'Barangay announcement'),
      coalesce(nullif(v_notice.body,''),'A barangay announcement is available.'),
      jsonb_build_object('kind','announcement','record_id',v_notice.id,'notice_id','announcement:'||v_notice.id));
  END LOOP;
  SELECT count(*) INTO v_jobs FROM public.push_notification_jobs WHERE event_key=v_event;
  INSERT INTO public.announcement_push_attempts(attempt_id,announcement_id,actor_id,eligible_accounts,registered_accounts,jobs_queued)
    VALUES(p_attempt_id,p_announcement_id,v_actor,v_eligible,v_registered,v_jobs);
  INSERT INTO public.system_logs(actor_id,level,category,action,details)
    VALUES(v_actor,'INFO','Announcement','Announcement push queued',jsonb_build_object(
      'record_id',p_announcement_id,'attempt_id',p_attempt_id,'eligible_accounts',v_eligible,
      'registered_accounts',v_registered,'jobs_queued',v_jobs,'source','database'));
  RETURN jsonb_build_object('eligible_accounts',v_eligible,'registered_accounts',v_registered,
    'jobs_queued',v_jobs,'already_accepted',false);
END;
$$;
REVOKE ALL ON FUNCTION public.notify_published_announcement(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_published_announcement(uuid,uuid) TO authenticated;