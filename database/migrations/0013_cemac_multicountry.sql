-- =============================================================================
-- Migration 0013 : prise en charge multi-pays et référentiels CEMAC
-- Prérequis : 0003 (organisations), 0005 (règles fiscales), 0011 (RLS)
-- Contenu :
--   * pays et langues, administrations et centres fiscaux
--   * identifiants fiscaux par organisation et par schéma national
--   * exercices fiscaux avec règles de calendrier propres aux pays
--   * migration des données antérieures vers les nouveaux identifiants
-- =============================================================================
SET LOCAL search_path = public, extensions;


-- Langues d'interface disponibles, avec le sens d'écriture (droite à gauche pour l'arabe).
CREATE TABLE locales (
  code text PRIMARY KEY CHECK (code ~ '^[a-z]{2,3}$'),
  name text NOT NULL,
  logo_url text CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  is_rtl boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT true
);

-- Pays d'exercice : devise et langue par défaut, fuseau horaire, appartenance à la CEMAC et à
-- l'OHADA. Les six États de la CEMAC sont chargés.
CREATE TABLE countries (
  code char(2) PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),
  name_fr text NOT NULL,
  name_en text NOT NULL,
  phone_prefix text NOT NULL CHECK (phone_prefix ~ '^\+[0-9]{1,4}$'),
  default_currency char(3) NOT NULL REFERENCES currencies (code),
  logo_url text CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  default_locale text NOT NULL REFERENCES locales (code),
  timezone text NOT NULL,
  is_cemac boolean NOT NULL DEFAULT false,
  is_ohada boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT false
);


ALTER TABLE users DROP CONSTRAINT users_locale_check;
ALTER TABLE users ADD CONSTRAINT users_locale_fk FOREIGN KEY (locale) REFERENCES locales (code);
ALTER TABLE organizations ADD CONSTRAINT organizations_country_fk FOREIGN KEY (country_code) REFERENCES countries (code);
ALTER TABLE business_parties ADD COLUMN country_code char(2) REFERENCES countries (code);

-- Administrations fiscales par pays (DGI et équivalents). Rattachement d'une organisation et des
-- jeux de règles.
CREATE TABLE tax_authorities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code char(2) NOT NULL REFERENCES countries (code),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9_]+$'),
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('tax','customs','social_security','treasury','other')),
  logo_url text CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  website_url text CHECK (website_url IS NULL OR website_url ~ '^https://'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, country_code)
);
CREATE INDEX tax_authorities_country_idx ON tax_authorities (country_code);

COMMENT ON COLUMN tax_authorities.logo_url IS
  'URL HTTPS du logo de l''administration fiscale. Affiché sur les obligations, déclarations et pages de paiement fiscal.';


-- Centres de rattachement d'une administration fiscale (centre des grandes entreprises, centre des
-- impôts, etc.). Vide : à alimenter avec l'administration.
CREATE TABLE tax_centres (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  authority_id uuid NOT NULL REFERENCES tax_authorities (id),
  code text NOT NULL CHECK (code ~ '^[a-z0-9_]+$'),
  name text NOT NULL,
  category text,
  city text,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (authority_id, code),
  UNIQUE (id, authority_id)
);

ALTER TABLE organizations
  ADD COLUMN tax_authority_id uuid REFERENCES tax_authorities (id),
  ADD COLUMN tax_centre_id uuid,
  ADD COLUMN fiscal_year_start_month smallint NOT NULL DEFAULT 1 CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  ADD CONSTRAINT organizations_tax_centre_fk FOREIGN KEY (tax_centre_id, tax_authority_id) REFERENCES tax_centres (id, authority_id),
  ADD CONSTRAINT organizations_tax_centre_needs_authority CHECK (tax_centre_id IS NULL OR tax_authority_id IS NOT NULL);

-- L'administration fiscale d'une organisation appartient à son pays.
CREATE FUNCTION organization_tax_authority_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_country char(2);
BEGIN
  IF NEW.tax_authority_id IS NOT NULL THEN
    SELECT country_code INTO v_country FROM tax_authorities WHERE id = NEW.tax_authority_id;
    IF v_country <> NEW.country_code THEN
      RAISE EXCEPTION 'the tax authority belongs to another country' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of country_code, tax_authority_id : L'administration fiscale d'une
