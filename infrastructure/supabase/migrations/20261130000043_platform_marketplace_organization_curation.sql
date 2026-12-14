-- Allow platform marketplace curators to update organization curation fields.
SET LOCAL search_path = public, extensions;

CREATE POLICY organizations_platform_marketplace_read
  ON organizations
  FOR SELECT
  TO guc_app
  USING (
    closed_at IS NULL
    AND app_has_platform_permission('platform.manage_marketplace')
  );

CREATE POLICY organizations_platform_marketplace_update
  ON organizations
  FOR UPDATE
  TO guc_app
  USING (
    closed_at IS NULL
    AND app_has_platform_permission('platform.manage_marketplace')
  )
  WITH CHECK (
    closed_at IS NULL
    AND app_has_platform_permission('platform.manage_marketplace')
  );
