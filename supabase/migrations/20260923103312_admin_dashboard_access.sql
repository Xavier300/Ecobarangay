-- System audit logs belong to the admin dashboard only.
DROP POLICY IF EXISTS logs_admin_read ON public.system_logs;
CREATE POLICY logs_admin_read ON public.system_logs
FOR SELECT TO authenticated
USING (public.has_role((SELECT auth.uid()), 'admin'));
