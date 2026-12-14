-- ============================================================================
-- RÉFÉRENTIEL FISCAL CEMAC — AJOUT DU CATALOGUE ET DES RÈGLES (v4)
-- Les enregistrements existants sont préservés; les seeds sont idempotents.
-- Admin créateur : 5b2c651f-58ab-4083-9286-0d50a5323f01
-- ============================================================================

SET LOCAL search_path = public, extensions;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. AJOUT DU CHAMP LOGO SUR LES TYPES D'OBLIGATIONS
-- ════════════════════════════════════════════════════════════════════════════
ALTER TABLE public.tax_obligation_types
  ADD COLUMN IF NOT EXISTS logo_url text NULL;

COMMENT ON COLUMN public.tax_obligation_types.logo_url IS
  'URL HTTPS du logo ou pictogramme associé au type d''obligation (affiché dans les interfaces de suivi fiscal).';

ALTER TABLE public.tax_obligation_types
  DROP CONSTRAINT IF EXISTS tax_obligation_types_logo_url_https_check;
ALTER TABLE public.tax_obligation_types
  ADD CONSTRAINT tax_obligation_types_logo_url_https_check
  CHECK (logo_url IS NULL OR logo_url ~ '^https://');

-- ════════════════════════════════════════════════════════════════════════════
-- 3. INSERTION DES TYPES D'OBLIGATIONS (avec logo_url)
-- ════════════════════════════════════════════════════════════════════════════
WITH auth AS (
  SELECT code, id FROM public.tax_authorities
)
INSERT INTO public.tax_obligation_types (
  code, label, description, frequency, country_code, authority_id,
  source_reference, source_url, logo_url, is_active
)
VALUES
  -- CAMEROUN (CM)
  ('cm_tva_mensuelle', 'TVA mensuelle (Cameroun)',
   'Déclaration et paiement de la TVA au taux de 19,25 % (18 % + 10 % centimes additionnels communaux). Échéance le 15 du mois suivant.',
   'monthly', 'CM', (SELECT id FROM auth WHERE code = 'cm_dgi'),
   'CGI Cameroun, Livre I, Titre III ; Loi de finances 2025',
   'https://www.impots.cm',
   'https://yzwsgfhirkfqwhgoezse.supabase.co/storage/v1/object/public/assets/Logo_DGI_Cameroun.png',
   true),
  ('cm_acompte_is_mensuel', 'Acompte IS mensuel (Cameroun)',
   'Acompte d''impôt sur les sociétés : 2 % du chiffre d''affaires mensuel (ou 5 % pour le régime simplifié). Échéance le 15 du mois suivant.',
   'monthly', 'CM', (SELECT id FROM auth WHERE code = 'cm_dgi'),
   'CGI Cameroun, art. 22 ; Loi de finances 2025',
   'https://www.impots.cm',
   'https://yzwsgfhirkfqwhgoezse.supabase.co/storage/v1/object/public/assets/Logo_DGI_Cameroun.png',
   true),
  ('cm_solde_is_annuel', 'Solde IS annuel (Cameroun)',
   'Déclaration annuelle de résultats et paiement du solde d''IS (taux 33 %). Échéance le 15 mars de l''année N+1.',
   'annual', 'CM', (SELECT id FROM auth WHERE code = 'cm_dgi'),
   'CGI Cameroun, art. 21 ; Loi de finances 2025',
   'https://www.impots.cm',
   'https://yzwsgfhirkfqwhgoezse.supabase.co/storage/v1/object/public/assets/Logo_DGI_Cameroun.png',
   true),
  ('cm_patente_annuelle', 'Patente (Cameroun)',
   'Contribution des patentes annuelle due par les entreprises. Exonération la 1re année pour les PME (2 ans si CGA).',
   'annual', 'CM', (SELECT id FROM auth WHERE code = 'cm_dgi'),
   'CGI Cameroun, art. 97 et suivants',
   'https://www.impots.cm',
   'https://yzwsgfhirkfqwhgoezse.supabase.co/storage/v1/object/public/assets/Logo_DGI_Cameroun.png',
   true),
  ('cm_retenue_salaire_mensuelle', 'Retenue sur salaires (Cameroun)',
   'Retenue à la source de l''IRPP sur traitements et salaires. Échéance le 15 du mois suivant.',
   'monthly', 'CM', (SELECT id FROM auth WHERE code = 'cm_dgi'),
   'CGI Cameroun, art. 32 et suivants',
   'https://www.impots.cm',
   'https://yzwsgfhirkfqwhgoezse.supabase.co/storage/v1/object/public/assets/Logo_DGI_Cameroun.png',
   true),
  ('cm_cnps_mensuelle', 'Cotisations CNPS (Cameroun)',
   'Cotisations sociales patronales et salariales (CNPS) : 16,2 % (dont 11,2 % patronal). Échéance le 15 du mois suivant.',
   'monthly', 'CM', (SELECT id FROM auth WHERE code = 'cm_dgi'),
   'Décret CNPS ; Loi de finances 2025',
   'https://www.impots.cm',
   'https://yzwsgfhirkfqwhgoezse.supabase.co/storage/v1/object/public/assets/Logo_DGI_Cameroun.png',
   true),

  -- CONGO (CG)
  ('cg_tva_mensuelle', 'TVA mensuelle (Congo)',
   'TVA au taux de 18 % + surtaxe de 5 % (taux effectif 18,9 %). Déclaration mensuelle.',
   'monthly', 'CG', (SELECT id FROM auth WHERE code = 'cg_dgid'),
   'CGI Congo, Livre I ; Loi de finances 2025 (n° 47-2024)',
   'https://www.impots.gouv.cg', NULL, true),
  ('cg_acompte_is_mensuel', 'Acompte IS mensuel (Congo)',
   'Acompte d''impôt sur les sociétés (taux 30 %). Paiement mensuel.',
   'monthly', 'CG', (SELECT id FROM auth WHERE code = 'cg_dgid'),
   'CGI Congo, art. 12 ; Loi de finances 2025',
   'https://www.impots.gouv.cg', NULL, true),
  ('cg_solde_is_annuel', 'Solde IS annuel (Congo)',
   'Déclaration annuelle de résultats et paiement du solde d''IS. Échéance le 31 mars N+1.',
   'annual', 'CG', (SELECT id FROM auth WHERE code = 'cg_dgid'),
   'CGI Congo, art. 12 ; Loi de finances 2025',
   'https://www.impots.gouv.cg', NULL, true),
  ('cg_patente_annuelle', 'Patente (Congo)',
   'Contribution des patentes annuelle.',
   'annual', 'CG', (SELECT id FROM auth WHERE code = 'cg_dgid'),
   'CGI Congo, art. 87 et suivants',
   'https://www.impots.gouv.cg', NULL, true),
  ('cg_its_mensuel', 'Impôt sur traitements et salaires (ITS) (Congo)',
   'Retenue mensuelle sur salaires (ITS).',
   'monthly', 'CG', (SELECT id FROM auth WHERE code = 'cg_dgid'),
   'CGI Congo, art. 52 et suivants',
   'https://www.impots.gouv.cg', NULL, true),
  ('cg_cnss_mensuelle', 'Cotisations CNSS (Congo)',
   'Cotisations sociales CNSS (patronales et salariales).',
   'monthly', 'CG', (SELECT id FROM auth WHERE code = 'cg_dgid'),
   'Code de sécurité sociale ; Loi de finances 2025',
   'https://www.impots.gouv.cg', NULL, true),

  -- GABON (GA)
  ('ga_tva_mensuelle', 'TVA mensuelle (Gabon)',
   'TVA au taux de 18 % (taux réduit 5 % ou 10 % selon produits). Déclaration mensuelle.',
   'monthly', 'GA', (SELECT id FROM auth WHERE code = 'ga_dgi'),
   'CGI Gabon ; Loi de finances 2025/2026',
   'https://www.dgi.ga', NULL, true),
  ('ga_acompte_is_mensuel', 'Acompte IS mensuel (Gabon)',
   'Acompte d''impôt sur les sociétés (taux 30 % ; 35 % pétrole/mines). Paiement mensuel.',
   'monthly', 'GA', (SELECT id FROM auth WHERE code = 'ga_dgi'),
   'CGI Gabon, art. 12 ; Loi de finances 2025',
   'https://www.dgi.ga', NULL, true),
  ('ga_solde_is_annuel', 'Solde IS annuel (Gabon)',
   'Déclaration annuelle de résultats et solde d''IS. Échéance le 30 avril N+1.',
   'annual', 'GA', (SELECT id FROM auth WHERE code = 'ga_dgi'),
   'CGI Gabon, art. 12 ; Loi de finances 2025',
   'https://www.dgi.ga', NULL, true),
  ('ga_patente_annuelle', 'Patente (Gabon)',
   'Contribution des patentes annuelle.',
   'annual', 'GA', (SELECT id FROM auth WHERE code = 'ga_dgi'),
   'CGI Gabon, art. 87 et suivants',
   'https://www.dgi.ga', NULL, true),
  ('ga_irpp_mensuel', 'IRPP sur salaires (Gabon)',
   'Retenue mensuelle à la source de l''IRPP sur salaires.',
   'monthly', 'GA', (SELECT id FROM auth WHERE code = 'ga_dgi'),
   'CGI Gabon, art. 52 et suivants',
   'https://www.dgi.ga', NULL, true),
  ('ga_cnss_mensuelle', 'Cotisations CNSS (Gabon)',
   'Cotisations sociales CNSS (patronales et salariales).',
   'monthly', 'GA', (SELECT id FROM auth WHERE code = 'ga_dgi'),
   'Code de sécurité sociale ; Loi de finances 2025',
   'https://www.dgi.ga', NULL, true),

  -- TCHAD (TD)
  ('td_tva_mensuelle', 'TVA mensuelle (Tchad)',
   'TVA au taux de 18 %. Déclaration mensuelle.',
   'monthly', 'TD', (SELECT id FROM auth WHERE code = 'td_dgi'),
   'CGI Tchad ; Loi de finances 2025 (n° 033/CNT/2024)',
   'https://dgi.td', NULL, true),
  ('td_acompte_is_mensuel', 'Acompte IS mensuel (Tchad)',
   'Acompte d''impôt sur les sociétés (taux 35 %). Paiement mensuel.',
   'monthly', 'TD', (SELECT id FROM auth WHERE code = 'td_dgi'),
   'CGI Tchad, art. 12 ; Loi de finances 2025',
   'https://dgi.td', NULL, true),
  ('td_solde_is_annuel', 'Solde IS annuel (Tchad)',
   'Déclaration annuelle de résultats et solde d''IS. Échéance le 31 mars N+1.',
   'annual', 'TD', (SELECT id FROM auth WHERE code = 'td_dgi'),
   'CGI Tchad, art. 12 ; Loi de finances 2025',
   'https://dgi.td', NULL, true),
  ('td_patente_annuelle', 'Patente (Tchad)',
   'Contribution des patentes annuelle.',
   'annual', 'TD', (SELECT id FROM auth WHERE code = 'td_dgi'),
   'CGI Tchad, art. 87 et suivants',
   'https://dgi.td', NULL, true),
  ('td_irpp_mensuel', 'IRPP sur salaires (Tchad)',
   'Retenue mensuelle à la source de l''IRPP sur salaires.',
   'monthly', 'TD', (SELECT id FROM auth WHERE code = 'td_dgi'),
   'CGI Tchad, art. 52 et suivants',
   'https://dgi.td', NULL, true),
  ('td_cnps_mensuelle', 'Cotisations CNPS (Tchad)',
   'Cotisations sociales CNPS (patronales et salariales).',
   'monthly', 'TD', (SELECT id FROM auth WHERE code = 'td_dgi'),
   'Code de sécurité sociale ; Loi de finances 2025',
   'https://dgi.td', NULL, true),

  -- RCA (CF)
  ('cf_tva_mensuelle', 'TVA mensuelle (RCA)',
   'TVA au taux de 19 %. Déclaration mensuelle.',
   'monthly', 'CF', (SELECT id FROM auth WHERE code = 'cf_dgid'),
   'CGI RCA ; Loi de finances 2025',
   'https://impots.gouv.cf', NULL, true),
  ('cf_acompte_is_mensuel', 'Acompte IS mensuel (RCA)',
   'Acompte d''impôt sur les sociétés. Paiement mensuel.',
   'monthly', 'CF', (SELECT id FROM auth WHERE code = 'cf_dgid'),
   'CGI RCA, art. 12 ; Loi de finances 2025',
   'https://impots.gouv.cf', NULL, true),
  ('cf_solde_is_annuel', 'Solde IS annuel (RCA)',
   'Déclaration annuelle de résultats et solde d''IS.',
   'annual', 'CF', (SELECT id FROM auth WHERE code = 'cf_dgid'),
   'CGI RCA, art. 12 ; Loi de finances 2025',
   'https://impots.gouv.cf', NULL, true),
  ('cf_patente_annuelle', 'Patente (RCA)',
   'Contribution des patentes annuelle.',
   'annual', 'CF', (SELECT id FROM auth WHERE code = 'cf_dgid'),
   'CGI RCA, art. 87 et suivants',
   'https://impots.gouv.cf', NULL, true),
  ('cf_irpp_mensuel', 'IRPP sur salaires (RCA)',
   'Retenue mensuelle à la source de l''IRPP sur salaires.',
   'monthly', 'CF', (SELECT id FROM auth WHERE code = 'cf_dgid'),
   'CGI RCA, art. 52 et suivants',
   'https://impots.gouv.cf', NULL, true),

  -- GUINÉE ÉQUATORIALE (GQ)
  ('gq_iva_mensuelle', 'IVA mensual (Guinea Ecuatorial)',
   'IVA al 15 % (tipo reducido 5 %). Declaración mensual.',
   'monthly', 'GQ', (SELECT id FROM auth WHERE code = 'gq_dgip'),
   'Ley Tributaria 1/2024 (en vigor 2025)',
   'https://www.mhep.gq', NULL, true),
  ('gq_acompte_is_mensuel', 'Acompte IS mensuel (Guinea Ecuatorial)',
   'Acompte d''impôt sur les sociétés (tipo 25 % desde 2025). Pago mensual.',
   'monthly', 'GQ', (SELECT id FROM auth WHERE code = 'gq_dgip'),
   'Ley Tributaria 1/2024',
   'https://www.mhep.gq', NULL, true),
  ('gq_solde_is_annuel', 'Solde IS annuel (Guinea Ecuatorial)',
   'Declaración anual y liquidación del IS (25 %).',
   'annual', 'GQ', (SELECT id FROM auth WHERE code = 'gq_dgip'),
   'Ley Tributaria 1/2024',
   'https://www.mhep.gq', NULL, true),
  ('gq_patente_annuelle', 'Patente (Guinea Ecuatorial)',
   'Impuesto de patente anual.',
   'annual', 'GQ', (SELECT id FROM auth WHERE code = 'gq_dgip'),
   'Ley Tributaria 1/2024',
   'https://www.mhep.gq', NULL, true),
  ('gq_retencion_salario_mensuelle', 'Retención sobre salarios (Guinea Ecuatorial)',
   'Retención mensual del impuesto sobre sueldos y salarios (tipo máximo 25 % desde 2025).',
   'monthly', 'GQ', (SELECT id FROM auth WHERE code = 'gq_dgip'),
   'Ley Tributaria 1/2024',
   'https://www.mhep.gq', NULL, true),
  ('gq_seguridad_social_mensuelle', 'Cotizaciones seguridad social (Guinea Ecuatorial)',
   'Cotizaciones a la seguridad social (patronal y laboral).',
   'monthly', 'GQ', (SELECT id FROM auth WHERE code = 'gq_dgip'),
   'Ley Tributaria 1/2024 ; normativa de seguridad social',
   'https://www.mhep.gq', NULL, true)
