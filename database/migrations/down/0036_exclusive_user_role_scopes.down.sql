DROP TRIGGER IF EXISTS organization_memberships_exclusive_role_scope
  ON organization_memberships;
DROP TRIGGER IF EXISTS access_grants_exclusive_scope ON access_grants;
DROP TRIGGER IF EXISTS platform_role_assignments_exclusive_scope
  ON platform_role_assignments;
DROP FUNCTION IF EXISTS enforce_exclusive_user_role_scope();

DROP POLICY IF EXISTS roles_platform_insert ON roles;
CREATE POLICY roles_platform_insert
  ON roles
  FOR INSERT
  TO guc_app
  WITH CHECK (
    is_system
    AND organization_id IS NULL
    AND app_has_platform_permission('platform.manage_users')
  );
