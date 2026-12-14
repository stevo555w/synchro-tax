-- ============================================================================
-- REFONTE COMPLÈTE — organization_authorities / organization_identifiers /
-- organization_regime_assignments — 100 % relationnel, sans metadata JSON
-- + RLS alignée migration 0011 (app_organization_ids / app_user_id / guc_app)
-- Transactionnelle — les contrôles de backfill interrompent la migration
-- avant toute suppression si une relation ne peut pas être préservée.
-- ============================================================================

BEGIN;

SET LOCAL search_path = public, extensions;

-- ════════════════════════════════════════════════════════════════════════════
-- 2.1 — CREATE organization_authorities
-- ════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.organization_authorities (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid        NOT NULL REFERENCES public.organizations (id) ON DELETE CASCADE,
  authority_id    uuid        NOT NULL REFERENCES public.tax_authorities (id),
  centre_id       uuid        NULL,
  is_primary      boolean     NOT NULL DEFAULT false,
  status          text        NOT NULL DEFAULT 'active',
  registered_at   date        NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT organization_authorities_centre_fk
    FOREIGN KEY (centre_id, authority_id)
    REFERENCES public.tax_centres (id, authority_id),

  CONSTRAINT organization_authorities_unique
    UNIQUE (organization_id, authority_id),

  CONSTRAINT organization_authorities_status_check
    CHECK (status IN ('active','suspended','deregistered')),
  CONSTRAINT organization_authorities_primary_active_check
    CHECK (NOT is_primary OR status = 'active')
);

CREATE UNIQUE INDEX IF NOT EXISTS organization_authorities_one_primary
  ON public.organization_authorities (organization_id) WHERE is_primary;

CREATE INDEX IF NOT EXISTS organization_authorities_org_idx
  ON public.organization_authorities (organization_id);

CREATE INDEX IF NOT EXISTS organization_authorities_authority_idx
  ON public.organization_authorities (authority_id);

DROP TRIGGER IF EXISTS organization_authorities_set_updated_at ON public.organization_authorities;
CREATE TRIGGER organization_authorities_set_updated_at
  BEFORE UPDATE ON public.organization_authorities
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.organization_authorities TO guc_app;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_sequences WHERE schemaname = 'public' AND sequencename = 'organization_authorities_id_seq') THEN
    EXECUTE 'GRANT USAGE, SELECT ON SEQUENCE public.organization_authorities_id_seq TO guc_app';
  END IF;
END $$;

-- ════════════════════════════════════════════════════════════════════════════
-- 2.2 — BACKFILL depuis organizations
-- ════════════════════════════════════════════════════════════════════════════
INSERT INTO public.organization_authorities
  (organization_id, authority_id, centre_id, is_primary, registered_at)
SELECT
  o.id, o.tax_authority_id, o.tax_centre_id, true, o.created_at::date
FROM public.organizations o
WHERE o.tax_authority_id IS NOT NULL
ON CONFLICT (organization_id, authority_id) DO UPDATE
  SET centre_id = EXCLUDED.centre_id,
      is_primary = true;

DO $$
DECLARE
  mismatched_count bigint;
BEGIN
  SELECT count(*) INTO mismatched_count
    FROM public.organization_authorities oa
    JOIN public.organizations o ON o.id = oa.organization_id
    JOIN public.tax_authorities authority ON authority.id = oa.authority_id
   WHERE authority.country_code <> 'XX'
     AND authority.country_code IS DISTINCT FROM o.country_code;

  IF mismatched_count > 0 THEN
    RAISE EXCEPTION
      '0057 aborted: % organization authority links do not match their organization country.',
      mismatched_count
      USING ERRCODE = '23514';
  END IF;
END $$;

-- ════════════════════════════════════════════════════════════════════════════
-- 2.3 — organization_identifiers → organization_authority_id
-- ════════════════════════════════════════════════════════════════════════════
ALTER TABLE public.organization_identifiers
  ADD COLUMN IF NOT EXISTS organization_authority_id uuid;

ALTER TABLE public.organization_identifiers
  DROP CONSTRAINT IF EXISTS organization_identifiers_org_authority_fk;
