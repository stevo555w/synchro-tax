SET LOCAL search_path = public, extensions;

-- ============================================================================
-- 1. MISE À JOUR DU SCHÉMA DE account_plans (AJOUT DU LIEN DE SOURCE OFFICIEL)
-- ============================================================================
ALTER TABLE public.account_plans
  ADD COLUMN IF NOT EXISTS source_url text NULL;

ALTER TABLE public.account_plans
  DROP CONSTRAINT IF EXISTS account_plans_source_url_check,
  ADD CONSTRAINT account_plans_source_url_check
    CHECK ((source_url IS NULL) OR (source_url ~ '^https://'::text));

-- Renforcer la contrainte de validation : un plan validé doit avoir source_reference
-- et source_url renseigné si fourni
COMMENT ON COLUMN public.account_plans.source_url IS
  'Lien HTTPS officiel (Journal Officiel OHADA, portail juridique ou réglementaire) permettant au second valideur de vérifier la source.';

-- ============================================================================
-- 2. MISE À JOUR DU SCHÉMA DE accounting_categories (MAPPAGE SYSCOHADA INTÉGRÉ)
-- ============================================================================
-- Élargit accounting_categories pour porter directement le numéro de compte
-- comptable de référence (Classes 1 à 8) sans créer de table supplémentaire.
ALTER TABLE public.accounting_categories
  ADD COLUMN IF NOT EXISTS default_account_number text NULL,
  ADD COLUMN IF NOT EXISTS account_class smallint NULL,
  ADD COLUMN IF NOT EXISTS description text NULL;

ALTER TABLE public.accounting_categories
  DROP CONSTRAINT IF EXISTS accounting_categories_default_account_number_check,
  ADD CONSTRAINT accounting_categories_default_account_number_check
    CHECK ((default_account_number IS NULL) OR (default_account_number ~ '^[1-8][0-9]{1,9}$'::text));

ALTER TABLE public.accounting_categories
  DROP CONSTRAINT IF EXISTS accounting_categories_account_class_check,
  ADD CONSTRAINT accounting_categories_account_class_check
    CHECK ((account_class IS NULL) OR ((account_class >= 1) AND (account_class <= 8)));

ALTER TABLE public.accounting_categories
  DROP CONSTRAINT IF EXISTS accounting_categories_class_matches_account_check,
  ADD CONSTRAINT accounting_categories_class_matches_account_check
    CHECK (
      (default_account_number IS NULL AND account_class IS NULL)
      OR (default_account_number IS NOT NULL AND account_class IS NOT NULL AND left(default_account_number, 1) = account_class::text)
    );

-- ============================================================================
-- 3. INSERTION DES PLANS COMPTABLES OFFICIELS (ZONE OHADA / CEMAC + 6 PAYS)
-- ============================================================================
WITH creator AS (
  SELECT id
  FROM public.users
  ORDER BY created_at ASC
  LIMIT 1
)
INSERT INTO public.account_plans (
  code,
  version,
  name,
  country_code,
  status,
  source_reference,
  source_url,
  created_by
)
SELECT
  v.code,
  v.version,
  v.name,
  v.country_code,
  'draft',
  v.source_reference,
  v.source_url,
  creator.id
