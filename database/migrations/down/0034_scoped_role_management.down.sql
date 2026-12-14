SET LOCAL search_path = public, extensions;

DROP POLICY IF EXISTS role_permissions_organization_delete ON role_permissions;
DROP POLICY IF EXISTS role_permissions_organization_insert ON role_permissions;
DROP POLICY IF EXISTS role_permissions_platform_delete ON role_permissions;
DROP POLICY IF EXISTS role_permissions_platform_insert ON role_permissions;

CREATE POLICY role_permissions_platform_insert
  ON role_permissions
  FOR INSERT
  TO guc_app
  WITH CHECK (app_has_platform_permission('platform.manage_users'));
CREATE POLICY role_permissions_platform_delete
  ON role_permissions
  FOR DELETE
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

DROP POLICY IF EXISTS roles_organization_delete ON roles;
DROP POLICY IF EXISTS roles_organization_update ON roles;
DROP POLICY IF EXISTS roles_organization_insert ON roles;
DROP POLICY IF EXISTS roles_platform_update ON roles;
DROP POLICY IF EXISTS roles_platform_insert ON roles;

CREATE POLICY own_custom_roles_write
  ON roles
  FOR ALL
  USING (organization_id = ANY (app_organization_ids()))
  WITH CHECK (organization_id = ANY (app_organization_ids()));
CREATE POLICY roles_platform_insert
  ON roles
  FOR INSERT
  TO guc_app
  WITH CHECK (app_has_platform_permission('platform.manage_users'));
CREATE POLICY roles_platform_update
  ON roles
  FOR UPDATE
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'))
  WITH CHECK (app_has_platform_permission('platform.manage_users'));

DROP FUNCTION app_has_organization_permission(text, uuid);

CREATE OR REPLACE FUNCTION app_has_platform_permission(p_permission_code text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT app_user_id() IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM platform_role_assignments pra
         JOIN role_permissions rp ON rp.role_id = pra.role_id
         JOIN permissions p ON p.code = rp.permission_code
        WHERE pra.user_id = app_user_id()
          AND pra.revoked_at IS NULL
          AND rp.permission_code = p_permission_code
          AND p.scope_kind = 'platform'
     );
$$;

REVOKE ALL ON FUNCTION app_has_platform_permission(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_has_platform_permission(text) TO guc_app;
