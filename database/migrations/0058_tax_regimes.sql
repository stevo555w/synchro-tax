-- ============================================================================
-- COMPLÉTION tax_regimes — 21 régimes manquants + garde-fou authority_kind
-- Les codes déjà présents sont conservés; les types inconnus sont classés
-- explicitement comme fiscaux plutôt que laissés universels par défaut.
-- ============================================================================

BEGIN;

SET LOCAL search_path = public, extensions;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. COLONNE authority_kind sur tax_regimes
-- ════════════════════════════════════════════════════════════════════════════
ALTER TABLE public.tax_regimes
  ADD COLUMN IF NOT EXISTS authority_kind text;

COMMENT ON COLUMN public.tax_regimes.authority_kind IS
  'Type d''autorité à laquelle ce régime s''applique : tax (DGI/DGID/DGIP), '
  'customs (douanes), social_security (CNPS/CNSS/INSESO/CNAMGS), treasury '
  '(trésor public), other (FNE, commune). Le type doit correspondre à '
  'tax_authorities.kind lors de l''assignation.';

-- Contrainte CHECK alignée sur tax_authorities_kind_check
ALTER TABLE public.tax_regimes
  DROP CONSTRAINT IF EXISTS tax_regimes_authority_kind_check;
ALTER TABLE public.tax_regimes
  ADD CONSTRAINT tax_regimes_authority_kind_check
  CHECK (authority_kind IN (
    'tax', 'customs', 'social_security', 'treasury', 'other'
  ));

-- ════════════════════════════════════════════════════════════════════════════
-- 2. BACKFILL des régimes déjà présents.
--    Aucun régime existant ne doit devenir universel par absence de type.
-- ════════════════════════════════════════════════════════════════════════════
UPDATE public.tax_regimes
SET authority_kind = 'tax'
WHERE authority_kind IS NULL;

ALTER TABLE public.tax_regimes
  ALTER COLUMN authority_kind SET DEFAULT 'tax',
  ALTER COLUMN authority_kind SET NOT NULL;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. INSERT des 21 régimes manquants
--    Aucun code existant n'est dupliqué (vérifié un par un)
-- ════════════════════════════════════════════════════════════════════════════
INSERT INTO public.tax_regimes
  (code, label, description, country_code, authority_kind, is_active)
