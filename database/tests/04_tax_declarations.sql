\set ON_ERROR_STOP on
BEGIN;
\o /dev/null
\ir _helpers.sql
\ir _fixtures.sql

INSERT INTO tax_obligation_types (id, code, label, frequency) VALUES ('00000000-0000-0000-0000-000000000f01', 'monthly_turnover', 'Monthly turnover declaration', 'monthly');
INSERT INTO tax_rule_sets (id, code, version, name, is_demonstration, created_by) VALUES ('00000000-0000-0000-0000-000000000c01', 'demo', 1, 'Demonstration rule set', true, '00000000-0000-0000-0000-0000000000c2');
INSERT INTO tax_rules (id, rule_set_id, obligation_type_id, formula, due_date_rule) VALUES ('00000000-0000-0000-0000-000000000c11', '00000000-0000-0000-0000-000000000c01', '00000000-0000-0000-0000-000000000f01', '{"type":"rate","base":"income","rate":"demo"}', '{"day_of_month":15}');
INSERT INTO tax_rule_sets (id, code, version, name, created_by) VALUES ('00000000-0000-0000-0000-000000000c02', 'ref', 1, 'Validated reference', '00000000-0000-0000-0000-0000000000c2');
INSERT INTO tax_rules (id, rule_set_id, obligation_type_id, formula, due_date_rule) VALUES ('00000000-0000-0000-0000-000000000c12', '00000000-0000-0000-0000-000000000c02', '00000000-0000-0000-0000-000000000f01', '{"type":"rate","base":"income","rate":"fixture"}', '{"day_of_month":15}');

SELECT pg_temp.expect_error('a rule set is created as draft', $q$
  INSERT INTO tax_rule_sets (code, version, name, status, created_by) VALUES ('x', 1, 'X', 'validated', '00000000-0000-0000-0000-0000000000c2')
$q$, '23514');
SELECT pg_temp.expect_error('draft cannot jump to validated', $q$UPDATE tax_rule_sets SET status = 'validated' WHERE id = '00000000-0000-0000-0000-000000000c02'$q$, '23514');
SELECT pg_temp.expect_ok('send to validation', $q$UPDATE tax_rule_sets SET status = 'in_validation' WHERE id = '00000000-0000-0000-0000-000000000c02'$q$);
SELECT pg_temp.expect_error('validation without test cases is refused', $q$
  UPDATE tax_rule_sets SET status = 'validated', source_reference = 'REF-1', validated_by = '00000000-0000-0000-0000-0000000000c1', validated_at = now(), valid_during = '[2026-01-01,2027-01-01)' WHERE id = '00000000-0000-0000-0000-000000000c02'
$q$, '23514');
INSERT INTO tax_rule_test_cases (rule_id, name, inputs, expected) VALUES ('00000000-0000-0000-0000-000000000c12', 'base case', '{"income":1000}', '{"amount":0}');
SELECT pg_temp.expect_error('validation without source reference is refused', $q$
  UPDATE tax_rule_sets SET status = 'validated', validated_by = '00000000-0000-0000-0000-0000000000c1', validated_at = now(), valid_during = '[2026-01-01,2027-01-01)' WHERE id = '00000000-0000-0000-0000-000000000c02'
$q$, '23514');
SELECT pg_temp.expect_error('author cannot validate their own rule set', $q$
  UPDATE tax_rule_sets SET status = 'validated', source_reference = 'REF-1', validated_by = '00000000-0000-0000-0000-0000000000c2', validated_at = now(), valid_during = '[2026-01-01,2027-01-01)' WHERE id = '00000000-0000-0000-0000-000000000c02'
$q$, '23514');
SELECT pg_temp.expect_error('demonstration set can never be validated', $q$
  UPDATE tax_rule_sets SET status = 'in_validation' WHERE id = '00000000-0000-0000-0000-000000000c01';
  UPDATE tax_rule_sets SET status = 'validated', validated_by = '00000000-0000-0000-0000-0000000000c1', validated_at = now() WHERE id = '00000000-0000-0000-0000-000000000c01';
$q$, '23514');
SELECT pg_temp.expect_ok('validate the reference set', $q$
  UPDATE tax_rule_sets SET status = 'validated', source_reference = 'REF-1', validated_by = '00000000-0000-0000-0000-0000000000c1', validated_at = now(), valid_during = '[2026-01-01,2027-01-01)' WHERE id = '00000000-0000-0000-0000-000000000c02'
$q$);
SELECT pg_temp.expect_error('validated set is immutable', $q$UPDATE tax_rule_sets SET name = 'renamed' WHERE id = '00000000-0000-0000-0000-000000000c02'$q$, '55000');
SELECT pg_temp.expect_error('rules of a validated set are locked', $q$UPDATE tax_rules SET formula = '{"type":"other"}' WHERE id = '00000000-0000-0000-0000-000000000c12'$q$, '55000');
INSERT INTO tax_obligation_types (id, code, label, frequency) VALUES ('00000000-0000-0000-0000-000000000f02', 'annual_licence', 'Licence', 'annual');
SELECT pg_temp.expect_error('rules cannot be added to a validated set', $q$
  INSERT INTO tax_rules (rule_set_id, obligation_type_id, formula, due_date_rule) VALUES ('00000000-0000-0000-0000-000000000c02', '00000000-0000-0000-0000-000000000f02', '{}', '{}');
$q$, '55000');
SELECT pg_temp.expect_error('test cases of a validated set are locked', $q$DELETE FROM tax_rule_test_cases$q$, '55000');
SELECT pg_temp.expect_error('a validated set cannot be deleted', $q$DELETE FROM tax_rule_sets WHERE id = '00000000-0000-0000-0000-000000000c02'$q$, '55000');
SELECT pg_temp.expect_error('rule formula must be a JSON object', $q$
  INSERT INTO tax_rules (rule_set_id, obligation_type_id, formula, due_date_rule) VALUES ('00000000-0000-0000-0000-000000000c01', '00000000-0000-0000-0000-000000000f01', '"1+1"', '{}')
$q$, '23514');

