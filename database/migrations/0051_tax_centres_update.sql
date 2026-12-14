

SET LOCAL search_path = public, extensions;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. COLONNES authority_id + logo_url SUR identifier_schemes
-- ════════════════════════════════════════════════════════════════════════════
ALTER TABLE public.identifier_schemes
  ADD COLUMN IF NOT EXISTS authority_id uuid NULL,
  ADD COLUMN IF NOT EXISTS logo_url text NULL;

COMMENT ON COLUMN public.identifier_schemes.authority_id IS
  'Autorité émettrice / gestionnaire de l''identifiant (DGI pour NIU/NIF, greffe pour RCCM).';
COMMENT ON COLUMN public.identifier_schemes.logo_url IS
  'URL HTTPS du logo de l''autorité émettrice.';

ALTER TABLE public.identifier_schemes
  DROP CONSTRAINT IF EXISTS identifier_schemes_authority_id_fkey,
  ADD CONSTRAINT identifier_schemes_authority_id_fkey
    FOREIGN KEY (authority_id) REFERENCES public.tax_authorities(id) ON DELETE SET NULL;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. SCHÉMAS D'IDENTIFIANTS (6 pays CEMAC)
--    ⚠️ Contrainte : format_regex NON NULL ⟹ format_confirmed = TRUE
-- ════════════════════════════════════════════════════════════════════════════
INSERT INTO public.identifier_schemes (
  code, country_code, kind, label, format_regex, format_confirmed, is_enabled, example_value
)
VALUES
  -- CAMEROUN
  ('cm_niu', 'CM', 'tax_id',
   'Numéro d''Identifiant Unique (NIU) — Cameroun',
   '^[A-Z0-9]{13,14}$', true, true, 'P019818394593P'),
  ('cm_rccm', 'CM', 'company_registry',
   'Registre du Commerce et du Crédit Mobilier (RCCM) — Cameroun',
   '^RC/[A-Z0-9/]+/[0-9]{4}/[A-Z]/[0-9]+$', true, true, 'RC/DLA/2026/B/12345'),

  -- CONGO
  ('cg_niu', 'CG', 'tax_id',
   'Numéro d''Identification Unique (NIU) — Congo',
   '^[A-Z][0-9]{4}[A-Z0-9]{2,}[0-9]+$', true, true, 'M2024BZV0012345'),
  ('cg_rccm', 'CG', 'company_registry',
   'Registre du Commerce et du Crédit Mobilier (RCCM) — Congo',
   '^CG[-/][A-Z]{3}[-/][0-9]{2}[-/][0-9]{4}[-/][A-Z0-9]+$', true, true, 'CG/BZV/12B3837'),

  -- GABON
  ('ga_nif', 'GA', 'tax_id',
   'Numéro d''Identification Fiscale (NIF) — Gabon',
   '^[0-9]{13}$', true, true, '0000000000000'),
  ('ga_rccm', 'GA', 'company_registry',
   'Registre du Commerce et du Crédit Mobilier (RCCM) — Gabon',
   '^GA-[A-Z]{3}-[0-9]{2}-[0-9]{4}-[A-Z0-9]{3}-[0-9]{5}$', true, true, 'GA-LBV-01-2020-A10-00001'),

  -- TCHAD
  ('td_nif', 'TD', 'tax_id',
   'Numéro d''Identification Fiscale (NIF) — Tchad',
   '^[0-9]{9}$', true, true, '600010602'),
  ('td_rccm', 'TD', 'company_registry',
   'Registre du Commerce et du Crédit Mobilier (RCCM) — Tchad',
   NULL, false, true, 'TD/NDJ/2026/B/00001'),

  -- RCA
  ('cf_nif', 'CF', 'tax_id',
   'Numéro d''Identification Fiscale (NIF) — République Centrafricaine',
   NULL, false, true, 'A0704687D'),
  ('cf_rccm', 'CF', 'company_registry',
   'Registre du Commerce et du Crédit Mobilier (RCCM) — RCA',
   NULL, false, true, 'CF/BGF/2026/B/00001'),

  -- GUINÉE ÉQUATORIALE
  ('gq_nif', 'GQ', 'tax_id',
   'Número de Identificación Fiscal (NIF) — Guinea Ecuatorial',
   NULL, false, true, '004761C19'),
  ('gq_rccm', 'GQ', 'company_registry',
   'Registro de Comercio y Crédito Mobiliario (RCCM) — Guinea Ecuatorial',
   NULL, false, true, 'GQ/MLB/2026/B/00001')
