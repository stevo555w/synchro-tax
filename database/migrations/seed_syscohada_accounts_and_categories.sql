SET LOCAL search_path = public, extensions;

-- ============================================================================
-- 1. ÉLARGISSEMENT DU SCHÉMA DE accounting_categories (SUPPORT CLASSES 1 À 8)
-- ============================================================================
-- Ajoute le type comptable (asset, liability, equity, income, expense, other),
-- le numéro de compte par défaut, la classe (1..8) et le compte de contrepartie.

ALTER TABLE public.accounting_categories
  ADD COLUMN IF NOT EXISTS default_account_number text NULL,
  ADD COLUMN IF NOT EXISTS counterparty_account_number text NULL,
  ADD COLUMN IF NOT EXISTS account_class smallint NULL,
  ADD COLUMN IF NOT EXISTS ledger_kind public.ledger_account_kind NULL,
  ADD COLUMN IF NOT EXISTS description text NULL;

ALTER TABLE public.accounting_categories
  DROP CONSTRAINT IF EXISTS accounting_categories_default_account_number_check,
  ADD CONSTRAINT accounting_categories_default_account_number_check
    CHECK ((default_account_number IS NULL) OR (default_account_number ~ '^[1-8][0-9]{1,9}$'::text));

ALTER TABLE public.accounting_categories
  DROP CONSTRAINT IF EXISTS accounting_categories_counterparty_account_check,
  ADD CONSTRAINT accounting_categories_counterparty_account_check
    CHECK ((counterparty_account_number IS NULL) OR (counterparty_account_number ~ '^[1-8][0-9]{1,9}$'::text));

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
-- 2. NOMENCLATURE COMPLÈTE DES COMPTES SYSCOHADA RÉVISÉ (CLASSES 1 À 8)
-- ============================================================================
-- Couvre tous les comptes nécessaires aux opérations internationales :
-- import/export, devises, TVA, immobilisations, stocks, paie, emprunts, HAO.

CREATE TEMP TABLE _syscohada_full_accounts (
  number text PRIMARY KEY,
  parent_number text NULL,
  class smallint NOT NULL,
  kind public.ledger_account_kind NOT NULL,
  label text NOT NULL,
  is_postable boolean NOT NULL
) ON COMMIT DROP;

