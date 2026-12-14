-- Retour arrière de 0014_multicurrency : généré par database/scripts/generate_down.py, ne pas modifier à la main.
SET LOCAL search_path = public, extensions;

DROP TRIGGER IF EXISTS invoice_payments_fx ON invoice_payments;
DROP TRIGGER IF EXISTS invoices_fx_guard ON invoices;
DROP TRIGGER IF EXISTS accounting_entries_fx ON accounting_entries;
DROP TRIGGER IF EXISTS organizations_base_currency_guard ON organizations;
DROP TRIGGER IF EXISTS exchange_rates_append_only ON exchange_rates;
DROP INDEX IF EXISTS accounting_entries_exchange_rate_idx;
DROP INDEX IF EXISTS exchange_rates_lookup_idx;
ALTER TABLE invoice_payments DROP CONSTRAINT IF EXISTS invoice_payments_applied_positive;
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoices_base_amounts_valid;
ALTER TABLE accounting_entries DROP CONSTRAINT IF EXISTS accounting_entries_amount_base_positive;
ALTER TABLE payment_providers DROP COLUMN IF EXISTS supported_currencies CASCADE;
ALTER TABLE payment_providers DROP COLUMN IF EXISTS supported_countries CASCADE;
ALTER TABLE invoice_payments DROP COLUMN IF EXISTS exchange_rate_id CASCADE;
ALTER TABLE invoice_payments DROP COLUMN IF EXISTS applied_amount CASCADE;
ALTER TABLE invoice_payments DROP COLUMN IF EXISTS exchange_rate CASCADE;
ALTER TABLE invoices DROP COLUMN IF EXISTS exchange_rate_id CASCADE;
ALTER TABLE invoices DROP COLUMN IF EXISTS total_base CASCADE;
ALTER TABLE invoices DROP COLUMN IF EXISTS tax_total_base CASCADE;
ALTER TABLE invoices DROP COLUMN IF EXISTS subtotal_base CASCADE;
ALTER TABLE invoices DROP COLUMN IF EXISTS exchange_rate CASCADE;
ALTER TABLE accounting_entries DROP COLUMN IF EXISTS exchange_rate_id CASCADE;
ALTER TABLE accounting_entries DROP COLUMN IF EXISTS amount_base CASCADE;
ALTER TABLE accounting_entries DROP COLUMN IF EXISTS exchange_rate CASCADE;
CREATE OR REPLACE VIEW v_invoice_balances AS
SELECT s.*,
  CASE
    WHEN s.status = 'draft' THEN 'draft'
    WHEN s.status = 'cancelled' THEN 'cancelled'
    WHEN s.balance <= 0 THEN 'paid'
    WHEN s.due_date IS NOT NULL AND s.due_date < CURRENT_DATE THEN 'overdue'
    WHEN s.paid_amount > 0 THEN 'partially_paid'
    WHEN s.sent_at IS NOT NULL THEN 'sent'
    ELSE 'issued'
  END AS display_status
FROM (
  SELECT i.id AS invoice_id, i.organization_id, i.number, i.status, i.party_id, i.issue_date, i.due_date, i.sent_at, i.currency, i.total,
    COALESCE(sum(p.amount) FILTER (WHERE p.status = 'confirmed'), 0) AS paid_amount,
    COALESCE(sum(p.amount) FILTER (WHERE p.status = 'pending_confirmation'), 0) AS pending_amount,
    i.total - COALESCE(sum(p.amount) FILTER (WHERE p.status = 'confirmed'), 0) AS balance
  FROM invoices i
  LEFT JOIN invoice_payments p ON p.invoice_id = i.id
  WHERE i.doc_type = 'invoice'
  GROUP BY i.id
) s;
CREATE OR REPLACE VIEW v_monthly_cashflow AS
SELECT organization_id, currency, date_trunc('month', entry_date)::date AS month,
  COALESCE(sum(amount) FILTER (WHERE kind = 'income'), 0) AS income,
  COALESCE(sum(amount) FILTER (WHERE kind = 'expense'), 0) AS expenses,
  count(*) AS entries
