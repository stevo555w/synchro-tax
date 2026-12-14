CREATE FUNCTION pg_temp.add_entry(p_org uuid, p_kind entry_kind, p_date date, p_amount numeric, p_category text, p_description text, p_method payment_method, p_party text, p_by uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_id uuid := gen_random_uuid();
  v_number bigint := next_sequence_value(p_org, 'entry', EXTRACT(YEAR FROM p_date)::int);
BEGIN
  INSERT INTO accounting_entries (id, organization_id, entry_number, kind, entry_date, amount, category_id, description, payment_method, party_id, status, created_by, validated_at, validated_by)
  VALUES (
    v_id, p_org, 'TRX-' || EXTRACT(YEAR FROM p_date)::int || '-' || lpad((1000 + v_number)::text, 4, '0'), p_kind, p_date, p_amount,
    (SELECT id FROM accounting_categories WHERE organization_id = p_org AND kind = p_kind AND code = p_category),
    p_description, p_method,
    (SELECT id FROM business_parties WHERE organization_id = p_org AND name = p_party),
    'validated', p_by, now(), p_by
  );
  RETURN v_id;
END;
$$;

CREATE FUNCTION pg_temp.add_invoice(p_org uuid, p_number text, p_party text, p_issue date, p_due date, p_description text, p_total numeric, p_issue_it boolean, p_by uuid)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO invoices (id, organization_id, party_id, issue_date, due_date, subtotal, tax_total, total, created_by)
  VALUES (v_id, p_org, (SELECT id FROM business_parties WHERE organization_id = p_org AND name = p_party), p_issue, p_due, p_total, 0, p_total, p_by);
  INSERT INTO invoice_lines (organization_id, invoice_id, position, description, quantity, unit_price, line_net, line_tax)
  VALUES (p_org, v_id, 1, p_description, 1, p_total, p_total, 0);
  IF p_issue_it THEN
    UPDATE invoices SET status = 'issued', number = p_number, issued_at = p_issue + time '09:00', issued_by = p_by, sent_at = p_issue + time '09:30' WHERE id = v_id;
  END IF;
  RETURN v_id;
END;
$$;

DO $$
DECLARE
  v_amina uuid := gen_random_uuid();
  v_clarisse uuid := gen_random_uuid();
  v_patrick uuid := gen_random_uuid();
  v_marie uuid := gen_random_uuid();
  v_ruth uuid := gen_random_uuid();
  v_org uuid := gen_random_uuid();
  v_m_amina uuid := gen_random_uuid();
  v_m_clarisse uuid := gen_random_uuid();
  v_m_patrick uuid := gen_random_uuid();
  v_set uuid := gen_random_uuid();
  v_t_turnover uuid := gen_random_uuid();
  v_t_payroll uuid := gen_random_uuid();
  v_t_licence uuid := gen_random_uuid();
  v_r_turnover uuid := gen_random_uuid();
  v_r_payroll uuid := gen_random_uuid();
  v_r_licence uuid := gen_random_uuid();
  v_provider uuid := gen_random_uuid();
  v_inv uuid;
  v_attempt uuid;
  v_ob uuid;
  v_calc uuid;
  v_case uuid;
  v_doc uuid;
  v_author uuid := gen_random_uuid();
BEGIN
  PERFORM set_config('app.user_id', v_amina::text, true);

  INSERT INTO users (id, full_name, email, email_verified_at, phone_e164, phone_verified_at, status, created_at) VALUES
    (v_amina, 'Amina Nguemo', 'amina.nguemo@demo.cm', now(), '+237699012214', now(), 'active', '2025-03-04 09:00+00'),
    (v_clarisse, 'Clarisse Tchana', 'clarisse.tchana@demo.cm', now(), NULL, NULL, 'active', '2025-04-01 09:00+00'),
    (v_patrick, 'Patrick Mvondo', 'patrick.mvondo@demo.cm', now(), NULL, NULL, 'active', '2025-04-01 09:00+00'),
    (v_marie, 'Marie Foning', 'marie.foning@guc-demo.cm', now(), NULL, NULL, 'active', '2025-01-10 09:00+00'),
    (v_ruth, 'Ruth Mbarga', NULL, NULL, '+237699012218', now(), 'active', '2026-01-10 09:00+00'),
    (v_author, 'Auteur des règles démo', 'regles@guc-demo.cm', now(), NULL, NULL, 'active', '2025-01-10 09:00+00');

  INSERT INTO user_consents (user_id, consent, document_version) VALUES
    (v_amina, 'terms_of_use', 'demo-1'), (v_amina, 'personal_data_processing', 'demo-1');

  INSERT INTO organizations (id, kind, legal_name, trade_name, sector, city, region, verification_status, verified_at, require_declaration_review, created_by)
  VALUES (v_org, 'individual', 'Amina Nguemo', 'Atelier Nguemo Couture', 'Couture et confection', 'Douala', 'Littoral', 'to_complete', NULL, true, v_amina);
  INSERT INTO organization_authorities (organization_id, authority_id, is_primary)
  SELECT v_org, id, true FROM tax_authorities WHERE code = 'cm_dgi';
  UPDATE organizations SET verification_status = 'in_verification' WHERE id = v_org;
  UPDATE organizations SET verification_status = 'verified', verified_at = now() WHERE id = v_org;
  INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value, verification_result, verification_source, verified_at, is_primary)
  SELECT id, 'cm_niu', 'P099912345601D', 'verified', 'manual_review', now(), true
    FROM organization_authorities
   WHERE organization_id = v_org AND is_primary;
  INSERT INTO organization_verifications (organization_id, check_type, result, source, checked_by, details)
  VALUES (v_org, 'niu', 'verified', 'manual_review', v_marie, '{"note":"démonstration"}');

  INSERT INTO organization_memberships (id, organization_id, user_id) VALUES (v_m_amina, v_org, v_amina), (v_m_clarisse, v_org, v_clarisse), (v_m_patrick, v_org, v_patrick);
  INSERT INTO access_grants (membership_id, role_id, granted_by)
  SELECT v_m_amina, id, v_amina FROM roles WHERE code = 'org_owner' AND organization_id IS NULL;
  INSERT INTO access_grants (membership_id, role_id, granted_by)
  SELECT v_m_clarisse, id, v_amina FROM roles WHERE code = 'preparer' AND organization_id IS NULL;
  INSERT INTO access_grants (membership_id, role_id, granted_by)
  SELECT v_m_patrick, id, v_amina FROM roles WHERE code = 'approver' AND organization_id IS NULL;
  INSERT INTO platform_role_assignments (user_id, role_id, reason, granted_by)
  SELECT v_marie, id, 'agent de support de démonstration', v_amina FROM roles WHERE code = 'support_agent';

  INSERT INTO accounting_categories (organization_id, kind, code, label) VALUES
    (v_org, 'income', 'goods', 'Sales of goods'), (v_org, 'income', 'services', 'Services'), (v_org, 'income', 'training', 'Training'),
    (v_org, 'expense', 'rent', 'Rent'), (v_org, 'expense', 'stock', 'Stock purchases'), (v_org, 'expense', 'staff', 'Staff costs'),
    (v_org, 'expense', 'transport', 'Transport & fuel'), (v_org, 'expense', 'utilities', 'Utilities'),
    (v_org, 'expense', 'office', 'Office supplies'), (v_org, 'expense', 'telecom', 'Telecom & internet');

  INSERT INTO business_parties (organization_id, name, is_customer, is_supplier, phone, city) VALUES
    (v_org, 'Cabinet Ebodé Conseil', true, false, '+237699000127', 'Douala'),
    (v_org, 'Pharmacie du Wouri Centre', true, false, '+237699005813', 'Douala'),
    (v_org, 'Garage Fotso Auto', true, false, '+237699007340', 'Bafoussam'),
    (v_org, 'Boulangerie La Référence', true, false, '+237699001985', 'Yaoundé'),
    (v_org, 'Clinique Bethesda Akwa', true, false, '+237699006602', 'Douala'),
    (v_org, 'Lycée Bilingue de Bonamoussadi', true, false, '+237699008751', 'Douala'),
    (v_org, 'Société Ndongo & Fils', true, false, '+237699003276', 'Yaoundé'),
    (v_org, 'Immobilière Bonapriso SARL', false, true, '+237699001022', 'Douala'),
    (v_org, 'Quincaillerie Essomba & Frères', false, true, '+237699002468', 'Douala'),
    (v_org, 'Connect Littoral SA', false, true, '+237699003990', 'Douala'),
    (v_org, 'Électricité Littoral Services', false, true, '+237699004715', 'Douala'),
    (v_org, 'Station Wouri Carburants', false, true, '+237699005283', 'Douala');

  PERFORM pg_temp.add_entry(v_org, 'income', '2026-10-12', 340000, 'training', 'Staff training — spreadsheet module', 'bank_transfer', 'Lycée Bilingue de Bonamoussadi', v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'expense', '2026-10-12', 49000, 'office', 'Printer paper and toner', 'cash', NULL, v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'expense', '2026-10-11', 150000, 'staff', 'Monthly transport allowances', 'mobile_money', NULL, v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'income', '2026-10-10', 185000, 'goods', 'Counter sales collected via mobile money', 'mobile_money', NULL, v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'expense', '2026-10-09', 96000, 'transport', 'Delivery van fuel — week 41', 'cash', 'Station Wouri Carburants', v_clarisse);
  v_doc := pg_temp.add_entry(v_org, 'income', '2026-10-08', 540000, 'services', 'Payment of INV-2026-0138 — network installation', 'mobile_money', 'Clinique Bethesda Akwa', v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'expense', '2026-10-07', 78000, 'telecom', 'Fibre internet subscription — October', 'mobile_money', 'Connect Littoral SA', v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'income', '2026-10-06', 315000, 'goods', 'Cash sales — showroom', 'cash', NULL, v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'income', '2026-10-04', 420000, 'services', 'Logistics consulting engagement', 'bank_transfer', 'Société Ndongo & Fils', v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'income', '2026-10-02', 650000, 'goods', 'Payment of INV-2026-0141 — packaging materials', 'bank_transfer', 'Boulangerie La Référence', v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'expense', '2026-10-01', 450000, 'rent', 'Workshop rent — October', 'bank_transfer', 'Immobilière Bonapriso SARL', v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'expense', '2026-10-03', 312000, 'stock', 'Fabric and thread stock', 'cash', 'Quincaillerie Essomba & Frères', v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'expense', '2026-10-05', 45000, 'utilities', 'Electricity — workshop', 'mobile_money', 'Électricité Littoral Services', v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'income', '2026-09-15', 2640000, 'goods', 'September sales summary', 'cash', NULL, v_clarisse);
  PERFORM pg_temp.add_entry(v_org, 'expense', '2026-09-20', 1310000, 'stock', 'September purchases summary', 'cash', NULL, v_clarisse);
  UPDATE document_sequences SET last_value = GREATEST(last_value, 147) WHERE organization_id = v_org AND sequence_key = 'invoice';
  INSERT INTO document_sequences (organization_id, sequence_key, sequence_year, last_value) VALUES (v_org, 'invoice', 2026, 147) ON CONFLICT DO NOTHING;

  PERFORM pg_temp.add_invoice(v_org, 'INV-2026-0147', 'Lycée Bilingue de Bonamoussadi', '2026-10-13', '2026-11-12', 'Spreadsheet training', 125000, false, v_clarisse);
  v_inv := pg_temp.add_invoice(v_org, 'INV-2026-0146', 'Cabinet Ebodé Conseil', '2026-10-11', '2026-11-10', 'Consulting package', 210000, true, v_amina);
  v_inv := pg_temp.add_invoice(v_org, 'INV-2026-0144', 'Pharmacie du Wouri Centre', '2026-09-22', '2026-10-22', 'Uniform order', 189000, true, v_amina);
  INSERT INTO invoice_payments (organization_id, invoice_id, amount, paid_on, method, source, status, confirmed_at, created_by)
  VALUES (v_org, v_inv, 89000, '2026-10-05', 'cash', 'manual', 'confirmed', now(), v_amina);
  v_inv := pg_temp.add_invoice(v_org, 'INV-2026-0141', 'Boulangerie La Référence', '2026-09-18', '2026-10-18', 'Packaging materials', 650000, true, v_amina);
  INSERT INTO invoice_payments (organization_id, invoice_id, amount, paid_on, method, source, status, confirmed_at, created_by)
  VALUES (v_org, v_inv, 650000, '2026-10-02', 'bank_transfer', 'manual', 'confirmed', now(), v_amina);
  v_inv := pg_temp.add_invoice(v_org, 'INV-2026-0139', 'Garage Fotso Auto', '2026-09-12', '2026-10-12', 'Workshop curtains', 175000, true, v_amina);
  v_inv := pg_temp.add_invoice(v_org, 'INV-2026-0138', 'Clinique Bethesda Akwa', '2026-09-10', '2026-10-10', 'Network installation', 540000, true, v_amina);
  INSERT INTO invoice_payments (organization_id, invoice_id, amount, paid_on, method, source, status, confirmed_at, created_by)
  VALUES (v_org, v_inv, 540000, '2026-10-08', 'mobile_money', 'manual', 'confirmed', now(), v_amina);

  INSERT INTO payment_providers (id, code, name, kind, is_enabled, is_sandbox) VALUES (v_provider, 'sandbox', 'Simulated payment provider', 'sandbox', true, true);
  SELECT id INTO v_inv FROM invoices WHERE organization_id = v_org AND number = 'INV-2026-0146';
  v_attempt := gen_random_uuid();
  INSERT INTO payment_attempts (id, organization_id, purpose, provider_id, internal_reference, idempotency_key, amount, method, requested_by)
  VALUES (v_attempt, v_org, 'invoice_collection', v_provider, 'PAY-2026-DEMO001', 'demo-idem-0001', 50000, 'mobile_money', v_amina);
  UPDATE payment_attempts SET status = 'pending', provider_reference = 'SIM-0001' WHERE id = v_attempt;
  INSERT INTO invoice_payments (organization_id, invoice_id, amount, paid_on, method, source, status, payment_attempt_id, created_by)
  VALUES (v_org, v_inv, 50000, '2026-10-13', 'mobile_money', 'provider', 'pending_confirmation', v_attempt, v_amina);
  SELECT id INTO v_inv FROM invoices WHERE organization_id = v_org AND number = 'INV-2026-0139';
  v_attempt := gen_random_uuid();
  INSERT INTO payment_attempts (id, organization_id, purpose, provider_id, internal_reference, idempotency_key, amount, method, requested_by)
  VALUES (v_attempt, v_org, 'invoice_collection', v_provider, 'PAY-2026-DEMO002', 'demo-idem-0002', 175000, 'mobile_money', v_amina);
  UPDATE payment_attempts SET status = 'failed', failed_at = now(), status_reason = 'insufficient funds (simulated)' WHERE id = v_attempt;

  INSERT INTO tax_obligation_types (id, code, label, frequency) VALUES
    (v_t_turnover, 'monthly_turnover_declaration', 'Monthly turnover declaration', 'monthly'),
    (v_t_payroll, 'payroll_withholding_statement', 'Payroll withholding statement', 'monthly'),
    (v_t_licence, 'business_licence_renewal', 'Business licence renewal', 'annual');
  INSERT INTO tax_rule_sets (id, code, version, name, is_demonstration, created_by)
  VALUES (v_set, 'demo-rules', 1, 'Demonstration rule set v0.3 (not an official rate)', true, v_author);
  INSERT INTO tax_rules (id, rule_set_id, obligation_type_id, applicability, formula, due_date_rule) VALUES
    (v_r_turnover, v_set, v_t_turnover, '{}', '{"type":"rate_on_base","base":"validated_income","rate_percent":"2","demonstration":true}', '{"day_of_month":15,"month_offset":1}'),
    (v_r_payroll, v_set, v_t_payroll, '{}', '{"type":"statement","demonstration":true}', '{"day_of_month":15,"month_offset":1}'),
    (v_r_licence, v_set, v_t_licence, '{}', '{"type":"renewal","demonstration":true}', '{"month":2,"day":28,"year_offset":0}');

  INSERT INTO organization_obligations (organization_id, obligation_type_id, rule_id, period_start, period_end, due_date) VALUES
    (v_org, v_t_turnover, v_r_turnover, '2026-07-01', '2026-07-31', '2026-08-15'),
    (v_org, v_t_payroll, v_r_payroll, '2026-08-01', '2026-08-31', '2026-09-15'),
    (v_org, v_t_turnover, v_r_turnover, '2026-08-01', '2026-08-31', '2026-09-15'),
    (v_org, v_t_turnover, v_r_turnover, '2026-09-01', '2026-09-30', '2026-10-15'),
    (v_org, v_t_payroll, v_r_payroll, '2026-09-01', '2026-09-30', '2026-10-15'),
    (v_org, v_t_turnover, v_r_turnover, '2026-10-01', '2026-10-31', '2026-11-15'),
    (v_org, v_t_licence, v_r_licence, '2027-01-01', '2027-12-31', '2027-02-28');

  PERFORM set_config('app.user_id', v_clarisse::text, true);
  FOR v_ob, v_case IN SELECT id, gen_random_uuid() FROM organization_obligations WHERE organization_id = v_org AND period_start < '2026-10-01' AND obligation_type_id <> v_t_licence AND NOT (obligation_type_id = v_t_payroll AND period_start = '2026-09-01') ORDER BY period_start, obligation_type_id LOOP
    v_calc := gen_random_uuid();
    INSERT INTO tax_calculations (id, organization_id, obligation_id, rule_id, period_start, period_end, inputs, result_amount, explanation, calculated_by)
    SELECT v_calc, v_org, o.id, o.rule_id, o.period_start, o.period_end, '{"demonstration":true}',
      CASE o.period_start WHEN '2026-07-01' THEN 35200 WHEN '2026-08-01' THEN CASE WHEN o.obligation_type_id = v_t_payroll THEN 18400 ELSE 46200 END ELSE 52800 END,
      '[{"step":"demonstration","note":"Illustrative amount from the demonstration rule set, not an official figure"}]', v_clarisse
    FROM organization_obligations o WHERE o.id = v_ob;
    INSERT INTO declaration_cases (id, organization_id, reference, obligation_id, calculation_id, is_sandbox, created_by)
    SELECT v_case, v_org, 'DCL-2026-' || lpad((CASE WHEN o.period_start = '2026-07-01' THEN 6 WHEN o.obligation_type_id = v_t_payroll THEN 7 WHEN o.period_start = '2026-08-01' THEN 8 ELSE 9 END)::text, 3, '0'), o.id, v_calc, true, v_clarisse
    FROM organization_obligations o WHERE o.id = v_ob;
    UPDATE declaration_cases SET status = 'prepared', prepared_by = v_clarisse, prepared_at = now() WHERE id = v_case;
    IF (SELECT period_start FROM organization_obligations WHERE id = v_ob) < '2026-09-01' THEN
      UPDATE declaration_cases SET status = 'awaiting_review' WHERE id = v_case;
      UPDATE declaration_cases SET status = 'ready', reviewed_by = v_patrick, reviewed_at = now() WHERE id = v_case;
      UPDATE declaration_cases SET status = 'submitting', submission_mode = 'integration', submission_idempotency_key = gen_random_uuid(), submitted_by = v_patrick WHERE id = v_case;
      UPDATE declaration_cases SET status = 'submitted', submitted_at = now() WHERE id = v_case;
    ELSE
      UPDATE declaration_cases SET status = 'awaiting_review' WHERE id = v_case;
    END IF;
  END LOOP;
  UPDATE declaration_cases SET status = 'accepted', external_reference = 'SIM-DCL-0006', external_confirmed_at = now(), confirmation_source = 'integration' WHERE reference = 'DCL-2026-006';
  UPDATE declaration_cases SET status = 'rejected', rejection_reason = 'Employee count does not match the payroll register' WHERE reference = 'DCL-2026-007';
  INSERT INTO declaration_cases (organization_id, reference, obligation_id, is_sandbox, created_by)
  SELECT v_org, 'DCL-2026-010', id, true, v_clarisse FROM organization_obligations WHERE organization_id = v_org AND period_start = '2026-10-01' AND obligation_type_id = v_t_turnover;

  INSERT INTO support_tickets (requester_user_id, category, subject, priority, status, assigned_to) VALUES
    (v_ruth, 'Declarations', 'Cannot see my September declaration', 'high', 'open', v_marie);
  INSERT INTO support_ticket_messages (ticket_id, author_user_id, body, is_internal)
  SELECT id, v_ruth, 'I prepared my September declaration yesterday but it no longer appears in my list. Was it deleted?', false FROM support_tickets WHERE subject LIKE 'Cannot see%';
  INSERT INTO support_ticket_messages (ticket_id, author_user_id, body, is_internal)
  SELECT id, v_marie, 'Account summary shows 1 draft for Sep 2026 filtered under "Drafts". Guiding user to the filter.', true FROM support_tickets WHERE subject LIKE 'Cannot see%';

  INSERT INTO notifications (user_id, organization_id, type, params) VALUES
    (v_amina, v_org, 'declaration.awaiting_review', '{"reference":"DCL-2026-009"}'),
    (v_amina, v_org, 'obligation.due_soon', '{"obligation":"monthly_turnover_declaration","period":"2026-09"}'),
    (v_amina, v_org, 'payment.failed', '{"invoice":"INV-2026-0139"}');

  INSERT INTO audit_events (actor_type, actor_user_id, organization_id, action, object_type, object_id, outcome) VALUES
    ('user', v_amina, v_org, 'auth.signed_in', 'user', v_amina::text, 'success'),
    ('user', v_clarisse, v_org, 'declaration.created', 'declaration_case', 'DCL-2026-010', 'success'),
    ('support', v_marie, NULL, 'support.account_lookup', 'user', v_ruth::text, 'success');
END
$$;