INSERT INTO _syscohada_full_accounts (number, parent_number, class, kind, label, is_postable)
VALUES
  -- --------------------------------------------------------------------------
  -- CLASSE 1 : COMPTES DE RESSOURCES DURABLES
  -- --------------------------------------------------------------------------
  ('10',   NULL,  1, 'equity',    'Capital', false),
  ('101',  '10',  1, 'equity',    'Capital social', true),
  ('104',  '10',  1, 'equity',    'Compte de l''exploitant', true),
  ('105',  '10',  1, 'equity',    'Primes liées au capital social', true),
  ('106',  '10',  1, 'equity',    'Écarts de réévaluation', true),
  ('11',   NULL,  1, 'equity',    'Réserves', false),
  ('111',  '11',  1, 'equity',    'Réserve légale', true),
  ('112',  '11',  1, 'equity',    'Réserves statutaires ou contractuelles', true),
  ('118',  '11',  1, 'equity',    'Autres réserves', true),
  ('12',   NULL,  1, 'equity',    'Report à nouveau', false),
  ('121',  '12',  1, 'equity',    'Report à nouveau créditeur', true),
  ('129',  '12',  1, 'equity',    'Report à nouveau débiteur', true),
  ('13',   NULL,  1, 'equity',    'Résultat net de l''exercice', false),
  ('131',  '13',  1, 'equity',    'Résultat net : Bénéfice', true),
  ('139',  '13',  1, 'equity',    'Résultat net : Perte', true),
  ('14',   NULL,  1, 'equity',    'Subventions d''investissement', false),
  ('141',  '14',  1, 'equity',    'Subventions d''équipement', true),
  ('15',   NULL,  1, 'equity',    'Provisions réglementées et fonds assimilés', false),
  ('151',  '15',  1, 'equity',    'Amortissements dérogatoires', true),
  ('16',   NULL,  1, 'liability', 'Emprunts et dettes assimilées', false),
  ('161',  '16',  1, 'liability', 'Emprunts obligataires', true),
  ('162',  '16',  1, 'liability', 'Emprunts et dettes auprès des établissements de crédit', true),
  ('163',  '16',  1, 'liability', 'Avances reçues de l''État', true),
  ('165',  '16',  1, 'liability', 'Dépôts et cautionnements reçus', true),
  ('17',   NULL,  1, 'liability', 'Dettes de location-acquisition (crédit-bail)', false),
  ('172',  '17',  1, 'liability', 'Emprunts équivalents de crédit-bail immobilier', true),
  ('173',  '17',  1, 'liability', 'Emprunts équivalents de crédit-bail mobilier', true),
  ('18',   NULL,  1, 'liability', 'Dettes liées à des participations et comptes de liaison', false),
  ('181',  '18',  1, 'liability', 'Dettes liées à des participations (groupe / filiales)', true),
  ('19',   NULL,  1, 'liability', 'Provisions pour risques et charges', false),
  ('191',  '19',  1, 'liability', 'Provisions pour litiges', true),
  ('192',  '19',  1, 'liability', 'Provisions pour garanties données aux clients', true),
  ('194',  '19',  1, 'liability', 'Provisions pour pertes de change', true),

  -- --------------------------------------------------------------------------
  -- CLASSE 2 : COMPTES D'ACTIF IMMOBILISÉ
  -- --------------------------------------------------------------------------
  ('21',   NULL,  2, 'asset', 'Immobilisations incorporelles', false),
  ('211',  '21',  2, 'asset', 'Frais de développement', true),
  ('212',  '21',  2, 'asset', 'Brevets, licences, concessions et droits similaires', true),
  ('213',  '21',  2, 'asset', 'Logiciels et sites internet', true),
  ('214',  '21',  2, 'asset', 'Marques', true),
  ('215',  '21',  2, 'asset', 'Fonds commercial et droit au bail', true),
  ('22',   NULL,  2, 'asset', 'Terrains', false),
  ('222',  '22',  2, 'asset', 'Terrains nus', true),
  ('223',  '22',  2, 'asset', 'Terrains bâtis', true),
  ('23',   NULL,  2, 'asset', 'Bâtiments, installations techniques et agencements', false),
  ('231',  '23',  2, 'asset', 'Bâtiments industriels, agricoles, administratifs et commerciaux', true),
  ('234',  '23',  2, 'asset', 'Agencements, aménagements et installations', true),
  ('24',   NULL,  2, 'asset', 'Matériel, mobilier et actifs biologiques', false),
  ('241',  '24',  2, 'asset', 'Matériel et outillage industriel et commercial', true),
  ('244',  '24',  2, 'asset', 'Matériel et mobilier (bureau et informatique)', true),
  ('245',  '24',  2, 'asset', 'Matériel de transport', true),
  ('246',  '24',  2, 'asset', 'Actifs biologiques (cheptel, plantations)', true),
  ('25',   NULL,  2, 'asset', 'Avances et acomptes versés sur immobilisations', false),
  ('251',  '25',  2, 'asset', 'Avances et acomptes versés sur immobilisations incorporelles', true),
  ('252',  '25',  2, 'asset', 'Avances et acomptes versés sur immobilisations corporelles', true),
  ('26',   NULL,  2, 'asset', 'Titres de participation', false),
  ('261',  '26',  2, 'asset', 'Titres de participation dans des sociétés sous contrôle', true),
  ('27',   NULL,  2, 'asset', 'Autres immobilisations financières', false),
  ('271',  '27',  2, 'asset', 'Prêts et créances non commerciales', true),
  ('275',  '27',  2, 'asset', 'Dépôts et cautionnements versés', true),
  ('28',   NULL,  2, 'asset', 'Amortissements', false),
  ('281',  '28',  2, 'asset', 'Amortissements des immobilisations incorporelles', true),
  ('283',  '28',  2, 'asset', 'Amortissements des bâtiments et installations', true),
  ('284',  '28',  2, 'asset', 'Amortissements du matériel et mobilier', true),
  ('29',   NULL,  2, 'asset', 'Dépréciations des immobilisations', false),
  ('294',  '29',  2, 'asset', 'Dépréciations du matériel et mobilier', true),

  -- --------------------------------------------------------------------------
  -- CLASSE 3 : COMPTES DE STOCKS
  -- --------------------------------------------------------------------------
  ('31',   NULL,  3, 'asset', 'Marchandises', false),
  ('311',  '31',  3, 'asset', 'Marchandises A', true),
  ('32',   NULL,  3, 'asset', 'Matières premières et fournitures liées', false),
  ('321',  '32',  3, 'asset', 'Matières premières', true),
  ('33',   NULL,  3, 'asset', 'Autres approvisionnements', false),
  ('331',  '33',  3, 'asset', 'Matières consommables', true),
  ('335',  '33',  3, 'asset', 'Emballages', true),
  ('34',   NULL,  3, 'asset', 'Produits en cours', false),
  ('341',  '34',  3, 'asset', 'Produits en cours', true),
  ('35',   NULL,  3, 'asset', 'Services en cours', false),
  ('351',  '35',  3, 'asset', 'Études en cours', true),
  ('36',   NULL,  3, 'asset', 'Produits finis', false),
  ('361',  '36',  3, 'asset', 'Produits finis A', true),
  ('37',   NULL,  3, 'asset', 'Produits intermédiaires et résiduels', false),
  ('371',  '37',  3, 'asset', 'Produits intermédiaires', true),
  ('38',   NULL,  3, 'asset', 'Stocks en cours de route, en consignation ou en dépôt', false),
  ('381',  '38',  3, 'asset', 'Marchandises en cours de route (import / transit)', true),
  ('39',   NULL,  3, 'asset', 'Dépréciations des stocks', false),
  ('391',  '39',  3, 'asset', 'Dépréciations des stocks de marchandises', true),

  -- --------------------------------------------------------------------------
  -- CLASSE 4 : COMPTES DE TIERS
  -- --------------------------------------------------------------------------
  ('40',   NULL,  4, 'liability', 'Fournisseurs et comptes rattachés', false),
  ('401',  '40',  4, 'liability', 'Fournisseurs, dettes en compte', true),
  ('402',  '40',  4, 'liability', 'Fournisseurs, effets à payer', true),
  ('408',  '40',  4, 'liability', 'Fournisseurs, factures non parvenues', true),
  ('409',  '40',  4, 'asset',     'Fournisseurs débiteurs (avances et acomptes versés)', true),
  ('41',   NULL,  4, 'asset',     'Clients et comptes rattachés', false),
  ('411',  '41',  4, 'asset',     'Clients', true),
  ('412',  '41',  4, 'asset',     'Clients, effets à recevoir en portefeuille', true),
  ('416',  '41',  4, 'asset',     'Créances clients litigieuses ou douteuses', true),
  ('418',  '41',  4, 'asset',     'Clients, produits à recevoir', true),
  ('419',  '41',  4, 'liability', 'Clients créditeurs (avances et acomptes reçus)', true),
  ('42',   NULL,  4, 'liability', 'Personnel', false),
  ('421',  '42',  4, 'asset',     'Personnel, avances et acomptes', true),
  ('422',  '42',  4, 'liability', 'Personnel, rémunérations dues', true),
  ('43',   NULL,  4, 'liability', 'Organismes sociaux', false),
  ('431',  '43',  4, 'liability', 'Sécurité sociale (CNPS / CNSS)', true),
  ('433',  '43',  4, 'liability', 'Autres organismes sociaux (mutuelles, prévoyance)', true),
  ('44',   NULL,  4, 'liability', 'État et collectivités publiques', false),
  ('441',  '44',  4, 'liability', 'État, impôt sur les bénéfices (IS / IMF)', true),
  ('442',  '44',  4, 'liability', 'État, autres impôts et taxes', true),
  ('443',  '44',  4, 'liability', 'État, TVA facturée', true),
  ('444',  '44',  4, 'liability', 'État, TVA due ou crédit de TVA', true),
  ('445',  '44',  4, 'asset',     'État, TVA récupérable', true),
  ('447',  '44',  4, 'liability', 'État, impôts retenus à la source (IRPP / acomptes)', true),
  ('449',  '44',  4, 'asset',     'État, créances et dettes diverses (subventions à recevoir)', true),
  ('45',   NULL,  4, 'other',     'Organismes internationaux', false),
  ('458',  '45',  4, 'other',     'Organismes internationaux, fonds à recevoir et subventions', true),
  ('46',   NULL,  4, 'other',     'Apporteurs, associés et groupe', false),
  ('461',  '46',  4, 'other',     'Apporteurs, opérations sur le capital', true),
  ('462',  '46',  4, 'liability', 'Associés, comptes courants', true),
  ('465',  '46',  4, 'liability', 'Associés, dividendes à payer', true),
  ('47',   NULL,  4, 'other',     'Débiteurs et créditeurs divers', false),
  ('471',  '47',  4, 'other',     'Comptes d''attente', true),
  ('476',  '47',  4, 'asset',     'Charges constatées d''avance', true),
  ('477',  '47',  4, 'liability', 'Produits constatés d''avance', true),
  ('478',  '47',  4, 'asset',     'Écarts de conversion - Actif (pertes latentes de change)', true),
  ('479',  '47',  4, 'liability', 'Écarts de conversion - Passif (gains latents de change)', true),
  ('48',   NULL,  4, 'other',     'Créances et dettes hors activités ordinaires (HAO)', false),
  ('481',  '48',  4, 'liability', 'Fournisseurs d''investissements', true),
  ('485',  '48',  4, 'asset',     'Créances sur cessions d''immobilisations', true),
  ('49',   NULL,  4, 'asset',     'Dépréciations et provisions pour risques à court terme (Tiers)', false),
  ('491',  '49',  4, 'asset',     'Dépréciations des comptes clients', true),

  -- --------------------------------------------------------------------------
  -- CLASSE 5 : COMPTES DE TRÉSORERIE
  -- --------------------------------------------------------------------------
  ('50',   NULL,  5, 'asset', 'Titres de placement', false),
  ('502',  '50',  5, 'asset', 'Actions et parts de placement à court terme', true),
  ('503',  '50',  5, 'asset', 'Obligations et bons du Trésor à court terme', true),
  ('51',   NULL,  5, 'asset', 'Valeurs à encaisser', false),
  ('512',  '51',  5, 'asset', 'Effets à l''encaissement', true),
  ('513',  '51',  5, 'asset', 'Chèques à encaisser', true),
  ('518',  '51',  5, 'asset', 'Autres valeurs à l''encaissement (cartes bancaires, PSP)', true),
  ('52',   NULL,  5, 'asset', 'Banques', false),
  ('521',  '52',  5, 'asset', 'Banques locales (CEMAC / XAF)', true),
  ('522',  '52',  5, 'asset', 'Banques autres États (Zone Franc / UEMOA)', true),
  ('523',  '52',  5, 'asset', 'Banques en devises étrangères (EUR, USD, GBP)', true),
  ('53',   NULL,  5, 'asset', 'Établissements financiers et assimilés (Mobile Money / PSP)', false),
  ('531',  '53',  5, 'asset', 'Chèques postaux', true),
  ('532',  '53',  5, 'asset', 'Monnaie électronique et Mobile Money (Orange Money, MTN MoMo, Airtel Money)', true),
  ('54',   NULL,  5, 'asset', 'Instruments de trésorerie', false),
  ('541',  '54',  5, 'asset', 'Options de taux et de change', true),
  ('56',   NULL,  5, 'liability', 'Banques, crédits de trésorerie et d''escompte', false),
  ('561',  '56',  5, 'liability', 'Crédits de trésorerie et découverts bancaires', true),
  ('57',   NULL,  5, 'asset', 'Caisse', false),
  ('571',  '57',  5, 'asset', 'Caisse siège social / caisse principale', true),
  ('572',  '57',  5, 'asset', 'Caisse en devises étrangères', true),
  ('58',   NULL,  5, 'asset', 'Régies d''avances, accréditifs et virements internes', false),
  ('581',  '58',  5, 'asset', 'Régies d''avances', true),
  ('585',  '58',  5, 'asset', 'Virements de fonds internes', true),
  ('59',   NULL,  5, 'asset', 'Dépréciations et provisions pour risques à court terme (Trésorerie)', false),
  ('591',  '59',  5, 'asset', 'Dépréciations des titres de placement', true),

  -- --------------------------------------------------------------------------
  -- CLASSE 6 : COMPTES DE CHARGES DES ACTIVITÉS ORDINAIRES
  -- --------------------------------------------------------------------------
  ('60',   NULL,  6, 'expense', 'Achats et variations de stocks', false),
  ('601',  '60',  6, 'expense', 'Achats de marchandises', true),
  ('602',  '60',  6, 'expense', 'Achats de matières premières et fournitures liées', true),
  ('603',  '60',  6, 'expense', 'Variations des stocks de biens achetés', true),
  ('604',  '60',  6, 'expense', 'Achats stockés de matières et fournitures consommables', true),
  ('605',  '60',  6, 'expense', 'Autres achats (eau, électricité, carburant, fournitures non stockées)', false),
  ('6051', '605', 6, 'expense', 'Fournitures non stockables — Eau', true),
  ('6052', '605', 6, 'expense', 'Fournitures non stockables — Électricité et gaz', true),
  ('6053', '605', 6, 'expense', 'Fournitures non stockables — Carburant et lubrifiants', true),
  ('6055', '605', 6, 'expense', 'Fournitures de bureau non stockables', true),
  ('6056', '605', 6, 'expense', 'Achats de petit matériel et outillage', true),
  ('608',  '60',  6, 'expense', 'Achats d''emballages', true),
  ('61',   NULL,  6, 'expense', 'Transports', false),
  ('611',  '61',  6, 'expense', 'Transports sur achats (fret et transit)', true),
  ('612',  '61',  6, 'expense', 'Transports sur ventes', true),
  ('618',  '61',  6, 'expense', 'Autres frais de transport et déplacements', true),
  ('62',   NULL,  6, 'expense', 'Services extérieurs', false),
  ('621',  '62',  6, 'expense', 'Sous-traitance générale', true),
  ('622',  '62',  6, 'expense', 'Locations et charges locatives', true),
  ('623',  '62',  6, 'expense', 'Redevances de location-acquisition (crédit-bail)', true),
  ('624',  '62',  6, 'expense', 'Entretien, réparations et maintenance', true),
  ('625',  '62',  6, 'expense', 'Primes d''assurance', true),
  ('626',  '62',  6, 'expense', 'Études, recherches et documentation', true),
  ('627',  '62',  6, 'expense', 'Publicité, publications, relations publiques', true),
  ('628',  '62',  6, 'expense', 'Frais de télécommunications (téléphone, internet)', true),
  ('63',   NULL,  6, 'expense', 'Autres services extérieurs', false),
  ('631',  '63',  6, 'expense', 'Frais bancaires et commissions sur paiements', true),
  ('632',  '63',  6, 'expense', 'Rémunérations d''intermédiaires et de conseils (honoraires)', true),
  ('633',  '63',  6, 'expense', 'Frais de formation du personnel', true),
  ('634',  '63',  6, 'expense', 'Redevances pour brevets, licences, logiciels et abonnements SaaS', true),
  ('635',  '63',  6, 'expense', 'Cotisations professionnelles et syndicales', true),
  ('636',  '63',  6, 'expense', 'Frais de réception, missions et restauration', true),
  ('637',  '63',  6, 'expense', 'Rémunérations de personnel extérieur à l''entreprise (intérim)', true),
  ('638',  '63',  6, 'expense', 'Autres charges externes (frais de recrutement, déménagement)', true),
  ('64',   NULL,  6, 'expense', 'Impôts et taxes', false),
  ('641',  '64',  6, 'expense', 'Impôts et taxes directs (patente, licence, taxe foncière)', true),
  ('645',  '64',  6, 'expense', 'Impôts et taxes indirects non récupérables', true),
  ('646',  '64',  6, 'expense', 'Droits d''enregistrement, de timbre et droits de douane', true),
  ('647',  '64',  6, 'expense', 'Pénalités et amendes fiscales', true),
  ('65',   NULL,  6, 'expense', 'Autres charges', false),
  ('651',  '65',  6, 'expense', 'Pertes sur créances clients et autres débiteurs', true),
  ('654',  '65',  6, 'expense', 'Valeurs comptables des cessions courantes d''immobilisations', true),
  ('658',  '65',  6, 'expense', 'Charges diverses d''exploitation (jetons de présence, dons)', true),
  ('66',   NULL,  6, 'expense', 'Charges de personnel', false),
  ('661',  '66',  6, 'expense', 'Rémunérations directes versées au personnel national', true),
  ('662',  '66',  6, 'expense', 'Rémunérations directes versées au personnel non national (expatriés)', true),
  ('663',  '66',  6, 'expense', 'Indemnités forfaitaires versées au personnel (logement, transport)', true),
  ('664',  '66',  6, 'expense', 'Charges sociales (cotisations patronales CNPS / CNSS)', true),
  ('668',  '66',  6, 'expense', 'Autres charges sociales (médecine du travail, œuvres sociales)', true),
  ('67',   NULL,  6, 'expense', 'Frais financiers et charges assimilées', false),
  ('671',  '67',  6, 'expense', 'Intérêts des emprunts et dettes', true),
  ('674',  '67',  6, 'expense', 'Autres intérêts (découverts bancaires, comptes courants)', true),
  ('676',  '67',  6, 'expense', 'Pertes de change financières', true),
  ('68',   NULL,  6, 'expense', 'Dotations aux amortissements', false),
  ('681',  '68',  6, 'expense', 'Dotations aux amortissements d''exploitation', true),
  ('69',   NULL,  6, 'expense', 'Dotations aux provisions et aux dépréciations', false),
  ('691',  '69',  6, 'expense', 'Dotations aux provisions et aux dépréciations d''exploitation', true),
  ('697',  '69',  6, 'expense', 'Dotations aux provisions et aux dépréciations financières', true),

  -- --------------------------------------------------------------------------
  -- CLASSE 7 : COMPTES DE PRODUITS DES ACTIVITÉS ORDINAIRES
  -- --------------------------------------------------------------------------
  ('70',   NULL,  7, 'income', 'Ventes', false),
  ('701',  '70',  7, 'income', 'Ventes de marchandises', true),
  ('702',  '70',  7, 'income', 'Ventes de produits finis', true),
  ('703',  '70',  7, 'income', 'Ventes de produits intermédiaires', true),
  ('704',  '70',  7, 'income', 'Ventes de produits résiduels', true),
  ('705',  '70',  7, 'income', 'Travaux facturés', true),
  ('706',  '70',  7, 'income', 'Services vendus (prestations de services et conseil)', true),
  ('707',  '70',  7, 'income', 'Produits accessoires (locations, commissions, ports facturés)', false),
  ('7071', '707', 7, 'income', 'Ports, emballages perdus et autres frais facturés', true),
  ('7072', '707', 7, 'income', 'Commissions et courtages reçus', true),
  ('7073', '707', 7, 'income', 'Locations et revenus locatifs', true),
  ('7074', '707', 7, 'income', 'Bonis sur reprises et cessions d''emballages', true),
  ('7078', '707', 7, 'income', 'Autres produits accessoires (redevances, mise à disposition)', true),
  ('71',   NULL,  7, 'income', 'Subventions d''exploitation', false),
  ('718',  '71',  7, 'income', 'Autres subventions d''exploitation', true),
  ('72',   NULL,  7, 'income', 'Production immobilisée', false),
  ('721',  '72',  7, 'income', 'Immobilisations incorporelles produites', true),
  ('722',  '72',  7, 'income', 'Immobilisations corporelles produites', true),
  ('73',   NULL,  7, 'income', 'Variations des stocks de biens et services produits', false),
  ('736',  '73',  7, 'income', 'Variations des stocks de produits finis', true),
  ('75',   NULL,  7, 'income', 'Autres produits', false),
  ('754',  '75',  7, 'income', 'Produits des cessions courantes d''immobilisations', true),
  ('758',  '75',  7, 'income', 'Produits divers d''exploitation', true),
  ('77',   NULL,  7, 'income', 'Revenus financiers et produits assimilés', false),
  ('771',  '77',  7, 'income', 'Intérêts de prêts et créances', true),
  ('772',  '77',  7, 'income', 'Revenus de participations et dividendes reçus', true),
  ('776',  '77',  7, 'income', 'Gains de change financiers', true),
  ('78',   NULL,  7, 'income', 'Transferts de charges', false),
  ('781',  '78',  7, 'income', 'Transferts de charges d''exploitation', true),
  ('787',  '78',  7, 'income', 'Transferts de charges financières', true),
  ('79',   NULL,  7, 'income', 'Reprises de provisions et de dépréciations', false),
  ('791',  '79',  7, 'income', 'Reprises de provisions et dépréciations d''exploitation', true),
  ('797',  '79',  7, 'income', 'Reprises de provisions et dépréciations financières', true),

  -- --------------------------------------------------------------------------
  -- CLASSE 8 : COMPTES DES AUTRES CHARGES ET DES AUTRES PRODUITS (HAO)
  -- --------------------------------------------------------------------------
  ('81',   NULL,  8, 'expense', 'Valeurs comptables des cessions d''immobilisations', true),
  ('82',   NULL,  8, 'income',  'Produits des cessions d''immobilisations', true),
  ('83',   NULL,  8, 'expense', 'Charges hors activités ordinaires (HAO)', true),
  ('84',   NULL,  8, 'income',  'Produits hors activités ordinaires (HAO)', true),
  ('85',   NULL,  8, 'expense', 'Dotations hors activités ordinaires (HAO)', true),
  ('86',   NULL,  8, 'income',  'Reprises hors activités ordinaires (HAO)', true),
  ('87',   NULL,  8, 'expense', 'Participation des travailleurs', true),
  ('88',   NULL,  8, 'income',  'Subventions d''équilibre', true),
  ('89',   NULL,  8, 'expense', 'Impôts sur le résultat', true);

