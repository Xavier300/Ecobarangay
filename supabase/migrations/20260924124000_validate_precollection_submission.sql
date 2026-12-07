-- Enforce that new declarations refer to a scheduled, upcoming collection.
CREATE OR REPLACE FUNCTION public.validate_precollection_submission()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  route record;
  metadata jsonb := '{}'::jsonb;
  weekday text;
  local_now timestamp := now() AT TIME ZONE 'Asia/Manila';
BEGIN
  IF NEW.collection_date IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.schedule_id IS NULL THEN
    RAISE EXCEPTION 'Choose a scheduled collection before submitting.';
  END IF;
  IF NEW.collection_date < local_now::date THEN
    RAISE EXCEPTION 'The collection date has already passed.';
  END IF;

  SELECT day_of_week, status, notes, time_start INTO route
  FROM public.schedules WHERE id = NEW.schedule_id;
  IF NOT FOUND OR route.status <> 'Scheduled' THEN
    RAISE EXCEPTION 'This collection is no longer scheduled.';
  END IF;
  BEGIN
    metadata := COALESCE(route.notes, '{}')::jsonb;
  EXCEPTION WHEN invalid_text_representation THEN
    metadata := '{}'::jsonb;
  END;
  weekday := CASE extract(dow FROM NEW.collection_date)::integer
    WHEN 0 THEN 'Sun' WHEN 1 THEN 'Mon' WHEN 2 THEN 'Tue'
    WHEN 3 THEN 'Wed' WHEN 4 THEN 'Thu' WHEN 5 THEN 'Fri'
    ELSE 'Sat' END;
  IF metadata->>'collection_date' IS NOT NULL AND metadata->>'collection_date' <> NEW.collection_date::text THEN
    RAISE EXCEPTION 'Choose the date assigned to this collection.';
  END IF;
  IF route.day_of_week <> weekday THEN
    RAISE EXCEPTION 'The selected date does not match the collection schedule.';
  END IF;
  IF NEW.collection_date = local_now::date AND route.time_start IS NOT NULL AND route.time_start <= local_now::time THEN
    RAISE EXCEPTION 'Submit the form before collection begins.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_precollection_submission_insert ON public.compliance_forms;
CREATE TRIGGER validate_precollection_submission_insert
BEFORE INSERT ON public.compliance_forms
FOR EACH ROW EXECUTE FUNCTION public.validate_precollection_submission();
