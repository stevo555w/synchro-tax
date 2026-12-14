-- Retour arrière de 0016_declarations_advanced : généré par database/scripts/generate_down.py, ne pas modifier à la main.
SET LOCAL search_path = public, extensions;

DROP TRIGGER IF EXISTS document_timestamps_guard ON document_timestamps;
DROP TRIGGER IF EXISTS accounting_entries_flag_declarations ON accounting_entries;
DROP INDEX IF EXISTS document_timestamps_document_idx;
DROP INDEX IF EXISTS declaration_review_flags_entry_idx;
DROP INDEX IF EXISTS declaration_review_flags_open_idx;
DROP INDEX IF EXISTS declaration_cases_fiscal_year_idx;
DROP INDEX IF EXISTS declaration_cases_authority_idx;
DROP INDEX IF EXISTS declaration_cases_active_amendment_key;
DROP INDEX IF EXISTS declaration_cases_active_original_key;
ALTER TABLE declaration_cases DROP CONSTRAINT IF EXISTS declaration_cases_not_self_amending;
ALTER TABLE declaration_cases DROP CONSTRAINT IF EXISTS declaration_cases_amending_shape;
ALTER TABLE declaration_cases DROP CONSTRAINT IF EXISTS declaration_cases_fiscal_year_fk;
ALTER TABLE declaration_cases DROP CONSTRAINT IF EXISTS declaration_cases_amends_fk;
ALTER TABLE declaration_cases DROP COLUMN IF EXISTS fiscal_year_id CASCADE;
ALTER TABLE declaration_cases DROP COLUMN IF EXISTS tax_authority_id CASCADE;
ALTER TABLE declaration_cases DROP COLUMN IF EXISTS amendment_reason CASCADE;
ALTER TABLE declaration_cases DROP COLUMN IF EXISTS amends_declaration_id CASCADE;
ALTER TABLE declaration_cases DROP COLUMN IF EXISTS kind CASCADE;

CREATE OR REPLACE FUNCTION declaration_case_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_org_review boolean;
  v_calc tax_calculations;
  v_official boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'a declaration case starts as draft' USING ERRCODE = '23514';
    END IF;
    SELECT require_declaration_review INTO v_org_review FROM organizations WHERE id = NEW.organization_id;
    NEW.review_required := COALESCE(v_org_review, false);
  ELSE
    IF OLD.status IN ('accepted','cancelled') AND (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
      RAISE EXCEPTION 'declaration % is final and immutable', OLD.reference USING ERRCODE = '55000';
    END IF;
    IF OLD.status IN ('submitting','submitted') AND ROW(NEW.organization_id, NEW.reference, NEW.obligation_id, NEW.calculation_id) IS DISTINCT FROM ROW(OLD.organization_id, OLD.reference, OLD.obligation_id, OLD.calculation_id) THEN
      RAISE EXCEPTION 'declaration % content cannot change once submitted', OLD.reference USING ERRCODE = '55000';
    END IF;
  END IF;

  IF NEW.calculation_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.calculation_id IS DISTINCT FROM OLD.calculation_id) THEN
    SELECT * INTO v_calc FROM tax_calculations WHERE id = NEW.calculation_id AND organization_id = NEW.organization_id;
    IF v_calc.obligation_id IS DISTINCT FROM NEW.obligation_id THEN
      RAISE EXCEPTION 'the calculation belongs to another obligation' USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.status = 'submitting' AND OLD.status <> 'submitting' THEN
      SELECT is_official INTO v_official FROM tax_calculations WHERE id = NEW.calculation_id;
      IF NOT COALESCE(v_official, false) AND NOT NEW.is_sandbox THEN
        RAISE EXCEPTION 'a declaration based on a non-official calculation can only be handled in sandbox mode' USING ERRCODE = '23514';
      END IF;
      IF NEW.submission_mode = 'integration' AND NOT NEW.is_sandbox AND NOT EXISTS (
        SELECT 1 FROM integration_connections c WHERE c.kind = 'tax_administration' AND c.environment = 'production' AND c.is_enabled AND c.access_confirmed
      ) THEN
        RAISE EXCEPTION 'no confirmed production integration with the tax administration' USING ERRCODE = '23514';
      END IF;
    END IF;
    IF NEW.status = 'accepted' AND OLD.status <> 'accepted' AND NEW.confirmation_source = 'manual_proof' THEN
      IF NOT EXISTS (
        SELECT 1 FROM document_links dl JOIN documents d ON d.id = dl.document_id
        WHERE dl.declaration_case_id = NEW.id AND d.kind = 'declaration_proof' AND d.deleted_at IS NULL AND d.scan_status = 'clean'
      ) THEN
        RAISE EXCEPTION 'manual confirmation requires a clean declaration_proof document' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TABLE IF EXISTS document_timestamps CASCADE;
DROP TABLE IF EXISTS declaration_review_flags CASCADE;
DROP FUNCTION IF EXISTS document_timestamp_guard() CASCADE;
DROP FUNCTION IF EXISTS accounting_entry_flag_declarations() CASCADE;

CREATE UNIQUE INDEX declaration_cases_active_obligation_key ON declaration_cases (obligation_id) WHERE status <> 'cancelled';
