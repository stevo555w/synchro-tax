-- =============================================================================
-- Migration 0016 : déclarations rectificatives et preuves de traitement
-- Prérequis : 0007 (dossiers de déclaration), 0009 (événements), 0015 (capacités d'intégration)
-- Contenu :
--   * lien entre une déclaration rectificative et le dossier remplacé
--   * alertes lorsqu'une écriture déclarée est corrigée après transmission
--   * empreintes et horodatage des preuves de dépôt
--   * contrôle de la capacité d'intégration utilisée lors d'une soumission
-- =============================================================================
SET LOCAL search_path = public, extensions;


ALTER TABLE declaration_cases
  ADD COLUMN kind declaration_kind NOT NULL DEFAULT 'original',
  ADD COLUMN amends_declaration_id uuid,
  ADD COLUMN amendment_reason text,
  ADD COLUMN tax_authority_id uuid REFERENCES tax_authorities (id),
  ADD COLUMN fiscal_year_id uuid,
  ADD CONSTRAINT declaration_cases_amends_fk FOREIGN KEY (amends_declaration_id, organization_id) REFERENCES declaration_cases (id, organization_id),
  ADD CONSTRAINT declaration_cases_fiscal_year_fk FOREIGN KEY (fiscal_year_id, organization_id) REFERENCES fiscal_years (id, organization_id),
  ADD CONSTRAINT declaration_cases_amending_shape CHECK (((kind = 'amending') = (amends_declaration_id IS NOT NULL)) AND (kind = 'original' OR char_length(btrim(COALESCE(amendment_reason, ''))) >= 3)),
  ADD CONSTRAINT declaration_cases_not_self_amending CHECK (amends_declaration_id IS DISTINCT FROM id);
DROP INDEX declaration_cases_active_obligation_key;
CREATE UNIQUE INDEX declaration_cases_active_original_key ON declaration_cases (obligation_id) WHERE status <> 'cancelled' AND kind = 'original';
CREATE UNIQUE INDEX declaration_cases_active_amendment_key ON declaration_cases (amends_declaration_id) WHERE status <> 'cancelled' AND kind = 'amending';
CREATE INDEX declaration_cases_authority_idx ON declaration_cases (tax_authority_id) WHERE tax_authority_id IS NOT NULL;
CREATE INDEX declaration_cases_fiscal_year_idx ON declaration_cases (fiscal_year_id) WHERE fiscal_year_id IS NOT NULL;

-- Garde-fou des déclarations : preuves, revue, rectifications, intégration confirmée, contenu
-- figé.
CREATE OR REPLACE FUNCTION declaration_case_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_org organizations;
  v_calc tax_calculations;
  v_official boolean;
  v_target declaration_cases;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'a declaration case starts as draft' USING ERRCODE = '23514';
    END IF;
    SELECT * INTO v_org FROM organizations WHERE id = NEW.organization_id;
    NEW.review_required := COALESCE(v_org.require_declaration_review, false);
    NEW.tax_authority_id := COALESCE(NEW.tax_authority_id, v_org.tax_authority_id);
    IF NEW.kind = 'amending' THEN
      SELECT * INTO v_target FROM declaration_cases WHERE id = NEW.amends_declaration_id AND organization_id = NEW.organization_id;
      IF v_target.status IS DISTINCT FROM 'submitted' AND v_target.status IS DISTINCT FROM 'accepted' THEN
        RAISE EXCEPTION 'only a submitted or accepted declaration can be amended' USING ERRCODE = '23514';
      END IF;
      IF v_target.obligation_id <> NEW.obligation_id THEN
        RAISE EXCEPTION 'an amendment concerns the same obligation as the amended declaration' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSE
    IF OLD.status IN ('accepted','cancelled') AND (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
      RAISE EXCEPTION 'declaration % is final and immutable', OLD.reference USING ERRCODE = '55000';
    END IF;
    IF OLD.status IN ('submitting','submitted') AND ROW(NEW.organization_id, NEW.reference, NEW.obligation_id, NEW.calculation_id, NEW.kind, NEW.amends_declaration_id) IS DISTINCT FROM ROW(OLD.organization_id, OLD.reference, OLD.obligation_id, OLD.calculation_id, OLD.kind, OLD.amends_declaration_id) THEN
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
        SELECT 1 FROM integration_capabilities cap
        JOIN integration_connections c ON c.id = cap.connection_id
        WHERE cap.capability_code = 'tax.declaration.submit' AND cap.mode = 'live' AND cap.is_enabled
          AND c.environment = 'production' AND c.access_confirmed AND c.is_enabled
          AND (c.country_code IS NULL OR c.country_code = (SELECT country_code FROM organizations WHERE id = NEW.organization_id))
      ) THEN
        RAISE EXCEPTION 'no confirmed production integration with the tax administration for this country' USING ERRCODE = '23514';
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

-- Alertes levées quand une écriture utilisée dans une déclaration déjà envoyée est corrigée ou
-- annulée. Résolues par une déclaration rectificative ou une note.
CREATE TABLE declaration_review_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  declaration_case_id uuid NOT NULL,
  accounting_entry_id uuid NOT NULL,
  reason text NOT NULL CHECK (reason IN ('entry_corrected','entry_cancelled')),
  detected_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES users (id),
  resolved_by_declaration_id uuid,
  note text,
  UNIQUE (declaration_case_id, accounting_entry_id, reason),
  FOREIGN KEY (declaration_case_id, organization_id) REFERENCES declaration_cases (id, organization_id),
  FOREIGN KEY (accounting_entry_id, organization_id) REFERENCES accounting_entries (id, organization_id),
  FOREIGN KEY (resolved_by_declaration_id, organization_id) REFERENCES declaration_cases (id, organization_id),
  CONSTRAINT declaration_review_flags_resolution CHECK ((resolved_at IS NULL) = (resolved_by IS NULL))
);
CREATE INDEX declaration_review_flags_open_idx ON declaration_review_flags (organization_id, detected_at DESC) WHERE resolved_at IS NULL;
CREATE INDEX declaration_review_flags_entry_idx ON declaration_review_flags (accounting_entry_id);

