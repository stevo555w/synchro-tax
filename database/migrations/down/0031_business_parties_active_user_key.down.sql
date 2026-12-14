-- Le retour à l'index précédent peut échouer si une fiche active et une
-- fiche archivée partagent maintenant le même couple organisation/utilisateur.
DROP INDEX IF EXISTS business_parties_org_user_key;

CREATE UNIQUE INDEX business_parties_org_user_key
  ON business_parties (organization_id, user_id)
  WHERE user_id IS NOT NULL;
