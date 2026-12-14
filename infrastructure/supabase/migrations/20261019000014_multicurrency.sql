-- =============================================================================
-- Migration 0014 : devises multiples, taux de change et montants de référence
-- Prérequis : 0013 (pays et devises), 0004 (écritures), 0006 (factures), 0008 (paiements)
-- Contenu :
--   * taux de change historisés et sélection selon la date d'opération
--   * devise de base par organisation et contrôles de cohérence
--   * montants convertis figés pour écritures, factures et règlements
--   * vérification des pays et devises pris en charge par les prestataires
-- =============================================================================
SET LOCAL search_path = public, extensions;

-- Taux de change historisés avec leur source. La parité fixe du franc CFA avec l'euro est chargée.
-- Ajout seul.
CREATE TABLE exchange_rates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  base_currency char(3) NOT NULL REFERENCES currencies (code),
  quote_currency char(3) NOT NULL REFERENCES currencies (code),
  rate numeric(20,10) NOT NULL CHECK (rate > 0),
  rate_date date NOT NULL,
  source exchange_rate_source NOT NULL,
  source_reference text NOT NULL CHECK (char_length(btrim(source_reference)) > 0),
  is_fixed boolean NOT NULL DEFAULT false,
  recorded_by uuid REFERENCES users (id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exchange_rates_distinct_currencies CHECK (base_currency <> quote_currency),
  CONSTRAINT exchange_rates_fixed_source CHECK (is_fixed = (source = 'fixed_parity')),
  UNIQUE (base_currency, quote_currency, rate_date, source)
);
CREATE INDEX exchange_rates_lookup_idx ON exchange_rates (base_currency, quote_currency, rate_date DESC);
-- BEFORE delete or update : Refuse toute modification ou suppression : sert aux tables en ajout
-- seul.
CREATE TRIGGER exchange_rates_append_only BEFORE UPDATE OR DELETE ON exchange_rates FOR EACH ROW EXECUTE FUNCTION reject_mutation();


-- Retourne le taux de conversion entre deux devises à une date, en direct, inverse ou via l'euro.
-- NULL si aucun taux.
CREATE FUNCTION fx_rate(p_from char(3), p_to char(3), p_on date) RETURNS numeric LANGUAGE plpgsql STABLE AS $$
DECLARE
  v numeric;
  v_first numeric;
  v_second numeric;
BEGIN
  IF p_from = p_to THEN
    RETURN 1;
  END IF;
  SELECT rate INTO v FROM exchange_rates WHERE base_currency = p_from AND quote_currency = p_to AND rate_date <= p_on ORDER BY is_fixed DESC, rate_date DESC LIMIT 1;
  IF v IS NOT NULL THEN
    RETURN v;
  END IF;
  SELECT 1 / rate INTO v FROM exchange_rates WHERE base_currency = p_to AND quote_currency = p_from AND rate_date <= p_on ORDER BY is_fixed DESC, rate_date DESC LIMIT 1;
  IF v IS NOT NULL THEN
    RETURN v;
  END IF;
  IF p_from <> 'EUR' AND p_to <> 'EUR' THEN
    v_first := fx_rate(p_from, 'EUR', p_on);
    v_second := fx_rate('EUR', p_to, p_on);
    IF v_first IS NOT NULL AND v_second IS NOT NULL THEN
      RETURN v_first * v_second;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

-- Tolérance d'arrondi d'une devise : une demi-unité de sa plus petite décimale.
CREATE FUNCTION fx_tolerance(p_currency char(3)) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT 0.5 * power(10::numeric, -minor_unit) + 0.0000001 FROM currencies WHERE code = p_currency;
$$;

-- La devise de référence ne change plus dès que l'organisation a des données comptables.
CREATE FUNCTION organization_base_currency_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM accounting_entries WHERE organization_id = OLD.id) OR EXISTS (SELECT 1 FROM invoices WHERE organization_id = OLD.id) THEN
    RAISE EXCEPTION 'the base currency cannot change once the organization holds accounting data' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE update of base_currency : La devise de référence ne change plus dès que l'organisation a
-- des données comptables.
CREATE TRIGGER organizations_base_currency_guard BEFORE UPDATE OF base_currency ON organizations FOR EACH ROW WHEN (OLD.base_currency IS DISTINCT FROM NEW.base_currency) EXECUTE FUNCTION organization_base_currency_guard();