ON CONFLICT (code) DO UPDATE
SET logo_url = COALESCE(tax_obligation_types.logo_url, EXCLUDED.logo_url)
WHERE tax_obligation_types.logo_url IS NULL
  AND EXCLUDED.logo_url IS NOT NULL;

-- ════════════════════════════════════════════════════════════════════════════
-- 4. JEUX DE RÈGLES FISCALES (tax_rule_sets) — INSERT en DRAFT
-- ════════════════════════════════════════════════════════════════════════════
WITH creator AS (
  SELECT '5b2c651f-58ab-4083-9286-0d50a5323f01'::uuid AS id
)
INSERT INTO public.tax_rule_sets (
  code, version, name, status, is_demonstration,
  source_reference, source_url, published_on, valid_during,
  created_by, validated_by, validated_at,
  country_code, authority_id
)
SELECT
  v.code, v.version, v.name,
  'draft',
  false,
  v.source_reference, v.source_url, v.published_on::date,
  daterange(v.published_on::date, 'infinity', '[)'),
  (SELECT id FROM creator),
  NULL,
  NULL,
  v.country_code,
  (SELECT id FROM public.tax_authorities WHERE code = v.auth_code)
FROM (VALUES
  ('tva_cm_2025', 1, 'TVA Cameroun 2025 — taux et territorialité', 'CM',
   'cm_dgi', 'CGI Cameroun, Livre I, Titre III ; Loi de finances 2025',
   'https://www.impots.cm', '2025-01-01'),
  ('tva_cg_2025', 1, 'TVA Congo 2025 — taux et surtaxe', 'CG',
   'cg_dgid', 'CGI Congo, Livre I ; Loi de finances 2025',
   'https://www.impots.gouv.cg', '2025-01-01'),
  ('tva_ga_2025', 1, 'TVA Gabon 2025 — taux normal et réduits', 'GA',
   'ga_dgi', 'CGI Gabon ; Loi de finances 2025',
   'https://www.dgi.ga', '2025-01-01'),
  ('tva_td_2025', 1, 'TVA Tchad 2025 — taux normal 18 %', 'TD',
   'td_dgi', 'CGI Tchad ; Loi de finances 2025',
   'https://dgi.td', '2025-01-01'),
  ('tva_cf_2025', 1, 'TVA RCA 2025 — taux normal 19 %', 'CF',
   'cf_dgid', 'CGI RCA ; Loi de finances 2025',
   'https://impots.gouv.cf', '2025-01-01'),
  ('tva_gq_2025', 1, 'IVA Guinea Ecuatorial 2025 — tipo general 15 %', 'GQ',
   'gq_dgip', 'Ley Tributaria 1/2024 (en vigor 2025)',
   'https://www.mhep.gq', '2025-01-01')
) AS v(code, version, name, country_code, auth_code, source_reference, source_url, published_on)
ON CONFLICT (country_code, code, version) DO NOTHING;

