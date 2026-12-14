\set ON_ERROR_STOP on
BEGIN;
\o /dev/null
\ir _helpers.sql
\ir _fixtures.sql

SELECT pg_temp.expect_true('the six CEMAC states are loaded with XAF', (SELECT count(*) FROM countries WHERE is_cemac AND is_ohada AND default_currency = 'XAF' AND is_enabled) = 6);
SELECT pg_temp.expect_true('Equatorial Guinea defaults to Spanish', (SELECT default_locale FROM countries WHERE code = 'GQ') = 'es');
SELECT pg_temp.expect_true('Arabic is a right-to-left locale', (SELECT is_rtl FROM locales WHERE code = 'ar'));
SELECT pg_temp.expect_error('an unknown locale is refused', $q$UPDATE users SET locale = 'xx' WHERE email = 'owner@a.test'$q$, '23503');
SELECT pg_temp.expect_ok('a supported locale is accepted', $q$UPDATE users SET locale = 'en' WHERE email = 'owner@a.test'$q$);

INSERT INTO tax_centres (id, authority_id, code, name) SELECT '00000000-0000-0000-0000-000000000ce1', id, 'dgi_centre_a', 'Centre A' FROM tax_authorities WHERE code = 'cm_dgi';
SELECT pg_temp.expect_error('a foreign tax authority is refused', $q$
  UPDATE organization_authorities
     SET authority_id = (SELECT id FROM tax_authorities WHERE code = 'ga_dgi')
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a' AND is_primary
$q$, '23514');
SELECT pg_temp.expect_ok('the national authority is accepted', $q$
  UPDATE organization_authorities
     SET authority_id = (SELECT id FROM tax_authorities WHERE code = 'cm_dgi')
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a' AND is_primary
$q$);
SELECT pg_temp.expect_ok('a centre of that authority is accepted', $q$
  UPDATE organization_authorities
     SET centre_id = '00000000-0000-0000-0000-000000000ce1'
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a' AND is_primary
$q$);
SELECT pg_temp.expect_error('a centre must belong to the selected authority', $q$
  UPDATE organization_authorities
     SET centre_id = '00000000-0000-0000-0000-000000000ce1'
   WHERE organization_id = '00000000-0000-0000-0000-00000000000c' AND is_primary
$q$, '23503');
SELECT pg_temp.expect_error('fiscal year start month is bounded', $q$UPDATE organizations SET fiscal_year_start_month = 13 WHERE id = '00000000-0000-0000-0000-00000000000a'$q$, '23514');

INSERT INTO fiscal_years (organization_id, label, period) VALUES ('00000000-0000-0000-0000-00000000000a', '2026', '[2026-01-01,2027-01-01)');
SELECT pg_temp.expect_error('fiscal years cannot overlap', $q$INSERT INTO fiscal_years (organization_id, label, period) VALUES ('00000000-0000-0000-0000-00000000000a', '2026-bis', '[2026-06-01,2027-06-01)')$q$, '23P01');
SELECT pg_temp.expect_error('a closed fiscal year needs its trace', $q$INSERT INTO fiscal_years (organization_id, label, period, status) VALUES ('00000000-0000-0000-0000-00000000000a', '2025', '[2025-01-01,2026-01-01)', 'closed')$q$, '23514');

INSERT INTO tax_obligation_types (id, code, label, frequency) VALUES ('00000000-0000-0000-0000-000000000f31', 'monthly_turnover', 'Monthly', 'monthly');
INSERT INTO tax_rule_sets (id, code, version, name, country_code, created_by) VALUES
  ('00000000-0000-0000-0000-000000000c31', 'turnover', 1, 'Cameroon draft', 'CM', '00000000-0000-0000-0000-0000000000c2'),
  ('00000000-0000-0000-0000-000000000c32', 'turnover', 1, 'Gabon draft', 'GA', '00000000-0000-0000-0000-0000000000c2');
SELECT pg_temp.expect_error('a rule set version is unique per country', $q$INSERT INTO tax_rule_sets (code, version, name, country_code, created_by) VALUES ('turnover', 1, 'dup', 'GA', '00000000-0000-0000-0000-0000000000c2')$q$, '23505');
INSERT INTO tax_rules (id, rule_set_id, obligation_type_id, formula, due_date_rule) VALUES ('00000000-0000-0000-0000-000000000c41', '00000000-0000-0000-0000-000000000c32', '00000000-0000-0000-0000-000000000f31', '{}', '{}');
SELECT pg_temp.expect_error('an organization cannot use another country rule set', $q$
  INSERT INTO organization_obligations (organization_id, obligation_type_id, rule_id, period_start, period_end, due_date) VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f31', '00000000-0000-0000-0000-000000000c41', '2026-09-01', '2026-09-30', '2026-10-15')
$q$, '23514');