ALTER TABLE accounting_entries
  ADD COLUMN exchange_rate numeric(20,10) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
  ADD COLUMN amount_base numeric(18,2),
  ADD COLUMN exchange_rate_id uuid REFERENCES exchange_rates (id);
UPDATE accounting_entries SET amount_base = amount;
ALTER TABLE accounting_entries ALTER COLUMN amount_base SET NOT NULL;
ALTER TABLE accounting_entries ADD CONSTRAINT accounting_entries_amount_base_positive CHECK (amount_base > 0);
CREATE INDEX accounting_entries_exchange_rate_idx ON accounting_entries (exchange_rate_id) WHERE exchange_rate_id IS NOT NULL;

-- Fixe ou contrôle le taux et le montant de référence d'une écriture en devise.
CREATE FUNCTION accounting_entry_fx() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_base char(3);
  v_enabled boolean;
  v_rate exchange_rates;
BEGIN
  SELECT base_currency INTO v_base FROM organizations WHERE id = NEW.organization_id;
  IF v_base IS NULL THEN
    RAISE EXCEPTION 'organization % is not accessible', NEW.organization_id USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' OR NEW.currency IS DISTINCT FROM OLD.currency THEN
    SELECT is_enabled INTO v_enabled FROM currencies WHERE code = NEW.currency;
    IF NOT COALESCE(v_enabled, false) THEN
      RAISE EXCEPTION 'currency % is not enabled', NEW.currency USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.currency = v_base THEN
    NEW.exchange_rate := 1;
    NEW.amount_base := NEW.amount;
    NEW.exchange_rate_id := NULL;
  ELSE
    IF NEW.amount_base IS NULL OR abs(NEW.amount_base - NEW.amount * NEW.exchange_rate) > fx_tolerance(v_base) THEN
      RAISE EXCEPTION 'amount_base must equal amount times exchange_rate within rounding' USING ERRCODE = '23514';
    END IF;
    IF NEW.exchange_rate_id IS NOT NULL THEN
      SELECT * INTO v_rate FROM exchange_rates WHERE id = NEW.exchange_rate_id;
      IF NOT ((v_rate.base_currency = NEW.currency AND v_rate.quote_currency = v_base) OR (v_rate.base_currency = v_base AND v_rate.quote_currency = NEW.currency)) THEN
        RAISE EXCEPTION 'the referenced exchange rate does not link % and %', NEW.currency, v_base USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of currency, amount, exchange_rate, amount_base, exchange_rate_id : Fixe
-- ou contrôle le taux et le montant de référence d'une écriture en devise.
CREATE TRIGGER accounting_entries_fx BEFORE INSERT OR UPDATE OF currency, amount, exchange_rate, amount_base, exchange_rate_id ON accounting_entries FOR EACH ROW EXECUTE FUNCTION accounting_entry_fx();

-- Garde-fou des écritures : immuabilité hors brouillon, corrections tracées, périodes clôturées.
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
    IF OLD.status <> 'draft' AND ROW(NEW.organization_id, NEW.entry_number, NEW.kind, NEW.entry_date, NEW.amount, NEW.currency, NEW.exchange_rate, NEW.amount_base, NEW.exchange_rate_id, NEW.category_id, NEW.description, NEW.payment_method, NEW.party_id, NEW.created_by, NEW.created_at, NEW.corrects_entry_id)
       IS DISTINCT FROM ROW(OLD.organization_id, OLD.entry_number, OLD.kind, OLD.entry_date, OLD.amount, OLD.currency, OLD.exchange_rate, OLD.amount_base, OLD.exchange_rate_id, OLD.category_id, OLD.description, OLD.payment_method, OLD.party_id, OLD.created_by, OLD.created_at, OLD.corrects_entry_id) THEN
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

ALTER TABLE invoices
  ADD COLUMN exchange_rate numeric(20,10) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
  ADD COLUMN subtotal_base numeric(18,2),
  ADD COLUMN tax_total_base numeric(18,2),
  ADD COLUMN total_base numeric(18,2),
  ADD COLUMN exchange_rate_id uuid REFERENCES exchange_rates (id);