-- Les jeux restent en brouillon. Une migration ne peut pas représenter
-- l'approbation explicite requise par le workflow de validation.

-- ════════════════════════════════════════════════════════════════════════════
-- 5. RÈGLES FISCALES (tax_rules) — SCHÉMA RÉEL
-- ════════════════════════════════════════════════════════════════════════════
-- Colonnes : rule_set_id, obligation_type_id, applicability, formula,
--            due_date_rule

-- 5.1 TVA
INSERT INTO public.tax_rules (
  rule_set_id, obligation_type_id, applicability, formula, due_date_rule
)
SELECT
  trs.id,
  tot.id,
  jsonb_build_object(
    'country_code', v.country_code,
    'transaction_type', 'sale'
  ),
  jsonb_build_object(
    'type', 'percentage',
    'base', v.base,
    'total_rate', v.rate
  ),
  jsonb_build_object(
    'frequency', 'monthly',
    'day_of_month', 15
  )
FROM (VALUES
  ('tva_cm_2025', 'cm_tva_mensuelle', 'CM', 'amount_ht', 0.1925),
  ('tva_cg_2025', 'cg_tva_mensuelle', 'CG', 'amount_ht', 0.189),
  ('tva_ga_2025', 'ga_tva_mensuelle', 'GA', 'amount_ht', 0.18),
  ('tva_td_2025', 'td_tva_mensuelle', 'TD', 'amount_ht', 0.18),
  ('tva_cf_2025', 'cf_tva_mensuelle', 'CF', 'amount_ht', 0.19),
  ('tva_gq_2025', 'gq_iva_mensuelle', 'GQ', 'amount_ht', 0.15)
) AS v(set_code, obligation_code, country_code, base, rate)
JOIN public.tax_rule_sets trs ON trs.code = v.set_code AND trs.version = 1
JOIN public.tax_obligation_types tot ON tot.code = v.obligation_code
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 5.2 IS acompte
INSERT INTO public.tax_rules (
  rule_set_id, obligation_type_id, applicability, formula, due_date_rule
)
SELECT
  trs.id,
  tot.id,
  jsonb_build_object(
    'country_code', v.country_code,
    'transaction_type', 'income'
  ),
  jsonb_build_object(
    'type', 'percentage',
    'base', v.base,
    'total_rate', v.rate
  ),
  jsonb_build_object(
    'frequency', 'monthly',
    'day_of_month', 15
  )