VALUES
  -- ─── CNPS / CNSS / INSESO — régime général (6) ────────────────────────
  ('cm_cnps_general', 'Régime général CNPS — Cameroun',
   'Régime obligatoire de la CNPS Cameroun. Couvre prestations familiales, '
   'risques professionnels, vieillesse/invalidité/décès. Toute entreprise '
   'employant du personnel doit y adhérer.',
   'CM', 'social_security', true),

  ('cg_cnss_general', 'Régime général CNSS — Congo',
   'Régime obligatoire de la CNSS Congo. Couvre prestations familiales, '
   'risques professionnels, pension vieillesse/invalidité.',
   'CG', 'social_security', true),

  ('ga_cnss_general', 'Régime général CNSS — Gabon',
   'Régime obligatoire de la CNSS Gabon. Couvre prestations familiales, '
   'risques professionnels, pension vieillesse/invalidité.',
   'GA', 'social_security', true),

  ('td_cnps_general', 'Régime général CNPS — Tchad',
   'Régime obligatoire de la CNPS Tchad. Couvre prestations familiales, '
   'risques professionnels, pension vieillesse/invalidité.',
   'TD', 'social_security', true),

  ('cf_cnss_general', 'Régime général CNSS — RCA',
   'Régime obligatoire de la CNSS République Centrafricaine. Couvre '
   'prestations familiales, risques professionnels, pension vieillesse.',
   'CF', 'social_security', true),

  ('gq_inseso_general', 'Régimen general INSESO — Guinea Ecuatorial',
   'Régimen obligatorio del INSESO. Cubre prestaciones familiares, riesgos '
   'profesionales y pensiones por vejez/invalidez.',
   'GQ', 'social_security', true),

  -- ─── CNAMGS — couverture santé (2) ────────────────────────────────────
  ('cm_cnamgs_general', 'Régime général CNAMGS — Cameroun',
   'Régime obligatoire de la CNAMGS Cameroun. Couverture santé universelle '
   'pour les salariés et leurs ayants droit. Cotisations salariale et '
   'patronale assises sur le salaire.',
   'CM', 'social_security', true),

  ('ga_cnamgs_general', 'Régime général CNAMGS — Gabon',
   'Régime obligatoire de la CNAMGS Gabon. Couverture santé universelle '
   'pour les salariés et leurs ayants droit.',
   'GA', 'social_security', true),

  -- ─── FNE — formation professionnelle (1) ──────────────────────────────
  ('cm_fne_general', 'Régime général FNE — Cameroun',
   'Régime obligatoire du Fonds National de l''Emploi. Contribution '
   'patronale sur les salaires pour financer la formation professionnelle '
   'et l''appui à l''emploi.',
   'CM', 'other', true),

  -- ─── Douanes — opérations d''import/export/transit (6) ────────────────
  ('cm_douane_general', 'Régime douanier général — Cameroun',
   'Régime applicable à l''ensemble des opérations d''importation, '
   'd''exportation et de transit. Déclarations par opération auprès du '
   'bureau de douane de rattachement.',
   'CM', 'customs', true),

  ('cg_douane_general', 'Régime douanier général — Congo',
   'Régime applicable à l''ensemble des opérations d''importation, '
   'd''exportation et de transit. Déclarations par opération.',
   'CG', 'customs', true),

  ('ga_douane_general', 'Régime douanier général — Gabon',
   'Régime applicable à l''ensemble des opérations d''importation, '
   'd''exportation et de transit. Déclarations par opération.',
   'GA', 'customs', true),

  ('td_douane_general', 'Régime douanier général — Tchad',
   'Régime applicable à l''ensemble des opérations d''importation, '
   'd''exportation et de transit. Déclarations par opération.',
   'TD', 'customs', true),

  ('cf_douane_general', 'Régime douanier général — RCA',
   'Régime applicable à l''ensemble des opérations d''importation, '
   'd''exportation et de transit. Déclarations par opération.',
   'CF', 'customs', true),

  ('gq_douane_general', 'Régimen aduanero general — Guinea Ecuatorial',
   'Régimen aplicable al conjunto de operaciones de importación, exportación '
   'y tránsito. Declaraciones por operación.',
   'GQ', 'customs', true),

  -- ─── Commune / Patente (6) ────────────────────────────────────────────
  ('cm_patente_communale', 'Patente et taxes communales — Cameroun',
   'Régime de la patente et des taxes communales. Contribution annuelle due '
   'par tout commerçant/industriel à la commune de rattachement.',
   'CM', 'other', true),

  ('cg_patente_communale', 'Patente et taxes communales — Congo',
   'Régime de la patente et des taxes locales dues à la commune de '
   'rattachement.',
   'CG', 'other', true),

  ('ga_patente_communale', 'Patente et taxes communales — Gabon',
   'Régime de la contribution des patentes et taxes locales dues à la '
   'commune de rattachement.',
   'GA', 'other', true),

  ('td_patente_communale', 'Patente et taxes communales — Tchad',
   'Régime de la patente et des taxes locales dues à la commune de '
   'rattachement.',
   'TD', 'other', true),

  ('cf_patente_communale', 'Patente et taxes communales — RCA',
   'Régime de la patente et des taxes locales dues à la commune de '
   'rattachement.',
   'CF', 'other', true),

  ('gq_patente_communale', 'Patente y tasas municipales — Guinea Ecuatorial',
   'Régimen de la patente y de las tasas municipales debidas al municipio '
   'de adscripción.',
   'GQ', 'other', true)

ON CONFLICT (code) DO NOTHING;

DO $$
DECLARE
  invalid_count bigint;
BEGIN
  SELECT count(*) FILTER (WHERE actual.code IS NULL) INTO invalid_count
    FROM (VALUES
      ('cm_cnps_general', 'CM', 'social_security'),
      ('cg_cnss_general', 'CG', 'social_security'),
      ('ga_cnss_general', 'GA', 'social_security'),
      ('td_cnps_general', 'TD', 'social_security'),
      ('cf_cnss_general', 'CF', 'social_security'),
      ('gq_inseso_general', 'GQ', 'social_security'),
      ('cm_cnamgs_general', 'CM', 'social_security'),
      ('ga_cnamgs_general', 'GA', 'social_security'),
      ('cm_fne_general', 'CM', 'other'),
      ('cm_douane_general', 'CM', 'customs'),
      ('cg_douane_general', 'CG', 'customs'),
      ('ga_douane_general', 'GA', 'customs'),
      ('td_douane_general', 'TD', 'customs'),
      ('cf_douane_general', 'CF', 'customs'),
      ('gq_douane_general', 'GQ', 'customs'),
      ('cm_patente_communale', 'CM', 'other'),
      ('cg_patente_communale', 'CG', 'other'),
      ('ga_patente_communale', 'GA', 'other'),
      ('td_patente_communale', 'TD', 'other'),
      ('cf_patente_communale', 'CF', 'other'),
      ('gq_patente_communale', 'GQ', 'other')
    ) AS expected(code, country_code, authority_kind)
    LEFT JOIN public.tax_regimes actual
      ON actual.code = expected.code
     AND actual.country_code = expected.country_code::char(2)
     AND actual.authority_kind = expected.authority_kind
     AND actual.is_active;

  IF invalid_count > 0 THEN
    RAISE EXCEPTION
      '0058 aborted: % of the 21 expected regime references are missing, inactive, or have a conflicting country/type.',
      invalid_count
      USING ERRCODE = '23514';
  END IF;