UPDATE invoices SET subtotal_base = subtotal, tax_total_base = tax_total, total_base = total;
ALTER TABLE invoices ALTER COLUMN subtotal_base SET NOT NULL, ALTER COLUMN tax_total_base SET NOT NULL, ALTER COLUMN total_base SET NOT NULL;
ALTER TABLE invoices ALTER COLUMN subtotal_base SET DEFAULT 0, ALTER COLUMN tax_total_base SET DEFAULT 0, ALTER COLUMN total_base SET DEFAULT 0;
ALTER TABLE invoices ADD CONSTRAINT invoices_base_amounts_valid CHECK (subtotal_base >= 0 AND tax_total_base >= 0 AND total_base = subtotal_base + tax_total_base);

-- Fixe ou contrôle les montants de référence d'une facture en devise.
CREATE FUNCTION invoice_fx() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_base char(3);
  v_enabled boolean;
BEGIN
  SELECT base_currency INTO v_base FROM organizations WHERE id = NEW.organization_id;
  IF v_base IS NULL THEN
    RAISE EXCEPTION 'organization % is not accessible', NEW.organization_id USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' OR NEW.currency IS DISTINCT FROM OLD.currency THEN
    SELECT is_enabled INTO v_enabled FROM currencies WHERE code = NEW.currency;
    IF NOT COALESCE(v_enabled, false) THEN
      RAISE EXCEPTION 'currency % is not enabled', NEW.currency USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.currency = v_base THEN
    NEW.exchange_rate := 1;
    NEW.subtotal_base := NEW.subtotal;
    NEW.tax_total_base := NEW.tax_total;
    NEW.total_base := NEW.total;
    NEW.exchange_rate_id := NULL;
  ELSIF NEW.status <> 'draft' AND (abs(NEW.subtotal_base - NEW.subtotal * NEW.exchange_rate) > fx_tolerance(v_base) OR abs(NEW.total_base - NEW.total * NEW.exchange_rate) > fx_tolerance(v_base)) THEN
    RAISE EXCEPTION 'base amounts must equal document amounts times the exchange rate within rounding' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of status, currency, subtotal, tax_total, total, exchange_rate,
-- subtotal_base, tax_total_base, total_base : Fixe ou contrôle les montants de référence d'une
-- facture en devise.
CREATE TRIGGER invoices_fx_guard BEFORE INSERT OR UPDATE OF status, currency, subtotal, tax_total, total, exchange_rate, subtotal_base, tax_total_base, total_base ON invoices FOR EACH ROW EXECUTE FUNCTION invoice_fx();

-- Garde-fou des documents commerciaux : naissance en brouillon, contrôle d'émission, immuabilité,
-- annulation.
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
    IF OLD.status <> 'draft' AND ROW(NEW.organization_id, NEW.doc_type, NEW.number, NEW.party_id, NEW.issue_date, NEW.due_date, NEW.currency, NEW.exchange_rate, NEW.subtotal, NEW.tax_total, NEW.total, NEW.subtotal_base, NEW.tax_total_base, NEW.total_base, NEW.notes, NEW.credited_invoice_id, NEW.source_quote_id, NEW.issued_at, NEW.issued_by, NEW.created_by)
       IS DISTINCT FROM ROW(OLD.organization_id, OLD.doc_type, OLD.number, OLD.party_id, OLD.issue_date, OLD.due_date, OLD.currency, OLD.exchange_rate, OLD.subtotal, OLD.tax_total, OLD.total, OLD.subtotal_base, OLD.tax_total_base, OLD.total_base, OLD.notes, OLD.credited_invoice_id, OLD.source_quote_id, OLD.issued_at, OLD.issued_by, OLD.created_by) THEN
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

ALTER TABLE invoice_payments
  ADD COLUMN exchange_rate numeric(20,10) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
  ADD COLUMN applied_amount numeric(18,2),
  ADD COLUMN exchange_rate_id uuid REFERENCES exchange_rates (id);
UPDATE invoice_payments SET applied_amount = amount;
ALTER TABLE invoice_payments ALTER COLUMN applied_amount SET NOT NULL;
ALTER TABLE invoice_payments ADD CONSTRAINT invoice_payments_applied_positive CHECK (applied_amount > 0);