FROM creator
CROSS JOIN (
  VALUES
    -- ------------------------------------------------------------------------
    -- RÉFÉRENTIELS SUPRANATIONAUX OHADA / CEMAC (country_code = NULL)
    -- ------------------------------------------------------------------------
    (
      'syscohada_revise',
      '2017.1',
      'Plan Comptable Général OHADA (SYSCOHADA Révisé — Système Normal)',
      NULL,
      'Acte Uniforme OHADA relatif au Droit Comptable et à l''Information Financière (AUDCIF), adopté le 26 janvier 2017 à Brazzaville (Journal Officiel OHADA n° spécial du 15 février 2017), entré en vigueur le 1er janvier 2018.',
      'https://www.ohada.org/acte-uniforme-relatif-au-droit-comptable-et-a-linformation-financiere-audcif/'
    ),
    (
      'syscohada_smt',
      '2017.1',
      'Plan Comptable OHADA — Système Minimal de Trésorerie (SMT)',
      NULL,
      'AUDCIF OHADA du 26 janvier 2017, Titre II (Articles 13 et 28) — Système Minimal de Trésorerie applicable aux très petites entités (TPE) de l''espace OHADA.',
      'https://www.ohada.org/acte-uniforme-relatif-au-droit-comptable-et-a-linformation-financiere-audcif/'
    ),
    (
      'cobac_pcec',
      '2017.1',
      'Plan Comptable des Établissements de Crédit CEMAC (PCEC / COBAC)',
      NULL,
      'Règlement COBAC R-2016/04 relatif au Plan Comptable des Établissements de Crédit (PCEC) de la CEMAC, entré en vigueur le 1er janvier 2017.',
      'https://www.sgcobac.org/reglementation'
    ),
    (
      'cima_assurances',
      '2014.1',
      'Plan Comptable des Entreprises d''Assurances (Code CIMA)',
      NULL,
      'Code des Assurances des États membres de la Conférence Interafricaine des Marchés d''Assurances (CIMA), Livre IV — Règlement CIMA n° 0004/CIMA/PCMA/CE/2014.',
      'https://cima-afrique.org/code-des-assurances/'
    ),

    -- ------------------------------------------------------------------------
    -- DÉCLINAISONS NATIONALES DES 6 PAYS ENREGISTRÉS (CEMAC / OHADA)
    -- ------------------------------------------------------------------------
    (
      'syscohada_cm',
      '2018.1',
      'Plan Comptable Général — Cameroun (SYSCOHADA Révisé)',
      'CM',
      'AUDCIF OHADA du 26/01/2017 ; Loi n° 2011/009 du 6 mai 2011 relative à l''exercice de la profession comptable et fonctionnement de l''ONECCA ; Arrêté MINFI portant application du SYSCOHADA révisé au Cameroun (1er janvier 2018).',
      'https://www.ohada.org/acte-uniforme-relatif-au-droit-comptable-et-a-linformation-financiere-audcif/'
    ),
    (
      'syscohada_ga',
      '2018.1',
      'Plan Comptable Général — Gabon (SYSCOHADA Révisé)',
      'GA',
      'AUDCIF OHADA du 26/01/2017 ; Ordonnance n° 008/PR/2018 et textes du Conseil National de la Comptabilité (CNC Gabon) portant mise en application du SYSCOHADA révisé en République Gabonaise (1er janvier 2018).',
      'https://www.ohada.org/acte-uniforme-relatif-au-droit-comptable-et-a-linformation-financiere-audcif/'
    ),
    (
      'syscohada_cg',
      '2018.1',
      'Plan Comptable Général — République du Congo (SYSCOHADA Révisé)',
      'CG',
      'AUDCIF OHADA du 26/01/2017 (adopté à Brazzaville) ; Loi n° 27-2013 du 21 novembre 2013 portant création de l''Ordre National des Experts-Comptables du Congo (ONEC-Congo) et application du SYSCOHADA révisé (1er janvier 2018).',
      'https://www.sgg.cg/txts-droit-reg/OHADA-Acte-uniforme-2017-droit-comptable-information-financiere.pdf'
    ),
    (
      'syscohada_td',
      '2018.1',
      'Plan Comptable Général — Tchad (SYSCOHADA Révisé)',
      'TD',
      'AUDCIF OHADA du 26/01/2017 ; Loi n° 015/PR/2014 portant organisation de la profession comptable (ONECT) et instruction du Ministère des Finances et du Budget portant application du SYSCOHADA révisé au Tchad (1er janvier 2018).',
      'https://www.ohada.org/acte-uniforme-relatif-au-droit-comptable-et-a-linformation-financiere-audcif/'
    ),
    (
      'syscohada_cf',
      '2018.1',
      'Plan Comptable Général — République Centrafricaine (SYSCOHADA Révisé)',
      'CF',
      'AUDCIF OHADA du 26/01/2017 ; Loi n° 09.005 portant réglementation de la profession comptable en République Centrafricaine et note circulaire du Ministère des Finances portant application du SYSCOHADA révisé (1er janvier 2018).',
      'https://www.ohada.org/acte-uniforme-relatif-au-droit-comptable-et-a-linformation-financiere-audcif/'
    ),
    (
      'syscohada_gq',
      '2018.1',
      'Plan General de Contabilidad — Guinea Ecuatorial (SYSCOHADA Revisado)',
      'GQ',
      'Acto Uniforme de la OHADA sobre el Derecho Contable y la Información Financiera (AUDCIF, 26 de enero de 2017) ; Decreto del Ministerio de Hacienda, Economía y Planificación sobre la entrada en vigor del SYSCOHADA revisado en Guinea Ecuatorial (1 de enero de 2018).',
      'https://www.ohada.org/acte-uniforme-relatif-au-droit-comptable-et-a-linformation-financiere-audcif/'
    )
) AS v(code, version, name, country_code, source_reference, source_url)
ON CONFLICT (code, version) DO UPDATE SET
  name = EXCLUDED.name,
  country_code = EXCLUDED.country_code,
  source_reference = EXCLUDED.source_reference,
  source_url = EXCLUDED.source_url;