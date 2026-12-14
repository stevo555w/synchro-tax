-- Allow identifier schemes to identify their source authority and provide a
-- scheme-specific mark, which takes precedence over the authority logo.
ALTER TABLE public.identifier_schemes
  ADD COLUMN logo_url text,
  ADD COLUMN authority_id uuid REFERENCES public.tax_authorities (id) ON DELETE SET NULL;
