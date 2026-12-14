-- Allow platform auditors to read administrative organization links.
-- Tenant isolation and all mutation policies remain unchanged.
BEGIN;

SET LOCAL search_path = public, extensions;

CREATE POLICY organization_authorities_platform_user_read
  ON public.organization_authorities
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

CREATE POLICY organization_identifiers_platform_user_read
  ON public.organization_identifiers
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

CREATE POLICY organization_regime_assignments_platform_user_read
  ON public.organization_regime_assignments
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

COMMIT;
