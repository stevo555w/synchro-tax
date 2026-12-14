BEGIN;

SET LOCAL search_path = public, extensions;

DROP POLICY IF EXISTS organization_authorities_platform_user_read
  ON public.organization_authorities;

DROP POLICY IF EXISTS organization_identifiers_platform_user_read
  ON public.organization_identifiers;

DROP POLICY IF EXISTS organization_regime_assignments_platform_user_read
  ON public.organization_regime_assignments;

COMMIT;