FROM (VALUES
  ('tva_cm_2025', 'cm_acompte_is_mensuel', 'CM', 'monthly_turnover', 0.02),
  ('tva_cg_2025', 'cg_acompte_is_mensuel', 'CG', 'monthly_turnover', 0.30),
  ('tva_ga_2025', 'ga_acompte_is_mensuel', 'GA', 'monthly_turnover', 0.30),
  ('tva_td_2025', 'td_acompte_is_mensuel', 'TD', 'monthly_turnover', 0.35),
  ('tva_cf_2025', 'cf_acompte_is_mensuel', 'CF', 'monthly_turnover', 0.30),
  ('tva_gq_2025', 'gq_acompte_is_mensuel', 'GQ', 'monthly_turnover', 0.25)
) AS v(set_code, obligation_code, country_code, base, rate)
JOIN public.tax_rule_sets trs ON trs.code = v.set_code AND trs.version = 1
JOIN public.tax_obligation_types tot ON tot.code = v.obligation_code
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 5.3 IS solde annuel
INSERT INTO public.tax_rules (
  rule_set_id, obligation_type_id, applicability, formula, due_date_rule
)
SELECT
  trs.id,
  tot.id,
  jsonb_build_object(
    'country_code', v.country_code,
    'transaction_type', 'annual_result'
  ),
  jsonb_build_object(
    'type', 'percentage',
    'base', v.base,
    'total_rate', v.rate
  ),
  jsonb_build_object(
    'frequency', 'annual',
    'month', 3,
    'day_of_month', 15
  )
FROM (VALUES
  ('tva_cm_2025', 'cm_solde_is_annuel', 'CM', 'taxable_profit', 0.33),
  ('tva_cg_2025', 'cg_solde_is_annuel', 'CG', 'taxable_profit', 0.30),
  ('tva_ga_2025', 'ga_solde_is_annuel', 'GA', 'taxable_profit', 0.30),
  ('tva_td_2025', 'td_solde_is_annuel', 'TD', 'taxable_profit', 0.35),
  ('tva_cf_2025', 'cf_solde_is_annuel', 'CF', 'taxable_profit', 0.30),
  ('tva_gq_2025', 'gq_solde_is_annuel', 'GQ', 'taxable_profit', 0.25)
) AS v(set_code, obligation_code, country_code, base, rate)
JOIN public.tax_rule_sets trs ON trs.code = v.set_code AND trs.version = 1
JOIN public.tax_obligation_types tot ON tot.code = v.obligation_code
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 5.4 Patente (taux symbolique, barème réel progressif)
INSERT INTO public.tax_rules (
  rule_set_id, obligation_type_id, applicability, formula, due_date_rule
)
SELECT
  trs.id,
  tot.id,
  jsonb_build_object(
    'country_code', v.country_code,
    'tax_type', 'patente'
  ),
  jsonb_build_object(
    'rate', 0.001,
    'type', 'percentage',
    'note', 'Barème progressif — valeur symbolique'
  ),
  jsonb_build_object(
    'frequency', 'annual',
    'month', 2,
    'day_of_month', 28
  )
FROM (VALUES
  ('tva_cm_2025', 'cm_patente_annuelle', 'CM'),
  ('tva_cg_2025', 'cg_patente_annuelle', 'CG'),
  ('tva_ga_2025', 'ga_patente_annuelle', 'GA'),
  ('tva_td_2025', 'td_patente_annuelle', 'TD'),
  ('tva_cf_2025', 'cf_patente_annuelle', 'CF'),
  ('tva_gq_2025', 'gq_patente_annuelle', 'GQ')
) AS v(set_code, obligation_code, country_code)
JOIN public.tax_rule_sets trs ON trs.code = v.set_code AND trs.version = 1
JOIN public.tax_obligation_types tot ON tot.code = v.obligation_code
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════════
-- 6. CAS DE TEST (tax_rule_test_cases) — via jointure sur rule_set + obligation
-- ════════════════════════════════════════════════════════════════════════════

-- 6.1 TVA
INSERT INTO public.tax_rule_test_cases (rule_id, name, inputs, expected)
SELECT
  tr.id,
  v.case_name,
  v.inputs::jsonb,
  v.expected::jsonb
