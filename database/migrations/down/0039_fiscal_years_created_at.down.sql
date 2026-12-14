SET LOCAL search_path = public, extensions;

DROP INDEX IF EXISTS fiscal_years_organization_created_at_id_idx;

ALTER TABLE fiscal_years
  DROP COLUMN IF EXISTS created_at;
