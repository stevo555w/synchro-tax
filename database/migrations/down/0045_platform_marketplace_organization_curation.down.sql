SET LOCAL search_path = public, extensions;

DROP POLICY IF EXISTS organizations_platform_marketplace_update
  ON organizations;

DROP POLICY IF EXISTS organizations_platform_marketplace_read
  ON organizations;
