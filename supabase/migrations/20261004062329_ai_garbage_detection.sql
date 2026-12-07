-- Independent garbage observations; never creates an illegal-dumping report.
CREATE TABLE public.cctv_cameras (
  id text PRIMARY KEY CHECK (id ~ '^cam-0[1-6]$'),
  name text NOT NULL,
  location text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.cctv_camera_officials (
  camera_id text NOT NULL REFERENCES public.cctv_cameras(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  PRIMARY KEY (camera_id, user_id)
);
CREATE TABLE public.ai_garbage_detections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_id text NOT NULL REFERENCES public.cctv_cameras(id),
  class_name text NOT NULL DEFAULT 'trash' CHECK (class_name = 'trash'),
  confidence double precision NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  snapshot_path text NOT NULL UNIQUE,
  boxes jsonb NOT NULL CHECK (jsonb_typeof(boxes) = 'array'),
  detected_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'verified', 'false_positive', 'resolved')),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (snapshot_path = camera_id || '/' || id::text || '.jpg')
);
CREATE INDEX ai_garbage_camera_time ON public.ai_garbage_detections(camera_id, detected_at DESC);
ALTER TABLE public.cctv_cameras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cctv_camera_officials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_garbage_detections ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.cctv_cameras, public.cctv_camera_officials, public.ai_garbage_detections TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.cctv_cameras, public.cctv_camera_officials TO authenticated;
GRANT UPDATE (status) ON public.ai_garbage_detections TO authenticated;
GRANT ALL ON public.cctv_cameras, public.cctv_camera_officials, public.ai_garbage_detections TO service_role;
CREATE POLICY cctv_assignment_read ON public.cctv_camera_officials FOR SELECT TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin') OR
    (user_id = (SELECT auth.uid()) AND public.has_official_permission('cctv.view')));
CREATE POLICY cctv_assignment_admin ON public.cctv_camera_officials FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin')) WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY cctv_camera_read ON public.cctv_cameras FOR SELECT TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin') OR
    (public.has_official_permission('cctv.view') AND EXISTS (
      SELECT 1 FROM public.cctv_camera_officials a WHERE a.camera_id = id AND a.user_id = (SELECT auth.uid()))));
CREATE POLICY cctv_camera_admin ON public.cctv_cameras FOR ALL TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin')) WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
CREATE POLICY ai_garbage_read ON public.ai_garbage_detections FOR SELECT TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin') OR
    (public.has_official_permission('cctv.view') AND EXISTS (
      SELECT 1 FROM public.cctv_camera_officials a
      WHERE a.camera_id = ai_garbage_detections.camera_id AND a.user_id = (SELECT auth.uid()))));
CREATE POLICY ai_garbage_review ON public.ai_garbage_detections FOR UPDATE TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin') OR
    (public.has_official_permission('cctv.view') AND EXISTS (
      SELECT 1 FROM public.cctv_camera_officials a
      WHERE a.camera_id = ai_garbage_detections.camera_id AND a.user_id = (SELECT auth.uid()))))
  WITH CHECK (public.has_role((SELECT auth.uid()), 'admin') OR
    (public.has_official_permission('cctv.view') AND EXISTS (
      SELECT 1 FROM public.cctv_camera_officials a
      WHERE a.camera_id = ai_garbage_detections.camera_id AND a.user_id = (SELECT auth.uid()))));
CREATE FUNCTION public.guard_ai_garbage_review() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.reviewed_by := (SELECT auth.uid());
    NEW.reviewed_at := now();
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_garbage_review_guard BEFORE UPDATE ON public.ai_garbage_detections
  FOR EACH ROW EXECUTE FUNCTION public.guard_ai_garbage_review();
INSERT INTO storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  VALUES ('cctv-evidence', 'cctv-evidence', false, 5242880, ARRAY['image/jpeg']);
CREATE POLICY cctv_evidence_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'cctv-evidence' AND EXISTS (
    SELECT 1 FROM public.ai_garbage_detections d WHERE d.snapshot_path = name AND (
      public.has_role((SELECT auth.uid()), 'admin') OR
      (public.has_official_permission('cctv.view') AND EXISTS (
        SELECT 1 FROM public.cctv_camera_officials a
        WHERE a.camera_id = d.camera_id AND a.user_id = (SELECT auth.uid()))))));
-- No client insert/delete policy: only the trusted bridge writes evidence/events.