-- Lève une alerte quand une écriture utilisée dans une déclaration envoyée est corrigée ou
-- annulée.
CREATE FUNCTION accounting_entry_flag_declarations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO declaration_review_flags (organization_id, declaration_case_id, accounting_entry_id, reason)
  SELECT NEW.organization_id, dc.id, NEW.id, CASE WHEN NEW.status = 'corrected' THEN 'entry_corrected' ELSE 'entry_cancelled' END
  FROM tax_calculation_entries tce
  JOIN declaration_cases dc ON dc.calculation_id = tce.calculation_id AND dc.organization_id = tce.organization_id
  WHERE tce.accounting_entry_id = NEW.id AND dc.status IN ('submitting','submitted','accepted')
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END;
$$;
-- AFTER update of status : Lève une alerte quand une écriture utilisée dans une déclaration
-- envoyée est corrigée ou annulée.
CREATE TRIGGER accounting_entries_flag_declarations AFTER UPDATE OF status ON accounting_entries FOR EACH ROW WHEN (OLD.status = 'validated' AND NEW.status IN ('corrected','cancelled')) EXECUTE FUNCTION accounting_entry_flag_declarations();

-- Preuves d'horodatage d'un document (jeton signé par une autorité). Immuables, seule la première
-- vérification s'enregistre.
CREATE TABLE document_timestamps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  document_id uuid NOT NULL,
  authority text NOT NULL CHECK (char_length(btrim(authority)) > 0),
  hash_algorithm text NOT NULL CHECK (hash_algorithm IN ('sha256')),
  token bytea NOT NULL CHECK (octet_length(token) BETWEEN 1 AND 65536),
  stamped_at timestamptz NOT NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, authority, stamped_at),
  FOREIGN KEY (document_id, organization_id) REFERENCES documents (id, organization_id)
);
CREATE INDEX document_timestamps_document_idx ON document_timestamps (document_id);

-- Preuve d'horodatage immuable, hors première vérification.
CREATE FUNCTION document_timestamp_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'timestamp proofs cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF (to_jsonb(NEW) - 'verified_at') IS DISTINCT FROM (to_jsonb(OLD) - 'verified_at') OR OLD.verified_at IS NOT NULL THEN
    RAISE EXCEPTION 'a timestamp proof is immutable once recorded; only its first verification may be noted' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE delete or update : Preuve d'horodatage immuable, hors première vérification.
CREATE TRIGGER document_timestamps_guard BEFORE UPDATE OR DELETE ON document_timestamps FOR EACH ROW EXECUTE FUNCTION document_timestamp_guard();