ON CONFLICT (code) DO UPDATE SET
  label = EXCLUDED.label,
  format_regex = EXCLUDED.format_regex,
  format_confirmed = EXCLUDED.format_confirmed,
  example_value = EXCLUDED.example_value,
  is_enabled = EXCLUDED.is_enabled;

-- ════════════════════════════════════════════════════════════════════════════
-- 3. RATTACHEMENT DES IDENTIFIANTS AUX AUTORITÉS
--    NIU/NIF → DGI du pays ; RCCM → NULL (greffe non modélisé)
-- ════════════════════════════════════════════════════════════════════════════
UPDATE public.identifier_schemes SET authority_id = (SELECT id FROM public.tax_authorities WHERE code = 'cm_dgi')  WHERE code = 'cm_niu';
UPDATE public.identifier_schemes SET authority_id = NULL                                                             WHERE code = 'cm_rccm';

UPDATE public.identifier_schemes SET authority_id = (SELECT id FROM public.tax_authorities WHERE code = 'cg_dgid') WHERE code = 'cg_niu';
UPDATE public.identifier_schemes SET authority_id = NULL                                                             WHERE code = 'cg_rccm';

UPDATE public.identifier_schemes SET authority_id = (SELECT id FROM public.tax_authorities WHERE code = 'ga_dgi')  WHERE code = 'ga_nif';
UPDATE public.identifier_schemes SET authority_id = NULL                                                             WHERE code = 'ga_rccm';

UPDATE public.identifier_schemes SET authority_id = (SELECT id FROM public.tax_authorities WHERE code = 'td_dgi')  WHERE code = 'td_nif';
UPDATE public.identifier_schemes SET authority_id = NULL                                                             WHERE code = 'td_rccm';

UPDATE public.identifier_schemes SET authority_id = (SELECT id FROM public.tax_authorities WHERE code = 'cf_dgid') WHERE code = 'cf_nif';
UPDATE public.identifier_schemes SET authority_id = NULL                                                             WHERE code = 'cf_rccm';

UPDATE public.identifier_schemes SET authority_id = (SELECT id FROM public.tax_authorities WHERE code = 'gq_dgip') WHERE code = 'gq_nif';
UPDATE public.identifier_schemes SET authority_id = NULL                                                             WHERE code = 'gq_rccm';

-- ════════════════════════════════════════════════════════════════════════════
-- 4. CENTRES FISCAUX — TCHAD, RCA, GQ (DGI)
-- ════════════════════════════════════════════════════════════════════════════

-- TCHAD — Centres Régionaux des Impôts (CRI) et Centres d'Assiette (CAI)
INSERT INTO public.tax_centres (authority_id, code, name, category, city, is_active)
SELECT
  (SELECT id FROM public.tax_authorities WHERE code = 'td_dgi'),
  v.code, v.name, v.category, v.city, true
FROM (VALUES
  ('td_cri_ndjamena',  'CRI N''Djamena',            'cri', 'N''Djamena'),
  ('td_cri_moundou',   'CRI Moundou',               'cri', 'Moundou'),
  ('td_cri_sarh',      'CRI Sarh',                  'cri', 'Sarh'),
  ('td_cri_abeche',    'CRI Abéché',                'cri', 'Abéché'),
  ('td_cri_doba',      'CRI Doba',                  'cri', 'Doba'),
  ('td_cri_bongor',    'CRI Bongor',                'cri', 'Bongor'),
  ('td_cri_koumra',    'CRI Koumra',                'cri', 'Koumra'),
  ('td_cai_mongo',     'CAI Mongo',                 'cai', 'Mongo'),
  ('td_cai_pala',      'CAI Pala',                  'cai', 'Pala'),
  ('td_cai_massakory', 'CAI Massakory',             'cai', 'Massakory')
) AS v(code, name, category, city)
ON CONFLICT (authority_id, code) DO NOTHING;