FROM (VALUES
  ('tva_cm_2025', 'cm_tva_mensuelle', 'TVA Cameroun — vente 100 000 FCFA',
   '{"country_code":"CM","amount_ht":100000}',
   '{"amount":"19250","tax_amount":19250,"total_ttc":119250,"rate":0.1925}'),
  ('tva_cg_2025', 'cg_tva_mensuelle', 'TVA Congo — vente 100 000 FCFA',
   '{"country_code":"CG","amount_ht":100000}',
   '{"amount":"18900","tax_amount":18900,"total_ttc":118900,"rate":0.189}'),
  ('tva_ga_2025', 'ga_tva_mensuelle', 'TVA Gabon — vente 100 000 FCFA',
   '{"country_code":"GA","amount_ht":100000}',
   '{"amount":"18000","tax_amount":18000,"total_ttc":118000,"rate":0.18}'),
  ('tva_td_2025', 'td_tva_mensuelle', 'TVA Tchad — vente 100 000 FCFA',
   '{"country_code":"TD","amount_ht":100000}',
   '{"amount":"18000","tax_amount":18000,"total_ttc":118000,"rate":0.18}'),
  ('tva_cf_2025', 'cf_tva_mensuelle', 'TVA RCA — vente 100 000 FCFA',
   '{"country_code":"CF","amount_ht":100000}',
   '{"amount":"19000","tax_amount":19000,"total_ttc":119000,"rate":0.19}'),
  ('tva_gq_2025', 'gq_iva_mensuelle', 'IVA Guinea Ecuatorial — venta 100 000 FCFA',
   '{"country_code":"GQ","amount_ht":100000}',
   '{"amount":"15000","tax_amount":15000,"total_ttc":115000,"rate":0.15}')
) AS v(set_code, obligation_code, case_name, inputs, expected)
JOIN public.tax_rule_sets trs ON trs.code = v.set_code AND trs.version = 1
JOIN public.tax_obligation_types tot ON tot.code = v.obligation_code
JOIN public.tax_rules tr ON tr.rule_set_id = trs.id AND tr.obligation_type_id = tot.id
WHERE NOT EXISTS (
  SELECT 1 FROM public.tax_rule_test_cases
  WHERE rule_id = tr.id AND name = v.case_name
);

-- 6.2 IS acompte
INSERT INTO public.tax_rule_test_cases (rule_id, name, inputs, expected)
SELECT
  tr.id,
  v.case_name,
  v.inputs::jsonb,
  v.expected::jsonb
FROM (VALUES
  ('tva_cm_2025', 'cm_acompte_is_mensuel', 'Acompte IS Cameroun — CA mensuel 10 000 000 FCFA',
   '{"country_code":"CM","monthly_turnover":10000000}',
   '{"amount":"200000","acompte":200000,"rate":0.02}'),
  ('tva_cg_2025', 'cg_acompte_is_mensuel', 'Acompte IS Congo — base 10 000 000 FCFA',
   '{"country_code":"CG","monthly_turnover":10000000}',
   '{"amount":"3000000","acompte":3000000,"rate":0.30}'),
  ('tva_ga_2025', 'ga_acompte_is_mensuel', 'Acompte IS Gabon — base 10 000 000 FCFA',
   '{"country_code":"GA","monthly_turnover":10000000}',
   '{"amount":"3000000","acompte":3000000,"rate":0.30}'),
  ('tva_td_2025', 'td_acompte_is_mensuel', 'Acompte IS Tchad — base 10 000 000 FCFA',
   '{"country_code":"TD","monthly_turnover":10000000}',
   '{"amount":"3500000","acompte":3500000,"rate":0.35}'),
  ('tva_cf_2025', 'cf_acompte_is_mensuel', 'Acompte IS RCA — base 10 000 000 FCFA',
   '{"country_code":"CF","monthly_turnover":10000000}',
   '{"amount":"3000000","acompte":3000000,"rate":0.30}'),
  ('tva_gq_2025', 'gq_acompte_is_mensuel', 'Acompte IS Guinea Ecuatorial — base 10 000 000 FCFA',
   '{"country_code":"GQ","monthly_turnover":10000000}',
   '{"amount":"2500000","acompte":2500000,"rate":0.25}')
) AS v(set_code, obligation_code, case_name, inputs, expected)
JOIN public.tax_rule_sets trs ON trs.code = v.set_code AND trs.version = 1
JOIN public.tax_obligation_types tot ON tot.code = v.obligation_code
JOIN public.tax_rules tr ON tr.rule_set_id = trs.id AND tr.obligation_type_id = tot.id
WHERE NOT EXISTS (
  SELECT 1 FROM public.tax_rule_test_cases
  WHERE rule_id = tr.id AND name = v.case_name
);

-- 6.3 IS solde annuel
INSERT INTO public.tax_rule_test_cases (rule_id, name, inputs, expected)
SELECT
  tr.id,
  v.case_name,
  v.inputs::jsonb,
  v.expected::jsonb
FROM (VALUES
  ('tva_cm_2025', 'cm_solde_is_annuel', 'IS Cameroun — bénéfice 10 000 000 FCFA',
   '{"country_code":"CM","taxable_profit":10000000}',
   '{"amount":"3300000","tax_amount":3300000,"rate":0.33}'),
  ('tva_cg_2025', 'cg_solde_is_annuel', 'IS Congo — bénéfice 10 000 000 FCFA',
   '{"country_code":"CG","taxable_profit":10000000}',
   '{"amount":"3000000","tax_amount":3000000,"rate":0.30}'),
  ('tva_ga_2025', 'ga_solde_is_annuel', 'IS Gabon — bénéfice 10 000 000 FCFA',
   '{"country_code":"GA","taxable_profit":10000000}',
   '{"amount":"3000000","tax_amount":3000000,"rate":0.30}'),
  ('tva_td_2025', 'td_solde_is_annuel', 'IS Tchad — bénéfice 10 000 000 FCFA',
   '{"country_code":"TD","taxable_profit":10000000}',
   '{"amount":"3500000","tax_amount":3500000,"rate":0.35}'),
  ('tva_cf_2025', 'cf_solde_is_annuel', 'IS RCA — bénéfice 10 000 000 FCFA',
   '{"country_code":"CF","taxable_profit":10000000}',
   '{"amount":"3000000","tax_amount":3000000,"rate":0.30}'),
  ('tva_gq_2025', 'gq_solde_is_annuel', 'IS Guinea Ecuatorial — bénéfice 10 000 000 FCFA',
   '{"country_code":"GQ","taxable_profit":10000000}',
   '{"amount":"2500000","tax_amount":2500000,"rate":0.25}')
) AS v(set_code, obligation_code, case_name, inputs, expected)
JOIN public.tax_rule_sets trs ON trs.code = v.set_code AND trs.version = 1
JOIN public.tax_obligation_types tot ON tot.code = v.obligation_code
JOIN public.tax_rules tr ON tr.rule_set_id = trs.id AND tr.obligation_type_id = tot.id
WHERE NOT EXISTS (
  SELECT 1 FROM public.tax_rule_test_cases
  WHERE rule_id = tr.id AND name = v.case_name
);

