-- Un compte ne peut être lié qu'à une fiche active par organisation.
-- Les fiches archivées restent terminales, mais ne doivent pas empêcher
-- un nouveau rattachement depuis le portail public.
SET LOCAL search_path = public, extensions;

DROP INDEX IF EXISTS business_parties_org_user_key;

CREATE UNIQUE INDEX business_parties_org_user_key
  ON business_parties (organization_id, user_id)
  WHERE user_id IS NOT NULL AND archived_at IS NULL;

COMMENT ON INDEX business_parties_org_user_key IS
  'Un compte ne peut avoir qu’une fiche business party active par organisation.';
