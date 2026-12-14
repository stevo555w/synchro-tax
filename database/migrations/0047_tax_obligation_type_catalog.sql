-- Enrich the global obligation-type catalogue with attributable sources and
-- a safe retirement path. Rule-set validity remains the source of temporal
-- applicability; this metadata does not encode or invent tax rules.
SET LOCAL search_path = public, extensions;

ALTER TABLE public.tax_obligation_types
  ADD COLUMN authority_id uuid,
  ADD COLUMN source_reference text,
  ADD COLUMN source_url text,
  ADD COLUMN is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CONSTRAINT tax_obligation_types_source_reference_nonempty
    CHECK (source_reference IS NULL OR char_length(btrim(source_reference)) > 0),
  ADD CONSTRAINT tax_obligation_types_source_url_https
    CHECK (source_url IS NULL OR source_url ~ '^https://'),
  ADD CONSTRAINT tax_obligation_types_authority_country_fkey
    FOREIGN KEY (authority_id, country_code)
    REFERENCES public.tax_authorities (id, country_code);

CREATE INDEX tax_obligation_types_country_active_idx
  ON public.tax_obligation_types (country_code, is_active, code);

COMMENT ON COLUMN public.tax_obligation_types.authority_id IS
  'Administration compétente associée au type. La clé étrangère composite garantit la cohérence avec country_code.';
COMMENT ON COLUMN public.tax_obligation_types.source_reference IS
  'Référence légale ou administrative vérifiée par un validateur; aucune valeur fictive ne doit être publiée.';
COMMENT ON COLUMN public.tax_obligation_types.source_url IS
  'URL HTTPS vers la source officielle de la référence, si elle existe.';
COMMENT ON COLUMN public.tax_obligation_types.is_active IS
  'Désactivation logique du catalogue; les références historiques aux obligations et règles sont conservées.';
COMMENT ON COLUMN public.tax_obligation_types.updated_at IS
  'Date de dernière modification des métadonnées du type.';

-- Replace the generic post-0021 full-access policy. The API role may read
-- reference data when it has a user context; mutations require the existing
-- platform.validate_rules grant in addition to the HTTP guards.
ALTER TABLE public.tax_obligation_types ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS app_full_access ON public.tax_obligation_types;
DROP POLICY IF EXISTS tax_obligation_types_authenticated_read ON public.tax_obligation_types;
DROP POLICY IF EXISTS tax_obligation_types_platform_manage ON public.tax_obligation_types;

CREATE POLICY tax_obligation_types_authenticated_read
  ON public.tax_obligation_types
  FOR SELECT
  TO guc_app
  USING (app_user_id() IS NOT NULL);

CREATE POLICY tax_obligation_types_platform_manage
  ON public.tax_obligation_types
  FOR ALL
  TO guc_app
  USING (app_has_platform_permission('platform.validate_rules'))
  WITH CHECK (app_has_platform_permission('platform.validate_rules'));

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.tax_obligation_types
  TO guc_app;