-- Peuplement de ledger_accounts sur le plan syscohada_revise (2017.1)
WITH target_plan AS (
  SELECT id
  FROM public.account_plans
  WHERE code = 'syscohada_revise' AND version = '2017.1'
  LIMIT 1
)
INSERT INTO public.ledger_accounts (
  plan_id,
  organization_id,
  number,
  label,
  class,
  kind,
  is_postable,
  is_active
)
SELECT
  tp.id,
  NULL,
  s.number,
  s.label,
  s.class,
  s.kind,
  s.is_postable,
  true
FROM target_plan tp
CROSS JOIN _syscohada_full_accounts s
ON CONFLICT (plan_id, organization_id, number) DO UPDATE SET
  label = EXCLUDED.label,
  class = EXCLUDED.class,
  kind = EXCLUDED.kind,
  is_postable = EXCLUDED.is_postable,
  is_active = EXCLUDED.is_active;

-- Rattachement hiérarchique parent_id sur ledger_accounts
WITH target_plan AS (
  SELECT id
  FROM public.account_plans
  WHERE code = 'syscohada_revise' AND version = '2017.1'
  LIMIT 1
)
UPDATE public.ledger_accounts child
SET parent_id = parent.id
FROM target_plan tp,
     _syscohada_full_accounts s,
     public.ledger_accounts parent
