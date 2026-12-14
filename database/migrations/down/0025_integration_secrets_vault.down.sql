-- Retire les wrappers applicatifs sans supprimer l'extension ni les secrets
-- Vault, qui peuvent être partagés avec des données conservées après rollback.
DROP FUNCTION IF EXISTS public.delete_secret(uuid);
DROP FUNCTION IF EXISTS public.resolve_secret(uuid);
DROP FUNCTION IF EXISTS public.store_secret(text, text, text);

COMMENT ON COLUMN public.integration_connections.secret_reference IS
  'Nom du secret dans le gestionnaire de secrets. Jamais la valeur.';
COMMENT ON COLUMN public.mfa_factors.secret_reference IS
  'Nom du secret dans le gestionnaire de secrets. Jamais la valeur.';
COMMENT ON COLUMN public.webhook_subscriptions.secret_reference IS
  'Nom du secret dans le gestionnaire de secrets. Jamais la valeur.';