ALTER TABLE public.organization_identifiers
  ADD CONSTRAINT organization_identifiers_org_authority_fk
  FOREIGN KEY (organization_authority_id)
  REFERENCES public.organization_authorities (id) ON DELETE CASCADE;

UPDATE public.organization_identifiers oi
SET organization_authority_id = COALESCE(
  (SELECT oa.id
     FROM public.organization_authorities oa
     JOIN public.identifier_schemes isch ON isch.authority_id = oa.authority_id
    WHERE oa.organization_id = oi.organization_id
      AND isch.code = oi.scheme_code
    LIMIT 1),
  (SELECT oa.id
     FROM public.organization_authorities oa
    WHERE oa.organization_id = oi.organization_id
      AND oa.is_primary
    LIMIT 1)
)
WHERE oi.organization_authority_id IS NULL;

DO $$
DECLARE
  unassigned_count bigint;
  mismatched_count bigint;
BEGIN
  SELECT count(*) INTO unassigned_count
    FROM public.organization_identifiers
   WHERE organization_authority_id IS NULL;

  IF unassigned_count > 0 THEN
    RAISE EXCEPTION
      '0057 aborted: % organization_identifiers rows have no matching organization authority; no legacy column was dropped.',
      unassigned_count
      USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO mismatched_count
    FROM public.organization_identifiers oi
    JOIN public.organization_authorities oa
      ON oa.id = oi.organization_authority_id
    JOIN public.identifier_schemes scheme
      ON scheme.code = oi.scheme_code
   WHERE scheme.authority_id IS NOT NULL
     AND scheme.authority_id <> oa.authority_id;

  IF mismatched_count > 0 THEN
    RAISE EXCEPTION
      '0057 aborted: % organization_identifiers rows would be attached to an authority different from their identifier scheme.',
      mismatched_count
      USING ERRCODE = '23514';
  END IF;

  ALTER TABLE public.organization_identifiers
    ALTER COLUMN organization_authority_id SET NOT NULL;
END $$;

DROP INDEX IF EXISTS organization_identifiers_primary_key;
ALTER TABLE public.organization_identifiers
  DROP CONSTRAINT IF EXISTS organization_identifiers_organization_id_scheme_code_key;
ALTER TABLE public.organization_identifiers
  DROP CONSTRAINT IF EXISTS organization_identifiers_organization_id_fkey;
ALTER TABLE public.organization_identifiers
  DROP CONSTRAINT IF EXISTS organization_identifiers_org_authority_scheme_key;

CREATE UNIQUE INDEX IF NOT EXISTS organization_identifiers_active_scheme_key
  ON public.organization_identifiers (organization_authority_id, scheme_code)
  WHERE active;

CREATE UNIQUE INDEX organization_identifiers_primary_key
  ON public.organization_identifiers (organization_authority_id)
  WHERE active AND is_primary;

-- Dépendances bloquant DROP COLUMN : retirer AVANT
DROP TRIGGER IF EXISTS organization_identifiers_guard ON public.organization_identifiers;
DROP TRIGGER IF EXISTS organization_identifiers_authority_guard ON public.organization_identifiers;
DROP TRIGGER IF EXISTS organization_identifiers_format_guard ON public.organization_identifiers;
DROP POLICY IF EXISTS tenant_isolation ON public.organization_identifiers;

ALTER TABLE public.organization_identifiers
  DROP COLUMN IF EXISTS organization_id;

-- Un seul trigger préserve l'ordre normalisation → validation.
CREATE OR REPLACE FUNCTION public.organization_identifier_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  scheme_authority_id uuid;
  scheme_country_code char(2);
  scheme_enabled      boolean;
  regex_pattern       text;
  format_confirmed    boolean;
  org_authority_id    uuid;
  org_country_code    char(2);
  org_authority_status text;
