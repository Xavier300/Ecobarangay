-- All current and future active Collectors review the barangay's Zone 1-6 forms.
-- Keep the existing signature: SELECT/UPDATE policies and review guards use it.
CREATE OR REPLACE FUNCTION public.collector_can_review_compliance(p_schedule_id uuid, p_zone text)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.account_is_active()
    AND public.has_role((SELECT auth.uid()), 'collector')
    AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = (SELECT auth.uid()) AND p.status = 'Active')
    AND (SELECT count(*) FROM public.user_roles r WHERE r.user_id = (SELECT auth.uid())) = 1
    AND coalesce(p_zone ~ '^zone [1-6]$', false);
$$;
REVOKE ALL ON FUNCTION public.collector_can_review_compliance(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.collector_can_review_compliance(uuid, text) TO authenticated, service_role;

-- Match push recipients to the inbox rule; existing jobs are not resent.
CREATE OR REPLACE FUNCTION public.queue_compliance_push()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE recipient record;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.resident_id IS NOT NULL THEN
    PERFORM public.enqueue_push(NEW.resident_id, 'compliance:'||NEW.id||':'||NEW.status,
      'Compliance form '||NEW.status, 'Your Self-Compliance form is '||lower(NEW.status)||'.',
      jsonb_build_object('kind','compliance','record_id',NEW.id,'notice_id','compliance:'||NEW.id||':'||NEW.status));
  ELSIF TG_OP = 'INSERT' AND NEW.status = 'Under Review' AND NEW.collection_zone ~ '^zone [1-6]$' THEN
    FOR recipient IN
      SELECT p.id FROM public.profiles p JOIN public.user_roles r ON r.user_id=p.id
      WHERE p.status='Active' AND r.role='collector'
        AND (SELECT count(*) FROM public.user_roles roles WHERE roles.user_id=p.id)=1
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
REVOKE ALL ON FUNCTION public.queue_compliance_push() FROM PUBLIC, anon, authenticated;