SELECT pg_temp.expect_true('the official parity is loaded', (SELECT rate FROM exchange_rates WHERE base_currency = 'EUR' AND quote_currency = 'XAF' AND is_fixed) = 655.957);
SELECT pg_temp.expect_true('direct rate', fx_rate('EUR', 'XAF', '2026-10-01') = 655.957);
SELECT pg_temp.expect_true('inverse rate', abs(fx_rate('XAF', 'EUR', '2026-10-01') - 1 / 655.957) < 1e-12);
SELECT pg_temp.expect_true('identity rate', fx_rate('XAF', 'XAF', CURRENT_DATE) = 1);
SELECT pg_temp.expect_true('the two CFA francs are at par through the euro', abs(fx_rate('XAF', 'XOF', '2026-10-01') - 1) < 1e-9);
SELECT pg_temp.expect_true('no rate means NULL', fx_rate('USD', 'XAF', '2026-10-01') IS NULL);
INSERT INTO exchange_rates (base_currency, quote_currency, rate, rate_date, source, source_reference) VALUES ('USD', 'EUR', 0.9200000000, '2026-10-01', 'manual', 'saisie de test');
SELECT pg_temp.expect_true('a cross rate goes through the euro', abs(fx_rate('USD', 'XAF', '2026-10-02') - 0.92 * 655.957) < 1e-6);
SELECT pg_temp.expect_true('a rate dated after the requested day is ignored', fx_rate('USD', 'XAF', '2026-09-30') IS NULL);
SELECT pg_temp.expect_error('rates are append-only', $q$UPDATE exchange_rates SET rate = 1$q$, '55000');
SELECT pg_temp.expect_error('a fixed rate needs the fixed source', $q$INSERT INTO exchange_rates (base_currency, quote_currency, rate, rate_date, source, source_reference, is_fixed) VALUES ('USD', 'XAF', 600, '2026-10-01', 'manual', 'x', true)$q$, '23514');
SELECT pg_temp.expect_error('a rate needs two distinct currencies', $q$INSERT INTO exchange_rates (base_currency, quote_currency, rate, rate_date, source, source_reference) VALUES ('EUR', 'EUR', 1, '2026-10-01', 'manual', 'x')$q$, '23514');

SELECT pg_temp.expect_ok('a foreign currency entry within rounding', $q$
  INSERT INTO accounting_entries (id, organization_id, entry_number, kind, entry_date, amount, currency, exchange_rate, amount_base, category_id, description, created_by)
  VALUES ('00000000-0000-0000-0000-000000000e41', '00000000-0000-0000-0000-00000000000a', 'FX-1', 'income', '2026-10-05', 100, 'EUR', 655.957, 65596, '00000000-0000-0000-0000-0000000000d1', 'Export sale', '00000000-0000-0000-0000-0000000000a2')
$q$);
SELECT pg_temp.expect_error('a base amount outside rounding is refused', $q$
  INSERT INTO accounting_entries (organization_id, entry_number, kind, entry_date, amount, currency, exchange_rate, amount_base, category_id, description, created_by)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'FX-2', 'income', '2026-10-05', 100, 'EUR', 655.957, 70000, '00000000-0000-0000-0000-0000000000d1', 'Bad conversion', '00000000-0000-0000-0000-0000000000a2')
$q$, '23514');
SELECT pg_temp.expect_error('a foreign entry needs its base amount', $q$
  INSERT INTO accounting_entries (organization_id, entry_number, kind, entry_date, amount, currency, exchange_rate, category_id, description, created_by)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'FX-3', 'income', '2026-10-05', 100, 'EUR', 655.957, '00000000-0000-0000-0000-0000000000d1', 'No base', '00000000-0000-0000-0000-0000000000a2')