WHERE child.plan_id = tp.id
  AND child.organization_id IS NULL
  AND child.number = s.number
  AND s.parent_number IS NOT NULL
  AND parent.plan_id = tp.id
  AND parent.organization_id IS NULL
  AND parent.number = s.parent_number;

-- ============================================================================
-- 3. FUSION ULTRA-COMPLÈTE DANS accounting_categories (CLASSES 1 À 8)
-- ============================================================================
-- Inclut :
-- - Les 29 catégories système existantes (codes inchangés)
-- - L'ensemble des flux internationaux (import/export, fret, douanes, devises,
--   expatriés, sous-traitance, crédit-bail, investissements CAPEX, financements,
--   apports en capital, dividendes, TVA, retenues à la source et opérations HAO).
-- Note : dans accounting_categories, kind est un entry_kind ('income' | 'expense'),
-- représentant le sens du flux de trésorerie (encaissement = 'income',
-- décaissement = 'expense'), tandis que ledger_kind et account_class indiquent
-- la classe comptable exacte (Classes 1 à 8) pour la partie double.

INSERT INTO public.accounting_categories (
  organization_id,
  is_system,
  kind,
  code,
  label,
  default_account_number,
  counterparty_account_number,
  account_class,
  ledger_kind,
  description,
  is_active
)
VALUES
  -- ==========================================================================
  -- A. ENCAISSEMENTS / PRODUITS & RESSOURCES (kind = 'income')
  -- ==========================================================================

  -- --- CLASSE 7 : PRODUITS D'EXPLOITATION ET FINANCIERS ---
  (NULL, true, 'income', 'goods_sales',             'Ventes de marchandises',                                   '701',  '411', 7, 'income',    'Revente en l''état de marchandises locales ou exportées (Compte SYSCOHADA 701).', true),
  (NULL, true, 'income', 'product_sales',           'Ventes de produits finis',                                 '702',  '411', 7, 'income',    'Ventes de produits fabriqués ou transformés par l''entreprise (Compte SYSCOHADA 702).', true),
  (NULL, true, 'income', 'intermediate_sales',      'Ventes de produits intermédiaires et résiduels',           '703',  '411', 7, 'income',    'Ventes de produits semi-finis, sous-produits ou déchets valorisés (Comptes 703/704).', true),
  (NULL, true, 'income', 'construction_works',      'Travaux facturés',                                         '705',  '411', 7, 'income',    'Travaux de construction, installation, ingénierie et chantiers facturés (Compte 705).', true),
  (NULL, true, 'income', 'service_revenue',         'Prestations de services',                                  '706',  '411', 7, 'income',    'Prestations de services vendues aux clients locaux ou internationaux (Compte 706).', true),
  (NULL, true, 'income', 'consulting_revenue',      'Prestations de conseil',                                   '706',  '411', 7, 'income',    'Missions de conseil, audit, études, expertise et accompagnement (Compte 706).', true),
  (NULL, true, 'income', 'shipping_rebilled',       'Ports et frais accessoires facturés',                      '7071', '411', 7, 'income',    'Frais de livraison, transport, assurance et emballages refacturés au client (Compte 7071).', true),
  (NULL, true, 'income', 'commission_income',       'Commissions et courtages reçus',                           '7072', '411', 7, 'income',    'Commissions d''intermédiation, marketplace et apports d''affaires (Compte 7072).', true),
  (NULL, true, 'income', 'rental_income',           'Revenus locatifs',                                         '7073', '411', 7, 'income',    'Loyers immobiliers, locations d''équipements ou d''espaces perçus (Compte 7073).', true),
  (NULL, true, 'income', 'royalty_license_income',  'Redevances de licences et produits accessoires',           '7078', '411', 7, 'income',    'Redevances de marques, logiciels, franchises et autres produits accessoires (Compte 7078).', true),
  (NULL, true, 'income', 'subsidy_income',          'Subventions d''exploitation',                              '718',  '449', 7, 'income',    'Subventions publiques, institutionnelles ou ONG d''exploitation (Compte 718).', true),
  (NULL, true, 'income', 'capitalized_production',  'Production immobilisée (logiciels et actifs internes)',    '721',  '213', 7, 'income',    'Coûts de développement de logiciels ou d''actifs immobilisés en interne (Comptes 721/722).', true),
  (NULL, true, 'income', 'routine_asset_disposal',  'Cessions courantes d''immobilisations',                     '754',  '411', 7, 'income',    'Revente courante de matériel ou véhicules renouvelés dans le cycle normal (Compte 754).', true),
  (NULL, true, 'income', 'other_income',            'Autres produits',                                          '758',  '411', 7, 'income',    'Produits divers de gestion courante et indemnités d''exploitation (Compte 758).', true),
  (NULL, true, 'income', 'interest_income',         'Produits financiers',                                      '771',  '521', 7, 'income',    'Intérêts perçus sur placements, prêts et comptes rémunérés (Compte 771).', true),
  (NULL, true, 'income', 'dividend_income',         'Revenus de participations et dividendes reçus',            '772',  '521', 7, 'income',    'Dividendes reçus de filiales ou participations financières (Compte 772).', true),
  (NULL, true, 'income', 'fx_gains',                'Gains de change',                                          '776',  '523', 7, 'income',    'Gains de change réalisés sur encaissements et règlements en devises (Compte 776).', true),
  (NULL, true, 'income', 'expense_transfers',       'Transferts de charges',                                    '781',  '471', 7, 'income',    'Remboursements d''assurances, sinistres et refacturations de charges (Compte 781).', true),
  (NULL, true, 'income', 'provision_reversals',     'Reprises de provisions et dépréciations',                  '791',  '491', 7, 'income',    'Reprises sur dépréciations clients, stocks ou provisions d''exploitation (Compte 791).', true),

  -- --- CLASSE 8 : PRODUITS HORS ACTIVITÉS ORDINAIRES (HAO) ---
  (NULL, true, 'income', 'asset_disposal_income',   'Produits des cessions d''immobilisations (HAO)',           '82',   '485', 8, 'income',    'Prix de cession d''immobilisations hors activité courante (Compte 82).', true),
  (NULL, true, 'income', 'hao_income',              'Produits hors activités ordinaires (HAO)',                 '84',   '485', 8, 'income',    'Produits exceptionnels non récurrents (Compte 84).', true),
  (NULL, true, 'income', 'balancing_subsidies',     'Subventions d''équilibre',                                 '88',   '449', 8, 'income',    'Subventions exceptionnelles destinées à compenser un déficit (Compte 88).', true),

  -- --- CLASSES 1, 4 & 5 : RESSOURCES DE BILAN (FINANCEMENT, CAPITAL, TVA, TIERS) ---
  (NULL, true, 'income', 'share_capital_inflow',    'Apports en capital et primes d''émission',                 '101',  '521', 1, 'equity',    'Libération du capital social et primes liées au capital (Comptes 101/105).', true),
  (NULL, true, 'income', 'investment_grants',       'Subventions d''équipement et d''investissement',           '141',  '521', 1, 'equity',    'Subventions reçues pour financer des immobilisations (Compte 141).', true),
  (NULL, true, 'income', 'loan_drawdown',           'Emprunts bancaires et financements reçus',                 '162',  '521', 1, 'liability', 'Déblocage d''emprunts auprès d''établissements de crédit (Compte 162).', true),
  (NULL, true, 'income', 'security_deposit_received','Dépôts et cautionnements reçus',                          '165',  '521', 1, 'liability', 'Cautions locatives ou garanties encaissées auprès de tiers (Compte 165).', true),
  (NULL, true, 'income', 'customer_advance_received','Avances et acomptes reçus des clients',                   '419',  '521', 4, 'liability', 'Acomptes encaissés avant livraison ou facturation finale (Compte 419).', true),
  (NULL, true, 'income', 'vat_collected',           'TVA facturée et encaissée',                                '443',  '411', 4, 'liability', 'Taxe sur la valeur ajoutée collectée sur ventes (Compte 443).', true),
  (NULL, true, 'income', 'shareholder_loan_inflow', 'Apports en compte courant d''associés',                    '462',  '521', 4, 'liability', 'Avances de trésorerie consenties par les associés (Compte 462).', true),
  (NULL, true, 'income', 'internal_transfer_in',    'Virements internes de trésorerie (entrée)',                '585',  '521', 5, 'asset',     'Transferts de fonds entre banque, caisse et Mobile Money (Compte 585).', true),

  -- ==========================================================================
  -- B. DÉCAISSEMENTS / CHARGES & EMPLOIS (kind = 'expense')
  -- ==========================================================================

  -- --- CLASSE 6 : CHARGES D'EXPLOITATION ET FINANCIÈRES ---
  (NULL, true, 'expense', 'goods_purchases',        'Achats de marchandises',                                   '601',  '401', 6, 'expense',   'Achats de marchandises destinées à la revente en l''état (Compte 601).', true),
  (NULL, true, 'expense', 'raw_materials_purchases','Achats de matières premières',                             '602',  '401', 6, 'expense',   'Achats de matières premières entrant dans la production (Compte 602).', true),
  (NULL, true, 'expense', 'consumables_purchases',  'Achats de matières et fournitures consommables',           '604',  '401', 6, 'expense',   'Fournitures d''atelier, pièces d''usure et consommables stockés (Compte 604).', true),
  (NULL, true, 'expense', 'water_expense',          'Eau',                                                      '6051', '401', 6, 'expense',   'Consommations d''eau non stockable (Compte 6051).', true),
  (NULL, true, 'expense', 'utilities',              'Eau, électricité et gaz',                                  '6052', '401', 6, 'expense',   'Consommations d''électricité, gaz et énergie (Compte 6052).', true),
  (NULL, true, 'expense', 'fuel',                   'Carburant',                                                '6053', '401', 6, 'expense',   'Carburants et lubrifiants pour véhicules et groupes électrogènes (Compte 6053).', true),
  (NULL, true, 'expense', 'office_supplies',        'Fournitures de bureau',                                    '6055', '401', 6, 'expense',   'Papeterie, cartouches d''encre et fournitures administratives (Compte 6055).', true),
  (NULL, true, 'expense', 'small_equipment',        'Petit matériel et outillage',                              '6056', '401', 6, 'expense',   'Petit outillage et équipements de faible valeur non immobilisés (Compte 6056).', true),
  (NULL, true, 'expense', 'packaging_purchases',    'Achats d''emballages',                                     '608',  '401', 6, 'expense',   'Emballages perdus ou récupérables pour expédition et conditionnement (Compte 608).', true),
  (NULL, true, 'expense', 'freight_in',             'Transports sur achats (fret et transit)',                  '611',  '401', 6, 'expense',   'Fret maritime/aérien, transit et acheminement sur achats (Compte 611).', true),
  (NULL, true, 'expense', 'freight_out',            'Transports sur ventes',                                    '612',  '401', 6, 'expense',   'Frais de livraison et coursier vers les clients (Compte 612).', true),
  (NULL, true, 'expense', 'transport',              'Transports et déplacements',                               '618',  '401', 6, 'expense',   'Déplacements professionnels, taxis, billets d''avion et péages (Compte 618).', true),
  (NULL, true, 'expense', 'subcontracting',         'Sous-traitance générale',                                  '621',  '401', 6, 'expense',   'Prestations de sous-traitance opérationnelle ou technique (Compte 621).', true),
  (NULL, true, 'expense', 'rent_expense',           'Loyer',                                                    '622',  '401', 6, 'expense',   'Loyers de bureaux, boutiques, entrepôts et charges locatives (Compte 622).', true),
  (NULL, true, 'expense', 'leasing_expense',        'Redevances de crédit-bail et location financière',         '623',  '401', 6, 'expense',   'Loyers de crédit-bail mobilier ou immobilier (Compte 623).', true),
  (NULL, true, 'expense', 'maintenance',            'Entretien et réparations',                                 '624',  '401', 6, 'expense',   'Entretien des locaux, véhicules et maintenance informatique (Compte 624).', true),
  (NULL, true, 'expense', 'insurance',              'Assurances',                                               '625',  '401', 6, 'expense',   'Primes d''assurance multirisque, flotte automobile, transport et RC (Compte 625).', true),
  (NULL, true, 'expense', 'research_documentation', 'Études, recherches et documentation',                      '626',  '401', 6, 'expense',   'Études de marché, veille réglementaire et documentation technique (Compte 626).', true),
  (NULL, true, 'expense', 'marketing',              'Marketing et publicité',                                   '627',  '401', 6, 'expense',   'Publicité digitale, affichage, impression et relations publiques (Compte 627).', true),
  (NULL, true, 'expense', 'telecom',                'Téléphone et internet',                                    '628',  '401', 6, 'expense',   'Téléphonie fixe/mobile, internet fibre et hébergement télécom (Compte 628).', true),
  (NULL, true, 'expense', 'bank_fees',              'Frais bancaires',                                          '631',  '521', 6, 'expense',   'Frais de tenue de compte, virements internationaux et commissions PSP/MoMo (Compte 631).', true),
  (NULL, true, 'expense', 'professional_fees',      'Honoraires (avocats, comptables, experts)',                '632',  '401', 6, 'expense',   'Honoraires d''experts-comptables, avocats, notaires et consultants (Compte 632).', true),
  (NULL, true, 'expense', 'training',               'Formation professionnelle',                                '633',  '401', 6, 'expense',   'Frais de formation et certification des équipes (Compte 633).', true),
  (NULL, true, 'expense', 'subscriptions',          'Abonnements logiciels et services',                        '634',  '401', 6, 'expense',   'Licences logicielles, SaaS, cloud et redevances de brevets (Compte 634).', true),
  (NULL, true, 'expense', 'membership_dues',        'Cotisations professionnelles et patronales',               '635',  '401', 6, 'expense',   'Cotisations aux chambres de commerce, ordres et syndicats professionnels (Compte 635).', true),
  (NULL, true, 'expense', 'hospitality',            'Réception et restauration',                                '636',  '401', 6, 'expense',   'Frais de réception clients, restauration et frais de mission (Compte 636).', true),
  (NULL, true, 'expense', 'external_staff',         'Personnel intérimaire et extérieur',                       '637',  '401', 6, 'expense',   'Prestations de main-d''œuvre intérimaire et détachée (Compte 637).', true),
  (NULL, true, 'expense', 'recruitment_misc_fees',  'Frais de recrutement et charges externes diverses',        '638',  '401', 6, 'expense',   'Frais de recrutement, annonces RH et déménagement (Compte 638).', true),
  (NULL, true, 'expense', 'taxes_and_duties',       'Impôts et taxes',                                          '641',  '442', 6, 'expense',   'Patente, licence, taxe foncière et impôts locaux (Compte 641).', true),
  (NULL, true, 'expense', 'customs_stamp_duties',   'Droits de douane, d''enregistrement et de timbre',         '646',  '442', 6, 'expense',   'Droits de douane non incorporés, timbres fiscaux et enregistrement (Compte 646).', true),
  (NULL, true, 'expense', 'tax_penalties',          'Pénalités et amendes fiscales',                            '647',  '442', 6, 'expense',   'Majorations de retard, amendes fiscales et pénalités administratives (Compte 647).', true),
  (NULL, true, 'expense', 'bad_debts',              'Pertes sur créances clients',                              '651',  '411', 6, 'expense',   'Créances clients irrécouvrables passées en perte définitive (Compte 651).', true),
  (NULL, true, 'expense', 'other_expenses',         'Autres charges',                                           '658',  '401', 6, 'expense',   'Charges diverses de gestion courante, dons et mécénat (Compte 658).', true),
  (NULL, true, 'expense', 'salaries',               'Salaires et charges sociales',                             '661',  '422', 6, 'expense',   'Rémunérations directes versées au personnel national (Compte 661).', true),
  (NULL, true, 'expense', 'expat_salaries',         'Rémunérations du personnel non national (expatriés)',      '662',  '422', 6, 'expense',   'Salaires et primes versés au personnel expatrié (Compte 662).', true),
  (NULL, true, 'expense', 'staff_allowances',       'Indemnités forfaitaires du personnel (logement, transport)','663', '422', 6, 'expense',   'Indemnités de transport, logement et représentation du personnel (Compte 663).', true),
  (NULL, true, 'expense', 'social_security',        'Cotisations sociales patronales (CNPS / CNSS)',            '664',  '431', 6, 'expense',   'Cotisations sociales patronales obligatoires (Compte 664).', true),
  (NULL, true, 'expense', 'interest_expense',       'Charges financières',                                      '671',  '521', 6, 'expense',   'Intérêts des emprunts, dettes et découverts bancaires (Compte 671).', true),
  (NULL, true, 'expense', 'fx_losses',              'Pertes de change',                                         '676',  '523', 6, 'expense',   'Pertes de change réalisées sur règlements en devises étrangères (Compte 676).', true),
  (NULL, true, 'expense', 'depreciation',           'Dotations aux amortissements',                             '681',  '284', 6, 'expense',   'Dotations aux amortissements d''exploitation des immobilisations (Compte 681).', true),
  (NULL, true, 'expense', 'provision_charges',      'Dotations aux provisions et dépréciations',                '691',  '491', 6, 'expense',   'Dotations aux provisions pour risques et dépréciations d''exploitation (Compte 691).', true),

  -- --- CLASSE 8 : CHARGES HORS ACTIVITÉS ORDINAIRES (HAO) & IMPÔTS SUR RÉSULTAT ---
  (NULL, true, 'expense', 'asset_disposal_cost',    'Valeur comptable des cessions d''immobilisations',         '81',   '244', 8, 'expense',   'Valeur nette comptable des immobilisations cédées (Compte 81).', true),
  (NULL, true, 'expense', 'hao_expenses',           'Charges hors activités ordinaires (HAO)',                  '83',   '481', 8, 'expense',   'Charges exceptionnelles hors exploitation courante (Compte 83).', true),
  (NULL, true, 'expense', 'employee_profit_sharing','Participation des travailleurs aux bénéfices',             '87',   '422', 8, 'expense',   'Participation légale ou contractuelle des salariés aux résultats (Compte 87).', true),
  (NULL, true, 'expense', 'corporate_income_tax',   'Impôts sur le résultat (IS / IMF)',                        '89',   '441', 8, 'expense',   'Impôt sur les sociétés ou impôt minimum forfaitaire (Compte 89).', true),

  -- --- CLASSES 1, 2, 3, 4 & 5 : EMPLOIS DE BILAN (CAPEX, STOCKS, REMBOURSEMENTS, TVA) ---
  (NULL, true, 'expense', 'loan_repayment',         'Remboursement d''emprunts en capital',                     '162',  '521', 1, 'liability', 'Remboursement du principal des emprunts bancaires (Compte 162).', true),
  (NULL, true, 'expense', 'capex_intangible',       'Acquisition de logiciels, brevets et licences (CAPEX)',    '213',  '481', 2, 'asset',     'Investissements en logiciels, sites web, brevets et licences (Comptes 212/213).', true),
  (NULL, true, 'expense', 'capex_real_estate',      'Acquisition de terrains et bâtiments (CAPEX)',             '231',  '481', 2, 'asset',     'Investissements immobiliers et aménagements durables (Comptes 222/231).', true),
  (NULL, true, 'expense', 'capex_equipment',        'Acquisition de matériel, mobilier et véhicules (CAPEX)',   '244',  '481', 2, 'asset',     'Investissements en matériel informatique, industriel et véhicules (Comptes 241/244/245).', true),
  (NULL, true, 'expense', 'security_deposit_paid',  'Dépôts et cautionnements versés',                          '275',  '521', 2, 'asset',     'Cautions locatives et dépôts de garantie versés aux bailleurs (Compte 275).', true),
  (NULL, true, 'expense', 'goods_in_transit',       'Marchandises en cours de route (import / transit)',        '381',  '401', 3, 'asset',     'Marchandises importées en transit douanier ou maritime (Compte 381).', true),
  (NULL, true, 'expense', 'supplier_advance_paid',  'Avances et acomptes versés aux fournisseurs',              '409',  '521', 4, 'asset',     'Acomptes versés avant réception des biens ou services (Compte 409).', true),
  (NULL, true, 'expense', 'staff_advance_paid',     'Avances et acomptes versés au personnel',                  '421',  '521', 4, 'asset',     'Avances sur salaire et prêts court terme accordés aux employés (Compte 421).', true),
  (NULL, true, 'expense', 'vat_deductible',         'TVA récupérable sur achats et investissements',            '445',  '401', 4, 'asset',     'Taxe sur la valeur ajoutée déductible sur factures fournisseurs (Compte 445).', true),
  (NULL, true, 'expense', 'dividend_distribution',  'Distribution de dividendes aux associés',                  '465',  '521', 4, 'liability', 'Paiement des dividendes votés en assemblée générale (Compte 465).', true),
  (NULL, true, 'expense', 'internal_transfer_out',  'Virements internes de trésorerie (sortie)',                '585',  '521', 5, 'asset',     'Sortie de fonds lors d''un transfert interne banque / caisse / MoMo (Compte 585).', true)
