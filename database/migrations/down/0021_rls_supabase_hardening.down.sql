-- Retour arrière de 0021_rls_supabase_hardening : généré par database/scripts/generate_down.py, ne pas modifier à la main.
SET LOCAL search_path = public, extensions;

DO $$
DECLARE
  p record;
  -- Tables dont la RLS a été posée par 0011 (pas par 0021). Le down 0021
  -- NE DOIT PAS toucher leurs policies (0011 les gère).
  -- ⚠️ user_identity_providers ajouté au bloc 0011 (multi-provider OAuth).
  base_tables text[] := ARRAY['document_sequences','organization_verifications','organization_memberships','invitations','accounting_categories','accounting_periods','business_parties','documents','accounting_entries','organization_regime_assignments','invoices','invoice_lines','organization_obligations','tax_calculations','tax_calculation_entries','declaration_cases','declaration_events','payment_attempts','payment_receipts','invoice_payments','document_links','organizations','roles','access_grants','notifications','user_identity_providers'];
BEGIN
  FOR p IN SELECT tablename, policyname FROM pg_policies WHERE schemaname = 'public' AND NOT (tablename = ANY (base_tables)) LOOP
    EXECUTE format('DROP POLICY %I ON %I', p.policyname, p.tablename);
  END LOOP;
  FOR p IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity AND NOT (c.relname = ANY (base_tables)) LOOP
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', p.relname);
  END LOOP;
END
$$;
GRANT SELECT, INSERT, UPDATE, DELETE ON state_transitions, permissions, role_permissions, currencies TO guc_app;
REVOKE INSERT, UPDATE, DELETE ON state_transitions, permissions, role_permissions, currencies FROM guc_app;
