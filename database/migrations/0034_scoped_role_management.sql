-- Keep platform role administration separate from organization role management.
SET LOCAL search_path = public, extensions;

CREATE OR REPLACE FUNCTION app_has_platform_permission(p_permission_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET row_security = off
AS $$
  SELECT public.app_user_id() IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM public.platform_role_assignments pra
         JOIN public.role_permissions rp ON rp.role_id = pra.role_id
         JOIN public.permissions p ON p.code = rp.permission_code
        WHERE pra.user_id = public.app_user_id()
          AND pra.revoked_at IS NULL
          AND rp.permission_code = p_permission_code
          AND p.scope_kind = 'platform'
     );
$$;

CREATE FUNCTION app_has_organization_permission(
  p_permission_code text,
  p_organization_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET row_security = off
AS $$
  SELECT public.app_user_id() IS NOT NULL
     AND p_organization_id = ANY (public.app_organization_ids())
     AND EXISTS (
       SELECT 1
         FROM public.v_user_effective_permissions effective
        WHERE effective.user_id = public.app_user_id()
          AND effective.organization_id = p_organization_id
          AND effective.permission_code = p_permission_code
     );
$$;

REVOKE ALL ON FUNCTION app_has_platform_permission(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_has_platform_permission(text) TO guc_app;
REVOKE ALL ON FUNCTION app_has_organization_permission(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_has_organization_permission(text, uuid) TO guc_app;

DROP POLICY IF EXISTS roles_platform_insert ON roles;
DROP POLICY IF EXISTS roles_platform_update ON roles;
DROP POLICY IF EXISTS own_custom_roles_write ON roles;

CREATE POLICY roles_platform_insert
  ON roles
  FOR INSERT
  TO guc_app
  WITH CHECK (
    is_system
    AND organization_id IS NULL
    AND app_has_platform_permission('platform.manage_users')
  );

CREATE POLICY roles_platform_update
  ON roles
  FOR UPDATE
  TO guc_app
  USING (
    is_system
    AND organization_id IS NULL
    AND app_has_platform_permission('platform.manage_users')
  )
  WITH CHECK (
    is_system
    AND organization_id IS NULL
    AND app_has_platform_permission('platform.manage_users')
  );

CREATE POLICY roles_organization_insert
  ON roles
  FOR INSERT
  TO guc_app
  WITH CHECK (
    NOT is_system
    AND scope_kind = 'organization'
    AND organization_id = ANY (app_organization_ids())
    AND app_has_organization_permission('members.manage', organization_id)
  );

CREATE POLICY roles_organization_update
  ON roles
  FOR UPDATE
  TO guc_app
  USING (
    NOT is_system
    AND scope_kind = 'organization'
    AND organization_id = ANY (app_organization_ids())
    AND app_has_organization_permission('members.manage', organization_id)
  )
  WITH CHECK (
    NOT is_system
    AND scope_kind = 'organization'
    AND organization_id = ANY (app_organization_ids())
    AND app_has_organization_permission('members.manage', organization_id)
  );

CREATE POLICY roles_organization_delete
  ON roles
  FOR DELETE
  TO guc_app
  USING (
    NOT is_system
    AND scope_kind = 'organization'
    AND organization_id = ANY (app_organization_ids())
    AND app_has_organization_permission('members.manage', organization_id)
  );

DROP POLICY IF EXISTS role_permissions_platform_insert ON role_permissions;
DROP POLICY IF EXISTS role_permissions_platform_delete ON role_permissions;
DROP POLICY IF EXISTS role_permissions_organization_insert ON role_permissions;
DROP POLICY IF EXISTS role_permissions_organization_delete ON role_permissions;

CREATE POLICY role_permissions_platform_insert
  ON role_permissions
  FOR INSERT
  TO guc_app
  WITH CHECK (
    app_has_platform_permission('platform.manage_users')
    AND EXISTS (
      SELECT 1
        FROM roles r
        JOIN permissions p ON p.code = role_permissions.permission_code
       WHERE r.id = role_permissions.role_id
         AND r.is_system
         AND r.organization_id IS NULL
         AND r.scope_kind = p.scope_kind
    )
  );

CREATE POLICY role_permissions_platform_delete
  ON role_permissions
  FOR DELETE
  TO guc_app
  USING (
    app_has_platform_permission('platform.manage_users')
    AND EXISTS (
      SELECT 1
        FROM roles r
        JOIN permissions p ON p.code = role_permissions.permission_code
       WHERE r.id = role_permissions.role_id
         AND r.is_system
         AND r.organization_id IS NULL
         AND r.scope_kind = p.scope_kind
    )
  );

CREATE POLICY role_permissions_organization_insert
  ON role_permissions
  FOR INSERT
  TO guc_app
  WITH CHECK (
    EXISTS (
      SELECT 1
        FROM roles r
        JOIN permissions p ON p.code = role_permissions.permission_code
       WHERE r.id = role_permissions.role_id
         AND NOT r.is_system
         AND r.scope_kind = 'organization'
         AND p.scope_kind = 'organization'
         AND r.organization_id = ANY (app_organization_ids())
         AND app_has_organization_permission('members.manage', r.organization_id)
    )
  );

CREATE POLICY role_permissions_organization_delete
  ON role_permissions
  FOR DELETE
  TO guc_app
  USING (
    EXISTS (
      SELECT 1
        FROM roles r
        JOIN permissions p ON p.code = role_permissions.permission_code
       WHERE r.id = role_permissions.role_id
         AND NOT r.is_system
         AND r.scope_kind = 'organization'
         AND p.scope_kind = 'organization'
         AND r.organization_id = ANY (app_organization_ids())
         AND app_has_organization_permission('members.manage', r.organization_id)
    )
  );