END $$;

DO $$
DECLARE
  mismatched_count bigint;
BEGIN
  SELECT count(*) INTO mismatched_count
    FROM public.organization_regime_assignments assignment
    JOIN public.organization_authorities oa
      ON oa.id = assignment.organization_authority_id
    JOIN public.tax_authorities authority
      ON authority.id = oa.authority_id
    JOIN public.tax_regimes regime
      ON regime.id = assignment.regime_id
   WHERE regime.authority_kind IS DISTINCT FROM authority.kind;

  IF mismatched_count > 0 THEN
    RAISE EXCEPTION
      '0058 aborted: % existing regime assignments use a regime type that does not match their tax authority.',
      mismatched_count
      USING ERRCODE = '23514';
  END IF;
END $$;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. TRIGGER garde-fou : authority_kind du régime doit matcher kind de l'autorité
--    (étend le country_guard existant, sans le remplacer)
-- ════════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.organization_regime_assignment_kind_guard()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  auth_kind   text;
  regime_kind text;
BEGIN
  SELECT ta.kind INTO auth_kind
    FROM public.organization_authorities oa
    JOIN public.tax_authorities ta ON ta.id = oa.authority_id
   WHERE oa.id = NEW.organization_authority_id;

  SELECT tr.authority_kind INTO regime_kind
    FROM public.tax_regimes tr
   WHERE tr.id = NEW.regime_id;

  IF regime_kind IS NULL OR auth_kind IS NULL THEN
    RAISE EXCEPTION
      'Régime % ou autorité % introuvable pour valider leur type',
      NEW.regime_id, NEW.organization_authority_id
      USING errcode = 'check_violation';
  END IF;

  IF regime_kind <> auth_kind THEN
    RAISE EXCEPTION
      'Régime % (authority_kind %) incompatible avec l''assignation % (authority kind %)',
      NEW.regime_id, regime_kind, NEW.organization_authority_id, auth_kind
      USING errcode = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS organization_regime_assignment_kind_guard
  ON public.organization_regime_assignments;
CREATE TRIGGER organization_regime_assignment_kind_guard
  BEFORE INSERT OR UPDATE OF organization_authority_id, regime_id
  ON public.organization_regime_assignments
  FOR EACH ROW EXECUTE FUNCTION public.organization_regime_assignment_kind_guard();

-- ════════════════════════════════════════════════════════════════════════════
-- 5. VÉRIFICATION
-- ════════════════════════════════════════════════════════════════════════════

-- 5.1 Inventaire des régimes actifs par pays et par type.
SELECT
  country_code,
  authority_kind,
  string_agg(code, ', ' ORDER BY code) AS codes,
  COUNT(*) AS nb
FROM public.tax_regimes
WHERE country_code IN ('CM','CG','GA','TD','CF','GQ')
  AND is_active
GROUP BY country_code, authority_kind
ORDER BY country_code, authority_kind;

-- 5.2 Totaux : les lignes présentées ci-dessus sont les effectifs réels.
SELECT
  authority_kind,
  COUNT(*) AS total
FROM public.tax_regimes
WHERE country_code IN ('CM','CG','GA','TD','CF','GQ')
  AND is_active
GROUP BY authority_kind
ORDER BY authority_kind;

-- 5.3 Contrôle : aucun régime avec authority_kind NULL (attendu : 0)
SELECT code, label
FROM public.tax_regimes
WHERE country_code IN ('CM','CG','GA','TD','CF','GQ')
  AND authority_kind IS NULL;

COMMIT;