BEGIN
  IF NEW.value IS NOT NULL THEN
    NEW.value := upper(btrim(NEW.value));
  END IF;

  SELECT authority_id, country_code, is_enabled, format_regex, format_confirmed
    INTO scheme_authority_id, scheme_country_code, scheme_enabled,
         regex_pattern, format_confirmed
    FROM public.identifier_schemes
   WHERE code = NEW.scheme_code;

  IF NOT FOUND OR NOT scheme_enabled THEN
    RAISE EXCEPTION 'identifier scheme % is missing or disabled', NEW.scheme_code
      USING ERRCODE = '23514';
  END IF;

  SELECT oa.authority_id, o.country_code, oa.status
    INTO org_authority_id, org_country_code, org_authority_status
    FROM public.organization_authorities oa
    JOIN public.organizations o ON o.id = oa.organization_id
   WHERE oa.id = NEW.organization_authority_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'organization authority % does not exist',
      NEW.organization_authority_id
      USING ERRCODE = '23514';
  END IF;

  IF org_authority_status <> 'active' THEN
    RAISE EXCEPTION 'organization authority % is not active',
      NEW.organization_authority_id
      USING ERRCODE = '23514';
  END IF;

  IF scheme_country_code IS NOT NULL
     AND scheme_country_code IS DISTINCT FROM org_country_code THEN
    RAISE EXCEPTION 'identifier scheme % belongs to another country',
      NEW.scheme_code
      USING ERRCODE = '23514';
  END IF;

  IF scheme_authority_id IS NOT NULL
     AND scheme_authority_id IS DISTINCT FROM org_authority_id THEN
    RAISE EXCEPTION 'identifier scheme % belongs to another authority',
      NEW.scheme_code
      USING ERRCODE = '23514';
  END IF;

  IF format_confirmed
     AND regex_pattern IS NOT NULL
     AND NEW.value !~ regex_pattern THEN
    RAISE EXCEPTION 'identifier value does not match the confirmed format of %',
      NEW.scheme_code
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER organization_identifiers_guard
  BEFORE INSERT OR UPDATE OF scheme_code, value, organization_authority_id
  ON public.organization_identifiers
  FOR EACH ROW EXECUTE FUNCTION public.organization_identifier_guard();

CREATE OR REPLACE FUNCTION public.organization_identifier_primary_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  target_organization_authority_id uuid;
BEGIN
  IF NOT NEW.is_primary THEN
    RETURN NEW;
  END IF;

  SELECT id
    INTO target_organization_authority_id
    FROM public.organization_authorities
   WHERE id = NEW.organization_authority_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'organization authority % does not exist',
      NEW.organization_authority_id
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.organization_identifiers existing
     WHERE existing.organization_authority_id =
           target_organization_authority_id
       AND existing.active
       AND existing.is_primary
       AND existing.id IS DISTINCT FROM NEW.id
  ) THEN
    RAISE EXCEPTION
      'organization authority % already has a primary identifier',
      target_organization_authority_id
      USING ERRCODE = '23505',
            CONSTRAINT = 'organization_identifiers_primary_key';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organization_identifiers_primary_guard
  ON public.organization_identifiers;
CREATE TRIGGER organization_identifiers_primary_guard
  BEFORE INSERT OR UPDATE OF is_primary, organization_authority_id
  ON public.organization_identifiers
  FOR EACH ROW EXECUTE FUNCTION public.organization_identifier_primary_guard();

CREATE OR REPLACE FUNCTION public.organization_close_identifiers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.closed_at IS NOT NULL AND OLD.closed_at IS NULL THEN
    UPDATE public.organization_identifiers oi
       SET active = false
      FROM public.organization_authorities oa
     WHERE oa.id = oi.organization_authority_id
       AND oa.organization_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

-- ════════════════════════════════════════════════════════════════════════════
-- 2.4 — organization_regime_assignments → organization_authority_id
-- ════════════════════════════════════════════════════════════════════════════
ALTER TABLE public.organization_regime_assignments
  ADD COLUMN IF NOT EXISTS organization_authority_id uuid;

ALTER TABLE public.organization_regime_assignments
  DROP CONSTRAINT IF EXISTS organization_regime_assignments_org_authority_fk;
ALTER TABLE public.organization_regime_assignments
  ADD CONSTRAINT organization_regime_assignments_org_authority_fk
  FOREIGN KEY (organization_authority_id)
  REFERENCES public.organization_authorities (id) ON DELETE CASCADE;

UPDATE public.organization_regime_assignments ra
SET organization_authority_id = (
  SELECT oa.id
    FROM public.organization_authorities oa
   WHERE oa.organization_id = ra.organization_id
     AND oa.is_primary
   LIMIT 1
)
WHERE ra.organization_authority_id IS NULL;

