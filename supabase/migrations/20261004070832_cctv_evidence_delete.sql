-- Deleting evidence uses the same explicit camera scope as reading/reviewing it.
GRANT DELETE ON public.ai_garbage_detections TO authenticated;
CREATE POLICY ai_garbage_delete ON public.ai_garbage_detections FOR DELETE TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin') OR
    (public.has_official_permission('cctv.view') AND EXISTS (
      SELECT 1 FROM public.cctv_camera_officials a
      WHERE a.camera_id = ai_garbage_detections.camera_id AND a.user_id = (SELECT auth.uid()))));
CREATE POLICY cctv_evidence_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'cctv-evidence' AND EXISTS (
    SELECT 1 FROM public.ai_garbage_detections d WHERE d.snapshot_path = name AND (
      public.has_role((SELECT auth.uid()), 'admin') OR
      (public.has_official_permission('cctv.view') AND EXISTS (
        SELECT 1 FROM public.cctv_camera_officials a
        WHERE a.camera_id = d.camera_id AND a.user_id = (SELECT auth.uid()))))));
