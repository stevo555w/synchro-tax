-- =============================================================================
-- Migration 0017 : trésorerie, imports et comptabilité en partie double
-- Prérequis : 0004 (catégories), 0013 (pays), 0014 (devises), 0016 (preuves fiscales)
-- Contenu :
--   * comptes financiers et transactions rapprochables aux écritures comptables
--   * imports de relevés avec validation par ligne et détection des doublons
--   * plans comptables versionnés, affectés et validés à deux personnes
--   * journaux, écritures équilibrées et balance de vérification
-- =============================================================================
SET LOCAL search_path = public, extensions;


-- Plans comptables (par exemple le référentiel OHADA). Un plan n'est utilisable qu'une fois validé
-- par une seconde personne avec sa source. Aucun compte n'est chargé : contenu à confirmer avec un
-- expert-comptable.
CREATE TABLE account_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (code ~ '^[a-z0-9_]+$'),
  version text NOT NULL CHECK (char_length(version) BETWEEN 1 AND 20),
  name text NOT NULL,
  country_code char(2) REFERENCES countries (code),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','validated','retired')),
  source_reference text,
  validated_by uuid REFERENCES users (id),
  validated_at timestamptz,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (code, version),
  CONSTRAINT account_plans_validated_documented CHECK (status = 'draft' OR (source_reference IS NOT NULL AND char_length(btrim(source_reference)) > 0 AND validated_by IS NOT NULL AND validated_at IS NOT NULL)),
  CONSTRAINT account_plans_two_person_validation CHECK (validated_by IS NULL OR validated_by <> created_by)
);
-- BEFORE update : Contrôle des transitions d'état de l'entité account_plan selon
-- state_transitions.
CREATE TRIGGER account_plans_transition BEFORE UPDATE ON account_plans FOR EACH ROW EXECUTE FUNCTION enforce_state_transition('account_plan', 'status');

-- Comptes d'un plan comptable ou comptes propres à une organisation. Le numéro commence par la
-- classe du compte. Immuables une fois le plan validé.
CREATE TABLE ledger_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES account_plans (id),
  organization_id uuid REFERENCES organizations (id),
  number text NOT NULL CHECK (number ~ '^[0-9]{1,10}$'),
  label text NOT NULL CHECK (char_length(btrim(label)) > 0),
  class smallint NOT NULL CHECK (class BETWEEN 1 AND 9),
  kind ledger_account_kind NOT NULL,
  parent_id uuid REFERENCES ledger_accounts (id),
  is_postable boolean NOT NULL DEFAULT true,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE NULLS NOT DISTINCT (plan_id, organization_id, number),
  CONSTRAINT ledger_accounts_class_matches_number CHECK (left(number, 1) = class::text)
);
CREATE INDEX ledger_accounts_plan_idx ON ledger_accounts (plan_id, number);
CREATE INDEX ledger_accounts_parent_idx ON ledger_accounts (parent_id) WHERE parent_id IS NOT NULL;

-- Comptes d'un plan validé immuables ; parent dans le même plan.
CREATE FUNCTION ledger_account_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_status text;
  v_parent_plan uuid;
  v_plan uuid := COALESCE(NEW.plan_id, OLD.plan_id);
  v_org uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.organization_id ELSE NEW.organization_id END;
BEGIN
  SELECT status INTO v_status FROM account_plans WHERE id = v_plan;
  IF v_status IN ('validated','retired') AND v_org IS NULL THEN
    IF TG_OP <> 'UPDATE' OR (to_jsonb(NEW) - 'is_active') IS DISTINCT FROM (to_jsonb(OLD) - 'is_active') THEN
      RAISE EXCEPTION 'accounts of a validated plan are immutable: publish a new plan version' USING ERRCODE = '55000';
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.parent_id IS NOT NULL THEN
    SELECT plan_id INTO v_parent_plan FROM ledger_accounts WHERE id = NEW.parent_id;
    IF v_parent_plan IS DISTINCT FROM NEW.plan_id THEN
      RAISE EXCEPTION 'the parent account belongs to another plan' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