DO $$
DECLARE
  unassigned_count bigint;
  country_mismatch_count bigint;
BEGIN
  SELECT count(*) INTO unassigned_count
    FROM public.organization_regime_assignments
   WHERE organization_authority_id IS NULL;

  IF unassigned_count > 0 THEN
    RAISE EXCEPTION
      '0057 aborted: % regime assignments have no primary organization authority; no legacy column was dropped.',
      unassigned_count
      USING ERRCODE = '23514';
  END IF;

  SELECT count(*) INTO country_mismatch_count
    FROM public.organization_regime_assignments assignment
    JOIN public.organization_authorities oa
      ON oa.id = assignment.organization_authority_id
    JOIN public.organizations o
      ON o.id = oa.organization_id
    JOIN public.tax_regimes regime
      ON regime.id = assignment.regime_id
   WHERE regime.country_code IS NOT NULL
     AND regime.country_code IS DISTINCT FROM o.country_code;

  IF country_mismatch_count > 0 THEN
    RAISE EXCEPTION
      '0057 aborted: % regime assignments would link a regime to an organization in another country.',
      country_mismatch_count
      USING ERRCODE = '23514';
  END IF;

  ALTER TABLE public.organization_regime_assignments
    ALTER COLUMN organization_authority_id SET NOT NULL;
END $$;

ALTER TABLE public.organization_regime_assignments
  DROP CONSTRAINT IF EXISTS organization_regime_assignments_no_overlap;
ALTER TABLE public.organization_regime_assignments
  ADD CONSTRAINT organization_regime_assignments_no_overlap
  EXCLUDE USING gist (
    organization_authority_id WITH =,
  regime_id                WITH =,
    valid_during            WITH &&
  );

-- Dépendances bloquant DROP COLUMN : retirer AVANT
DROP TRIGGER IF EXISTS organization_regime_assignment_country_guard
  ON public.organization_regime_assignments;
DROP POLICY IF EXISTS tenant_isolation ON public.organization_regime_assignments;
DROP POLICY IF EXISTS organization_regime_assignments_country_scope
  ON public.organization_regime_assignments;

ALTER TABLE public.organization_regime_assignments
  DROP CONSTRAINT IF EXISTS organization_regime_assignments_organization_id_fkey;
ALTER TABLE public.organization_regime_assignments
  DROP COLUMN IF EXISTS organization_id;

CREATE POLICY organization_regime_assignments_country_scope
  ON public.organization_regime_assignments
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (
    EXISTS (
      SELECT 1
      FROM public.organization_authorities oa
      WHERE oa.id = organization_regime_assignments.organization_authority_id
        AND app_tax_scope_organization_matches(oa.organization_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.organization_authorities oa
      WHERE oa.id = organization_regime_assignments.organization_authority_id
        AND app_tax_scope_organization_matches(oa.organization_id)
    )
  );

-- Refonte du country_guard (ne référence plus NEW.organization_id)
CREATE OR REPLACE FUNCTION organization_regime_assignment_country_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  org_country    char(2);
  regime_country char(2);
BEGIN
  SELECT o.country_code INTO org_country
    FROM public.organization_authorities oa
    JOIN public.organizations o ON o.id = oa.organization_id
   WHERE oa.id = NEW.organization_authority_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'organization authority % does not exist',
      NEW.organization_authority_id
      USING errcode = '23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.organization_authorities oa
     WHERE oa.id = NEW.organization_authority_id
       AND oa.status = 'active'
  ) THEN
    RAISE EXCEPTION 'organization authority % is not active',
      NEW.organization_authority_id
      USING errcode = '23514';
  END IF;

  SELECT country_code INTO regime_country
    FROM public.tax_regimes WHERE id = NEW.regime_id;

  IF org_country IS NOT NULL
     AND regime_country IS NOT NULL
     AND org_country <> regime_country THEN
    RAISE EXCEPTION
      'Régime % (pays %) incompatible avec l''organisation (pays %)',
      NEW.regime_id, regime_country, org_country
      USING errcode = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER organization_regime_assignment_country_guard
  BEFORE INSERT OR UPDATE OF organization_authority_id, regime_id
  ON public.organization_regime_assignments
  FOR EACH ROW EXECUTE FUNCTION organization_regime_assignment_country_guard();

