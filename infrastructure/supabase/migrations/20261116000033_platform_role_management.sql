-- Allow platform administrators to manage role labels and assigned permissions.
-- Role identity columns and system-role deletion remain protected by grants/RLS.
SET LOCAL search_path = public, extensions;

CREATE FUNCTION app_has_platform_permission(p_permission_code text)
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

-- The previous full-access policy was paired with revoked table privileges.
-- Replace it before restoring only the DML needed for permission management.
DROP POLICY IF EXISTS app_full_access ON role_permissions;
CREATE POLICY role_permissions_read
  ON role_permissions
  FOR SELECT
  TO guc_app
  USING (true);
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

REVOKE INSERT, UPDATE, DELETE ON role_permissions FROM guc_app;
GRANT INSERT, DELETE ON role_permissions TO guc_app;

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

REVOKE UPDATE ON roles FROM guc_app;
GRANT UPDATE (label) ON roles TO guc_app;