-- BEFORE insert or delete or update : Comptes d'un plan validé immuables ; parent dans le même
-- plan.
CREATE TRIGGER ledger_accounts_guard BEFORE INSERT OR UPDATE OR DELETE ON ledger_accounts FOR EACH ROW EXECUTE FUNCTION ledger_account_guard();

ALTER TABLE organizations ADD COLUMN account_plan_id uuid REFERENCES account_plans (id);

-- Comptes de trésorerie d'une organisation : caisse, banque, compte de monnaie mobile. Seuls les
-- derniers chiffres de la référence sont conservés.
CREATE TABLE financial_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  kind financial_account_kind NOT NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  currency char(3) NOT NULL REFERENCES currencies (code),
  provider_label text,
  masked_reference text CHECK (masked_reference IS NULL OR char_length(masked_reference) <= 12),
  opening_balance numeric(18,2) NOT NULL DEFAULT 0,
  opening_date date NOT NULL DEFAULT CURRENT_DATE,
  ledger_account_id uuid REFERENCES ledger_accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  UNIQUE (organization_id, name),
  UNIQUE (id, organization_id)
);

ALTER TABLE accounting_entries
  ADD COLUMN financial_account_id uuid,
  ADD CONSTRAINT accounting_entries_financial_account_fk FOREIGN KEY (financial_account_id, organization_id) REFERENCES financial_accounts (id, organization_id);
CREATE INDEX accounting_entries_financial_account_idx ON accounting_entries (financial_account_id) WHERE financial_account_id IS NOT NULL;

-- Une écriture rattachée à un compte de trésorerie en partage la devise et le compte est ouvert.
CREATE FUNCTION accounting_entry_account_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_account financial_accounts;
BEGIN
  SELECT * INTO v_account FROM financial_accounts WHERE id = NEW.financial_account_id AND organization_id = NEW.organization_id;
  IF v_account.currency <> NEW.currency THEN
    RAISE EXCEPTION 'the entry currency differs from the currency of its financial account' USING ERRCODE = '23514';
  END IF;
  IF v_account.closed_at IS NOT NULL THEN
    RAISE EXCEPTION 'the financial account is closed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of financial_account_id, currency : Une écriture rattachée à un compte
-- de trésorerie en partage la devise et le compte est ouvert.
CREATE TRIGGER accounting_entries_account_guard BEFORE INSERT OR UPDATE OF financial_account_id, currency ON accounting_entries FOR EACH ROW WHEN (NEW.financial_account_id IS NOT NULL) EXECUTE FUNCTION accounting_entry_account_guard();

-- Correspondance entre une catégorie de recette ou de dépense et un compte du plan comptable, pour
-- produire les écritures de journal.
CREATE TABLE accounting_category_accounts (
  organization_id uuid NOT NULL REFERENCES organizations (id),
  category_id uuid NOT NULL,
  ledger_account_id uuid NOT NULL REFERENCES ledger_accounts (id),
  PRIMARY KEY (category_id),
  FOREIGN KEY (category_id, organization_id) REFERENCES accounting_categories (id, organization_id)
);
CREATE INDEX accounting_category_accounts_account_idx ON accounting_category_accounts (ledger_account_id);