INSERT INTO tax_rule_sets (id, code, version, name, created_by) VALUES ('00000000-0000-0000-0000-000000000c03', 'ref', 2, 'Overlapping version', '00000000-0000-0000-0000-0000000000c2');
INSERT INTO tax_rules (id, rule_set_id, obligation_type_id, formula, due_date_rule) VALUES ('00000000-0000-0000-0000-000000000c13', '00000000-0000-0000-0000-000000000c03', '00000000-0000-0000-0000-000000000f01', '{"type":"rate"}', '{}');
INSERT INTO tax_rule_test_cases (rule_id, name, inputs, expected) VALUES ('00000000-0000-0000-0000-000000000c13', 'case', '{}', '{}');
UPDATE tax_rule_sets SET status = 'in_validation' WHERE id = '00000000-0000-0000-0000-000000000c03';
SELECT pg_temp.expect_error('two validated versions cannot overlap', $q$
  UPDATE tax_rule_sets SET status = 'validated', source_reference = 'REF-2', validated_by = '00000000-0000-0000-0000-0000000000c1', validated_at = now(), valid_during = '[2026-06-01,2027-06-01)' WHERE id = '00000000-0000-0000-0000-000000000c03'
$q$, '23P01');
SELECT pg_temp.expect_ok('adjacent validity is accepted', $q$
  UPDATE tax_rule_sets SET status = 'validated', source_reference = 'REF-2', validated_by = '00000000-0000-0000-0000-0000000000c1', validated_at = now(), valid_during = '[2027-01-01,2028-01-01)' WHERE id = '00000000-0000-0000-0000-000000000c03'
$q$);

