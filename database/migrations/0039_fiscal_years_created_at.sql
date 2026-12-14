SET LOCAL search_path = public, extensions;

ALTER TABLE fiscal_years
  ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

COMMENT ON COLUMN fiscal_years.created_at IS
  'Date et heure de création de l’exercice fiscal.';

CREATE INDEX fiscal_years_organization_created_at_id_idx
  ON fiscal_years (organization_id, created_at DESC, id DESC);