ON CONFLICT (kind, code) WHERE is_system DO UPDATE SET
  label = EXCLUDED.label,
  default_account_number = EXCLUDED.default_account_number,
  counterparty_account_number = EXCLUDED.counterparty_account_number,
  account_class = EXCLUDED.account_class,
  ledger_kind = EXCLUDED.ledger_kind,
  description = EXCLUDED.description,
  is_active = EXCLUDED.is_active;

-- ============================================================================
-- 4. SYNCHRONISATION AUTOMATIQUE DANS accounting_category_accounts
-- ============================================================================
-- Relie toutes les catégories système (Classes 1 à 8) aux ledger_accounts
-- correspondants du plan syscohada_revise pour chaque organisation existante.

WITH target_plan AS (
  SELECT id
  FROM public.account_plans
  WHERE code = 'syscohada_revise' AND version = '2017.1'
  LIMIT 1
)
INSERT INTO public.accounting_category_accounts (
  organization_id,
  category_id,
  ledger_account_id
)
SELECT
  org.id AS organization_id,
  ac.id AS category_id,
  la.id AS ledger_account_id
FROM public.organizations org
CROSS JOIN target_plan tp
JOIN public.accounting_categories ac
  ON ac.is_system = true
 AND ac.default_account_number IS NOT NULL
JOIN public.ledger_accounts la
  ON la.plan_id = tp.id
 AND la.organization_id IS NULL
 AND la.number = ac.default_account_number
ON CONFLICT (organization_id, category_id) DO UPDATE SET
  ledger_account_id = EXCLUDED.ledger_account_id;