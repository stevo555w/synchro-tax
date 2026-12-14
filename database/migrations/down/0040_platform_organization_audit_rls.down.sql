SET LOCAL search_path = public, extensions;

DROP POLICY IF EXISTS fiscal_years_platform_user_read ON fiscal_years;
DROP POLICY IF EXISTS organization_identifiers_platform_user_read
  ON organization_identifiers;
DROP POLICY IF EXISTS organization_verifications_platform_user_read
  ON organization_verifications;
DROP POLICY IF EXISTS invitations_platform_user_read ON invitations;