-- Fixe ou contrôle le montant imputé d'un règlement en devise différente de la facture.
CREATE FUNCTION invoice_payment_fx() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_currency char(3);
BEGIN
  SELECT currency INTO v_currency FROM invoices WHERE id = NEW.invoice_id AND organization_id = NEW.organization_id;
  IF v_currency IS NULL THEN
    RAISE EXCEPTION 'invoice % is not accessible', NEW.invoice_id USING ERRCODE = '42501';
  END IF;
  IF NEW.currency = v_currency THEN
    NEW.exchange_rate := 1;
    NEW.applied_amount := NEW.amount;
    NEW.exchange_rate_id := NULL;
  ELSIF NEW.applied_amount IS NULL OR abs(NEW.applied_amount - NEW.amount * NEW.exchange_rate) > fx_tolerance(v_currency) THEN
    RAISE EXCEPTION 'applied_amount must equal amount times exchange_rate within rounding' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of currency, amount, applied_amount, exchange_rate, invoice_id : Fixe ou
-- contrôle le montant imputé d'un règlement en devise différente de la facture.
CREATE TRIGGER invoice_payments_fx BEFORE INSERT OR UPDATE OF currency, amount, applied_amount, exchange_rate, invoice_id ON invoice_payments FOR EACH ROW EXECUTE FUNCTION invoice_payment_fx();

-- Somme réglée d'une facture : paiements confirmés, avances et avoirs imputés.
CREATE FUNCTION invoice_settled_amount(p_invoice uuid, p_exclude uuid DEFAULT NULL) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT COALESCE(sum(applied_amount), 0) FROM invoice_payments WHERE invoice_id = p_invoice AND status = 'confirmed' AND id IS DISTINCT FROM p_exclude;
$$;

-- Garde-fou des règlements : facture émise, preuve du prestataire, total non dépassé.
CREATE OR REPLACE FUNCTION invoice_payment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_invoice invoices;
  v_attempt payment_attempts;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status IN ('confirmed','reversed') AND ROW(NEW.invoice_id, NEW.amount, NEW.currency, NEW.applied_amount, NEW.exchange_rate, NEW.organization_id) IS DISTINCT FROM ROW(OLD.invoice_id, OLD.amount, OLD.currency, OLD.applied_amount, OLD.exchange_rate, OLD.organization_id) THEN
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

  IF NEW.source = 'provider' AND NEW.status = 'confirmed' THEN
    SELECT * INTO v_attempt FROM payment_attempts WHERE id = NEW.payment_attempt_id AND organization_id = NEW.organization_id;
    IF v_attempt.status IS DISTINCT FROM 'succeeded' OR v_attempt.purpose <> 'invoice_collection' OR v_attempt.amount <> NEW.amount OR v_attempt.currency <> NEW.currency THEN
      RAISE EXCEPTION 'a provider payment is confirmed only by a succeeded matching payment attempt' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW.status = 'confirmed' AND (TG_OP = 'INSERT' OR OLD.status <> 'confirmed') THEN
    IF invoice_settled_amount(NEW.invoice_id, NEW.id) + NEW.applied_amount > v_invoice.total THEN
      RAISE EXCEPTION 'confirmed payments would exceed the invoice total' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Solde et statut affiché des factures. Les règlements en attente ne réduisent pas le solde.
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
    COALESCE(sum(p.applied_amount) FILTER (WHERE p.status = 'confirmed'), 0) AS paid_amount,
    COALESCE(sum(p.applied_amount) FILTER (WHERE p.status = 'pending_confirmation'), 0) AS pending_amount,
    i.total - COALESCE(sum(p.applied_amount) FILTER (WHERE p.status = 'confirmed'), 0) AS balance
  FROM invoices i
  LEFT JOIN invoice_payments p ON p.invoice_id = i.id
  WHERE i.doc_type = 'invoice'
  GROUP BY i.id
) s;

-- Recettes et dépenses validées par mois. Les écritures corrigées sont exclues, leurs corrections
-- incluses.
CREATE OR REPLACE VIEW v_monthly_cashflow AS
SELECT e.organization_id, o.base_currency AS currency, date_trunc('month', e.entry_date)::date AS month,
  COALESCE(sum(e.amount_base) FILTER (WHERE e.kind = 'income'), 0) AS income,
  COALESCE(sum(e.amount_base) FILTER (WHERE e.kind = 'expense'), 0) AS expenses,
  count(*) AS entries