-- ============================================================================
-- COMPLÉMENT RÉFÉRENTIEL FISCAL CEMAC
-- Rule sets manquants : IRPP/ITS (6) + Cotisations sociales (6)
-- Admin créateur : 5b2c651f-58ab-4083-9286-0d50a5323f01
-- ============================================================================

SET LOCAL search_path = public, extensions;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. RULE SETS — RETENUES SALARIALES (IRPP / ITS)
-- ════════════════════════════════════════════════════════════════════════════
WITH creator AS (
  SELECT '5b2c651f-58ab-4083-9286-0d50a5323f01'::uuid AS id
)
INSERT INTO public.tax_rule_sets (
  code, version, name, status, is_demonstration,
  source_reference, source_url, published_on, valid_during,
  created_by, validated_by, validated_at,
  country_code, authority_id
)
SELECT
  v.code, v.version, v.name, 'draft', false,
  v.source_reference, v.source_url, v.published_on::date,
  daterange(v.published_on::date, 'infinity', '[)'),
  (SELECT id FROM creator), NULL, NULL,
  v.country_code,
  (SELECT id FROM public.tax_authorities WHERE code = v.auth_code)
FROM (VALUES
  ('irpp_cm_2025', 1, 'IRPP Cameroun 2025 — barème progressif salaires', 'CM',
   'cm_dgi', 'CGI Cameroun, art. 32 et suivants ; Loi de finances 2025',
   'https://www.impots.cm', '2025-01-01'),
  ('its_cg_2025', 1, 'ITS Congo 2025 — barème progressif salaires', 'CG',
   'cg_dgid', 'CGI Congo, art. 116 ; Loi de finances 2025',
   'https://www.impots.gouv.cg', '2025-01-01'),
  ('irpp_ga_2025', 1, 'IRPP Gabon 2025 — barème progressif salaires', 'GA',
   'ga_dgi', 'CGI Gabon, art. 52 et suivants ; Loi de finances 2025',
   'https://www.dgi.ga', '2025-01-01'),
  ('irpp_td_2025', 1, 'IRPP Tchad 2025 — barème progressif salaires', 'TD',
   'td_dgi', 'CGI Tchad, art. 52 et suivants ; Loi de finances 2025',
   'https://dgi.td', '2025-01-01'),
  ('irpp_cf_2025', 1, 'IRPP RCA 2025 — barème progressif salaires', 'CF',
   'cf_dgid', 'CGI RCA, art. 52 et suivants ; Loi de finances 2025',
   'https://impots.gouv.cf', '2025-01-01'),
  ('retencion_gq_2025', 1, 'Retención salarios Guinea Ecuatorial 2025', 'GQ',
   'gq_dgip', 'Ley Tributaria 1/2024', 'https://www.mhep.gq', '2025-01-01')
) AS v(code, version, name, country_code, auth_code, source_reference, source_url, published_on)
ON CONFLICT (country_code, code, version) DO NOTHING;


-- ════════════════════════════════════════════════════════════════════════════
-- 2. TAX RULES — RETENUES SALARIALES (barèmes progressifs)
-- ════════════════════════════════════════════════════════════════════════════

-- 2.1 Cameroun IRPP (barème annuel net imposable, CAC inclus)
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT
  trs.id, tot.id,
  '{"country_code":"CM","transaction_type":"salary"}'::jsonb,
  '{"type":"progressive","base":"taxable_income","currency":"XAF","period":"annual","brackets":[
    {"from":0,"to":2000000,"rate":0.11},
    {"from":2000000,"to":3000000,"rate":0.165},
    {"from":3000000,"to":5000000,"rate":0.275},
    {"from":5000000,"to":null,"rate":0.385}
  ]}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'cm_retenue_salaire_mensuelle'
WHERE trs.code = 'irpp_cm_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 2.2 Congo ITS (barème annuel, 1re tranche forfaitaire 1 200 FCFA)
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT
  trs.id, tot.id,
  '{"country_code":"CG","transaction_type":"salary"}'::jsonb,
  '{"type":"progressive","base":"taxable_income","currency":"XAF","period":"annual","brackets":[
    {"from":0,"to":615000,"fixed":1200},
    {"from":615000,"to":1500000,"rate":0.10},
    {"from":1500000,"to":3500000,"rate":0.15},
    {"from":3500000,"to":5000000,"rate":0.20},
    {"from":5000000,"to":null,"rate":0.30}
  ]}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'cg_its_mensuel'
WHERE trs.code = 'its_cg_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 2.3 Gabon IRPP (barème annuel)
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT
  trs.id, tot.id,
  '{"country_code":"GA","transaction_type":"salary"}'::jsonb,
  '{"type":"progressive","base":"taxable_income","currency":"XAF","period":"annual","brackets":[
    {"from":0,"to":1500000,"rate":0},
    {"from":1500000,"to":3000000,"rate":0.10},
    {"from":3000000,"to":6000000,"rate":0.15},
    {"from":6000000,"to":12000000,"rate":0.20},
    {"from":12000000,"to":null,"rate":0.25}
  ]}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'ga_irpp_mensuel'
WHERE trs.code = 'irpp_ga_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 2.4 Tchad IRPP (barème annuel)
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT
  trs.id, tot.id,
  '{"country_code":"TD","transaction_type":"salary"}'::jsonb,
  '{"type":"progressive","base":"taxable_income","currency":"XAF","period":"annual","brackets":[
    {"from":0,"to":800000,"rate":0},
    {"from":800000,"to":2000000,"rate":0.10},
    {"from":2000000,"to":5000000,"rate":0.20},
    {"from":5000000,"to":11200000,"rate":0.25},
    {"from":11200000,"to":23200000,"rate":0.35},
    {"from":23200000,"to":null,"rate":0.40}
  ]}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'td_irpp_mensuel'