-- organisation appartient à son pays.
CREATE TRIGGER organizations_tax_authority_guard BEFORE INSERT OR UPDATE OF country_code, tax_authority_id ON organizations FOR EACH ROW EXECUTE FUNCTION organization_tax_authority_guard();

-- Exercices fiscaux d'une organisation, sans chevauchement. Un exercice clôturé n'accepte plus de
-- comptabilisation.
CREATE TABLE fiscal_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 40),
  period daterange NOT NULL,
  status period_status NOT NULL DEFAULT 'open',
  closed_at timestamptz,
  closed_by uuid REFERENCES users (id),
  UNIQUE (organization_id, label),
  UNIQUE (id, organization_id),
  CONSTRAINT fiscal_years_bounded CHECK (NOT isempty(period) AND NOT lower_inf(period) AND NOT upper_inf(period)),
  CONSTRAINT fiscal_years_closure CHECK ((status = 'closed') = (closed_at IS NOT NULL AND closed_by IS NOT NULL)),
  CONSTRAINT fiscal_years_no_overlap EXCLUDE USING gist (organization_id WITH =, period WITH &&)
);

-- Types d'identifiants officiels par pays (NIU, RCCM...). Le format n'est contrôlé que s'il a été
-- confirmé.
CREATE TABLE identifier_schemes (
  code text PRIMARY KEY CHECK (code ~ '^[a-z0-9_]+$'),
  country_code char(2) REFERENCES countries (code),
  kind text NOT NULL CHECK (kind IN ('tax_id','company_registry','national_id','social_security','other')),
  label text NOT NULL,
  format_regex text,
  format_confirmed boolean NOT NULL DEFAULT false,
  is_enabled boolean NOT NULL DEFAULT true,
  CONSTRAINT identifier_schemes_regex_needs_confirmation CHECK (format_regex IS NULL OR format_confirmed)
);

-- Identifiants officiels d'une organisation selon le schéma du pays, avec leur résultat de
-- vérification. Un identifiant ne peut appartenir qu'à une organisation active.
CREATE TABLE organization_identifiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  scheme_code text NOT NULL REFERENCES identifier_schemes (code),
  value text NOT NULL CHECK (value = upper(btrim(value)) AND char_length(value) BETWEEN 3 AND 40 AND value ~ '^[A-Z0-9./-]+$'),
  verification_result verification_result NOT NULL DEFAULT 'pending',
  verification_source verification_source,
  verified_at timestamptz,
  is_primary boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, scheme_code),
  CONSTRAINT organization_identifiers_verified_trace CHECK ((verification_result = 'verified') = (verified_at IS NOT NULL AND verification_source IS NOT NULL))
);
CREATE UNIQUE INDEX organization_identifiers_active_value_key ON organization_identifiers (scheme_code, value) WHERE active;
CREATE UNIQUE INDEX organization_identifiers_primary_key ON organization_identifiers (organization_id) WHERE is_primary;

-- Un identifiant respecte le schéma de son pays et le format confirmé.
CREATE FUNCTION organization_identifier_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_scheme identifier_schemes;
  v_country char(2);
BEGIN
  SELECT * INTO v_scheme FROM identifier_schemes WHERE code = NEW.scheme_code;
  SELECT country_code INTO v_country FROM organizations WHERE id = NEW.organization_id;
  IF NOT v_scheme.is_enabled THEN
    RAISE EXCEPTION 'identifier scheme % is disabled', v_scheme.code USING ERRCODE = '23514';
  END IF;
  IF v_scheme.country_code IS NOT NULL AND v_scheme.country_code <> v_country THEN
    RAISE EXCEPTION 'identifier scheme % belongs to another country', v_scheme.code USING ERRCODE = '23514';
  END IF;
  IF v_scheme.format_regex IS NOT NULL AND NEW.value !~ v_scheme.format_regex THEN
    RAISE EXCEPTION 'identifier value does not match the format of %', v_scheme.code USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of scheme_code, value, organization_id : Un identifiant respecte le
