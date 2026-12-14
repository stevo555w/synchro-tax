DROP POLICY IF EXISTS roles_platform_update ON roles;
DROP POLICY IF EXISTS roles_platform_insert ON roles;
REVOKE UPDATE (label) ON roles FROM guc_app;
GRANT UPDATE ON roles TO guc_app;

DROP POLICY IF EXISTS role_permissions_platform_delete ON role_permissions;
DROP POLICY IF EXISTS role_permissions_platform_insert ON role_permissions;
DROP POLICY IF EXISTS role_permissions_read ON role_permissions;
CREATE POLICY app_full_access
  ON role_permissions
  TO guc_app
  USING (true)
  WITH CHECK (true);
REVOKE INSERT, UPDATE, DELETE ON role_permissions FROM guc_app;

DROP FUNCTION app_has_platform_permission(text);