-- ════════════════════════════════════════════════════════════════════════════
-- 2.5 — NOUVEAUX GARDES
-- ════════════════════════════════════════════════════════════════════════════

-- 2.5.3 Country guard organization_authorities
CREATE OR REPLACE FUNCTION public.organization_authorities_country_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  org_country  char(2);
  auth_country char(2);
BEGIN
  SELECT country_code INTO org_country FROM public.organizations WHERE id = NEW.organization_id;
  SELECT country_code INTO auth_country FROM public.tax_authorities WHERE id = NEW.authority_id;

  IF org_country IS NOT NULL AND auth_country IS NOT NULL
     AND auth_country <> 'XX' AND org_country <> auth_country THEN
    RAISE EXCEPTION
      'Autorité % (pays %) incompatible avec l''organisation % (pays %)',
      NEW.authority_id, auth_country, NEW.organization_id, org_country
      USING errcode = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organization_authorities_country_guard ON public.organization_authorities;
CREATE TRIGGER organization_authorities_country_guard
  BEFORE INSERT OR UPDATE OF organization_id, authority_id
  ON public.organization_authorities
  FOR EACH ROW EXECUTE FUNCTION public.organization_authorities_country_guard();

CREATE OR REPLACE FUNCTION public.organization_authorities_reference_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.organization_id, NEW.authority_id)
     IS DISTINCT FROM (OLD.organization_id, OLD.authority_id)
     AND (
       EXISTS (
         SELECT 1 FROM public.organization_identifiers
          WHERE organization_authority_id = OLD.id
       )
       OR EXISTS (
         SELECT 1 FROM public.organization_regime_assignments
          WHERE organization_authority_id = OLD.id
       )
     )
  THEN
    RAISE EXCEPTION
      'organization authority % cannot be reassigned while identifiers or regime history reference it',
      OLD.id
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organization_authorities_reference_guard
  ON public.organization_authorities;
CREATE TRIGGER organization_authorities_reference_guard
  BEFORE UPDATE OF organization_id, authority_id
  ON public.organization_authorities
  FOR EACH ROW EXECUTE FUNCTION public.organization_authorities_reference_guard();

CREATE OR REPLACE FUNCTION public.organization_country_authorities_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.country_code IS DISTINCT FROM OLD.country_code
     AND EXISTS (
       SELECT 1
         FROM public.organization_authorities oa
         JOIN public.tax_authorities authority
           ON authority.id = oa.authority_id
        WHERE oa.organization_id = NEW.id
          AND authority.country_code <> 'XX'
          AND authority.country_code IS DISTINCT FROM NEW.country_code
     )
  THEN
    RAISE EXCEPTION
      'organization % cannot change country while it has an authority from another country',
      NEW.id
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organization_country_authorities_guard
  ON public.organizations;
CREATE TRIGGER organization_country_authorities_guard
  BEFORE UPDATE OF country_code ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.organization_country_authorities_guard();

-- ════════════════════════════════════════════════════════════════════════════
-- 2.6 — DROP colonnes obsolètes sur organizations
-- ════════════════════════════════════════════════════════════════════════════
-- declaration_case_guard() était créée en 0016 et lisait directement
-- organizations.tax_authority_id. La remplacer dans la même transaction avant
-- de supprimer les anciennes colonnes préserve le rattachement des déclarations.
CREATE OR REPLACE FUNCTION public.declaration_case_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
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
    NEW.tax_authority_id := COALESCE(
      NEW.tax_authority_id,
      (SELECT oa.authority_id
         FROM public.organization_authorities oa
        WHERE oa.organization_id = NEW.organization_id
          AND oa.is_primary)
    );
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

DROP TRIGGER IF EXISTS organizations_tax_authority_guard ON public.organizations;
DROP FUNCTION IF EXISTS organization_tax_authority_guard();

-- Policies dépendantes : drop défensif (recréées après)
DROP POLICY IF EXISTS tenant_isolation ON public.organizations;
DROP POLICY IF EXISTS creator_may_insert ON public.organizations;
DROP POLICY IF EXISTS organizations_org_isolation ON public.organizations;