FROM accounting_entries
WHERE status = 'validated'
GROUP BY organization_id, currency, date_trunc('month', entry_date);

CREATE OR REPLACE FUNCTION accounting_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_original accounting_entries;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'accounting entry % is not a draft and cannot be deleted', OLD.entry_number USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.corrects_entry_id IS NOT NULL THEN
      SELECT * INTO v_original FROM accounting_entries WHERE id = NEW.corrects_entry_id AND organization_id = NEW.organization_id;
      IF v_original.status IS DISTINCT FROM 'validated' OR v_original.kind <> NEW.kind THEN
        RAISE EXCEPTION 'a correction must target a validated entry of the same kind' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSE
    IF OLD.status <> 'draft' AND ROW(NEW.organization_id, NEW.entry_number, NEW.kind, NEW.entry_date, NEW.amount, NEW.currency, NEW.category_id, NEW.description, NEW.payment_method, NEW.party_id, NEW.created_by, NEW.created_at, NEW.corrects_entry_id)
       IS DISTINCT FROM ROW(OLD.organization_id, OLD.entry_number, OLD.kind, OLD.entry_date, OLD.amount, OLD.currency, OLD.category_id, OLD.description, OLD.payment_method, OLD.party_id, OLD.created_by, OLD.created_at, OLD.corrects_entry_id) THEN
      RAISE EXCEPTION 'entry % is no longer a draft: record a traced correction instead of editing it', OLD.entry_number USING ERRCODE = '55000';
    END IF;
    IF NEW.status = 'corrected' AND OLD.status <> 'corrected' THEN
      IF NOT EXISTS (SELECT 1 FROM accounting_entries c WHERE c.corrects_entry_id = OLD.id AND c.status = 'validated') THEN
        RAISE EXCEPTION 'entry % cannot be marked corrected without a validated correcting entry', OLD.entry_number USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  IF NEW.status = 'validated' AND NEW.corrects_entry_id IS NULL AND (TG_OP = 'INSERT' OR OLD.status <> 'validated') THEN
    IF EXISTS (SELECT 1 FROM accounting_periods p WHERE p.organization_id = NEW.organization_id AND p.status = 'closed' AND p.period @> NEW.entry_date) THEN
      RAISE EXCEPTION 'the accounting period containing % is closed: use a traced correction', NEW.entry_date USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION invoice_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_lines integer;
  v_net numeric;
  v_tax numeric;
  v_is_customer boolean;
  v_target invoices;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'document % is not a draft and cannot be deleted', COALESCE(OLD.number, OLD.id::text) USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.status <> 'draft' THEN
    RAISE EXCEPTION 'a commercial document is created as a draft' USING ERRCODE = '23514';
  END IF;

  IF NEW.credited_invoice_id IS NOT NULL THEN
    SELECT * INTO v_target FROM invoices WHERE id = NEW.credited_invoice_id AND organization_id = NEW.organization_id;
    IF v_target.doc_type IS DISTINCT FROM 'invoice' THEN
      RAISE EXCEPTION 'a credit note must target an invoice' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> 'draft' AND ROW(NEW.organization_id, NEW.doc_type, NEW.number, NEW.party_id, NEW.issue_date, NEW.due_date, NEW.currency, NEW.subtotal, NEW.tax_total, NEW.total, NEW.notes, NEW.credited_invoice_id, NEW.source_quote_id, NEW.issued_at, NEW.issued_by, NEW.created_by)
       IS DISTINCT FROM ROW(OLD.organization_id, OLD.doc_type, OLD.number, OLD.party_id, OLD.issue_date, OLD.due_date, OLD.currency, OLD.subtotal, OLD.tax_total, OLD.total, OLD.notes, OLD.credited_invoice_id, OLD.source_quote_id, OLD.issued_at, OLD.issued_by, OLD.created_by) THEN
      RAISE EXCEPTION 'document % is issued and immutable', COALESCE(OLD.number, OLD.id::text) USING ERRCODE = '55000';
    END IF;
    IF OLD.status = 'draft' AND NEW.status = 'issued' THEN
      SELECT count(*), COALESCE(sum(line_net), 0), COALESCE(sum(line_tax), 0) INTO v_lines, v_net, v_tax FROM invoice_lines WHERE invoice_id = NEW.id;
      IF v_lines = 0 THEN
        RAISE EXCEPTION 'cannot issue a document without lines' USING ERRCODE = '23514';
      END IF;
      IF v_net <> NEW.subtotal OR v_tax <> NEW.tax_total THEN
        RAISE EXCEPTION 'document totals do not match the sum of its lines' USING ERRCODE = '23514';
      END IF;
      SELECT is_customer INTO v_is_customer FROM business_parties WHERE id = NEW.party_id AND organization_id = NEW.organization_id;
      IF NOT COALESCE(v_is_customer, false) THEN
        RAISE EXCEPTION 'the billed party is not flagged as a customer' USING ERRCODE = '23514';
      END IF;
    END IF;
    IF OLD.status = 'issued' AND NEW.status = 'cancelled' THEN
      IF EXISTS (SELECT 1 FROM invoice_payments WHERE invoice_id = OLD.id AND status IN ('confirmed','pending_confirmation')) THEN
        RAISE EXCEPTION 'an invoice with payments cannot be cancelled: issue a credit note or reverse the payments' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION invoice_payment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_invoice invoices;
  v_confirmed numeric;
  v_attempt payment_attempts;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IN ('confirmed','reversed') AND ROW(NEW.invoice_id, NEW.amount, NEW.currency, NEW.organization_id) IS DISTINCT FROM ROW(OLD.invoice_id, OLD.amount, OLD.currency, OLD.organization_id) THEN
    RAISE EXCEPTION 'a confirmed payment cannot be edited' USING ERRCODE = '55000';
  END IF;

  SELECT * INTO v_invoice FROM invoices WHERE id = NEW.invoice_id AND organization_id = NEW.organization_id FOR UPDATE;

  IF TG_OP = 'INSERT' THEN
    IF v_invoice.status <> 'issued' OR v_invoice.doc_type <> 'invoice' THEN
      RAISE EXCEPTION 'payments can only be recorded against an issued invoice' USING ERRCODE = '23514';
    END IF;
    IF NEW.status NOT IN ('pending_confirmation','confirmed') THEN
      RAISE EXCEPTION 'a new payment starts as pending_confirmation or confirmed' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.currency <> v_invoice.currency THEN
    RAISE EXCEPTION 'payment currency differs from invoice currency' USING ERRCODE = '23514';
  END IF;

  IF NEW.source = 'provider' AND NEW.status = 'confirmed' THEN
    SELECT * INTO v_attempt FROM payment_attempts WHERE id = NEW.payment_attempt_id AND organization_id = NEW.organization_id;
    IF v_attempt.status IS DISTINCT FROM 'succeeded' OR v_attempt.purpose <> 'invoice_collection' OR v_attempt.amount <> NEW.amount THEN
      RAISE EXCEPTION 'a provider payment is confirmed only by a succeeded matching payment attempt' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.status = 'confirmed' AND (TG_OP = 'INSERT' OR OLD.status <> 'confirmed') THEN
    SELECT COALESCE(sum(amount), 0) INTO v_confirmed FROM invoice_payments WHERE invoice_id = NEW.invoice_id AND status = 'confirmed' AND id <> NEW.id;
    IF v_confirmed + NEW.amount > v_invoice.total THEN
      RAISE EXCEPTION 'confirmed payments would exceed the invoice total' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION tax_calculation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_set tax_rule_sets;
  v_rule tax_rules;
  v_obligation organization_obligations;
