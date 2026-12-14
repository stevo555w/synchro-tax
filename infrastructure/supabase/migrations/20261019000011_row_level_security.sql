-- =============================================================================
-- Migration 0011 : rôle applicatif et isolation des données par RLS
-- Prérequis : 0010 (garde-fous et fonctions de contexte), 0003 (organisations et accès)
-- Contenu :
--   * rôle guc_app et fonctions lisant l'utilisateur et les organisations du contexte
--   * politiques de lecture et d'écriture limitées aux organisations autorisées
--   * protections dédiées aux rôles, habilitations et notifications
-- =============================================================================
SET LOCAL search_path = public, extensions;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'guc_app') THEN
    CREATE ROLE guc_app NOLOGIN;
  END IF;
END
$$;

-- Identifiant de l'utilisateur du contexte applicatif (paramètre app.user_id).
CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

-- Organisations accessibles dans le contexte applicatif (paramètre app.organization_ids), base de
-- la sécurité par ligne.
CREATE FUNCTION app_organization_ids() RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT COALESCE(string_to_array(NULLIF(current_setting('app.organization_ids', true), ''), ',')::uuid[], '{}'::uuid[]);
$$;

GRANT USAGE ON SCHEMA public TO guc_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO guc_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO guc_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO guc_app;
REVOKE INSERT, UPDATE, DELETE ON state_transitions, permissions, role_permissions, currencies FROM guc_app;
REVOKE UPDATE, DELETE ON audit_events FROM guc_app;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'document_sequences', 'organization_verifications', 'organization_memberships', 'invitations',
    'accounting_categories', 'accounting_periods', 'business_parties', 'documents', 'accounting_entries',
    'organization_regime_assignments', 'invoices', 'invoice_lines', 'organization_obligations', 'tax_calculations',
    'tax_calculation_entries', 'declaration_cases', 'declaration_events', 'payment_attempts', 'payment_receipts',
    'invoice_payments', 'document_links'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (organization_id = ANY (app_organization_ids())) WITH CHECK (organization_id = ANY (app_organization_ids()))', t);
  END LOOP;
END
$$;

ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON organizations USING (id = ANY (app_organization_ids())) WITH CHECK (id = ANY (app_organization_ids()));
CREATE POLICY creator_may_insert ON organizations FOR INSERT WITH CHECK (created_by = app_user_id());
CREATE POLICY organizations_org_isolation ON organizations
  FOR SELECT TO guc_app
  USING (
    id = ANY (app_organization_ids())
    AND closed_at IS NULL
  );
  
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_or_own_roles ON roles FOR SELECT USING (organization_id IS NULL OR organization_id = ANY (app_organization_ids()));
CREATE POLICY own_custom_roles_write ON roles FOR ALL USING (organization_id = ANY (app_organization_ids())) WITH CHECK (organization_id = ANY (app_organization_ids()));

ALTER TABLE access_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON access_grants
  USING (EXISTS (SELECT 1 FROM organization_memberships m WHERE m.id = access_grants.membership_id AND m.organization_id = ANY (app_organization_ids())))
  WITH CHECK (EXISTS (SELECT 1 FROM organization_memberships m WHERE m.id = access_grants.membership_id AND m.organization_id = ANY (app_organization_ids())));

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_notifications ON notifications USING (user_id = app_user_id()) WITH CHECK (true);

-- ═══════════════════════════════════════════════════════════════════════════
-- RLS pour user_identity_providers (multi-provider OAuth)
-- ═══════════════════════════════════════════════════════════════════════════
-- ⚠️ Contrairement aux tables org-scoped, cette table est USER-scoped
--    (`user_id = app_user_id()`). Un utilisateur ne voit/modifie QUE ses
--    propres liens.
--
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE user_identity_providers ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_identity_providers_select_self
  ON user_identity_providers
  FOR SELECT
  TO guc_app
  USING (user_id = app_user_id());

CREATE POLICY user_identity_providers_insert_self
  ON user_identity_providers
  FOR INSERT
  TO guc_app
  WITH CHECK (user_id = app_user_id());

CREATE POLICY user_identity_providers_update_self
  ON user_identity_providers
  FOR UPDATE
  TO guc_app
  USING (user_id = app_user_id())
  WITH CHECK (user_id = app_user_id());

CREATE POLICY user_identity_providers_delete_self
  ON user_identity_providers
  FOR DELETE
  TO guc_app
  USING (user_id = app_user_id());