$q$, '23514');
SELECT pg_temp.expect_ok('a base currency entry ignores a wrong supplied base amount', $q$
  INSERT INTO accounting_entries (id, organization_id, entry_number, kind, entry_date, amount, currency, exchange_rate, amount_base, category_id, description, created_by)
  VALUES ('00000000-0000-0000-0000-000000000e42', '00000000-0000-0000-0000-00000000000a', 'FX-4', 'income', '2026-10-05', 1000, 'XAF', 3, 999999, '00000000-0000-0000-0000-0000000000d1', 'Local sale', '00000000-0000-0000-0000-0000000000a2')
$q$);
SELECT pg_temp.expect_true('the base amount equals the amount in base currency', (SELECT amount_base = 1000 AND exchange_rate = 1 FROM accounting_entries WHERE id = '00000000-0000-0000-0000-000000000e42'));
SELECT pg_temp.expect_error('the referenced exchange rate must link the two currencies', $q$
  INSERT INTO accounting_entries (organization_id, entry_number, kind, entry_date, amount, currency, exchange_rate, amount_base, exchange_rate_id, category_id, description, created_by)
  SELECT '00000000-0000-0000-0000-00000000000a', 'FX-5', 'income', '2026-10-05', 10, 'EUR', 655.957, 6560, id, '00000000-0000-0000-0000-0000000000d1', 'Wrong pair', '00000000-0000-0000-0000-0000000000a2' FROM exchange_rates WHERE base_currency = 'USD'
$q$, '23514');
UPDATE currencies SET is_enabled = false WHERE code = 'USD';
SELECT pg_temp.expect_error('a disabled currency is refused', $q$
  INSERT INTO accounting_entries (organization_id, entry_number, kind, entry_date, amount, currency, exchange_rate, amount_base, category_id, description, created_by)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'FX-6', 'income', '2026-10-05', 10, 'USD', 600, 6000, '00000000-0000-0000-0000-0000000000d1', 'Disabled', '00000000-0000-0000-0000-0000000000a2')
$q$, '23514');
UPDATE accounting_entries SET status = 'validated', validated_at = now(), validated_by = '00000000-0000-0000-0000-0000000000a2' WHERE id IN ('00000000-0000-0000-0000-000000000e41', '00000000-0000-0000-0000-000000000e42');
SELECT pg_temp.expect_error('an inconsistent base amount is refused even after validation', $q$UPDATE accounting_entries SET amount_base = 1 WHERE id = '00000000-0000-0000-0000-000000000e41'$q$, '23514');
SELECT pg_temp.expect_error('a consistent but different base amount cannot rewrite a validated entry', $q$UPDATE accounting_entries SET amount_base = 65596.20 WHERE id = '00000000-0000-0000-0000-000000000e41'$q$, '55000');
SELECT pg_temp.expect_true('the cashflow is expressed in base currency', (SELECT income FROM v_monthly_cashflow WHERE organization_id = '00000000-0000-0000-0000-00000000000a' AND month = '2026-10-01') = 66596);
SELECT pg_temp.expect_error('the base currency is frozen once data exists', $q$UPDATE organizations SET base_currency = 'EUR' WHERE id = '00000000-0000-0000-0000-00000000000a'$q$, '55000');
SELECT pg_temp.expect_ok('an empty organization may still change its base currency', $q$UPDATE organizations SET base_currency = 'EUR' WHERE id = '00000000-0000-0000-0000-00000000000b'$q$);
UPDATE organizations SET base_currency = 'XAF' WHERE id = '00000000-0000-0000-0000-00000000000b';

