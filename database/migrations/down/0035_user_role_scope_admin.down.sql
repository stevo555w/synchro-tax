SET LOCAL search_path = public, extensions;

DROP INDEX IF EXISTS platform_role_assignments_one_active_per_user_key;

CREATE UNIQUE INDEX platform_role_assignments_active_key
  ON platform_role_assignments (user_id, role_id)
  WHERE revoked_at IS NULL;

DROP POLICY IF EXISTS roles_platform_user_read ON roles;
DROP POLICY IF EXISTS organizations_platform_user_read ON organizations;
DROP POLICY IF EXISTS access_grants_platform_user_read ON access_grants;
DROP POLICY IF EXISTS organization_memberships_platform_user_read
  ON organization_memberships;
