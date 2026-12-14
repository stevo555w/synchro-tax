-- =============================================================================
-- Migration 0025 : gestion centralisée des secrets avec Supabase Vault
-- Prérequis : migrations 0008, 0019, 0021 (tables et rôle guc_api)
-- Contenu :
--   * activer Supabase Vault ;
--   * exposer des fonctions de portée étroite pour créer, lire et supprimer
--     les secrets sans donner au rôle runtime un accès direct au schéma vault ;
--   * réserver l'exécution des fonctions au rôle applicatif guc_api.
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS supabase_vault WITH SCHEMA vault;

CREATE OR REPLACE FUNCTION public.store_secret(
  p_secret text,
  p_name text,
  p_description text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF p_secret IS NULL OR pg_catalog.length(p_secret) = 0
     OR p_name IS NULL OR pg_catalog.length(pg_catalog.btrim(p_name)) = 0
     OR pg_catalog.length(p_name) > 255
     OR p_description IS NULL
     OR pg_catalog.length(p_description) > 1000 THEN
    RAISE EXCEPTION 'Invalid secret metadata'
      USING ERRCODE = '22023';
  END IF;

  RETURN vault.create_secret(p_secret, p_name, p_description);
END;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_secret(p_secret_id uuid)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT ds.decrypted_secret
    FROM vault.decrypted_secrets AS ds
   WHERE ds.id = p_secret_id
   LIMIT 1
$function$;

CREATE OR REPLACE FUNCTION public.delete_secret(p_secret_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  PERFORM vault.delete_secret(p_secret_id);
END;
$function$;

COMMENT ON FUNCTION public.store_secret(text, text, text) IS
  'Stores a secret in Supabase Vault and returns its UUID to the trusted guc_api runtime role.';
COMMENT ON FUNCTION public.resolve_secret(uuid) IS
  'Returns one Supabase Vault secret by UUID for the trusted guc_api runtime role.';
COMMENT ON FUNCTION public.delete_secret(uuid) IS
  'Deletes one Supabase Vault secret by UUID for the trusted guc_api runtime role.';

REVOKE ALL ON FUNCTION public.store_secret(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.store_secret(text, text, text) FROM anon;
REVOKE ALL ON FUNCTION public.store_secret(text, text, text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.store_secret(text, text, text) TO guc_api;

REVOKE ALL ON FUNCTION public.resolve_secret(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_secret(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.resolve_secret(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_secret(uuid) TO guc_api;

REVOKE ALL ON FUNCTION public.delete_secret(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_secret(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.delete_secret(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.delete_secret(uuid) TO guc_api;

COMMENT ON COLUMN public.integration_connections.secret_reference IS
  'Opaque Supabase Vault reference in the form vault://<uuid>; never store plaintext credentials.';
COMMENT ON COLUMN public.mfa_factors.secret_reference IS
  'Opaque Supabase Vault reference in the form vault://<uuid>; never store a TOTP secret in plaintext.';
COMMENT ON COLUMN public.webhook_subscriptions.secret_reference IS
  'Opaque Supabase Vault reference in the form vault://<uuid>; never store webhook signing secrets in plaintext.';
