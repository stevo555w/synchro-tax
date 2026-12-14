-- Retour arrière de 0020_app_platform : généré par database/scripts/generate_down.py, ne pas modifier à la main.
SET LOCAL search_path = public, extensions;

DROP TRIGGER IF EXISTS app_subscriptions_guard ON app_subscriptions;
DROP TRIGGER IF EXISTS metafield_values_guard ON metafield_values;
DROP TRIGGER IF EXISTS metafield_values_set_updated_at ON metafield_values;
DROP TRIGGER IF EXISTS payroll_runs_publish_event ON payroll_runs;
DROP TRIGGER IF EXISTS journal_entries_publish_event ON journal_entries;
DROP TRIGGER IF EXISTS payment_attempts_publish_event ON payment_attempts;
DROP TRIGGER IF EXISTS declaration_cases_publish_event ON declaration_cases;
DROP TRIGGER IF EXISTS accounting_entries_publish_event ON accounting_entries;
DROP TRIGGER IF EXISTS invoices_publish_event ON invoices;
DROP TRIGGER IF EXISTS app_installations_cleanup ON app_installations;
DROP TRIGGER IF EXISTS webhook_deliveries_guard ON webhook_deliveries;
DROP TRIGGER IF EXISTS webhook_subscriptions_guard ON webhook_subscriptions;
DROP TRIGGER IF EXISTS app_access_tokens_guard ON app_access_tokens;
DROP TRIGGER IF EXISTS app_installations_history ON app_installations;
DROP TRIGGER IF EXISTS app_installation_events_append_only ON app_installation_events;
DROP TRIGGER IF EXISTS app_installations_guard ON app_installations;
DROP TRIGGER IF EXISTS app_installations_transition ON app_installations;
DROP TRIGGER IF EXISTS app_versions_guard ON app_versions;
DROP TRIGGER IF EXISTS app_listings_transition ON app_listings;
DROP TRIGGER IF EXISTS app_listings_set_updated_at ON app_listings;
DROP INDEX IF EXISTS audit_events_app_idx;
DROP INDEX IF EXISTS app_subscriptions_live_key;
DROP INDEX IF EXISTS app_extensions_point_idx;
DROP INDEX IF EXISTS metafield_values_owner_idx;
DROP INDEX IF EXISTS metafield_definitions_org_idx;
DROP INDEX IF EXISTS webhook_deliveries_subscription_idx;
DROP INDEX IF EXISTS webhook_deliveries_queue_idx;
DROP INDEX IF EXISTS webhook_subscriptions_installation_idx;
DROP INDEX IF EXISTS webhook_subscriptions_topic_idx;
DROP INDEX IF EXISTS oauth_authorization_codes_expiry_idx;
DROP INDEX IF EXISTS app_access_tokens_installation_idx;
DROP INDEX IF EXISTS app_installation_events_idx;
DROP INDEX IF EXISTS app_installations_app_idx;
DROP INDEX IF EXISTS app_installations_live_key;
DROP INDEX IF EXISTS app_credentials_app_idx;
DROP INDEX IF EXISTS app_listings_owner_idx;
DROP INDEX IF EXISTS app_listings_catalog_idx;
DROP INDEX IF EXISTS integration_connections_org_idx;
ALTER TABLE audit_events DROP CONSTRAINT IF EXISTS audit_events_app_actor;
ALTER TABLE audit_events DROP COLUMN IF EXISTS app_installation_id CASCADE;
ALTER TABLE integration_connections DROP COLUMN IF EXISTS organization_id CASCADE;

CREATE OR REPLACE FUNCTION integration_route_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_code text;
BEGIN
  IF NEW.capability_id IS NOT NULL THEN
    SELECT capability_code INTO v_code FROM integration_capabilities WHERE id = NEW.capability_id;
    IF v_code IS DISTINCT FROM NEW.capability_code THEN
      RAISE EXCEPTION 'the route capability does not match the capability type' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION audit_digest(p audit_events, p_prev bytea) RETURNS bytea LANGUAGE sql STABLE AS $$
  SELECT sha256(convert_to(concat_ws('|',
    COALESCE(encode(p_prev, 'hex'), ''),
    p.id::text,
    to_char(p.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    p.actor_type::text,
    COALESCE(p.actor_user_id::text, ''),
    COALESCE(p.organization_id::text, ''),
    p.action,
    COALESCE(p.object_type, ''),
    COALESCE(p.object_id, ''),
    p.outcome::text,
    COALESCE(p.reason, ''),
    COALESCE(p.correlation_id::text, ''),
    COALESCE(host(p.ip_address), ''),
    p.metadata::text), 'UTF8'));
$$;
DROP VIEW IF EXISTS v_installed_apps CASCADE;
DROP TABLE IF EXISTS app_subscriptions CASCADE;
DROP TABLE IF EXISTS app_plans CASCADE;
DROP TABLE IF EXISTS app_extensions CASCADE;
DROP TABLE IF EXISTS extension_points CASCADE;
DROP TABLE IF EXISTS metafield_values CASCADE;
DROP TABLE IF EXISTS metafield_definitions CASCADE;
DROP TABLE IF EXISTS webhook_deliveries CASCADE;
DROP TABLE IF EXISTS webhook_subscriptions CASCADE;
DROP TABLE IF EXISTS oauth_authorization_codes CASCADE;
DROP TABLE IF EXISTS app_access_tokens CASCADE;
DROP TABLE IF EXISTS app_installation_events CASCADE;
DROP TABLE IF EXISTS app_installations CASCADE;
DROP TABLE IF EXISTS app_credentials CASCADE;
DROP TABLE IF EXISTS app_versions CASCADE;
DROP TABLE IF EXISTS webhook_topics CASCADE;
DROP TABLE IF EXISTS app_listings CASCADE;
DROP TABLE IF EXISTS api_rate_limit_policies CASCADE;
DROP TABLE IF EXISTS api_scopes CASCADE;
DROP FUNCTION IF EXISTS app_subscription_guard() CASCADE;
DROP FUNCTION IF EXISTS metafield_value_guard() CASCADE;
DROP FUNCTION IF EXISTS metafield_owner_exists(text, uuid, uuid) CASCADE;
DROP FUNCTION IF EXISTS publish_payroll_event() CASCADE;
DROP FUNCTION IF EXISTS publish_journal_event() CASCADE;
DROP FUNCTION IF EXISTS publish_payment_event() CASCADE;
DROP FUNCTION IF EXISTS publish_declaration_event() CASCADE;
DROP FUNCTION IF EXISTS publish_entry_event() CASCADE;
DROP FUNCTION IF EXISTS publish_invoice_event() CASCADE;
DROP FUNCTION IF EXISTS app_installation_cleanup() CASCADE;
DROP FUNCTION IF EXISTS record_webhook_result(bigint, integer, text) CASCADE;
DROP FUNCTION IF EXISTS publish_domain_event(uuid, text, text, uuid, jsonb) CASCADE;
DROP FUNCTION IF EXISTS webhook_delivery_guard() CASCADE;
DROP FUNCTION IF EXISTS webhook_subscription_guard() CASCADE;
DROP FUNCTION IF EXISTS app_access_token_guard() CASCADE;
DROP FUNCTION IF EXISTS app_installation_history() CASCADE;
DROP FUNCTION IF EXISTS app_installation_guard() CASCADE;
DROP FUNCTION IF EXISTS app_version_guard() CASCADE;