ALTER TABLE public.organizations
  DROP CONSTRAINT IF EXISTS organizations_tax_centre_fk,
  DROP CONSTRAINT IF EXISTS organizations_tax_centre_needs_authority,
  DROP COLUMN IF EXISTS tax_centre_id,
  DROP COLUMN IF EXISTS tax_authority_id;

-- 2.6.1 Recréation des 3 policies organizations (mêmes définitions que 0011)
CREATE POLICY tenant_isolation ON public.organizations
  USING (id = ANY (app_organization_ids()))
  WITH CHECK (id = ANY (app_organization_ids()));

CREATE POLICY creator_may_insert ON public.organizations
  FOR INSERT
  WITH CHECK (created_by = app_user_id());

CREATE POLICY organizations_org_isolation ON public.organizations
  FOR SELECT TO guc_app
  USING (id = ANY (app_organization_ids()) AND closed_at IS NULL);

-- ════════════════════════════════════════════════════════════════════════════
-- 2.7 — Trigger vérification (impossible de passer 'verified' sans primaire)
-- ════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.organization_verification_requires_primary_authority()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.verification_status = 'verified'
     AND OLD.verification_status IS DISTINCT FROM 'verified'
     AND NOT EXISTS (
       SELECT 1 FROM public.organization_authorities
       WHERE organization_id = NEW.id AND is_primary
     )
  THEN
    RAISE EXCEPTION
      'Impossible de vérifier l''organisation % sans une autorité principale enregistrée',
      NEW.id USING errcode = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organizations_verification_requires_primary_authority ON public.organizations;
CREATE TRIGGER organizations_verification_requires_primary_authority
  BEFORE UPDATE OF verification_status ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.organization_verification_requires_primary_authority();

-- ════════════════════════════════════════════════════════════════════════════
-- 2.9 — RLS : organization_authorities + tables refondues
--        Convention officielle migration 0011 : app_organization_ids() uuid[]
-- ════════════════════════════════════════════════════════════════════════════

-- 2.9.1 organization_authorities (organization_id direct)
ALTER TABLE public.organization_authorities ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.organization_created_by_current_user(
  target_organization_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.organizations o
     WHERE o.id = target_organization_id
       AND o.created_by = public.app_user_id()
  )
$$;

REVOKE ALL ON FUNCTION public.organization_created_by_current_user(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.organization_created_by_current_user(uuid) TO guc_app;

DROP POLICY IF EXISTS tenant_isolation ON public.organization_authorities;
CREATE POLICY tenant_isolation ON public.organization_authorities
  USING (organization_id = ANY (app_organization_ids()))
  WITH CHECK (organization_id = ANY (app_organization_ids()));

DROP POLICY IF EXISTS organization_authorities_creator_insert
  ON public.organization_authorities;
CREATE POLICY organization_authorities_creator_insert
  ON public.organization_authorities
  FOR INSERT
  TO guc_app
  WITH CHECK (
    public.organization_created_by_current_user(organization_id)
  );

-- 2.9.2 organization_identifiers (JOIN via organization_authorities)
ALTER TABLE public.organization_identifiers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON public.organization_identifiers;
CREATE POLICY tenant_isolation ON public.organization_identifiers
  USING (EXISTS (
    SELECT 1 FROM public.organization_authorities oa
     WHERE oa.id = organization_identifiers.organization_authority_id
       AND oa.organization_id = ANY (app_organization_ids())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.organization_authorities oa
     WHERE oa.id = organization_identifiers.organization_authority_id
       AND oa.organization_id = ANY (app_organization_ids())
  ));

-- 2.9.3 organization_regime_assignments (JOIN via organization_authorities)
ALTER TABLE public.organization_regime_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON public.organization_regime_assignments;
CREATE POLICY tenant_isolation ON public.organization_regime_assignments
  USING (EXISTS (
    SELECT 1 FROM public.organization_authorities oa
     WHERE oa.id = organization_regime_assignments.organization_authority_id
       AND oa.organization_id = ANY (app_organization_ids())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.organization_authorities oa
     WHERE oa.id = organization_regime_assignments.organization_authority_id
       AND oa.organization_id = ANY (app_organization_ids())
  ));


COMMIT;