INSERT INTO organization_obligations (id, organization_id, obligation_type_id, rule_id, period_start, period_end, due_date) VALUES
  ('00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-000000000c12', '2026-09-01', '2026-09-30', '2026-10-15'),
  ('00000000-0000-0000-0000-000000000b12', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-000000000c11', '2026-08-01', '2026-08-31', '2026-09-15');
SELECT pg_temp.expect_error('obligation is unique per type and period', $q$
  INSERT INTO organization_obligations (organization_id, obligation_type_id, rule_id, period_start, period_end, due_date) VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f01', '00000000-0000-0000-0000-000000000c12', '2026-09-01', '2026-09-30', '2026-10-15')
$q$, '23505');
SELECT pg_temp.expect_error('rule must match the obligation type', $q$
  INSERT INTO organization_obligations (organization_id, obligation_type_id, rule_id, period_start, period_end, due_date) VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f02', '00000000-0000-0000-0000-000000000c12', '2026-10-01', '2026-10-31', '2026-11-15')
$q$, '23514');

INSERT INTO accounting_entries (id, organization_id, entry_number, kind, entry_date, amount, category_id, description, created_by, status, validated_at, validated_by) VALUES
  ('00000000-0000-0000-0000-000000000e11', '00000000-0000-0000-0000-00000000000a', 'TRX-2026-0101', 'income', '2026-09-10', 2000000, '00000000-0000-0000-0000-0000000000d1', 'Sales', '00000000-0000-0000-0000-0000000000a2', 'validated', now(), '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-000000000e12', '00000000-0000-0000-0000-00000000000a', 'TRX-2026-0102', 'income', '2026-10-10', 640000, '00000000-0000-0000-0000-0000000000d1', 'October sales', '00000000-0000-0000-0000-0000000000a2', 'validated', now(), '00000000-0000-0000-0000-0000000000a2');
INSERT INTO accounting_entries (id, organization_id, entry_number, kind, entry_date, amount, category_id, description, created_by) VALUES ('00000000-0000-0000-0000-000000000e13', '00000000-0000-0000-0000-00000000000a', 'TRX-2026-0103', 'income', '2026-09-12', 5, '00000000-0000-0000-0000-0000000000d1', 'Draft', '00000000-0000-0000-0000-0000000000a2');

SELECT pg_temp.expect_ok('official calculation', $q$
  INSERT INTO tax_calculations (id, organization_id, obligation_id, rule_id, period_start, period_end, inputs, result_amount, explanation, calculated_by)
  VALUES ('00000000-0000-0000-0000-000000000ca1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-000000000c12', '2026-09-01', '2026-09-30', '{"income":2000000}', 100, '[{"step":"base","value":2000000}]', '00000000-0000-0000-0000-0000000000a2')
$q$);
SELECT pg_temp.expect_true('calculation with a validated rule set is official', (SELECT is_official AND NOT is_demonstration FROM tax_calculations WHERE id = '00000000-0000-0000-0000-000000000ca1'));
SELECT pg_temp.expect_ok('demonstration calculation', $q$
  INSERT INTO tax_calculations (id, organization_id, obligation_id, rule_id, period_start, period_end, inputs, result_amount, explanation, calculated_by, is_official)
  VALUES ('00000000-0000-0000-0000-000000000ca2', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000b12', '00000000-0000-0000-0000-000000000c11', '2026-08-01', '2026-08-31', '{"income":1}', 1, '[]', '00000000-0000-0000-0000-0000000000a2', true)
$q$);
SELECT pg_temp.expect_true('the application cannot force the official flag', (SELECT NOT is_official AND is_demonstration FROM tax_calculations WHERE id = '00000000-0000-0000-0000-000000000ca2'));
SELECT pg_temp.expect_error('calculation must match the obligation period', $q$
  INSERT INTO tax_calculations (organization_id, obligation_id, rule_id, period_start, period_end, inputs, result_amount, explanation, calculated_by)
  VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-000000000c12', '2026-09-01', '2026-09-15', '{}', 1, '[]', '00000000-0000-0000-0000-0000000000a2')
$q$, '23514');
SELECT pg_temp.expect_error('calculation is append-only', $q$UPDATE tax_calculations SET result_amount = 0$q$, '55000');
SELECT pg_temp.expect_ok('trace the entry used', $q$
  INSERT INTO tax_calculation_entries (calculation_id, accounting_entry_id, organization_id, amount_used) VALUES ('00000000-0000-0000-0000-000000000ca1', '00000000-0000-0000-0000-000000000e11', '00000000-0000-0000-0000-00000000000a', 2000000)
$q$);
SELECT pg_temp.expect_error('entry outside the period cannot be used', $q$
  INSERT INTO tax_calculation_entries (calculation_id, accounting_entry_id, organization_id, amount_used) VALUES ('00000000-0000-0000-0000-000000000ca1', '00000000-0000-0000-0000-000000000e12', '00000000-0000-0000-0000-00000000000a', 640000)
$q$, '23514');
SELECT pg_temp.expect_error('a draft entry cannot feed a calculation', $q$
  INSERT INTO tax_calculation_entries (calculation_id, accounting_entry_id, organization_id, amount_used) VALUES ('00000000-0000-0000-0000-000000000ca1', '00000000-0000-0000-0000-000000000e13', '00000000-0000-0000-0000-00000000000a', 5)
$q$, '23514');
SELECT pg_temp.expect_error('trace is append-only', $q$DELETE FROM tax_calculation_entries$q$, '55000');

SELECT pg_temp.expect_error('declaration reference format', $q$
  INSERT INTO declaration_cases (organization_id, reference, obligation_id, created_by) VALUES ('00000000-0000-0000-0000-00000000000a', 'bad ref', '00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-0000000000a3')
$q$, '23514');
SELECT pg_temp.expect_error('a declaration starts as draft', $q$
  INSERT INTO declaration_cases (organization_id, reference, obligation_id, status, created_by) VALUES ('00000000-0000-0000-0000-00000000000a', 'DCL-2026-009', '00000000-0000-0000-0000-000000000b11', 'prepared', '00000000-0000-0000-0000-0000000000a3')
$q$, '23514');
UPDATE organizations SET require_declaration_review = true WHERE id = '00000000-0000-0000-0000-00000000000a';
SET app.user_id = '00000000-0000-0000-0000-0000000000a3';
INSERT INTO declaration_cases (id, organization_id, reference, obligation_id, calculation_id, created_by) VALUES ('00000000-0000-0000-0000-000000000da1', '00000000-0000-0000-0000-00000000000a', 'DCL-2026-009', '00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-000000000ca1', '00000000-0000-0000-0000-0000000000a3');
SELECT pg_temp.expect_true('review requirement is copied from the organization', (SELECT review_required FROM declaration_cases WHERE id = '00000000-0000-0000-0000-000000000da1'));
SELECT pg_temp.expect_true('declaration authority is copied from the primary organization authority', (
  SELECT dc.tax_authority_id = oa.authority_id
    FROM declaration_cases dc
    JOIN organization_authorities oa
      ON oa.organization_id = dc.organization_id AND oa.is_primary
   WHERE dc.id = '00000000-0000-0000-0000-000000000da1'
));
SELECT pg_temp.expect_error('one active declaration per obligation', $q$
  INSERT INTO declaration_cases (organization_id, reference, obligation_id, created_by) VALUES ('00000000-0000-0000-0000-00000000000a', 'DCL-2026-010', '00000000-0000-0000-0000-000000000b11', '00000000-0000-0000-0000-0000000000a3')
$q$, '23505');
SELECT pg_temp.expect_error('calculation of another obligation is refused', $q$
  INSERT INTO declaration_cases (organization_id, reference, obligation_id, calculation_id, created_by) VALUES ('00000000-0000-0000-0000-00000000000a', 'DCL-2026-011', '00000000-0000-0000-0000-000000000b12', '00000000-0000-0000-0000-000000000ca1', '00000000-0000-0000-0000-0000000000a3')
$q$, '23514');
SELECT pg_temp.expect_error('draft cannot be accepted', $q$UPDATE declaration_cases SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-000000000da1'$q$, '23514');
SELECT pg_temp.expect_error('prepared needs a preparer', $q$UPDATE declaration_cases SET status = 'prepared' WHERE id = '00000000-0000-0000-0000-000000000da1'$q$, '23514');
SELECT pg_temp.expect_ok('prepare', $q$UPDATE declaration_cases SET status = 'prepared', prepared_by = '00000000-0000-0000-0000-0000000000a3', prepared_at = now() WHERE id = '00000000-0000-0000-0000-000000000da1'$q$);
SELECT pg_temp.expect_ok('send for review', $q$UPDATE declaration_cases SET status = 'awaiting_review' WHERE id = '00000000-0000-0000-0000-000000000da1'$q$);
SELECT pg_temp.expect_error('preparer cannot approve their own work', $q$
  UPDATE declaration_cases SET status = 'ready', reviewed_by = '00000000-0000-0000-0000-0000000000a3', reviewed_at = now() WHERE id = '00000000-0000-0000-0000-000000000da1'
$q$, '23514');
SELECT pg_temp.expect_error('ready without review is refused', $q$UPDATE declaration_cases SET status = 'ready' WHERE id = '00000000-0000-0000-0000-000000000da1'$q$, '23514');
SELECT pg_temp.expect_ok('approve', $q$
  UPDATE declaration_cases SET status = 'ready', reviewed_by = '00000000-0000-0000-0000-0000000000a1', reviewed_at = now() WHERE id = '00000000-0000-0000-0000-000000000da1'
$q$);
SELECT pg_temp.expect_error('submission needs trace and idempotency key', $q$UPDATE declaration_cases SET status = 'submitting' WHERE id = '00000000-0000-0000-0000-000000000da1'$q$, '23514');
SELECT pg_temp.expect_error('integration submission needs a confirmed production connection', $q$
  UPDATE declaration_cases SET status = 'submitting', submission_mode = 'integration', submission_idempotency_key = gen_random_uuid(), submitted_by = '00000000-0000-0000-0000-0000000000a1' WHERE id = '00000000-0000-0000-0000-000000000da1'
$q$, '23514');
SELECT pg_temp.expect_ok('manual submission of an official calculation', $q$
  UPDATE declaration_cases SET status = 'submitting', submission_mode = 'manual', submission_idempotency_key = gen_random_uuid(), submitted_by = '00000000-0000-0000-0000-0000000000a1' WHERE id = '00000000-0000-0000-0000-000000000da1'
$q$);
SELECT pg_temp.expect_error('content frozen once submitting', $q$UPDATE declaration_cases SET calculation_id = '00000000-0000-0000-0000-000000000ca2' WHERE id = '00000000-0000-0000-0000-000000000da1'$q$, '55000');
SELECT pg_temp.expect_ok('submitted', $q$UPDATE declaration_cases SET status = 'submitted', submitted_at = now() WHERE id = '00000000-0000-0000-0000-000000000da1'$q$);
SELECT pg_temp.expect_error('accepted needs proof', $q$UPDATE declaration_cases SET status = 'accepted' WHERE id = '00000000-0000-0000-0000-000000000da1'$q$, '23514');
SELECT pg_temp.expect_error('external confirmation only when accepted', $q$UPDATE declaration_cases SET external_confirmed_at = now() WHERE id = '00000000-0000-0000-0000-000000000da1'$q$, '23514');
SELECT pg_temp.expect_error('manual confirmation needs a proof document', $q$
  UPDATE declaration_cases SET status = 'accepted', external_reference = 'DGI-123', external_confirmed_at = now(), confirmation_source = 'manual_proof' WHERE id = '00000000-0000-0000-0000-000000000da1'
$q$, '23514');
INSERT INTO documents (id, organization_id, uploaded_by, kind, original_filename, mime_type, size_bytes, sha256, storage_key, scan_status, scanned_at) VALUES ('00000000-0000-0000-0000-000000000d11', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'declaration_proof', 'accuse.pdf', 'application/pdf', 5000, repeat('d', 64), 'k/accuse', 'clean', now());
INSERT INTO document_links (organization_id, document_id, declaration_case_id, linked_by) VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000d11', '00000000-0000-0000-0000-000000000da1', '00000000-0000-0000-0000-0000000000a1');
SELECT pg_temp.expect_ok('accept with proof', $q$
  UPDATE declaration_cases SET status = 'accepted', external_reference = 'DGI-123', external_confirmed_at = now(), confirmation_source = 'manual_proof' WHERE id = '00000000-0000-0000-0000-000000000da1'
$q$);
SELECT pg_temp.expect_true('obligation is completed by the confirmation', (SELECT status = 'completed' FROM organization_obligations WHERE id = '00000000-0000-0000-0000-000000000b11'));
SELECT pg_temp.expect_true('history lists every transition', (SELECT string_agg(coalesce(from_status::text, 'null') || '>' || to_status::text, ',' ORDER BY id) FROM declaration_events WHERE declaration_case_id = '00000000-0000-0000-0000-000000000da1') = 'null>draft,draft>prepared,prepared>awaiting_review,awaiting_review>ready,ready>submitting,submitting>submitted,submitted>accepted');
SELECT pg_temp.expect_true('history records the actor', (SELECT actor_user_id FROM declaration_events WHERE declaration_case_id = '00000000-0000-0000-0000-000000000da1' ORDER BY id LIMIT 1) = '00000000-0000-0000-0000-0000000000a3');
SELECT pg_temp.expect_error('accepted declaration is final', $q$UPDATE declaration_cases SET review_note = 'late edit' WHERE id = '00000000-0000-0000-0000-000000000da1'$q$, '55000');
SELECT pg_temp.expect_error('history is append-only', $q$DELETE FROM declaration_events$q$, '55000');
SELECT pg_temp.expect_error('accepted cannot be reopened', $q$UPDATE declaration_cases SET status = 'draft' WHERE id = '00000000-0000-0000-0000-000000000da1'$q$, '55000');

UPDATE organizations SET require_declaration_review = false WHERE id = '00000000-0000-0000-0000-00000000000a';
INSERT INTO declaration_cases (id, organization_id, reference, obligation_id, calculation_id, created_by) VALUES ('00000000-0000-0000-0000-000000000da2', '00000000-0000-0000-0000-00000000000a', 'DCL-2026-008', '00000000-0000-0000-0000-000000000b12', '00000000-0000-0000-0000-000000000ca2', '00000000-0000-0000-0000-0000000000a3');
UPDATE declaration_cases SET status = 'prepared', prepared_by = '00000000-0000-0000-0000-0000000000a3', prepared_at = now() WHERE id = '00000000-0000-0000-0000-000000000da2';
UPDATE declaration_cases SET status = 'ready' WHERE id = '00000000-0000-0000-0000-000000000da2';
SELECT pg_temp.expect_error('a demonstration calculation cannot be filed for real', $q$
  UPDATE declaration_cases SET status = 'submitting', submission_mode = 'manual', submission_idempotency_key = gen_random_uuid(), submitted_by = '00000000-0000-0000-0000-0000000000a1' WHERE id = '00000000-0000-0000-0000-000000000da2'
$q$, '23514');
SELECT pg_temp.expect_ok('sandbox flow is allowed', $q$
  UPDATE declaration_cases SET is_sandbox = true, status = 'submitting', submission_mode = 'integration', submission_idempotency_key = gen_random_uuid(), submitted_by = '00000000-0000-0000-0000-0000000000a1' WHERE id = '00000000-0000-0000-0000-000000000da2'
$q$);
SELECT pg_temp.expect_ok('rejection', $q$
  UPDATE declaration_cases SET status = 'submitted', submitted_at = now() WHERE id = '00000000-0000-0000-0000-000000000da2';
  UPDATE declaration_cases SET status = 'rejected', rejection_reason = 'Employee count does not match' WHERE id = '00000000-0000-0000-0000-000000000da2';
$q$);
SELECT pg_temp.expect_ok('a rejected declaration returns to draft', $q$UPDATE declaration_cases SET status = 'draft' WHERE id = '00000000-0000-0000-0000-000000000da2'$q$);
SELECT pg_temp.expect_true('overview flags overdue obligations without a filing', (SELECT is_overdue FROM v_obligations_overview WHERE obligation_id = '00000000-0000-0000-0000-000000000b12'));
SELECT pg_temp.expect_true('overview does not flag a completed obligation', (SELECT NOT is_overdue FROM v_obligations_overview WHERE obligation_id = '00000000-0000-0000-0000-000000000b11'));
SELECT pg_temp.expect_ok('regime assignment', $q$
  INSERT INTO tax_regimes (id, code, label) VALUES ('00000000-0000-0000-0000-000000000a11', 'fixture_regime', 'Fixture regime');
  INSERT INTO organization_regime_assignments (organization_authority_id, regime_id, valid_during, source)
  SELECT id, '00000000-0000-0000-0000-000000000a11', '[2026-01-01,2027-01-01)', 'declared_by_user'
    FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a' AND is_primary
$q$);
SELECT pg_temp.expect_ok('different regimes may overlap for one authority', $q$
  INSERT INTO tax_regimes (id, code, label, authority_kind)
  VALUES ('00000000-0000-0000-0000-000000000a12', 'fixture_regime_two', 'Fixture regime two', 'tax');
  INSERT INTO organization_regime_assignments (organization_authority_id, regime_id, valid_during, source)
  SELECT oa.id, '00000000-0000-0000-0000-000000000a12', '[2026-01-01,2027-01-01)', 'declared_by_user'
    FROM organization_authorities oa
   WHERE oa.organization_id = '00000000-0000-0000-0000-00000000000a' AND oa.is_primary
$q$);
SELECT pg_temp.expect_error('a social-security regime cannot use a tax authority', $q$
  INSERT INTO organization_regime_assignments (organization_authority_id, regime_id, valid_during, source)
  SELECT oa.id, regime.id, '[2026-01-01,2027-01-01)', 'declared_by_user'
    FROM organization_authorities oa
    JOIN tax_regimes regime ON regime.code = 'cm_cnps_general'
   WHERE oa.organization_id = '00000000-0000-0000-0000-00000000000a' AND oa.is_primary
$q$, '23514');
SELECT pg_temp.expect_error('regime periods cannot overlap', $q$
  INSERT INTO organization_regime_assignments (organization_authority_id, regime_id, valid_during, source)
  SELECT id, '00000000-0000-0000-0000-000000000a11', '[2026-06-01,2027-06-01)', 'declared_by_user'
    FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a' AND is_primary
$q$, '23P01');

ROLLBACK;
