-- =============================================================================
-- Migration 0021 : isolation par organisation et durcissement Supabase
-- Prérequis : 0011 (rôle guc_app, fonctions de contexte et politiques RLS), 0020 (tables applicatives)
-- Contenu :
--   * activation de la RLS sur les nouvelles tables avec données d'organisation
--   * politiques restrictives pour les tables réservées à la plateforme
--   * retrait des droits de anon et authenticated sur public, lorsque ces rôles existent
--   * droits de lecture seule sur les catalogues de référence exposés à guc_app
-- =============================================================================
SET LOCAL search_path = public, extensions;

-- 1. Tables portant organization_id : un seul prédicat, la liste d'organisations du contexte.
--    Les tables marketplace (product_categories, product_attribute_definitions,
--    catalog_item_images, catalog_item_attribute_values, product_type_suggestions)
--    sont org-scoped : elles exigent la policy tenant_isolation.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'declaration_review_flags', 'document_timestamps', 'fiscal_years', 'organization_identifiers',
    'financial_accounts', 'accounting_category_accounts', 'import_batches', 'import_rows', 'account_transactions',
    'journals', 'journal_entries', 'journal_lines', 'catalog_items', 'customer_advances', 'advance_applications',
    'credit_note_applications', 'employees', 'payroll_runs', 'payroll_lines', 'invoice_deliveries',
    'app_installations', 'app_installation_events', 'app_access_tokens', 'webhook_subscriptions',
    'webhook_deliveries', 'metafield_values', 'app_subscriptions', 'oauth_authorization_codes',
    -- MARKETPLACE (0018) : 5 tables org-scoped
    'product_categories', 'product_attribute_definitions', 'catalog_item_images',
    'catalog_item_attribute_values', 'product_type_suggestions'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (organization_id = ANY (app_organization_ids())) WITH CHECK (organization_id = ANY (app_organization_ids()))', t);
  END LOOP;
END
$$;

-- Tables dont l'organisation est facultative : les lignes de la plateforme (NULL) sont lisibles
-- par tous, les lignes d'une organisation seulement par elle.
ALTER TABLE metafield_definitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_platform_or_own ON metafield_definitions FOR SELECT USING (organization_id IS NULL OR organization_id = ANY (app_organization_ids()));
CREATE POLICY write_own ON metafield_definitions FOR ALL USING (organization_id = ANY (app_organization_ids())) WITH CHECK (organization_id = ANY (app_organization_ids()));

ALTER TABLE integration_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_platform_or_own ON integration_connections FOR SELECT USING (organization_id IS NULL OR organization_id = ANY (app_organization_ids()));
CREATE POLICY write_own ON integration_connections FOR ALL USING (organization_id = ANY (app_organization_ids())) WITH CHECK (organization_id = ANY (app_organization_ids()));

ALTER TABLE integration_routes ENABLE ROW LEVEL SECURITY;
CREATE POLICY read_platform_or_own ON integration_routes FOR SELECT USING (organization_id IS NULL OR organization_id = ANY (app_organization_ids()));
CREATE POLICY write_own ON integration_routes FOR ALL USING (organization_id = ANY (app_organization_ids())) WITH CHECK (organization_id = ANY (app_organization_ids()));

-- Tables propres à un utilisateur.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['devices', 'mfa_factors', 'mfa_recovery_codes', 'notification_preferences'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY own_rows ON %I USING (user_id = app_user_id()) WITH CHECK (user_id = app_user_id())', t);
  END LOOP;
END
$$;

-- 2. Toute autre table du schéma public : RLS activée, accès accordé au seul rôle applicatif.
--    anon et authenticated n'ont alors aucune politique, donc aucun accès, même si un droit
--    leur était accordé par erreur plus tard.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.relname);
    EXECUTE format('CREATE POLICY app_full_access ON %I TO guc_app USING (true) WITH CHECK (true)', t.relname);
  END LOOP;
END
$$;

-- 3. Retrait des droits des rôles de l'API publique de Supabase, quand ils existent.
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END
$$;

-- 4. Droits du rôle applicatif sur les objets créés depuis 0011.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO guc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO guc_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO guc_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO guc_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO guc_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO guc_app;

-- Les GRANT ci-dessus redonnent des droits que 0011 avait retirés : on les retire à nouveau
-- sur les référentiels qui ne doivent changer que par migration ou par seed.
REVOKE INSERT, UPDATE, DELETE ON state_transitions, permissions, role_permissions, currencies FROM guc_app;

-- Catalogues qui forment le contrat de l'API : modifiés par migration, jamais par l'application.
REVOKE INSERT, UPDATE, DELETE ON api_scopes, webhook_topics, extension_points, integration_capability_types FROM guc_app;
REVOKE UPDATE, DELETE ON audit_events, exchange_rates FROM guc_app;

-- MARKETPLACE (0018) : product_types est un référentiel global modifiable par migration
-- uniquement. Le seed initial vit dans 0018 ; les ajouts/retraits ultérieurs passeront par
-- une migration dédiée. guc_app ne doit jamais modifier cette table.
REVOKE INSERT, UPDATE, DELETE ON product_types FROM guc_app;