FROM accounting_entries e
JOIN organizations o ON o.id = e.organization_id
WHERE e.status = 'validated'
GROUP BY e.organization_id, o.base_currency, date_trunc('month', e.entry_date);

-- Détermine le caractère officiel d'un calcul et contrôle sa cohérence avec l'obligation, la
-- période et la devise.
CREATE OR REPLACE FUNCTION tax_calculation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_set tax_rule_sets;
  v_rule tax_rules;
  v_obligation organization_obligations;
  v_base char(3);
BEGIN
  SELECT * INTO v_rule FROM tax_rules WHERE id = NEW.rule_id;
  SELECT * INTO v_set FROM tax_rule_sets WHERE id = v_rule.rule_set_id;
  SELECT * INTO v_obligation FROM organization_obligations WHERE id = NEW.obligation_id AND organization_id = NEW.organization_id;
  SELECT base_currency INTO v_base FROM organizations WHERE id = NEW.organization_id;
  IF v_base IS NULL THEN
    RAISE EXCEPTION 'organization % is not accessible', NEW.organization_id USING ERRCODE = '42501';
  END IF;
  IF v_rule.obligation_type_id IS DISTINCT FROM v_obligation.obligation_type_id OR v_obligation.period_start <> NEW.period_start OR v_obligation.period_end <> NEW.period_end THEN
    RAISE EXCEPTION 'calculation does not match the obligation type or period' USING ERRCODE = '23514';
  END IF;
  IF NEW.currency <> v_base THEN
    RAISE EXCEPTION 'a tax calculation is expressed in the base currency of the organization' USING ERRCODE = '23514';
  END IF;
  NEW.is_demonstration := v_set.is_demonstration;
  NEW.is_official := (v_set.status = 'validated' AND NOT v_set.is_demonstration AND v_set.valid_during @> NEW.period_end);
  RETURN NEW;
END;
$$;

-- Seules des écritures validées de la période, dans la limite de leur montant de référence,
-- alimentent un calcul.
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
  IF NEW.amount_used > v_entry.amount_base THEN
    RAISE EXCEPTION 'amount_used exceeds the base-currency amount of the entry' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE payment_providers
  ADD COLUMN supported_countries char(2)[] NOT NULL DEFAULT '{}',
  ADD COLUMN supported_currencies char(3)[] NOT NULL DEFAULT '{}';

-- Garde-fou des tentatives de paiement : prestataire actif, devise et pays pris en charge, preuve
-- vérifiée avant succès.
CREATE OR REPLACE FUNCTION payment_attempt_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_provider payment_providers;
  v_declaration_status declaration_status;
  v_org organizations;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'created' THEN
      RAISE EXCEPTION 'a payment attempt starts as created' USING ERRCODE = '23514';
    END IF;
    SELECT * INTO v_provider FROM payment_providers WHERE id = NEW.provider_id;
    SELECT * INTO v_org FROM organizations WHERE id = NEW.organization_id;
    IF v_org.id IS NULL THEN
      RAISE EXCEPTION 'organization % is not accessible', NEW.organization_id USING ERRCODE = '42501';
    END IF;
    IF NOT v_provider.is_enabled THEN
      RAISE EXCEPTION 'payment provider % is not enabled', v_provider.code USING ERRCODE = '23514';
    END IF;
    IF cardinality(v_provider.supported_currencies) > 0 AND NOT (NEW.currency = ANY (v_provider.supported_currencies)) THEN
      RAISE EXCEPTION 'provider % does not handle currency %', v_provider.code, NEW.currency USING ERRCODE = '23514';
    END IF;
    IF cardinality(v_provider.supported_countries) > 0 AND NOT (v_org.country_code = ANY (v_provider.supported_countries)) THEN
      RAISE EXCEPTION 'provider % is not available in country %', v_provider.code, v_org.country_code USING ERRCODE = '23514';
    END IF;
    IF NEW.purpose = 'tax_obligation' AND NEW.currency <> v_org.base_currency THEN
      RAISE EXCEPTION 'a tax payment is made in the base currency of the organization' USING ERRCODE = '23514';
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