-- schéma de son pays et le format confirmé.
CREATE TRIGGER organization_identifiers_guard BEFORE INSERT OR UPDATE OF scheme_code, value, organization_id ON organization_identifiers FOR EACH ROW EXECUTE FUNCTION organization_identifier_guard();

-- Libère les identifiants d'une organisation clôturée.
CREATE FUNCTION organization_close_identifiers() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.closed_at IS NOT NULL AND OLD.closed_at IS NULL THEN
    UPDATE organization_identifiers SET active = false WHERE organization_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;
-- AFTER update of closed_at : Libère les identifiants d'une organisation clôturée.
CREATE TRIGGER organizations_close_identifiers AFTER UPDATE OF closed_at ON organizations FOR EACH ROW EXECUTE FUNCTION organization_close_identifiers();

INSERT INTO organization_identifiers (organization_id, scheme_code, value, verification_result, verification_source, verified_at, is_primary)
SELECT o.id, 'cm_niu', o.niu,
  CASE WHEN v.result = 'verified' THEN 'verified'::verification_result ELSE 'pending'::verification_result END,
  CASE WHEN v.result = 'verified' THEN v.source END,
  CASE WHEN v.result = 'verified' THEN v.checked_at END,
  true
FROM organizations o
LEFT JOIN LATERAL (SELECT result, source, checked_at FROM organization_verifications ov WHERE ov.organization_id = o.id AND ov.check_type = 'niu' ORDER BY checked_at DESC LIMIT 1) v ON true
WHERE o.niu IS NOT NULL AND o.country_code = 'CM';

DROP INDEX organizations_niu_active_key;
ALTER TABLE organizations DROP COLUMN niu;

ALTER TABLE business_parties RENAME COLUMN niu TO tax_identifier;
ALTER TABLE business_parties ADD COLUMN tax_identifier_scheme text REFERENCES identifier_schemes (code);
ALTER TABLE business_parties ADD CONSTRAINT business_parties_identifier_pair CHECK ((tax_identifier IS NULL) = (tax_identifier_scheme IS NULL));

ALTER TABLE tax_rule_sets
  ADD COLUMN country_code char(2) NOT NULL DEFAULT 'CM' REFERENCES countries (code),
  ADD COLUMN authority_id uuid REFERENCES tax_authorities (id);
ALTER TABLE tax_rule_sets DROP CONSTRAINT tax_rule_sets_code_version_key;
ALTER TABLE tax_rule_sets ADD CONSTRAINT tax_rule_sets_country_code_version_key UNIQUE (country_code, code, version);
ALTER TABLE tax_rule_sets DROP CONSTRAINT tax_rule_sets_no_overlapping_validity;
ALTER TABLE tax_rule_sets ADD CONSTRAINT tax_rule_sets_no_overlapping_validity EXCLUDE USING gist (country_code WITH =, code WITH =, valid_during WITH &&) WHERE (status = 'validated' AND NOT is_demonstration);
ALTER TABLE tax_obligation_types ADD COLUMN country_code char(2) REFERENCES countries (code);

-- Une obligation utilise une règle du bon type et du pays de l'organisation.
CREATE OR REPLACE FUNCTION organization_obligation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_type uuid;
  v_rule_country char(2);
  v_org_country char(2);
BEGIN
  SELECT r.obligation_type_id, s.country_code INTO v_type, v_rule_country FROM tax_rules r JOIN tax_rule_sets s ON s.id = r.rule_set_id WHERE r.id = NEW.rule_id;
  IF v_type IS DISTINCT FROM NEW.obligation_type_id THEN
    RAISE EXCEPTION 'the rule does not apply to this obligation type' USING ERRCODE = '23514';
  END IF;
  SELECT country_code INTO v_org_country FROM organizations WHERE id = NEW.organization_id;
  IF v_rule_country IS DISTINCT FROM v_org_country THEN
    RAISE EXCEPTION 'the rule set belongs to another country' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
