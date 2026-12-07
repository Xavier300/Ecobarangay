-- Staff permissions are assigned only through an admin-checked database operation.
CREATE TABLE public.staff_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission text NOT NULL CHECK (permission IN (
    'reports.view', 'reports.manage',
    'schedules.view', 'schedules.manage',
    'announcements.view', 'announcements.manage',
    'cctv.view', 'analytics.view', 'residents.view',
    'compliance.view', 'compliance.manage'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  UNIQUE (user_id, permission)
);

ALTER TABLE public.staff_permissions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.staff_permissions TO authenticated;
GRANT ALL ON public.staff_permissions TO service_role;
CREATE POLICY staff_permissions_read ON public.staff_permissions
  FOR SELECT TO authenticated
  USING (public.account_is_active() AND (
    public.has_role((SELECT auth.uid()), 'admin') OR
    (user_id = (SELECT auth.uid()) AND public.has_role((SELECT auth.uid()), 'staff'))
  ));

CREATE FUNCTION public.has_staff_permission(p_permission text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND public.has_role((SELECT auth.uid()), 'staff')
    AND EXISTS (
      SELECT 1 FROM public.staff_permissions sp
      WHERE sp.user_id = (SELECT auth.uid()) AND sp.permission = p_permission
    );
$$;
REVOKE ALL ON FUNCTION public.has_staff_permission(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_staff_permission(text) TO authenticated;

CREATE FUNCTION public.admin_set_staff_permission(
  p_user_id uuid, p_permission text, p_enabled boolean
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_changed bigint := 0;
BEGIN
  IF (SELECT auth.uid()) IS NULL OR NOT public.has_role((SELECT auth.uid()), 'admin') THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE = '42501';
  END IF;
  IF p_permission IS NULL OR p_permission NOT IN (
    'reports.view', 'reports.manage', 'schedules.view', 'schedules.manage',
    'announcements.view', 'announcements.manage', 'cctv.view', 'analytics.view',
    'residents.view', 'compliance.view', 'compliance.manage'
  ) OR p_enabled IS NULL THEN
    RAISE EXCEPTION 'Invalid staff permission' USING ERRCODE = '22023';
  END IF;
  IF p_user_id IS NULL OR NOT public.has_role(p_user_id, 'staff') THEN
    RAISE EXCEPTION 'Target must be an active staff account' USING ERRCODE = '22023';
  END IF;

  IF p_enabled THEN
    INSERT INTO public.staff_permissions (user_id, permission, created_by)
    VALUES (p_user_id, p_permission, (SELECT auth.uid()))
    ON CONFLICT (user_id, permission) DO NOTHING;
  ELSE
    DELETE FROM public.staff_permissions
    WHERE user_id = p_user_id AND permission = p_permission;
  END IF;
  GET DIAGNOSTICS v_changed = ROW_COUNT;
  IF v_changed > 0 THEN
    INSERT INTO public.system_logs (actor_id, level, category, action, details)
    VALUES ((SELECT auth.uid()), 'INFO', 'User',
      CASE WHEN p_enabled THEN 'Staff permission granted' ELSE 'Staff permission revoked' END,
      jsonb_build_object('user_id', p_user_id, 'permission', p_permission, 'source', 'database'));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_set_staff_permission(uuid,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_staff_permission(uuid,text,boolean) TO authenticated;

;
