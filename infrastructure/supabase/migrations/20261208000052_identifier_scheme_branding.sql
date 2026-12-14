ALTER TABLE public.identifier_schemes
  ADD COLUMN logo_url text,
  ADD COLUMN authority_id uuid REFERENCES public.tax_authorities (id) ON DELETE SET NULL;