WHERE trs.code = 'irpp_td_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 2.5 RCA IRPP (barème annuel)
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT
  trs.id, tot.id,
  '{"country_code":"CF","transaction_type":"salary"}'::jsonb,
  '{"type":"progressive","base":"taxable_income","currency":"XAF","period":"annual","brackets":[
    {"from":0,"to":378000,"rate":0},
    {"from":378000,"to":1680000,"rate":0.08},
    {"from":1680000,"to":3360000,"rate":0.15},
    {"from":3360000,"to":5040000,"rate":0.28},
    {"from":5040000,"to":null,"rate":0.40}
  ]}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'cf_irpp_mensuel'
WHERE trs.code = 'irpp_cf_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 2.6 Guinée équatoriale retención salarios (barème annuel)
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT
  trs.id, tot.id,
  '{"country_code":"GQ","transaction_type":"salary"}'::jsonb,
  '{"type":"progressive","base":"taxable_income","currency":"XAF","period":"annual","brackets":[
    {"from":0,"to":1400000,"rate":0},
    {"from":1400000,"to":5000000,"rate":0.10},
    {"from":5000000,"to":10000000,"rate":0.15},
    {"from":10000000,"to":15000000,"rate":0.25},
    {"from":15000000,"to":20000000,"rate":0.30},
    {"from":20000000,"to":null,"rate":0.35}
  ]}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'gq_retencion_salario_mensuelle'
WHERE trs.code = 'retencion_gq_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. TEST CASES — RETENUES SALARIALES
-- ════════════════════════════════════════════════════════════════════════════

INSERT INTO public.tax_rule_test_cases (rule_id, name, inputs, expected)
SELECT tr.id, v.name, v.inputs::jsonb, v.expected::jsonb
FROM (VALUES
  ('irpp_cm_2025', 'cm_retenue_salaire_mensuelle',
   'IRPP Cameroun — revenu net imposable annuel 6 000 000 FCFA',
   '{"country_code":"CM","taxable_income":6000000}',
   '{"tax_amount":1320000,"effective_rate":0.22}'),
  ('its_cg_2025', 'cg_its_mensuel',
   'ITS Congo — revenu net imposable annuel 6 000 000 FCFA',
   '{"country_code":"CG","taxable_income":6000000}',
   '{"tax_amount":989700,"effective_rate":0.16495}'),
  ('irpp_ga_2025', 'ga_irpp_mensuel',
   'IRPP Gabon — revenu net imposable annuel 6 000 000 FCFA',
   '{"country_code":"GA","taxable_income":6000000}',
   '{"tax_amount":600000,"effective_rate":0.10}'),
  ('irpp_td_2025', 'td_irpp_mensuel',
   'IRPP Tchad — revenu net imposable annuel 6 000 000 FCFA',
   '{"country_code":"TD","taxable_income":6000000}',
   '{"tax_amount":970000,"effective_rate":0.161667}'),
  ('irpp_cf_2025', 'cf_irpp_mensuel',
   'IRPP RCA — revenu net imposable annuel 6 000 000 FCFA',
   '{"country_code":"CF","taxable_income":6000000}',
   '{"tax_amount":1210560,"effective_rate":0.20176}'),
  ('retencion_gq_2025', 'gq_retencion_salario_mensuelle',
   'Retención GQ — revenu net imposable annuel 6 000 000 FCFA',
   '{"country_code":"GQ","taxable_income":6000000}',
   '{"tax_amount":510000,"effective_rate":0.085}')
) AS v(set_code, obligation_code, name, inputs, expected)
JOIN public.tax_rule_sets trs ON trs.code = v.set_code AND trs.version = 1
JOIN public.tax_obligation_types tot ON tot.code = v.obligation_code
JOIN public.tax_rules tr ON tr.rule_set_id = trs.id AND tr.obligation_type_id = tot.id
WHERE NOT EXISTS (
  SELECT 1 FROM public.tax_rule_test_cases
  WHERE rule_id = tr.id AND name = v.name
);

-- ════════════════════════════════════════════════════════════════════════════
-- 4. RULE SETS — COTISATIONS SOCIALES
-- ════════════════════════════════════════════════════════════════════════════
WITH creator AS (
  SELECT '5b2c651f-58ab-4083-9286-0d50a5323f01'::uuid AS id
)
INSERT INTO public.tax_rule_sets (
  code, version, name, status, is_demonstration,
  source_reference, source_url, published_on, valid_during,
  created_by, validated_by, validated_at,
  country_code, authority_id
)
SELECT
  v.code, v.version, v.name, 'draft', false,
  v.source_reference, v.source_url, v.published_on::date,
  daterange(v.published_on::date, 'infinity', '[)'),
  (SELECT id FROM creator), NULL, NULL,
  v.country_code,
  (SELECT id FROM public.tax_authorities WHERE code = v.auth_code)
FROM (VALUES
  ('cnps_cm_2025', 1, 'CNPS Cameroun 2025 — cotisations sociales', 'CM',
   'cm_cnps', 'CNPS Cameroun ; Décret n° 78/546 ; Loi de finances 2025',
   'https://www.cnps.cm', '2025-01-01'),
  ('cnss_cg_2025', 1, 'CNSS Congo 2025 — cotisations sociales', 'CG',
   'cg_cnss', 'CNSS Congo ; Code de sécurité sociale ; Loi de finances 2025',
   'https://www.cnss.cg', '2025-01-01'),
  ('cnss_ga_2025', 1, 'CNSS Gabon 2025 — cotisations sociales', 'GA',
   'ga_cnss', 'CNSS Gabon ; Code de sécurité sociale ; Loi de finances 2025',
   'https://www.cnss.ga', '2025-01-01'),
  ('cnps_td_2025', 1, 'CNPS Tchad 2025 — cotisations sociales', 'TD',
   'td_cnps', 'CNPS Tchad ; Code de sécurité sociale ; Loi de finances 2025',
   'https://cnps-tchad.com', '2025-01-01'),
  ('cnss_cf_2025', 1, 'CNSS RCA 2025 — cotisations sociales', 'CF',
   'cf_cnss', 'CNSS RCA ; Code de sécurité sociale ; Loi de finances 2025',
   'https://cnssrca.org', '2025-01-01'),
  ('inseso_gq_2025', 1, 'INSESO Guinea Ecuatorial 2025 — cotizaciones', 'GQ',
   'gq_inseso', 'INSESO ; Ley Tributaria 1/2024 ; normativa de seguridad social',
   'https://www.inseso.org', '2025-01-01')
) AS v(code, version, name, country_code, auth_code, source_reference, source_url, published_on)
ON CONFLICT (country_code, code, version) DO NOTHING;