-- Lots d'import (relevé, écritures, tiers, factures) avec compteurs d'acceptation, de rejet et de
-- doublons.
CREATE TABLE import_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  kind import_kind NOT NULL,
  source_document_id uuid,
  financial_account_id uuid,
  status import_status NOT NULL DEFAULT 'uploaded',
  total_rows integer NOT NULL DEFAULT 0 CHECK (total_rows >= 0),
  accepted_rows integer NOT NULL DEFAULT 0 CHECK (accepted_rows >= 0),
  rejected_rows integer NOT NULL DEFAULT 0 CHECK (rejected_rows >= 0),
  duplicate_rows integer NOT NULL DEFAULT 0 CHECK (duplicate_rows >= 0),
  error_summary text,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz,
  applied_by uuid REFERENCES users (id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (source_document_id, organization_id) REFERENCES documents (id, organization_id),
  FOREIGN KEY (financial_account_id, organization_id) REFERENCES financial_accounts (id, organization_id),
  CONSTRAINT import_batches_counts CHECK (accepted_rows + rejected_rows + duplicate_rows <= total_rows),
  CONSTRAINT import_batches_applied_trace CHECK ((status = 'applied') = (applied_at IS NOT NULL AND applied_by IS NOT NULL)),
  CONSTRAINT import_batches_statement_account CHECK (kind <> 'bank_statement' OR financial_account_id IS NOT NULL)
);
CREATE INDEX import_batches_org_idx ON import_batches (organization_id, created_at DESC);
-- BEFORE update : Contrôle des transitions d'état de l'entité import_batch selon
-- state_transitions.
CREATE TRIGGER import_batches_transition BEFORE UPDATE ON import_batches FOR EACH ROW EXECUTE FUNCTION enforce_state_transition('import_batch', 'status');

-- Lignes d'un lot d'import avec leur statut, l'empreinte de dédoublonnage, l'erreur éventuelle et
-- l'objet créé.
CREATE TABLE import_rows (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  batch_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  row_number integer NOT NULL CHECK (row_number >= 1),
  status import_row_status NOT NULL,
  fingerprint text,
  raw jsonb NOT NULL CHECK (jsonb_typeof(raw) = 'object' AND pg_column_size(raw) <= 16384),
  error_code text,
  error_detail text,
  target_type text,
  target_id uuid,
  UNIQUE (batch_id, row_number),
  FOREIGN KEY (batch_id, organization_id) REFERENCES import_batches (id, organization_id) ON DELETE CASCADE,
  CONSTRAINT import_rows_rejected_has_error CHECK (status <> 'rejected' OR error_code IS NOT NULL),
  CONSTRAINT import_rows_target_pair CHECK ((target_type IS NULL) = (target_id IS NULL))
);
CREATE INDEX import_rows_status_idx ON import_rows (batch_id, status);
CREATE INDEX import_rows_fingerprint_idx ON import_rows (organization_id, fingerprint) WHERE fingerprint IS NOT NULL;

-- Mouvements d'un compte de trésorerie (saisis, importés ou reçus d'une API), rapprochables d'une
-- écriture comptable validée.
CREATE TABLE account_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  financial_account_id uuid NOT NULL,
  occurred_on date NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount <> 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 500),
  external_id text,
  source transaction_source NOT NULL,
  match_status transaction_match_status NOT NULL DEFAULT 'unmatched',
  accounting_entry_id uuid,
  import_batch_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (financial_account_id, organization_id) REFERENCES financial_accounts (id, organization_id),
  FOREIGN KEY (accounting_entry_id, organization_id) REFERENCES accounting_entries (id, organization_id),
  FOREIGN KEY (import_batch_id, organization_id) REFERENCES import_batches (id, organization_id),
  CONSTRAINT account_transactions_match_link CHECK ((match_status = 'matched') = (accounting_entry_id IS NOT NULL))
);
CREATE UNIQUE INDEX account_transactions_external_key ON account_transactions (financial_account_id, external_id) WHERE external_id IS NOT NULL;
CREATE UNIQUE INDEX account_transactions_entry_key ON account_transactions (accounting_entry_id) WHERE accounting_entry_id IS NOT NULL;
CREATE INDEX account_transactions_account_date_idx ON account_transactions (financial_account_id, occurred_on DESC);
CREATE INDEX account_transactions_unmatched_idx ON account_transactions (organization_id, occurred_on) WHERE match_status = 'unmatched';

-- Un mouvement respecte la devise et la date d'ouverture du compte, et reflète l'écriture
-- rapprochée.
CREATE FUNCTION account_transaction_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_account financial_accounts;
  v_entry accounting_entries;
