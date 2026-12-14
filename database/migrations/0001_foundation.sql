-- =============================================================================
-- Migration 0001 : fondations du schéma et mécanismes transversaux
-- Prérequis : aucun
-- Contenu :
--   * extensions PostgreSQL nécessaires et types énumérés des domaines métier
--   * table commune des transitions d'état autorisées
--   * fonctions communes de mise à jour, d'immuabilité et de transition d'état
--   * séquences atomiques de numérotation par organisation et période
-- =============================================================================
SET LOCAL search_path = public, extensions;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

-- Énumération user status : pending_verification, active, locked, disabled, anonymized.
CREATE TYPE user_status AS ENUM ('pending_verification','active','locked','disabled','anonymized');
-- Énumération contact channel : email, phone.
CREATE TYPE contact_channel AS ENUM ('email','phone');
-- Énumération challenge purpose : signup, contact_change, password_reset, sensitive_action.
CREATE TYPE challenge_purpose AS ENUM ('signup','contact_change','password_reset','sensitive_action');
-- Énumération consent type : terms_of_use, personal_data_processing.
CREATE TYPE consent_type AS ENUM ('terms_of_use','personal_data_processing');
-- Énumération organization kind : individual, legal_entity.
CREATE TYPE organization_kind AS ENUM ('individual','legal_entity');
-- Énumération verification status : to_complete, in_verification, verified, to_correct, suspended.
CREATE TYPE verification_status AS ENUM ('to_complete','in_verification','verified','to_correct','suspended');
-- Énumération verification result : pending, verified, failed, unavailable.
CREATE TYPE verification_result AS ENUM ('pending','verified','failed','unavailable');
-- Énumération verification source : manual_review, integration.
CREATE TYPE verification_source AS ENUM ('manual_review','integration');
-- Énumération membership status : active, suspended, revoked.
CREATE TYPE membership_status AS ENUM ('active','suspended','revoked');
-- Énumération role scope kind : organization, platform.
CREATE TYPE role_scope_kind AS ENUM ('organization','platform');
-- Énumération grant status : active, revoked.
CREATE TYPE grant_status AS ENUM ('active','revoked');
-- Énumération entry kind : income, expense.
CREATE TYPE entry_kind AS ENUM ('income','expense');
-- Énumération entry status : draft, validated, corrected, cancelled.
CREATE TYPE entry_status AS ENUM ('draft','validated','corrected','cancelled');
-- Énumération payment method : cash, bank_transfer, mobile_money, other.
CREATE TYPE payment_method AS ENUM ('cash','bank_transfer','mobile_money','other');
-- Énumération period status : open, closed.
CREATE TYPE period_status AS ENUM ('open','closed');
-- Énumération scan status : pending, clean, infected, failed.
CREATE TYPE scan_status AS ENUM ('pending','clean','infected','failed');
-- Énumération document kind : receipt, invoice_pdf, supporting_document, identity_document,
-- payment_receipt, declaration_proof, other.
CREATE TYPE document_kind AS ENUM ('receipt','invoice_pdf','supporting_document','identity_document','payment_receipt','declaration_proof','other');
-- Énumération invoice doc type : invoice, quote, credit_note.
CREATE TYPE invoice_doc_type AS ENUM ('invoice','quote','credit_note');
-- Énumération invoice status : draft, issued, cancelled.
CREATE TYPE invoice_status AS ENUM ('draft','issued','cancelled');
-- Énumération invoice payment status : pending_confirmation, confirmed, failed, reversed.
CREATE TYPE invoice_payment_status AS ENUM ('pending_confirmation','confirmed','failed','reversed');
-- Énumération invoice payment source : manual, provider.
CREATE TYPE invoice_payment_source AS ENUM ('manual','provider');
-- Énumération provider kind : mobile_money, bank, card, sandbox.
CREATE TYPE provider_kind AS ENUM ('mobile_money','bank','card','sandbox');
-- Énumération payment purpose : tax_obligation, invoice_collection.
CREATE TYPE payment_purpose AS ENUM ('tax_obligation','invoice_collection');
-- Énumération payment status : created, pending, succeeded, failed, expired, refunded.
CREATE TYPE payment_status AS ENUM ('created','pending','succeeded','failed','expired','refunded');
-- Énumération tax frequency : monthly, quarterly, annual, one_off.
CREATE TYPE tax_frequency AS ENUM ('monthly','quarterly','annual','one_off');
-- Énumération rule set status : draft, in_validation, validated, retired.
CREATE TYPE rule_set_status AS ENUM ('draft','in_validation','validated','retired');
-- Énumération obligation status : open, completed, waived.
CREATE TYPE obligation_status AS ENUM ('open','completed','waived');
-- Énumération declaration status : draft, prepared, awaiting_review, ready, submitting, submitted,
-- accepted, rejected, error, cancelled.
CREATE TYPE declaration_status AS ENUM ('draft','prepared','awaiting_review','ready','submitting','submitted','accepted','rejected','error','cancelled');
-- Énumération submission mode : integration, manual.
CREATE TYPE submission_mode AS ENUM ('integration','manual');
-- Énumération confirmation source : integration, manual_proof.
CREATE TYPE confirmation_source AS ENUM ('integration','manual_proof');
-- Énumération declaration event type : status_change, submission_request, submission_response,
-- review, note.
CREATE TYPE declaration_event_type AS ENUM ('status_change','submission_request','submission_response','review','note');
-- Énumération notification channel : in_app, email, sms, push.
CREATE TYPE notification_channel AS ENUM ('in_app','email','sms','push');
-- Énumération delivery status : queued, sent, failed, cancelled.
CREATE TYPE delivery_status AS ENUM ('queued','sent','failed','cancelled');
-- Énumération actor type : user, system, support, external_system, app.
CREATE TYPE actor_type AS ENUM ('user','system','support','external_system');
-- Énumération audit outcome : success, denied, failure.
CREATE TYPE audit_outcome AS ENUM ('success','denied','failure');
-- Énumération ticket status : open, waiting_user, resolved.
CREATE TYPE ticket_status AS ENUM ('open','waiting_user','resolved');
-- Énumération ticket priority : low, normal, high.
CREATE TYPE ticket_priority AS ENUM ('low','normal','high');
-- Énumération integration kind : tax_administration, taxpayer_identity, payment, sms, email, push,
-- accounting_import, ussd.
CREATE TYPE integration_kind AS ENUM ('tax_administration','taxpayer_identity','payment','sms','email','push','accounting_import','ussd','reference');
-- Énumération integration environment : sandbox, production.
CREATE TYPE integration_environment AS ENUM ('sandbox','production');
-- Énumération exchange direction : outbound, inbound.
CREATE TYPE exchange_direction AS ENUM ('outbound','inbound');
-- Énumération exchange rate source : fixed_parity, central_bank, provider, manual.
CREATE TYPE exchange_rate_source AS ENUM ('fixed_parity','central_bank','provider','manual');