-- ════════════════════════════════════════════════════════════════════════════
-- 5. TAX RULES — COTISATIONS SOCIALES
-- ════════════════════════════════════════════════════════════════════════════

-- 5.1 CNPS Cameroun : 4,2 % salarial + 12 % patronal = 16,2 %, plafond 750 000
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT trs.id, tot.id,
  '{"country_code":"CM","transaction_type":"salary"}'::jsonb,
  '{"type":"percentage","total_rate":0.162,"employee_rate":0.042,"employer_rate":0.12,"ceiling_monthly":750000,"currency":"XAF"}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'cm_cnps_mensuelle'
WHERE trs.code = 'cnps_cm_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 5.2 CNSS Congo : 4 % salarial + 8 % patronal (pensions) + 6,5 % (famille) + 2,25 % (AT) = 20,75 %
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT trs.id, tot.id,
  '{"country_code":"CG","transaction_type":"salary"}'::jsonb,
  '{"type":"percentage","total_rate":0.2075,"employee_rate":0.04,"employer_rate":0.1675,"ceiling_monthly":1200000,"currency":"XAF","note":"Pensions plafonnées à 1 200 000 ; famille et AT non plafonnées"}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'cg_cnss_mensuelle'
WHERE trs.code = 'cnss_cg_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 5.3 CNSS Gabon : 2,5 % salarial + 20,1 % patronal = 22,6 %, plafond 1 500 000
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT trs.id, tot.id,
  '{"country_code":"GA","transaction_type":"salary"}'::jsonb,
  '{"type":"percentage","total_rate":0.226,"employee_rate":0.025,"employer_rate":0.201,"ceiling_monthly":1500000,"currency":"XAF"}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'ga_cnss_mensuelle'
WHERE trs.code = 'cnss_ga_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 5.4 CNPS Tchad : 3,5 % salarial + 16,5 % patronal = 20 %, plafond 500 000
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT trs.id, tot.id,
  '{"country_code":"TD","transaction_type":"salary"}'::jsonb,
  '{"type":"percentage","total_rate":0.20,"employee_rate":0.035,"employer_rate":0.165,"ceiling_monthly":500000,"currency":"XAF"}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'td_cnps_mensuelle'
WHERE trs.code = 'cnps_td_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 5.5 CNSS RCA : 3 % salarial + 19 % patronal = 22 %, plafond 600 000/mois (7,2M/an)
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT trs.id, tot.id,
  '{"country_code":"CF","transaction_type":"salary"}'::jsonb,
  '{"type":"percentage","total_rate":0.22,"employee_rate":0.03,"employer_rate":0.19,"ceiling_monthly":600000,"ceiling_annual":7200000,"currency":"XAF"}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'cf_cnss_mensuelle'
WHERE trs.code = 'cnss_cf_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- 5.6 INSESO GQ : 4,5 % salarial + 21,5 % patronal (INSESO) + 0,5 % salarial + 1 % patronal (WPF) = 27,5 %, pas de plafond
INSERT INTO public.tax_rules (rule_set_id, obligation_type_id, applicability, formula, due_date_rule)
SELECT trs.id, tot.id,
  '{"country_code":"GQ","transaction_type":"salary"}'::jsonb,
  '{"type":"percentage","total_rate":0.275,"employee_rate":0.05,"employer_rate":0.225,"ceiling_monthly":null,"currency":"XAF","note":"INSESO 21,5 % + WPF 1 % patronal ; INSESO 4,5 % + WPF 0,5 % salarial ; pas de plafond"}'::jsonb,
  '{"frequency":"monthly","day_of_month":15}'::jsonb
FROM public.tax_rule_sets trs
JOIN public.tax_obligation_types tot ON tot.code = 'gq_seguridad_social_mensuelle'
WHERE trs.code = 'inseso_gq_2025' AND trs.version = 1
ON CONFLICT (rule_set_id, obligation_type_id) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════════
-- 6. TEST CASES — COTISATIONS SOCIALES (salaire brut 500 000 FCFA)
-- ════════════════════════════════════════════════════════════════════════════

INSERT INTO public.tax_rule_test_cases (rule_id, name, inputs, expected)
SELECT tr.id, v.name, v.inputs::jsonb, v.expected::jsonb
FROM (VALUES
  ('cnps_cm_2025', 'cm_cnps_mensuelle',
   'CNPS Cameroun — salaire brut 500 000 FCFA',
   '{"country_code":"CM","gross_salary":500000}',
   '{"total_amount":81000,"employee_amount":21000,"employer_amount":60000}'),
  ('cnss_cg_2025', 'cg_cnss_mensuelle',
   'CNSS Congo — salaire brut 500 000 FCFA',
   '{"country_code":"CG","gross_salary":500000}',
   '{"total_amount":103750,"employee_amount":20000,"employer_amount":83750}'),
  ('cnss_ga_2025', 'ga_cnss_mensuelle',
   'CNSS Gabon — salaire brut 500 000 FCFA',
   '{"country_code":"GA","gross_salary":500000}',
   '{"total_amount":113000,"employee_amount":12500,"employer_amount":100500}'),
  ('cnps_td_2025', 'td_cnps_mensuelle',
   'CNPS Tchad — salaire brut 500 000 FCFA',
   '{"country_code":"TD","gross_salary":500000}',
   '{"total_amount":100000,"employee_amount":17500,"employer_amount":82500}'),
  ('cnss_cf_2025', 'cf_cnss_mensuelle',
   'CNSS RCA — salaire brut 500 000 FCFA',
   '{"country_code":"CF","gross_salary":500000}',
   '{"total_amount":110000,"employee_amount":15000,"employer_amount":95000}'),
  ('inseso_gq_2025', 'gq_seguridad_social_mensuelle',
   'INSESO GQ — salario bruto 500 000 FCFA',
   '{"country_code":"GQ","gross_salary":500000}',
   '{"total_amount":137500,"employee_amount":25000,"employer_amount":112500}')
) AS v(set_code, obligation_code, name, inputs, expected)
JOIN public.tax_rule_sets trs ON trs.code = v.set_code AND trs.version = 1
JOIN public.tax_obligation_types tot ON tot.code = v.obligation_code
JOIN public.tax_rules tr ON tr.rule_set_id = trs.id AND tr.obligation_type_id = tot.id
WHERE NOT EXISTS (
  SELECT 1 FROM public.tax_rule_test_cases
  WHERE rule_id = tr.id AND name = v.name
);