BEGIN
  SELECT * INTO v_account FROM financial_accounts WHERE id = NEW.financial_account_id AND organization_id = NEW.organization_id;
  IF v_account.currency <> NEW.currency THEN
    RAISE EXCEPTION 'the transaction currency differs from the account currency' USING ERRCODE = '23514';
  END IF;
  IF NEW.occurred_on < v_account.opening_date THEN
    RAISE EXCEPTION 'the transaction precedes the opening date of the account' USING ERRCODE = '23514';
  END IF;
  IF NEW.accounting_entry_id IS NOT NULL THEN
    SELECT * INTO v_entry FROM accounting_entries WHERE id = NEW.accounting_entry_id AND organization_id = NEW.organization_id;
    IF v_entry.status <> 'validated' OR v_entry.currency <> NEW.currency OR v_entry.amount <> abs(NEW.amount) OR (v_entry.kind = 'income') <> (NEW.amount > 0) THEN
      RAISE EXCEPTION 'the matched entry must be validated and mirror the amount, currency and direction of the transaction' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of financial_account_id, occurred_on, amount, currency,
-- accounting_entry_id : Un mouvement respecte la devise et la date d'ouverture du compte, et
-- reflète l'écriture rapprochée.
CREATE TRIGGER account_transactions_guard BEFORE INSERT OR UPDATE OF financial_account_id, occurred_on, amount, currency, accounting_entry_id ON account_transactions FOR EACH ROW EXECUTE FUNCTION account_transaction_guard();

-- Solde courant des comptes de trésorerie et nombre de mouvements à rapprocher.
CREATE VIEW v_financial_account_balances AS
SELECT a.id AS financial_account_id, a.organization_id, a.name, a.currency, a.opening_balance,
  a.opening_balance + COALESCE(sum(t.amount), 0) AS balance,
  count(t.id) FILTER (WHERE t.match_status = 'unmatched') AS unmatched_transactions
FROM financial_accounts a
LEFT JOIN account_transactions t ON t.financial_account_id = a.id
GROUP BY a.id;

-- Journaux comptables d'une organisation (ventes, achats, banque, caisse, opérations diverses...).
CREATE TABLE journals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  code text NOT NULL CHECK (code ~ '^[A-Z0-9_]{2,10}$'),
  label text NOT NULL,
  kind journal_kind NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (organization_id, code),
  UNIQUE (id, organization_id)
);

-- Écritures de journal en partie double. Brouillon, puis comptabilisée, puis éventuellement
-- extournée. Immuable après comptabilisation.
CREATE TABLE journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  journal_id uuid NOT NULL,
  entry_date date NOT NULL,
  reference text,
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 500),
  status journal_entry_status NOT NULL DEFAULT 'draft',
  source_type text CHECK (source_type IN ('accounting_entry','invoice','invoice_payment','payroll_run','manual')),
  source_id uuid,
  currency char(3) NOT NULL REFERENCES currencies (code),
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  posted_at timestamptz,
  posted_by uuid REFERENCES users (id),
  reversed_at timestamptz,
  reversal_entry_id uuid,
  UNIQUE (id, organization_id),
  FOREIGN KEY (journal_id, organization_id) REFERENCES journals (id, organization_id),
  FOREIGN KEY (reversal_entry_id, organization_id) REFERENCES journal_entries (id, organization_id),
  CONSTRAINT journal_entries_post_trace CHECK ((status = 'draft') = (posted_at IS NULL AND posted_by IS NULL)),
  CONSTRAINT journal_entries_reversal_trace CHECK ((status = 'reversed') = (reversal_entry_id IS NOT NULL AND reversed_at IS NOT NULL)),
  CONSTRAINT journal_entries_source_pair CHECK ((source_type IS NULL) = (source_id IS NULL))
);
CREATE UNIQUE INDEX journal_entries_reference_key ON journal_entries (organization_id, journal_id, reference) WHERE reference IS NOT NULL;
CREATE UNIQUE INDEX journal_entries_source_key ON journal_entries (organization_id, source_type, source_id) WHERE source_type IS NOT NULL AND source_type <> 'manual' AND status <> 'reversed';
CREATE INDEX journal_entries_org_date_idx ON journal_entries (organization_id, entry_date DESC);
-- BEFORE update : Contrôle des transitions d'état de l'entité journal_entry selon
-- state_transitions.
CREATE TRIGGER journal_entries_transition BEFORE UPDATE ON journal_entries FOR EACH ROW EXECUTE FUNCTION enforce_state_transition('journal_entry', 'status');

