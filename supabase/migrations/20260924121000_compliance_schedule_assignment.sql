-- Link each household declaration to the scheduled route it prepares for.
ALTER TABLE public.compliance_forms
  ADD COLUMN IF NOT EXISTS schedule_id uuid REFERENCES public.schedules(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS compliance_forms_schedule_id_idx
  ON public.compliance_forms (schedule_id)
  WHERE schedule_id IS NOT NULL;

CREATE POLICY compliance_collector_route_read ON public.compliance_forms
  FOR SELECT TO authenticated
  USING (
    public.account_is_active()
    AND public.has_role((SELECT auth.uid()), 'collector')
    AND EXISTS (
      SELECT 1 FROM public.schedules AS assigned
      WHERE assigned.id = compliance_forms.schedule_id
        AND assigned.collector_id = (SELECT auth.uid())
    )
  );