-- RCA — Centres Régionaux des Impôts (CRI)
INSERT INTO public.tax_centres (authority_id, code, name, category, city, is_active)
SELECT
  (SELECT id FROM public.tax_authorities WHERE code = 'cf_dgid'),
  v.code, v.name, v.category, v.city, true
FROM (VALUES
  ('cf_cri_bangui_1',  'CRI Bangui I',              'cri', 'Bangui'),
  ('cf_cri_bangui_2',  'CRI Bangui II',             'cri', 'Bangui'),
  ('cf_cri_bangui_3',  'CRI Bangui III',            'cri', 'Bangui'),
  ('cf_cri_berberati', 'CRI Berbérati',             'cri', 'Berbérati'),
  ('cf_cri_bossangoa', 'CRI Bossangoa',             'cri', 'Bossangoa'),
  ('cf_cri_bambari',   'CRI Bambari',               'cri', 'Bambari'),
  ('cf_cri_bria',      'CRI Bria',                  'cri', 'Bria'),
  ('cf_cri_bouar',     'CRI Bouar',                 'cri', 'Bouar')
) AS v(code, name, category, city)
ON CONFLICT (authority_id, code) DO NOTHING;

-- GUINÉE ÉQUATORIALE — Délégations régionales (DGIP)
INSERT INTO public.tax_centres (authority_id, code, name, category, city, is_active)
SELECT
  (SELECT id FROM public.tax_authorities WHERE code = 'gq_dgip'),
  v.code, v.name, v.category, v.city, true
FROM (VALUES
  ('gq_del_malabo',   'Delegación Regional de Malabo',    'regional', 'Malabo'),
  ('gq_del_bata',     'Delegación Regional de Bata',      'regional', 'Bata'),
  ('gq_del_ebebiyin', 'Delegación Regional de Ebebiyín',  'regional', 'Ebebiyín'),
  ('gq_del_mongomo',  'Delegación Regional de Mongomo',   'regional', 'Mongomo'),
  ('gq_del_evineyong','Delegación Regional de Evinayong', 'regional', 'Evinayong')
) AS v(code, name, category, city)
ON CONFLICT (authority_id, code) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════════
-- 5. CENTRES DES CAISSES SOCIALES
-- ════════════════════════════════════════════════════════════════════════════

-- ─── CNPS CAMEROUN ─────────────────────────────────────────────────────────
INSERT INTO public.tax_centres (authority_id, code, name, category, city, is_active)
SELECT (SELECT id FROM public.tax_authorities WHERE code = 'cm_cnps'),
       v.code, v.name, v.category, v.city, true
FROM (VALUES
  ('cm_cnps_yaounde_indep',   'CPS Yaoundé Indépendance',   'cps', 'Yaoundé'),
  ('cm_cnps_yaounde_siy',     'CPS Yaoundé SIY',            'cps', 'Yaoundé'),
  ('cm_cnps_yaounde_mvogmbi', 'CPS Yaoundé Mvog-Mbi',       'cps', 'Yaoundé'),
  ('cm_cnps_yaounde_melen',   'CPS Yaoundé Melen',          'cps', 'Yaoundé'),
  ('cm_cnps_yaounde_messassi','CPS Yaoundé Messassi',       'cps', 'Yaoundé'),
  ('cm_cnps_yaounde_messamendongo','CPS Yaoundé Messamendongo','cps','Yaoundé'),
  ('cm_cnps_yaounde_sect_informel','CPS Yaoundé Secteur Informel','cps','Yaoundé'),
  ('cm_cnps_douala_bonanjo',  'CPS Douala Bonanjo',         'cps', 'Douala'),
  ('cm_cnps_douala_bonaberi', 'CPS Douala Bonabéri',        'cps', 'Douala'),
  ('cm_cnps_douala_bassa',    'CPS Douala Bassa',           'cps', 'Douala'),
  ('cm_cnps_douala_sect_informel','CPS Douala Secteur Informel','cps','Douala'),
  ('cm_cnps_nkongsamba',      'CPS Nkongsamba',             'cps', 'Nkongsamba'),
  ('cm_cnps_ebolowa',         'CPS Ebolowa',                'cps', 'Ebolowa'),
  ('cm_cnps_bertoua',         'CPS Bertoua',                'cps', 'Bertoua'),
  ('cm_cnps_mbalmayo',        'CPS Mbalmayo',               'cps', 'Mbalmayo'),
  ('cm_cnps_ngaoundere',      'CPS Ngaoundéré',             'cps', 'Ngaoundéré'),
  ('cm_cnps_garoua',          'CPS Garoua',                 'cps', 'Garoua'),
  ('cm_cnps_maroua',          'CPS Maroua',                 'cps', 'Maroua'),
  ('cm_cnps_bafoussam',       'CPS Bafoussam',              'cps', 'Bafoussam'),
  ('cm_cnps_limbe',           'CPS Limbe',                  'cps', 'Limbe'),
  ('cm_cnps_kumba',           'CPS Kumba',                  'cps', 'Kumba')
) AS v(code, name, category, city)
ON CONFLICT (authority_id, code) DO NOTHING;