-- Lignes débit ou crédit d'une écriture de journal, avec devise d'origine facultative. La
-- comptabilisation exige l'équilibre.
CREATE TABLE journal_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  journal_entry_id uuid NOT NULL,
  line_no integer NOT NULL CHECK (line_no > 0),
  ledger_account_id uuid NOT NULL REFERENCES ledger_accounts (id),
  debit numeric(18,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric(18,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  description text,
  party_id uuid,
  original_currency char(3) REFERENCES currencies (code),
  original_amount numeric(18,2),
  exchange_rate numeric(20,10) CHECK (exchange_rate IS NULL OR exchange_rate > 0),
  UNIQUE (journal_entry_id, line_no),
  FOREIGN KEY (journal_entry_id, organization_id) REFERENCES journal_entries (id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (party_id, organization_id) REFERENCES business_parties (id, organization_id),
  CONSTRAINT journal_lines_one_side CHECK ((debit = 0) <> (credit = 0)),
  CONSTRAINT journal_lines_original_amount CHECK ((original_currency IS NULL) = (original_amount IS NULL) AND (original_currency IS NULL) = (exchange_rate IS NULL))
);
CREATE INDEX journal_lines_account_idx ON journal_lines (ledger_account_id);
CREATE INDEX journal_lines_party_idx ON journal_lines (party_id) WHERE party_id IS NOT NULL;
CREATE INDEX journal_lines_org_idx ON journal_lines (organization_id);

-- Comptabilisation : équilibre, comptes autorisés, période et exercice ouverts. Extourne
-- cohérente. Immuabilité.
CREATE FUNCTION journal_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_org organizations;
  v_plan_status text;
  v_lines integer;
  v_debit numeric;
  v_credit numeric;
  v_bad integer;
  v_reversal journal_entries;
  v_original_debit numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'a posted journal entry cannot be deleted: reverse it' USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;

  SELECT * INTO v_org FROM organizations WHERE id = NEW.organization_id;
  IF v_org.id IS NULL THEN
    RAISE EXCEPTION 'organization % is not accessible', NEW.organization_id USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'a journal entry is created as a draft' USING ERRCODE = '23514';
    END IF;
    IF NEW.currency <> v_org.base_currency THEN
      RAISE EXCEPTION 'the ledger is kept in the base currency of the organization' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status <> 'draft' AND (to_jsonb(NEW) - 'status' - 'reversed_at' - 'reversal_entry_id') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'reversed_at' - 'reversal_entry_id') THEN
    RAISE EXCEPTION 'a posted journal entry is immutable' USING ERRCODE = '55000';
  END IF;

  IF OLD.status = 'draft' AND NEW.status = 'posted' THEN
    SELECT status INTO v_plan_status FROM account_plans WHERE id = v_org.account_plan_id;
    IF v_plan_status IS DISTINCT FROM 'validated' THEN
      RAISE EXCEPTION 'posting requires an organization assigned to a validated account plan' USING ERRCODE = '23514';
    END IF;
    SELECT count(*), COALESCE(sum(debit), 0), COALESCE(sum(credit), 0) INTO v_lines, v_debit, v_credit FROM journal_lines WHERE journal_entry_id = NEW.id;
    IF v_lines < 2 THEN
      RAISE EXCEPTION 'a journal entry needs at least two lines' USING ERRCODE = '23514';
    END IF;
    IF v_debit <> v_credit THEN
      RAISE EXCEPTION 'debits (%) and credits (%) are not balanced', v_debit, v_credit USING ERRCODE = '23514';
    END IF;
    SELECT count(*) INTO v_bad FROM journal_lines jl JOIN ledger_accounts la ON la.id = jl.ledger_account_id
    WHERE jl.journal_entry_id = NEW.id
      AND NOT (la.is_postable AND la.is_active AND (la.organization_id = NEW.organization_id OR (la.organization_id IS NULL AND la.plan_id = v_org.account_plan_id)));
    IF v_bad > 0 THEN
      RAISE EXCEPTION '% line(s) use an account that is not postable, inactive, or outside the organization plan', v_bad USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM accounting_periods p WHERE p.organization_id = NEW.organization_id AND p.status = 'closed' AND p.period @> NEW.entry_date) THEN
      RAISE EXCEPTION 'the accounting period containing % is closed', NEW.entry_date USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM fiscal_years f WHERE f.organization_id = NEW.organization_id)
       AND NOT EXISTS (SELECT 1 FROM fiscal_years f WHERE f.organization_id = NEW.organization_id AND f.status = 'open' AND f.period @> NEW.entry_date) THEN
      RAISE EXCEPTION 'no open fiscal year contains %', NEW.entry_date USING ERRCODE = '23514';
    END IF;
  END IF;

  IF OLD.status = 'posted' AND NEW.status = 'reversed' THEN
    SELECT * INTO v_reversal FROM journal_entries WHERE id = NEW.reversal_entry_id AND organization_id = NEW.organization_id;
    IF v_reversal.status IS DISTINCT FROM 'posted' OR v_reversal.id = NEW.id THEN
      RAISE EXCEPTION 'the reversing entry must be a different posted entry' USING ERRCODE = '23514';
    END IF;
    SELECT COALESCE(sum(debit), 0) INTO v_original_debit FROM journal_lines WHERE journal_entry_id = NEW.id;
    SELECT COALESCE(sum(credit), 0) INTO v_credit FROM journal_lines WHERE journal_entry_id = v_reversal.id;
    IF v_original_debit <> v_credit THEN
      RAISE EXCEPTION 'the reversing entry does not offset the original entry' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or delete or update : Comptabilisation : équilibre, comptes autorisés, période et
