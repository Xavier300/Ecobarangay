-- Device registration and a durable push outbox for the Resident/Collector mobile app.
CREATE TABLE public.push_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  expo_push_token text NOT NULL UNIQUE CHECK (expo_push_token ~ '^ExponentPushToken\[[^]]+\]$|^ExpoPushToken\[[^]]+\]$'),
  platform text NOT NULL CHECK (platform IN ('android', 'ios')),
  device_name text,
  app_version text,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_tokens_user_idx ON public.push_tokens(user_id);
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_tokens FROM anon, authenticated;
GRANT ALL ON public.push_tokens TO service_role;

CREATE POLICY push_tokens_own_read ON public.push_tokens FOR SELECT TO authenticated
USING (public.account_is_active() AND user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.register_push_token(
  p_expo_push_token text,
  p_platform text,
  p_device_name text DEFAULT NULL,
  p_app_version text DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_user uuid := (SELECT auth.uid());
BEGIN
  IF v_user IS NULL OR NOT public.account_is_active() OR NOT (
    public.has_role(v_user, 'resident') OR public.has_role(v_user, 'collector')
  ) THEN
    RAISE EXCEPTION 'Resident or Collector access required.' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM public.user_roles WHERE user_id = v_user) <> 1 THEN
    RAISE EXCEPTION 'One mobile role is required.' USING ERRCODE = '42501';
  END IF;
  IF p_platform NOT IN ('android', 'ios') OR p_expo_push_token !~ '^ExponentPushToken\[[^]]+\]$|^ExpoPushToken\[[^]]+\]$' THEN
    RAISE EXCEPTION 'Invalid push token.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.push_tokens(user_id, expo_push_token, platform, device_name, app_version)
  VALUES (v_user, p_expo_push_token, p_platform, nullif(btrim(p_device_name), ''), nullif(btrim(p_app_version), ''))
  ON CONFLICT (expo_push_token) DO UPDATE SET
    user_id = EXCLUDED.user_id,
    platform = EXCLUDED.platform,
    device_name = EXCLUDED.device_name,
    app_version = EXCLUDED.app_version,
    last_seen_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.register_push_token(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_push_token(text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.unregister_push_token(p_expo_push_token text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.push_tokens
  WHERE user_id = (SELECT auth.uid()) AND expo_push_token = p_expo_push_token
$$;
REVOKE ALL ON FUNCTION public.unregister_push_token(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unregister_push_token(text) TO authenticated;

CREATE TABLE public.push_notification_jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recipient_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object'),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  processing_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (recipient_id, event_key)
);
CREATE INDEX push_jobs_claim_idx ON public.push_notification_jobs(status, available_at, id);
ALTER TABLE public.push_notification_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_notification_jobs FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.push_notification_jobs TO service_role;

CREATE TABLE public.push_notification_receipts (
  receipt_id text PRIMARY KEY,
  token_id uuid NOT NULL REFERENCES public.push_tokens(id) ON DELETE CASCADE,
  job_id bigint NOT NULL REFERENCES public.push_notification_jobs(id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
  checked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX push_receipts_due_idx ON public.push_notification_receipts(checked_at, available_at);
ALTER TABLE public.push_notification_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_notification_receipts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.push_notification_receipts TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_push(
  p_recipient uuid,
  p_event_key text,
  p_title text,
  p_body text,
  p_data jsonb DEFAULT '{}'::jsonb
)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.push_notification_jobs(recipient_id, event_key, title, body, data)
  SELECT p_recipient, left(p_event_key, 500), left(p_title, 100), left(p_body, 500),
         coalesce(p_data, '{}'::jsonb) || jsonb_build_object('screen', 'notifications')
  WHERE EXISTS (
    SELECT 1 FROM public.profiles p JOIN public.user_roles r ON r.user_id = p.id
    WHERE p.id = p_recipient AND p.status <> 'Disabled' AND r.role IN ('resident', 'collector')
  )
  ON CONFLICT (recipient_id, event_key) DO NOTHING
$$;
REVOKE ALL ON FUNCTION public.enqueue_push(uuid, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.schedule_collection_date(p_notes text)
RETURNS date LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE parsed jsonb;
BEGIN
  IF p_notes IS NULL THEN RETURN NULL; END IF;
  BEGIN parsed := p_notes::jsonb; EXCEPTION WHEN others THEN RETURN NULL; END;
  IF jsonb_typeof(parsed) = 'object' AND parsed->>'collection_date' ~ '^\d{4}-\d{2}-\d{2}$' THEN
    RETURN (parsed->>'collection_date')::date;
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.schedule_collection_date(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.schedule_collection_date(text) TO service_role;

CREATE OR REPLACE FUNCTION public.queue_announcement_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE recipient record; event text;
BEGIN
  IF NEW.status <> 'Published' OR (TG_OP = 'UPDATE' AND OLD.status = 'Published'
     AND NEW.title IS NOT DISTINCT FROM OLD.title AND NEW.body IS NOT DISTINCT FROM OLD.body
     AND NEW.audience IS NOT DISTINCT FROM OLD.audience AND NEW.waste_types IS NOT DISTINCT FROM OLD.waste_types) THEN
    RETURN NEW;
  END IF;
  event := 'announcement:' || NEW.id || ':' || NEW.updated_at::text;
  FOR recipient IN
    SELECT DISTINCT p.id FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id
    WHERE p.status <> 'Disabled' AND (
      (r.role='collector' AND NEW.audience NOT ILIKE 'Zone:%') OR
      (r.role='resident' AND (NEW.audience NOT ILIKE 'Zone:%' OR
        public.normalized_zone(substring(NEW.audience FROM 6)) = public.normalized_zone(p.zone)))
    )
  LOOP
    PERFORM public.enqueue_push(recipient.id, event, coalesce(nullif(NEW.title,''), 'Barangay announcement'),
      coalesce(nullif(NEW.body,''), 'A new barangay announcement is available.'),
      jsonb_build_object('kind','announcement','record_id',NEW.id,'notice_id','announcement:'||NEW.id));
  END LOOP;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_announcement_push AFTER INSERT OR UPDATE ON public.announcements
FOR EACH ROW EXECUTE FUNCTION public.queue_announcement_push();

CREATE OR REPLACE FUNCTION public.queue_report_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- The report workflow's history trigger owns notification IDs and full review notes.
  IF to_regclass('public.report_status_history') IS NOT NULL THEN RETURN NEW; END IF;
  IF NEW.reporter_id IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.enqueue_push(NEW.reporter_id, 'report:'||NEW.id||':'||NEW.status,
      'Report '||NEW.status,
      CASE WHEN NEW.location IS NULL THEN 'Your illegal dumping report is '||lower(NEW.status)||'.'
           ELSE 'Your illegal dumping report at '||NEW.location||' is '||lower(NEW.status)||'.' END ||
           CASE WHEN NEW.status='Rejected' AND NEW.rejection_reason IS NOT NULL THEN ' Reason: '||NEW.rejection_reason ELSE '' END,
      jsonb_build_object('kind','report','record_id',NEW.id,'notice_id','report:'||NEW.id||':'||NEW.status));
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_report_push AFTER UPDATE OF status ON public.reports
FOR EACH ROW EXECUTE FUNCTION public.queue_report_push();

CREATE OR REPLACE FUNCTION public.queue_compliance_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE recipient record;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.resident_id IS NOT NULL THEN
    PERFORM public.enqueue_push(NEW.resident_id, 'compliance:'||NEW.id||':'||NEW.status,
      'Compliance form '||NEW.status, 'Your Self-Compliance form is '||lower(NEW.status)||'.',
      jsonb_build_object('kind','compliance','record_id',NEW.id,'notice_id','compliance:'||NEW.id||':'||NEW.status));
  ELSIF TG_OP = 'INSERT' AND NEW.status = 'Under Review' THEN
    FOR recipient IN
      SELECT DISTINCT collector_id AS id FROM public.schedules WHERE id=NEW.schedule_id AND collector_id IS NOT NULL
      UNION
      SELECT DISTINCT coverage.collector_id FROM public.collector_zone_assignments coverage
        WHERE NEW.schedule_id IS NULL AND coverage.zone=NEW.collection_zone
      UNION
      SELECT DISTINCT schedule.collector_id FROM public.schedules schedule
        WHERE NEW.schedule_id IS NULL AND schedule.collector_id IS NOT NULL AND schedule.status='Scheduled'
          AND public.normalized_zone(schedule.zone)=NEW.collection_zone
    LOOP
      PERFORM public.enqueue_push(recipient.id, 'collector-compliance:'||NEW.id||':Under Review',
        'Resident compliance form needs review',
        coalesce(NEW.household_address,'A household')||' submitted a waste declaration'||
          CASE WHEN NEW.collection_date IS NOT NULL THEN ' for '||NEW.collection_date ELSE '' END||'.',
        jsonb_build_object('kind','collector-compliance','record_id',NEW.id,
          'notice_id','collector-compliance:'||NEW.id||':Under Review'));
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_compliance_push AFTER INSERT OR UPDATE OF status ON public.compliance_forms
FOR EACH ROW EXECUTE FUNCTION public.queue_compliance_push();

CREATE OR REPLACE FUNCTION public.queue_schedule_change_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE recipient record; event text; description text;
BEGIN
  event := 'schedule-change:'||NEW.id||':'||NEW.updated_at::text;
  description := coalesce(NEW.waste_type,'Waste')||' collection in '||NEW.zone||' is now '||lower(NEW.status)||'.';
  IF NEW.collector_id IS NOT NULL THEN
    PERFORM public.enqueue_push(NEW.collector_id, event, 'Collection assignment updated', description,
      jsonb_build_object('kind','schedule','record_id',NEW.id));
  END IF;
  FOR recipient IN
    SELECT p.id FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id
    WHERE p.status <> 'Disabled' AND r.role='resident'
      AND public.normalized_zone(p.zone)=public.normalized_zone(NEW.zone)
  LOOP
    PERFORM public.enqueue_push(recipient.id, event, 'Collection schedule updated', description,
      jsonb_build_object('kind','schedule','record_id',NEW.id));
  END LOOP;
  RETURN NEW;
END;
$$;
CREATE TRIGGER queue_schedule_change_push AFTER INSERT OR UPDATE ON public.schedules
FOR EACH ROW EXECUTE FUNCTION public.queue_schedule_change_push();

CREATE OR REPLACE FUNCTION public.enqueue_due_schedule_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE route record; recipient record; target_date date; count_added integer := 0; before_count bigint;
BEGIN
  SELECT count(*) INTO before_count FROM public.push_notification_jobs;
  FOR route IN SELECT * FROM public.schedules WHERE status='Scheduled' LOOP
    FOR target_date IN SELECT d::date FROM generate_series(
      (now() AT TIME ZONE 'Asia/Manila')::date,
      (now() AT TIME ZONE 'Asia/Manila')::date + 1,
      interval '1 day') d
    LOOP
      IF coalesce(public.schedule_collection_date(route.notes)=target_date,
        trim(route.day_of_week)=to_char(target_date,'Dy')) THEN
        IF route.collector_id IS NOT NULL THEN
          PERFORM public.enqueue_push(route.collector_id, 'collector:'||route.id||':'||target_date,
            CASE WHEN target_date=(now() AT TIME ZONE 'Asia/Manila')::date THEN 'Assigned collection today' ELSE 'Assigned collection tomorrow' END,
            route.zone||' · '||route.waste_type,
            jsonb_build_object('kind','schedule','record_id',route.id,'notice_id','collector:'||route.id||':'||target_date));
        END IF;
        FOR recipient IN SELECT p.id FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id
          WHERE p.status <> 'Disabled' AND r.role='resident'
            AND public.normalized_zone(p.zone)=public.normalized_zone(route.zone)
        LOOP
          PERFORM public.enqueue_push(recipient.id, 'schedule:'||route.id||':'||target_date,
            CASE WHEN target_date=(now() AT TIME ZONE 'Asia/Manila')::date THEN 'Collection today' ELSE 'Collection tomorrow' END,
            route.waste_type||' collection in '||route.zone||coalesce(' at '||left(route.time_start::text,5), '')||'.',
            jsonb_build_object('kind','schedule','record_id',route.id,'notice_id','schedule:'||route.id||':'||target_date));
        END LOOP;
      END IF;
    END LOOP;
  END LOOP;
  SELECT count(*)-before_count INTO count_added FROM public.push_notification_jobs;
  RETURN count_added;
END;
$$;
REVOKE ALL ON FUNCTION public.enqueue_due_schedule_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_due_schedule_reminders() TO service_role;

CREATE OR REPLACE FUNCTION public.claim_push_jobs(p_limit integer DEFAULT 100)
RETURNS SETOF public.push_notification_jobs LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN QUERY
  WITH claimed AS (
    SELECT id FROM public.push_notification_jobs
    WHERE attempts < 5 AND available_at <= now() AND (
      status='pending' OR (status='processing' AND processing_at < now()-interval '10 minutes')
    ) ORDER BY id FOR UPDATE SKIP LOCKED LIMIT least(greatest(p_limit,1),100)
  )
  UPDATE public.push_notification_jobs jobs SET status='processing', processing_at=now(), attempts=attempts+1
  FROM claimed WHERE jobs.id=claimed.id RETURNING jobs.*;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_push_jobs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_jobs(integer) TO service_role;

-- Internal trigger functions are not public RPC endpoints.
REVOKE ALL ON FUNCTION public.queue_announcement_push() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.queue_report_push() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.queue_compliance_push() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.queue_schedule_change_push() FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.push_notification_jobs_id_seq TO service_role;