-- Énumération declaration kind : original, amending.
CREATE TYPE declaration_kind AS ENUM ('original','amending');

-- Énumération financial account kind : cash, bank, mobile_money, other.
CREATE TYPE financial_account_kind AS ENUM ('cash','bank','mobile_money','other');
-- Énumération transaction source : manual, import, api, provider.
CREATE TYPE transaction_source AS ENUM ('manual','import','api','provider');
-- Énumération transaction match status : unmatched, matched, ignored.
CREATE TYPE transaction_match_status AS ENUM ('unmatched','matched','ignored');
-- Énumération import kind : bank_statement, accounting_entries, parties, invoices.
CREATE TYPE import_kind AS ENUM ('bank_statement','accounting_entries','parties','invoices');
-- Énumération import status : uploaded, validated, applied, failed, cancelled.
CREATE TYPE import_status AS ENUM ('uploaded','validated','applied','failed','cancelled');
-- Énumération import row status : accepted, rejected, duplicate.
CREATE TYPE import_row_status AS ENUM ('accepted','rejected','duplicate');
-- Énumération ledger account kind : asset, liability, equity, income, expense, other.
CREATE TYPE ledger_account_kind AS ENUM ('asset','liability','equity','income','expense','other');
-- Énumération journal kind : sales, purchases, bank, cash, mobile_money, general, opening,
-- closing.
CREATE TYPE journal_kind AS ENUM ('sales','purchases','bank','cash','mobile_money','general','opening','closing');
-- Énumération journal entry status : draft, posted, reversed.
CREATE TYPE journal_entry_status AS ENUM ('draft','posted','reversed');