-- ─── CNSS CONGO ────────────────────────────────────────────────────────────
INSERT INTO public.tax_centres (authority_id, code, name, category, city, is_active)
SELECT (SELECT id FROM public.tax_authorities WHERE code = 'cg_cnss'),
       v.code, v.name, v.category, v.city, true
FROM (VALUES
  ('cg_cnss_dd_brazzaville',   'Direction Départementale de Brazzaville', 'direction_regionale', 'Brazzaville'),
  ('cg_cnss_dd_kouilou',       'Direction Départementale du Kouilou',     'direction_regionale', 'Pointe-Noire'),
  ('cg_cnss_dd_niari',         'Direction Départementale du Niari',       'direction_regionale', 'Dolisie'),
  ('cg_cnss_dd_boenza',        'Direction Départementale Bouenza-Lekoumou','direction_regionale','Nkayi'),
  ('cg_cnss_dd_cuvette',       'Direction Départementale de la Cuvette',  'direction_regionale', 'Owando'),
  ('cg_cnss_dd_sangha',        'Direction Départementale de la Sangha',   'direction_regionale', 'Ouesso'),
  ('cg_cnss_dd_likouala',      'Direction Départementale de la Likouala', 'direction_regionale', 'Impfondo'),
  ('cg_cnss_agence_bacongo',   'Agence de Bacongo',                       'agence', 'Brazzaville'),
  ('cg_cnss_agence_moungali',  'Agence de Moungali',                      'agence', 'Brazzaville'),
  ('cg_cnss_agence_talangai',  'Agence de Talangaï',                      'agence', 'Brazzaville'),
  ('cg_cnss_agence_tietie',    'Agence de Tiétié',                        'agence', 'Pointe-Noire'),
  ('cg_cnss_agence_lumumba',   'Agence de Lumumba',                       'agence', 'Pointe-Noire')
) AS v(code, name, category, city)
ON CONFLICT (authority_id, code) DO NOTHING;

-- ─── CNSS GABON ────────────────────────────────────────────────────────────
INSERT INTO public.tax_centres (authority_id, code, name, category, city, is_active)
SELECT (SELECT id FROM public.tax_authorities WHERE code = 'ga_cnss'),
       v.code, v.name, v.category, v.city, true
FROM (VALUES
  ('ga_cnss_dr_estuaire',      'Direction Régionale Estuaire & Moyen-Ogooué', 'direction_regionale', 'Libreville'),
  ('ga_cnss_dr_ogooue_maritime','Direction Régionale Ogooué-Maritime',        'direction_regionale', 'Port-Gentil'),
  ('ga_cnss_dr_ngounie_nyanga','Direction Régionale Ngounié-Nyanga',          'direction_regionale', 'Mouila'),
  ('ga_cnss_dr_ogooue_lolo',   'Direction Régionale Ogooué-Lolo & Haut-Ogooué','direction_regionale', 'Franceville'),
  ('ga_cnss_dr_ogooue_ivindo', 'Direction Régionale Ogooué-Ivindo & Woleu-Ntem','direction_regionale', 'Oyem'),
  ('ga_cnss_agence_akanda',    'Agence CNSS Akanda',                          'agence', 'Akanda'),
  ('ga_cnss_agence_owendo',    'Agence CNSS Owendo',                          'agence', 'Owendo'),
  ('ga_cnss_agence_port_gentil','Agence CNSS Port-Gentil',                    'agence', 'Port-Gentil'),
  ('ga_cnss_agence_franceville','Agence CNSS Franceville',                    'agence', 'Franceville'),
  ('ga_cnss_agence_makokou',   'Antenne CNSS Makokou',                        'antenne', 'Makokou'),
  ('ga_cnss_agence_koulamoutou','Antenne CNSS Koulamoutou',                   'antenne', 'Koulamoutou')
) AS v(code, name, category, city)
ON CONFLICT (authority_id, code) DO NOTHING;

