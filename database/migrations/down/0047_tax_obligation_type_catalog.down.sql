SET LOCAL search_path = public, extensions;

DROP POLICY IF EXISTS tax_obligation_types_platform_manage
  ON public.tax_obligation_types;
DROP POLICY IF EXISTS tax_obligation_types_authenticated_read
  ON public.tax_obligation_types;

CREATE POLICY app_full_access
  ON public.tax_obligation_types
  TO guc_app
  USING (true)
  WITH CHECK (true);

DROP INDEX IF EXISTS public.tax_obligation_types_country_active_idx;

ALTER TABLE public.tax_obligation_types
  DROP CONSTRAINT IF EXISTS tax_obligation_types_authority_country_fkey,
  DROP CONSTRAINT IF EXISTS tax_obligation_types_source_url_https,
  DROP CONSTRAINT IF EXISTS tax_obligation_types_source_reference_nonempty,
  DROP COLUMN IF EXISTS updated_at,
  DROP COLUMN IF EXISTS is_active,
  DROP COLUMN IF EXISTS source_url,
  DROP COLUMN IF EXISTS source_reference,
  DROP COLUMN IF EXISTS authority_id;