-- Énumération api availability : public_documented, access_on_request, vendor_advertised,
-- reported_unconfirmed, portal_only, unknown.
CREATE TYPE api_availability AS ENUM ('public_documented','access_on_request','vendor_advertised','reported_unconfirmed','portal_only','unknown');
-- Énumération integration mode : live, sandbox, assisted, disabled.
CREATE TYPE integration_mode AS ENUM ('live','sandbox','assisted','disabled');
-- Énumération circuit state : closed, open, half_open.
CREATE TYPE circuit_state AS ENUM ('closed','open','half_open');

-- Énumération catalog item kind : product, service.
CREATE TYPE catalog_item_kind AS ENUM ('product','service');
-- Énumération advance status : open, exhausted, refunded.
CREATE TYPE advance_status AS ENUM ('open','exhausted','refunded');
-- Énumération payroll run status : draft, finalized, cancelled.
CREATE TYPE payroll_run_status AS ENUM ('draft','finalized','cancelled');


-- ═══════════════════════════════════════════════════════════════════════════
-- MARKETPLACE : référentiel des types de produits (global, plateforme)
-- ═══════════════════════════════════════════════════════════════════════════
-- Le type de produit oriente le frontend (quels attributs afficher) et
-- l'assistant IA (quel gabarit suggérer). Il est GLOBAL (pas org-scoped) :
-- « t-shirt », « téléphone » ont le même sens pour tous.
CREATE TYPE product_type_scope AS ENUM (
  'fashion', 'footwear', 'electronics', 'food', 'home', 'beauty',
  'service', 'digital', 'other'
);
-- ═══════════════════════════════════════════════════════════════════════════
-- MARKETPLACE : définitions d'attributs (couleur, taille, matière…)
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TYPE product_attribute_value_type AS ENUM (
  'text', 'number', 'color', 'select', 'multiselect', 'boolean'
);



-- Transitions d'état autorisées par entité. Source unique des machines à états appliquées par
-- trigger.
CREATE TABLE state_transitions (
  entity text NOT NULL,
  from_state text NOT NULL,
  to_state text NOT NULL,
  PRIMARY KEY (entity, from_state, to_state)
);

-- Met à jour updated_at à chaque modification.
CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Refuse toute modification ou suppression : sert aux tables en ajout seul.
CREATE FUNCTION reject_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'table % is append-only: % is not allowed', TG_TABLE_NAME, TG_OP USING ERRCODE = '55000';
END;
$$;

-- Refuse un changement d'état absent de la table state_transitions.
CREATE FUNCTION enforce_state_transition() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_col text := TG_ARGV[1];
  v_old text := to_jsonb(OLD) ->> v_col;
  v_new text := to_jsonb(NEW) ->> v_col;
BEGIN
  IF v_old IS DISTINCT FROM v_new THEN
    IF NOT EXISTS (
      SELECT 1 FROM state_transitions
      WHERE entity = TG_ARGV[0] AND from_state = v_old AND to_state = v_new
    ) THEN
      RAISE EXCEPTION 'transition % -> % is not allowed for %', v_old, v_new, TG_ARGV[0] USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Compteurs de numérotation par organisation, clé et année. Incrément atomique sans trou dans la
-- transaction appelante.
CREATE TABLE document_sequences (
  organization_id uuid NOT NULL,
  sequence_key text NOT NULL CHECK (sequence_key ~ '^[a-z_]+$'),
  sequence_year integer NOT NULL CHECK (sequence_year BETWEEN 2000 AND 9999),
  last_value bigint NOT NULL DEFAULT 0 CHECK (last_value >= 0),
  PRIMARY KEY (organization_id, sequence_key, sequence_year)
);

-- Retourne le prochain numéro d'une séquence par organisation, clé et année, sans doublon en cas
-- d'appels simultanés.
CREATE FUNCTION next_sequence_value(p_organization uuid, p_key text, p_year integer) RETURNS bigint
LANGUAGE sql AS $$
  INSERT INTO document_sequences (organization_id, sequence_key, sequence_year, last_value)
  VALUES (p_organization, p_key, p_year, 1)
  ON CONFLICT (organization_id, sequence_key, sequence_year)
  DO UPDATE SET last_value = document_sequences.last_value + 1
  RETURNING last_value;
$$;

CREATE SEQUENCE support_ticket_seq START 1000;