BEGIN
  SELECT * INTO v_rule FROM tax_rules WHERE id = NEW.rule_id;
  SELECT * INTO v_set FROM tax_rule_sets WHERE id = v_rule.rule_set_id;
  SELECT * INTO v_obligation FROM organization_obligations WHERE id = NEW.obligation_id AND organization_id = NEW.organization_id;
  IF v_rule.obligation_type_id IS DISTINCT FROM v_obligation.obligation_type_id OR v_obligation.period_start <> NEW.period_start OR v_obligation.period_end <> NEW.period_end THEN
    RAISE EXCEPTION 'calculation does not match the obligation type or period' USING ERRCODE = '23514';
  END IF;
  NEW.is_demonstration := v_set.is_demonstration;
  NEW.is_official := (v_set.status = 'validated' AND NOT v_set.is_demonstration AND v_set.valid_during @> NEW.period_end);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION tax_calculation_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_entry accounting_entries;
  v_calc tax_calculations;
BEGIN
  SELECT * INTO v_entry FROM accounting_entries WHERE id = NEW.accounting_entry_id AND organization_id = NEW.organization_id;
  SELECT * INTO v_calc FROM tax_calculations WHERE id = NEW.calculation_id AND organization_id = NEW.organization_id;
  IF v_entry.status IS DISTINCT FROM 'validated' THEN
    RAISE EXCEPTION 'only validated entries can feed a tax calculation' USING ERRCODE = '23514';
  END IF;
  IF v_entry.entry_date < v_calc.period_start OR v_entry.entry_date > v_calc.period_end THEN
    RAISE EXCEPTION 'entry date is outside the calculation period' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION payment_attempt_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_provider payment_providers;
  v_declaration_status declaration_status;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'created' THEN
      RAISE EXCEPTION 'a payment attempt starts as created' USING ERRCODE = '23514';
    END IF;
    SELECT * INTO v_provider FROM payment_providers WHERE id = NEW.provider_id;
    IF NOT v_provider.is_enabled THEN
      RAISE EXCEPTION 'payment provider % is not enabled', v_provider.code USING ERRCODE = '23514';
    END IF;
    IF NEW.declaration_case_id IS NOT NULL THEN
      SELECT status INTO v_declaration_status FROM declaration_cases WHERE id = NEW.declaration_case_id;
      IF v_declaration_status = 'cancelled' THEN
        RAISE EXCEPTION 'cannot pay a cancelled declaration' USING ERRCODE = '23514';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(NEW.organization_id, NEW.purpose, NEW.declaration_case_id, NEW.provider_id, NEW.internal_reference, NEW.idempotency_key, NEW.amount, NEW.currency, NEW.method, NEW.requested_by, NEW.requested_at)
     IS DISTINCT FROM ROW(OLD.organization_id, OLD.purpose, OLD.declaration_case_id, OLD.provider_id, OLD.internal_reference, OLD.idempotency_key, OLD.amount, OLD.currency, OLD.method, OLD.requested_by, OLD.requested_at) THEN
    RAISE EXCEPTION 'payment attempt identity and amount are immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.provider_reference IS NOT NULL AND NEW.provider_reference IS DISTINCT FROM OLD.provider_reference THEN
    RAISE EXCEPTION 'provider reference is immutable once set' USING ERRCODE = '55000';
  END IF;
  IF NEW.status = 'succeeded' AND OLD.status <> 'succeeded' THEN
    IF NOT EXISTS (SELECT 1 FROM payment_events e WHERE e.payment_attempt_id = OLD.id AND e.reported_status = 'succeeded' AND e.signature_verified) THEN
      RAISE EXCEPTION 'a payment is succeeded only after a verified provider event' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.status = 'refunded' AND OLD.status <> 'refunded' THEN
    IF NOT EXISTS (SELECT 1 FROM payment_events e WHERE e.payment_attempt_id = OLD.id AND e.reported_status = 'refunded' AND e.signature_verified) THEN
      RAISE EXCEPTION 'a refund requires a verified provider event' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TABLE IF EXISTS exchange_rates CASCADE;
DROP FUNCTION IF EXISTS invoice_settled_amount(uuid, uuid) CASCADE;
DROP FUNCTION IF EXISTS invoice_payment_fx() CASCADE;
DROP FUNCTION IF EXISTS invoice_fx() CASCADE;
DROP FUNCTION IF EXISTS accounting_entry_fx() CASCADE;
DROP FUNCTION IF EXISTS organization_base_currency_guard() CASCADE;
DROP FUNCTION IF EXISTS fx_tolerance(char(3)) CASCADE;
DROP FUNCTION IF EXISTS fx_rate(char(3), char(3), date) CASCADE;

DELETE FROM currencies WHERE code IN ('XOF','EUR','USD');
