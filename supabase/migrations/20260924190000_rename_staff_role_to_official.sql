-- Rename the internal official role and related database objects.
-- Historical migrations intentionally retain the old names so existing migration
-- histories remain reproducible; this migration is the forward transition.

ALTER TYPE public.app_role RENAME VALUE 'staff' TO 'official';

UPDATE public.profiles
SET position = 'barangay_official'
WHERE position = 'barangay_staff';

DO $$
BEGIN
  IF to_regclass('public.staff_permissions') IS NOT NULL THEN
    ALTER TABLE public.staff_permissions RENAME TO official_permissions;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = to_regclass('public.official_permissions')
      AND conname = 'staff_permissions_pkey'
  ) THEN
    ALTER TABLE public.official_permissions
      RENAME CONSTRAINT staff_permissions_pkey TO official_permissions_pkey;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = to_regclass('public.official_permissions')
      AND conname = 'staff_permissions_user_id_permission_key'
  ) THEN
    ALTER TABLE public.official_permissions
      RENAME CONSTRAINT staff_permissions_user_id_permission_key
      TO official_permissions_user_id_permission_key;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = to_regclass('public.official_permissions')
      AND conname = 'staff_permissions_user_id_fkey'
  ) THEN
    ALTER TABLE public.official_permissions
      RENAME CONSTRAINT staff_permissions_user_id_fkey
      TO official_permissions_user_id_fkey;
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = to_regclass('public.official_permissions')
      AND conname = 'staff_permissions_created_by_fkey'
  ) THEN
    ALTER TABLE public.official_permissions
      RENAME CONSTRAINT staff_permissions_created_by_fkey
      TO official_permissions_created_by_fkey;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policy
    WHERE polrelid = to_regclass('public.official_permissions')
      AND polname = 'staff_permissions_read'
  ) THEN
    ALTER POLICY staff_permissions_read ON public.official_permissions
      RENAME TO official_permissions_read;
  END IF;
  IF to_regprocedure('public.has_staff_permission(text)') IS NOT NULL THEN
    ALTER FUNCTION public.has_staff_permission(text)
      RENAME TO has_official_permission;
  END IF;
  IF to_regprocedure('public.admin_set_staff_permission(uuid,text,boolean)') IS NOT NULL THEN
    ALTER FUNCTION public.admin_set_staff_permission(uuid, text, boolean)
      RENAME TO admin_set_official_permission;
  END IF;
  IF to_regprocedure('public.admin_set_staff_position(uuid,text)') IS NOT NULL THEN
    ALTER FUNCTION public.admin_set_staff_position(uuid, text)
      RENAME TO admin_set_official_position;
  END IF;
END
$$;

-- storage.objects is owned by Supabase's managed supabase_storage_admin role,
-- which the linked migration role cannot assume. Keep the historical policy
-- name; ALTER TYPE RENAME VALUE updates its parsed role expression to official.

-- PostgreSQL updates stored enum rows and parsed policy expressions when an enum
-- label is renamed. Function bodies are stored as source text, so recreate every
-- affected public function with the new role, object, RPC, message, and position
-- identifiers after the schema renames above.
DO $$
DECLARE
  routine record;
  definition text;
BEGIN
  FOR routine IN
    SELECT p.oid
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind = 'f'
      AND pg_get_functiondef(p.oid) ILIKE '%staff%'
  LOOP
    definition := pg_get_functiondef(routine.oid);
    definition := replace(definition, 'staff', 'official');
    definition := replace(definition, 'Staff', 'Official');
    EXECUTE definition;
  END LOOP;
END
$$;

DO $$
BEGIN
  IF to_regclass('public.official_permissions') IS NOT NULL THEN
    COMMENT ON TABLE public.official_permissions IS
      'Optional granular permissions assigned to official accounts.';
  END IF;
END
$$;