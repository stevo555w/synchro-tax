SET LOCAL search_path = public, extensions;

DROP TRIGGER IF EXISTS organization_regime_assignment_country_guard
  ON public.organization_regime_assignments;
DROP FUNCTION IF EXISTS public.organization_regime_assignment_country_guard();

DROP TRIGGER IF EXISTS tax_regimes_country_immutable ON public.tax_regimes;
DROP FUNCTION IF EXISTS public.tax_regimes_country_immutable();

DROP TRIGGER IF EXISTS tax_regimes_set_updated_at ON public.tax_regimes;
DROP FUNCTION IF EXISTS public.tax_regimes_set_updated_at();

DROP POLICY IF EXISTS tax_regimes_platform_manage ON public.tax_regimes;
DROP POLICY IF EXISTS tax_regimes_authenticated_read ON public.tax_regimes;
CREATE POLICY app_full_access
  ON public.tax_regimes
  TO guc_app
  USING (true)
  WITH CHECK (true);

DROP INDEX IF EXISTS public.tax_regimes_country_active_created_idx;

ALTER TABLE public.tax_regimes
  DROP CONSTRAINT IF EXISTS tax_regimes_description_length,
  DROP CONSTRAINT IF EXISTS tax_regimes_label_nonempty,
  DROP COLUMN IF EXISTS updated_at,
  DROP COLUMN IF EXISTS is_active,
  DROP COLUMN IF EXISTS country_code;

COMMENT ON TABLE public.tax_regimes IS
  'Régimes fiscaux du référentiel. Vide : aucun régime n''est inventé (D-007).';