INSERT INTO invoices (id, organization_id, party_id, issue_date, due_date, currency, exchange_rate, subtotal, tax_total, total, subtotal_base, tax_total_base, total_base, created_by)
VALUES ('00000000-0000-0000-0000-000000000a61', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000f1', '2026-10-01', '2026-11-01', 'EUR', 655.957, 100, 0, 100, 65596, 0, 65596, '00000000-0000-0000-0000-0000000000a2');
INSERT INTO invoice_lines (organization_id, invoice_id, position, description, quantity, unit_price, line_net, line_tax) VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a61', 1, 'Export service', 1, 100, 100, 0);
UPDATE invoices SET total_base = 70000, subtotal_base = 70000 WHERE id = '00000000-0000-0000-0000-000000000a61';
SELECT pg_temp.expect_error('an invoice cannot be issued with inconsistent base amounts', $q$UPDATE invoices SET status = 'issued', number = 'INV-FX-1', issued_at = now(), issued_by = '00000000-0000-0000-0000-0000000000a2' WHERE id = '00000000-0000-0000-0000-000000000a61'$q$, '23514');
UPDATE invoices SET total_base = 65596, subtotal_base = 65596 WHERE id = '00000000-0000-0000-0000-000000000a61';
SELECT pg_temp.expect_ok('the invoice is issued with consistent base amounts', $q$UPDATE invoices SET status = 'issued', number = 'INV-FX-1', issued_at = now(), issued_by = '00000000-0000-0000-0000-0000000000a2' WHERE id = '00000000-0000-0000-0000-000000000a61'$q$);
SELECT pg_temp.expect_error('base amounts of an issued invoice are immutable', $q$UPDATE invoices SET total_base = 65596.20, subtotal_base = 65596.20 WHERE id = '00000000-0000-0000-0000-000000000a61'$q$, '55000');

SELECT pg_temp.expect_ok('a payment in XAF settles a EUR invoice', $q$
  INSERT INTO invoice_payments (id, organization_id, invoice_id, amount, currency, exchange_rate, applied_amount, paid_on, method, source, status, confirmed_at, created_by)
  VALUES ('00000000-0000-0000-0000-000000000b61', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a61', 32798, 'XAF', 0.0015245240, 50.00, '2026-10-10', 'cash', 'manual', 'confirmed', now(), '00000000-0000-0000-0000-0000000000a2')
$q$);
SELECT pg_temp.expect_true('the balance is kept in the invoice currency', (SELECT balance = 50 AND paid_amount = 50 AND currency = 'EUR' FROM v_invoice_balances WHERE invoice_id = '00000000-0000-0000-0000-000000000a61'));
SELECT pg_temp.expect_error('an applied amount outside rounding is refused', $q$
  INSERT INTO invoice_payments (organization_id, invoice_id, amount, currency, exchange_rate, applied_amount, paid_on, method, source, status, confirmed_at, created_by)
  VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a61', 32798, 'XAF', 0.0015245240, 70.00, '2026-10-11', 'cash', 'manual', 'confirmed', now(), '00000000-0000-0000-0000-0000000000a2')
$q$, '23514');
SELECT pg_temp.expect_error('payments in other currencies cannot exceed the total either', $q$
  INSERT INTO invoice_payments (organization_id, invoice_id, amount, currency, exchange_rate, applied_amount, paid_on, method, source, status, confirmed_at, created_by)
  VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000a61', 39358, 'XAF', 0.0015245240, 60.00, '2026-10-11', 'cash', 'manual', 'confirmed', now(), '00000000-0000-0000-0000-0000000000a2')
$q$, '23514');

-- Remplace dans le bloc "INSERT INTO integration_connections" (vers la fin) :
INSERT INTO integration_connections (id, code, kind, environment, label)
  VALUES ('00000000-0000-0000-0000-000000000cc8', 'sbx-pay', 'payment', 'sandbox', 'Sandbox');
  
INSERT INTO payment_providers (id, code, name, kind, is_enabled, is_sandbox, supported_currencies, supported_countries) VALUES
  ('00000000-0000-0000-0000-000000000bb8', 'xaf-only', 'XAF only', 'sandbox', true, true, '{XAF}', '{CM}'),
  ('00000000-0000-0000-0000-000000000bb9', 'gabon-only', 'Gabon only', 'sandbox', true, true, '{}', '{GA}');
SELECT pg_temp.expect_error('a provider refuses a currency it does not handle', $q$
  INSERT INTO payment_attempts (organization_id, purpose, provider_id, internal_reference, idempotency_key, amount, currency, method, requested_by)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'invoice_collection', '00000000-0000-0000-0000-000000000bb8', 'PAY-FX-000001', 'idem-fx-0001', 10, 'EUR', 'mobile_money', '00000000-0000-0000-0000-0000000000a2')
$q$, '23514');
SELECT pg_temp.expect_error('a provider refuses an organization of another country', $q$
  INSERT INTO payment_attempts (organization_id, purpose, provider_id, internal_reference, idempotency_key, amount, currency, method, requested_by)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'invoice_collection', '00000000-0000-0000-0000-000000000bb9', 'PAY-FX-000002', 'idem-fx-0002', 10, 'XAF', 'mobile_money', '00000000-0000-0000-0000-0000000000a2')
$q$, '23514');
SELECT pg_temp.expect_ok('a compatible provider accepts the attempt', $q$
  INSERT INTO payment_attempts (organization_id, purpose, provider_id, internal_reference, idempotency_key, amount, currency, method, requested_by)
  VALUES ('00000000-0000-0000-0000-00000000000a', 'invoice_collection', '00000000-0000-0000-0000-000000000bb8', 'PAY-FX-000003', 'idem-fx-0003', 10, 'XAF', 'mobile_money', '00000000-0000-0000-0000-0000000000a2')
$q$);

SELECT pg_temp.expect_true('ledger and invoices are reachable through version columns', (SELECT row_version FROM invoices WHERE id = '00000000-0000-0000-0000-000000000a61') >= 3);
SELECT pg_temp.expect_ok('row version increments only on real change', $q$
  UPDATE business_parties SET notes = 'v2' WHERE id = '00000000-0000-0000-0000-0000000000f1';
  UPDATE business_parties SET notes = 'v2' WHERE id = '00000000-0000-0000-0000-0000000000f1';
$q$);
SELECT pg_temp.expect_true('two writes, one real change: version 2', (SELECT row_version FROM business_parties WHERE id = '00000000-0000-0000-0000-0000000000f1') = 2);

ROLLBACK;
