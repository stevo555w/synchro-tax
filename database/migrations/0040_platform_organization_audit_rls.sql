-- Authenticated platform audit reads must use the RLS-aware application pool.
SET LOCAL search_path = public, extensions;

CREATE POLICY fiscal_years_platform_user_read
  ON fiscal_years
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

CREATE POLICY organization_identifiers_platform_user_read
  ON organization_identifiers
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

CREATE POLICY organization_verifications_platform_user_read
  ON organization_verifications
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

CREATE POLICY invitations_platform_user_read
  ON invitations
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));
