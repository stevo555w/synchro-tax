-- Add jurisdiction and lifecycle metadata to the tax-regime reference
-- catalogue, then restrict mutations to authorized platform validators.
SET LOCAL search_path = public, extensions;

ALTER TABLE public.tax_regimes
  ADD COLUMN country_code char(2) REFERENCES public.countries (code),
  ADD COLUMN is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT tax_regimes_label_nonempty
    CHECK (char_length(btrim(label)) BETWEEN 1 AND 200),
  ADD CONSTRAINT tax_regimes_description_length
    CHECK (description IS NULL OR char_length(description) <= 2000);

COMMENT ON TABLE public.tax_regimes IS
  'Référentiel de régimes fiscaux, globaux ou associés à un pays. Les régimes sont administrés par la plateforme; aucun régime ni taux n’est inventé ou seedé.';
COMMENT ON COLUMN public.tax_regimes.country_code IS
  'Pays ISO 3166-1 alpha-2 concerné; NULL désigne un régime supranational ou partagé.';
COMMENT ON COLUMN public.tax_regimes.is_active IS
  'Une entrée inactive est conservée pour l’historique mais ne peut plus être proposée ni affectée à une organisation.';
COMMENT ON COLUMN public.tax_regimes.updated_at IS
  'Date de dernière modification des métadonnées administratives du régime.';

CREATE INDEX tax_regimes_country_active_created_idx
  ON public.tax_regimes (country_code, is_active, created_at DESC, id DESC);

CREATE FUNCTION public.tax_regimes_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER tax_regimes_set_updated_at
  BEFORE UPDATE ON public.tax_regimes
  FOR EACH ROW
  EXECUTE FUNCTION public.tax_regimes_set_updated_at();

CREATE FUNCTION public.tax_regimes_country_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.country_code IS DISTINCT FROM OLD.country_code THEN
    RAISE EXCEPTION 'tax regime country scope is immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER tax_regimes_country_immutable
  BEFORE UPDATE OF country_code ON public.tax_regimes
  FOR EACH ROW
  EXECUTE FUNCTION public.tax_regimes_country_immutable();

CREATE FUNCTION public.organization_regime_assignment_country_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_organization_country char(2);
  v_regime_country char(2);
  v_regime_active boolean;
BEGIN
  SELECT o.country_code
    INTO v_organization_country
    FROM public.organizations o
   WHERE o.id = NEW.organization_id;

  SELECT r.country_code, r.is_active
    INTO v_regime_country, v_regime_active
    FROM public.tax_regimes r
   WHERE r.id = NEW.regime_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NOT v_regime_active THEN
    RAISE EXCEPTION 'inactive tax regime cannot be assigned'
      USING ERRCODE = '23514';
  END IF;

  IF v_regime_country IS NOT NULL
     AND v_regime_country IS DISTINCT FROM v_organization_country THEN
    RAISE EXCEPTION 'tax regime belongs to another country'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER organization_regime_assignment_country_guard
  BEFORE INSERT OR UPDATE OF organization_id, regime_id
  ON public.organization_regime_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.organization_regime_assignment_country_guard();

-- Reference data is readable to authenticated API requests. Writes are
-- separately constrained by both the HTTP permission guard and this policy.
ALTER TABLE public.tax_regimes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_full_access ON public.tax_regimes;
DROP POLICY IF EXISTS tax_regimes_authenticated_read ON public.tax_regimes;
DROP POLICY IF EXISTS tax_regimes_platform_manage ON public.tax_regimes;

CREATE POLICY tax_regimes_authenticated_read
  ON public.tax_regimes
  FOR SELECT
  TO guc_app
  USING (app_user_id() IS NOT NULL);

CREATE POLICY tax_regimes_platform_manage
  ON public.tax_regimes
  FOR ALL
  TO guc_app
  USING (app_has_platform_permission('platform.validate_rules'))
  WITH CHECK (app_has_platform_permission('platform.validate_rules'));

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.tax_regimes
  TO guc_app;