-- exercice ouverts. Extourne cohérente. Immuabilité.
CREATE TRIGGER journal_entries_guard BEFORE INSERT OR UPDATE OR DELETE ON journal_entries FOR EACH ROW EXECUTE FUNCTION journal_entry_guard();

-- Interdit de modifier les lignes d'une écriture comptabilisée.
CREATE FUNCTION journal_line_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_status journal_entry_status;
BEGIN
  SELECT status INTO v_status FROM journal_entries WHERE id = COALESCE(NEW.journal_entry_id, OLD.journal_entry_id);
  IF v_status IS NOT NULL AND v_status <> 'draft' THEN
    RAISE EXCEPTION 'lines of a posted journal entry are immutable' USING ERRCODE = '55000';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;
-- BEFORE insert or delete or update : Interdit de modifier les lignes d'une écriture
-- comptabilisée.
CREATE TRIGGER journal_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON journal_lines FOR EACH ROW EXECUTE FUNCTION journal_line_guard();

ALTER TABLE accounting_entries
  ADD COLUMN journal_entry_id uuid,
  ADD CONSTRAINT accounting_entries_journal_entry_fk FOREIGN KEY (journal_entry_id, organization_id) REFERENCES journal_entries (id, organization_id);
CREATE UNIQUE INDEX accounting_entries_journal_entry_key ON accounting_entries (journal_entry_id) WHERE journal_entry_id IS NOT NULL;

-- Balance : total des débits, des crédits et solde par compte pour les écritures comptabilisées ou
-- extournées.
CREATE VIEW v_trial_balance AS
SELECT je.organization_id, la.id AS ledger_account_id, la.number, la.label,
  sum(jl.debit) AS total_debit, sum(jl.credit) AS total_credit, sum(jl.debit) - sum(jl.credit) AS balance
FROM journal_lines jl
JOIN journal_entries je ON je.id = jl.journal_entry_id
JOIN ledger_accounts la ON la.id = jl.ledger_account_id
WHERE je.status IN ('posted','reversed')
GROUP BY je.organization_id, la.id, la.number, la.label;