-- ─── CNPS TCHAD ────────────────────────────────────────────────────────────
INSERT INTO public.tax_centres (authority_id, code, name, category, city, is_active)
SELECT (SELECT id FROM public.tax_authorities WHERE code = 'td_cnps'),
       v.code, v.name, v.category, v.city, true
FROM (VALUES
  ('td_cnps_siege_ndjamena', 'Siège CNPS N''Djamena',  'siege', 'N''Djamena'),
  ('td_cnps_agence_chagoua', 'Agence CNPS Chagoua',    'agence', 'N''Djamena'),
  ('td_cnps_agence_farcha',  'Agence CNPS Farcha',     'agence', 'N''Djamena'),
  ('td_cnps_agence_moundou', 'Agence CNPS Moundou',    'agence', 'Moundou'),
  ('td_cnps_agence_sarh',    'Agence CNPS Sarh',       'agence', 'Sarh'),
  ('td_cnps_agence_bongor',  'Agence CNPS Bongor',     'agence', 'Bongor'),
  ('td_cnps_agence_pala',    'Agence CNPS Pala',       'agence', 'Pala'),
  ('td_cnps_agence_mongo',   'Agence CNPS Mongo',      'agence', 'Mongo'),
  ('td_cnps_agence_abeche',  'Agence CNPS Abéché',     'agence', 'Abéché')
) AS v(code, name, category, city)
ON CONFLICT (authority_id, code) DO NOTHING;

-- ─── CNSS RCA ──────────────────────────────────────────────────────────────
INSERT INTO public.tax_centres (authority_id, code, name, category, city, is_active)
SELECT (SELECT id FROM public.tax_authorities WHERE code = 'cf_cnss'),
       v.code, v.name, v.category, v.city, true
FROM (VALUES
  ('cf_cnss_siege_bangui',       'Siège CNSS Bangui',                  'siege', 'Bangui'),
  ('cf_cnss_agence_bambari_bria','Agence Régionale CNSS Bambari-Bria', 'agence', 'Bambari')
) AS v(code, name, category, city)
ON CONFLICT (authority_id, code) DO NOTHING;

-- ─── INSESO GUINÉE ÉQUATORIALE ─────────────────────────────────────────────
INSERT INTO public.tax_centres (authority_id, code, name, category, city, is_active)
SELECT (SELECT id FROM public.tax_authorities WHERE code = 'gq_inseso'),
       v.code, v.name, v.category, v.city, true
FROM (VALUES
  ('gq_inseso_malabo',   'Delegación INSESO Malabo',    'delegation', 'Malabo'),
  ('gq_inseso_bata',     'Delegación INSESO Bata',      'delegation', 'Bata'),
  ('gq_inseso_ebebiyin', 'Delegación INSESO Ebebiyín',  'delegation', 'Ebebiyín'),
  ('gq_inseso_mongomo',  'Delegación INSESO Mongomo',   'delegation', 'Mongomo'),
  ('gq_inseso_evenayong','Delegación INSESO Evinayong', 'delegation', 'Evinayong'),
  ('gq_inseso_luba',     'Delegación INSESO Luba',      'delegation', 'Luba'),
  ('gq_inseso_pale',     'Delegación INSESO Palé (Annobón)', 'delegation', 'Palé')
) AS v(code, name, category, city)
ON CONFLICT (authority_id, code) DO NOTHING;
