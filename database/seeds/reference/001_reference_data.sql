-- ═══════════════════════════════════════════════════════════════════════════
-- RÉFÉRENTIEL DE BASE — GÉNÉRATION COMPLÈTE (idempotent)
-- Exécuter une fois sur Supabase. Corrige les URLs, ajoute les logos et
-- complète les plans free et les payment providers.
-- ═══════════════════════════════════════════════════════════════════════════
SET search_path = public, extensions;

-- ─── Devises ────────────────────────────────────────────────────────────────
INSERT INTO currencies (code, name, minor_unit, is_enabled) VALUES
  ('XAF', 'Franc CFA (BEAC)', 0, true),
  ('XOF', 'Franc CFA (BCEAO)', 0, true),
  ('EUR', 'Euro', 2, true),
  ('USD', 'Dollar des États-Unis', 2, true)
ON CONFLICT (code) DO NOTHING;

-- ─── Locales ────────────────────────────────────────────────────────────────
INSERT INTO locales (code, name, is_rtl) VALUES
  ('fr', 'Français', false), ('en', 'English', false), ('es', 'Español', false),
  ('pt', 'Português', false), ('ar', 'العربية', true), ('sg', 'Sängö', false)
ON CONFLICT (code) DO NOTHING;

-- ─── Pays CEMAC ─────────────────────────────────────────────────────────────
INSERT INTO countries (code, name_fr, name_en, phone_prefix, default_currency, default_locale, timezone, is_cemac, is_ohada, is_enabled) VALUES
  ('CM', 'Cameroun', 'Cameroon', '+237', 'XAF', 'fr', 'Africa/Douala', true, true, true),
  ('CF', 'République centrafricaine', 'Central African Republic', '+236', 'XAF', 'fr', 'Africa/Bangui', true, true, true),
  ('TD', 'Tchad', 'Chad', '+235', 'XAF', 'fr', 'Africa/Ndjamena', true, true, true),
  ('CG', 'Congo', 'Republic of the Congo', '+242', 'XAF', 'fr', 'Africa/Brazzaville', true, true, true),
  ('GQ', 'Guinée équatoriale', 'Equatorial Guinea', '+240', 'XAF', 'es', 'Africa/Malabo', true, true, true),
  ('GA', 'Gabon', 'Gabon', '+241', 'XAF', 'fr', 'Africa/Libreville', true, true, true)
ON CONFLICT (code) DO NOTHING;

-- ─── Schémas d'identification ──────────────────────────────────────────────
INSERT INTO identifier_schemes (code, country_code, kind, label, example_value) VALUES
  ('cm_niu', 'CM', 'tax_id', 'Numéro d''identifiant unique (NIU), Cameroun', 'M000000000000X'),
  ('ohada_rccm', NULL, 'company_registry', 'Registre du commerce et du crédit mobilier (RCCM)', 'RC/EXEMPLE/2026/B/000000')
ON CONFLICT (code) DO NOTHING;

-- ─── Taux de change (parités fixes) ────────────────────────────────────────
INSERT INTO exchange_rates (base_currency, quote_currency, rate, rate_date, source, source_reference, is_fixed) VALUES
  ('EUR', 'XAF', 655.9570000000, '1999-01-01', 'fixed_parity', 'Parité fixe officielle du franc CFA avec l''euro', true),
  ('EUR', 'XOF', 655.9570000000, '1999-01-01', 'fixed_parity', 'Parité fixe officielle du franc CFA avec l''euro', true)
ON CONFLICT DO NOTHING;

-- ─── Administrations fiscales ──────────────────────────────────────────────
INSERT INTO tax_authorities (country_code, code, name, kind, website_url) VALUES
  ('CM', 'cm_dgi', 'Direction Générale des Impôts (Cameroun)', 'tax', 'https://www.impots.cm'),
  ('GA', 'ga_dgi', 'Direction Générale des Impôts (Gabon)', 'tax', 'https://dgi.ga'),
  ('CG', 'cg_dgid', 'Direction Générale des Impôts et des Domaines (Congo)', 'tax', NULL)
ON CONFLICT DO NOTHING;

-- ─── Types de produits ─────────────────────────────────────────────────────
INSERT INTO product_types (code, label, scope, sort_order) VALUES
  ('tshirt',        'T-shirt',                'fashion',      10),
  ('shirt',         'Chemise',                'fashion',      20),
  ('pants',         'Pantalon',               'fashion',      30),
  ('dress',         'Robe',                   'fashion',      40),
  ('jacket',        'Veste',                  'fashion',      50),
  ('shoe',          'Chaussure',              'footwear',     60),
  ('sneaker',       'Basket',                 'footwear',     70),
  ('sandal',        'Sandale',                'footwear',     80),
  ('phone',         'Téléphone',              'electronics',  90),
  ('tablet',        'Tablette',               'electronics',  100),
  ('laptop',        'Ordinateur portable',    'electronics',  110),
  ('headphone',     'Casque audio',           'electronics',  120),
  ('charger',       'Chargeur',               'electronics',  130),
  ('vegetable',     'Légume',                 'food',         140),
  ('fruit',         'Fruit',                  'food',         150),
  ('meat',          'Viande',                 'food',         160),
  ('fish',          'Poisson',                'food',         170),
  ('bread',         'Pain',                   'food',         180),
  ('spice',         'Épice',                  'food',         190),
  ('drink',         'Boisson',                'food',         200),
  ('furniture',     'Meuble',                 'home',         210),
  ('kitchen_utensil','Ustensile de cuisine',  'home',         220),
  ('cosmetic',      'Produit cosmétique',     'beauty',       230),
  ('service_hour',  'Prestation horaire',     'service',      240),
  ('service_day',   'Prestation journalière', 'service',      250),
  ('service_fixed', 'Prestation forfaitaire', 'service',      260),
  ('digital_file',  'Fichier numérique',      'digital',      270),
  ('subscription',  'Abonnement',             'digital',      280)
ON CONFLICT (code) DO NOTHING;

-- ─── Capacités d'intégration ───────────────────────────────────────────────
INSERT INTO integration_capability_types (code, category, description) VALUES
  ('tax.declaration.submit', 'tax',       'Transmettre une déclaration fiscale à une administration'),
  ('tax.declaration.status', 'tax',       'Consulter le statut d''une déclaration transmise'),
  ('tax.attestation.fetch',  'tax',       'Récupérer une attestation fiscale émise par l''administration'),
  ('payment.collect',        'payment',   'Encaisser un paiement auprès d''un prestataire'),
  ('payment.status',         'payment',   'Consulter le statut d''un paiement (reconciliation)'),
  ('payment.disburse',       'payment',   'Effectuer un décaissement (virement sortant)'),
  ('payment.refund',         'payment',   'Rembourser un paiement encaissé'),
  ('messaging.sms.send',     'messaging', 'Envoyer un SMS transactionnel'),
  ('messaging.email.send',   'messaging', 'Envoyer un courriel transactionnel'),
  ('messaging.whatsapp.send','messaging', 'Envoyer un message WhatsApp'),
  ('fx.rates.fetch',         'reference', 'Récupérer les taux de change d''une source externe')
ON CONFLICT (code) DO NOTHING;

-- ─── Annuaire des systèmes externes (logos corrigés) ───────────────────────
INSERT INTO integration_providers (
  code, name, kind, country_codes, api_availability, portal_url,
  evidence_note, evidence_urls, verified_on,
  short_summary, description, logo_url,
  is_public, is_featured, sort_order
) VALUES
  -- Administrations fiscales CEMAC
  ('cm_dgi_atom',     'Direction générale des impôts du Cameroun (AToM)', 'tax_administration', ARRAY['CM']::char(2)[], 'reported_unconfirmed', 'https://www.impots.cm/',     'Portail fiscal identifié ; aucune API publique confirmée.',                              ARRAY['https://www.impots.cm/'],     CURRENT_DATE, 'Transmission des déclarations fiscales camerounaises', NULL, true,  true,  10),
  ('cm_dgi_portal',   'Portail contribuable DGI Cameroun',               'tax_administration', ARRAY['CM']::char(2)[], 'portal_only',          'https://www.impots.cm/',     'Portail web ; intégration API non confirmée.',                                          ARRAY['https://www.impots.cm/'],     CURRENT_DATE, 'Accès au portail contribuable',                        NULL, true,  false, 20),
  ('cm_cnps',         'CNPS Cameroun',                                   'tax_administration', ARRAY['CM']::char(2)[], 'unknown',              NULL,                          'Disponibilité technique à confirmer.',                                                   '{}',                                CURRENT_DATE, 'Cotisations sociales Cameroun',                        NULL, false, false, 90),
  ('ga_dgi',          'Direction générale des impôts du Gabon',          'tax_administration', ARRAY['GA']::char(2)[], 'unknown',              NULL,                          'Disponibilité technique à confirmer.',                                                   '{}',                                CURRENT_DATE, 'Fiscalité gabonaise',                                  NULL, false, false, 91),
  ('cg_dgi',          'Direction générale des impôts du Congo',          'tax_administration', ARRAY['CG']::char(2)[], 'unknown',              NULL,                          'Disponibilité technique à confirmer.',                                                   '{}',                                CURRENT_DATE, 'Fiscalité congolaise',                                 NULL, false, false, 92),
  ('td_dgi',          'Direction générale des impôts du Tchad',          'tax_administration', ARRAY['TD']::char(2)[], 'unknown',              NULL,                          'Disponibilité technique à confirmer.',                                                   '{}',                                CURRENT_DATE, 'Fiscalité tchadienne',                                 NULL, false, false, 93),
  ('cf_dgi',          'Direction générale des impôts de Centrafrique',   'tax_administration', ARRAY['CF']::char(2)[], 'unknown',              NULL,                          'Disponibilité technique à confirmer.',                                                   '{}',                                CURRENT_DATE, 'Fiscalité centrafricaine',                             NULL, false, false, 94),
  -- Paiements
  ('gimac',           'GIMAC',                                           'payment',            '{}',                   'unknown',              NULL,                          'Disponibilité API à confirmer auprès de l''opérateur.',                                  '{}',                                CURRENT_DATE, 'Réseau interbancaire CEMAC',                           NULL, false, false, 80),
  ('campost_mobile',  'Campost Mobile Money',                            'payment',            ARRAY['CM']::char(2)[], 'unknown',              NULL,                          'Disponibilité API à confirmer auprès de l''opérateur.',                                  '{}',                                CURRENT_DATE, 'Mobile money postal',                                  NULL, false, false, 81),
  ('mtn_momo_cm',     'MTN Mobile Money Cameroun',                       'payment',            ARRAY['CM']::char(2)[], 'vendor_advertised',    'https://momodeveloper.mtn.com/', 'Portail développeur officiel ; accès et disponibilité régionale à confirmer.',        ARRAY['https://momodeveloper.mtn.com/'], CURRENT_DATE, 'Encaissement mobile money MTN',                        'https://payaza-assets.s3.amazonaws.com/production/1741623087222-download(4).png', true,  true,  30),
  ('orange_money_cm', 'Orange Money Cameroun',                           'payment',            ARRAY['CM']::char(2)[], 'access_on_request',    'https://developer.orange.com/', 'Accès développeur via inscription et validation opérateur.',                            ARRAY['https://developer.orange.com/'], CURRENT_DATE, 'Encaissement mobile money Orange',                      'https://payaza-assets.s3.amazonaws.com/production/1744050523378-orange-money-logo-8F2AED308D-seeklogo.com.png', true,  true,  31),
  -- Messagerie
  ('africas_talking', 'Africa''s Talking',                               'sms',                '{}',                   'public_documented',    'https://developers.africastalking.com/', 'Documentation développeur publique.',                                          ARRAY['https://developers.africastalking.com/'], CURRENT_DATE, 'SMS et voix en Afrique',                              NULL, true,  true,  40),
  ('twilio',          'Twilio',                                          'sms',                '{}',                   'public_documented',    'https://www.twilio.com/docs',  'Documentation développeur publique.',                                                    ARRAY['https://www.twilio.com/docs'], CURRENT_DATE, 'SMS international',                                    NULL, true,  false, 41),
  ('sendgrid',        'SendGrid',                                        'email',              '{}',                   'public_documented',    'https://docs.sendgrid.com/',   'Documentation développeur publique.',                                                    ARRAY['https://docs.sendgrid.com/'], CURRENT_DATE, 'Courriels transactionnels',                              'https://cdn.simpleicons.org/sendgrid/1A82E2', true,  false, 42),
  ('resend',          'Resend',                                          'email',              '{}',                   'public_documented',    'https://resend.com/docs',      'Documentation développeur publique (API REST v1). Free tier 3 000 emails/mois.',        ARRAY['https://resend.com/docs'], CURRENT_DATE, 'Courriels transactionnels modernes',                    'https://mintcdn.com/resend/w4S5Jr48MiquhhSH/logo-black.svg', true, false, 43),
  ('mailgun',         'Mailgun',                                         'email',              '{}',                   'public_documented',    'https://documentation.mailgun.com/', 'Documentation développeur publique (API REST v3). Free tier 100 emails/jour.',    ARRAY['https://documentation.mailgun.com/'], CURRENT_DATE, 'Courriels transactionnels',                              'https://cdn.simpleicons.org/mailgun/C22026', true, false, 44),
  -- FX
  ('ecb',             'European Central Bank (ECB)',                     'reference',          '{}',                   'public_documented',    'https://data.ecb.europa.eu/',  'API publique documentée par la BCE (SDMX/XML), sans authentification.',                ARRAY['https://data.ecb.europa.eu/'], CURRENT_DATE, 'Taux de référence BCE',                                'https://upload.wikimedia.org/wikipedia/commons/thumb/c/cb/Logo_European_Central_Bank.svg/500px-Logo_European_Central_Bank.svg.png', true,  true,  50),
  ('openexchange',    'OpenExchangeRates',                               'reference',          '{}',                   'public_documented',    'https://openexchangerates.org/','API publique documentée, free tier 1 000 req/mois.',                                    ARRAY['https://openexchangerates.org/'], CURRENT_DATE, 'Taux de change temps réel',                            'https://kinlane-images.s3.amazonaws.com/shared/apis-json/icons/open-exchange-rates.png', true,  true,  51)
ON CONFLICT (code) DO NOTHING;

-- ─── Plans tarifaires free (tous les providers messaging) ──────────────────
INSERT INTO integration_plans (
  provider_id, code, name, description,
  price_amount, price_currency, billing_interval,
  trial_days, included_capabilities, is_active, sort_order
)
SELECT p.id, 'free', 'Gratuit',
       'Offre de base, sans frais, pour démarrer avec ' || p.name,
       0, 'XAF', 'monthly', 0,
       CASE p.code
         WHEN 'sendgrid'         THEN ARRAY['messaging.email.send']
         WHEN 'resend'           THEN ARRAY['messaging.email.send']
         WHEN 'mailgun'          THEN ARRAY['messaging.email.send']
         WHEN 'africas_talking'  THEN ARRAY['messaging.sms.send']
         WHEN 'twilio'           THEN ARRAY['messaging.sms.send']
         WHEN 'ecb'              THEN ARRAY['fx.rates.fetch']
         WHEN 'openexchange'     THEN ARRAY['fx.rates.fetch']
         WHEN 'mtn_momo_cm'      THEN ARRAY['payment.collect','payment.status']
         WHEN 'orange_money_cm'  THEN ARRAY['payment.collect','payment.status']
         WHEN 'cm_dgi_atom'      THEN ARRAY['tax.declaration.submit','tax.declaration.status']
         ELSE '{}'
       END,
       true, 10
FROM integration_providers p
WHERE p.is_public = true
  AND NOT EXISTS (
    SELECT 1 FROM integration_plans ip
    WHERE ip.provider_id = p.id AND ip.code = 'free'
  );

-- ─── Permissions ───────────────────────────────────────────────────────────
INSERT INTO permissions (code, scope_kind, description) VALUES
  ('organization.read', 'organization', 'Consulter le profil et les paramètres de l''organisation'),
  ('organization.update', 'organization', 'Modifier le profil et les paramètres de l''organisation'),
  ('members.read', 'organization', 'Consulter les membres et leurs accès'),
  ('members.manage', 'organization', 'Inviter, modifier et révoquer des membres'),
  ('accounting.read', 'organization', 'Consulter les opérations comptables'),
  ('accounting.write', 'organization', 'Créer et modifier des brouillons d''opérations'),
  ('accounting.validate', 'organization', 'Valider des opérations'),
  ('accounting.correct', 'organization', 'Corriger ou annuler des opérations validées'),
  ('accounting.close_period', 'organization', 'Clôturer une période comptable'),
  ('parties.read', 'organization', 'Consulter clients et fournisseurs'),
  ('parties.write', 'organization', 'Créer et modifier clients et fournisseurs'),
  ('documents.read', 'organization', 'Consulter les pièces justificatives'),
  ('documents.write', 'organization', 'Déposer et rattacher des pièces justificatives'),
  ('invoices.read', 'organization', 'Consulter devis, factures et avoirs'),
  ('invoices.write', 'organization', 'Créer et modifier des brouillons de factures'),
  ('invoices.issue', 'organization', 'Émettre, envoyer et annuler des factures'),
  ('tax.read', 'organization', 'Consulter obligations et estimations'),
  ('tax.calculate', 'organization', 'Lancer un calcul fiscal'),
  ('declarations.read', 'organization', 'Consulter les dossiers de déclaration'),
  ('declarations.prepare', 'organization', 'Préparer un dossier de déclaration'),
  ('declarations.approve', 'organization', 'Approuver un dossier de déclaration'),
  ('declarations.submit', 'organization', 'Demander la transmission d''une déclaration'),
  ('payments.read', 'organization', 'Consulter les paiements et reçus'),
  ('payments.initiate', 'organization', 'Initier un paiement'),
  ('audit.read', 'organization', 'Consulter le journal d''audit de l''organisation'),
  ('integrations.manage', 'organization', 'Installer, configurer et désinstaller des applications et connecteurs de l''organisation'),
  ('payroll.read', 'organization', 'Consulter le registre du personnel et les paies'),
  ('payroll.write', 'organization', 'Saisir et finaliser les paies'),
  ('platform.manage_users', 'platform', 'Gérer les comptes utilisateurs et leur état'),
  ('platform.manage_references', 'platform', 'Gérer les référentiels non fiscaux'),
  ('platform.validate_rules', 'platform', 'Valider les jeux de règles fiscales'),
  ('platform.handle_support', 'platform', 'Traiter les demandes d''assistance (données masquées)'),
  ('platform.read_audit', 'platform', 'Consulter le journal d''audit de la plateforme'),
  ('platform.manage_anomalies', 'platform', 'Traiter les anomalies signalées'),
  ('platform.manage_integrations', 'platform', 'Configurer les connexions d''intégration'),
  ('platform.review_apps', 'platform', 'Examiner, publier et suspendre les applications du catalogue'),
  ('marketplace.read', 'organization', 'Consulter le catalogue, les catégories et les attributs de l''organisation'),
  ('marketplace.write', 'organization', 'Créer et modifier le catalogue (produits, catégories, attributs, images)'),
  ('marketplace.publish', 'organization', 'Publier ou dépublier l''organisation dans la marketplace'),
  ('platform.manage_marketplace', 'platform', 'Mettre en avant ou retirer des organisations de la marketplace')
ON CONFLICT (code) DO NOTHING;

-- ─── Rôles ─────────────────────────────────────────────────────────────────
INSERT INTO roles (code, label, scope_kind) VALUES
  ('org_owner', 'Propriétaire / représentant', 'organization'),
  ('org_admin', 'Administrateur de l''organisation', 'organization'),
  ('accountant', 'Comptable / mandataire', 'organization'),
  ('preparer', 'Collaborateur préparateur', 'organization'),
  ('approver', 'Approbateur', 'organization'),
  ('viewer', 'Lecture seule', 'organization'),
  ('platform_admin', 'Administrateur GUC', 'platform'),
  ('rules_validator', 'Validateur de règles fiscales', 'platform'),
  ('support_agent', 'Agent de support', 'platform')
ON CONFLICT DO NOTHING;

-- ─── Scopes API ────────────────────────────────────────────────────────────
INSERT INTO api_scopes (code, description, permission_code, is_sensitive)
SELECT v.code, v.description, v.permission_code, v.is_sensitive
FROM (VALUES
  ('read_profile', 'Consulter le profil de l''organisation', 'organization.read', false),
  ('write_profile', 'Modifier le profil de l''organisation', 'organization.update', true),
  ('read_accounting', 'Consulter les opérations comptables', 'accounting.read', false),
  ('write_accounting', 'Créer et modifier des opérations comptables', 'accounting.write', true),
  ('read_invoices', 'Consulter les factures', 'invoices.read', false),
  ('write_invoices', 'Créer et modifier des factures', 'invoices.write', true),
  ('read_tax', 'Consulter les informations fiscales', 'tax.read', false),
  ('read_declarations', 'Consulter les déclarations', 'declarations.read', false),
  ('write_declarations', 'Préparer des déclarations', 'declarations.prepare', true),
  ('read_payments', 'Consulter les paiements', 'payments.read', false),
  ('write_payments', 'Initier des paiements', 'payments.initiate', true),
  ('read_parties', 'Consulter clients et fournisseurs', 'parties.read', false),
  ('write_parties', 'Créer et modifier clients et fournisseurs', 'parties.write', true)
) AS v(code, description, permission_code, is_sensitive)
ON CONFLICT (code) DO NOTHING;

-- ─── Topics webhook ────────────────────────────────────────────────────────
INSERT INTO webhook_topics (code, description, required_scope) VALUES
  ('invoices/issued', 'Une facture a été émise', 'read_invoices'),
  ('invoices/cancelled', 'Une facture a été annulée', 'read_invoices'),
  ('accounting/validated', 'Une écriture comptable a été validée', 'read_accounting'),
  ('declarations/accepted', 'Une déclaration a été acceptée', 'read_declarations'),
  ('app/uninstalled', 'Une application a été désinstallée', 'read_profile')
ON CONFLICT (code) DO NOTHING;

-- ─── Attribution des permissions aux rôles ─────────────────────────────────
-- org_owner : toutes les permissions organisation
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code FROM roles r JOIN permissions p ON p.scope_kind = 'organization'
WHERE r.code = 'org_owner' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- org_admin : toutes sauf submit/initiate
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code FROM roles r JOIN permissions p ON p.scope_kind = 'organization' AND p.code NOT IN ('declarations.submit', 'payments.initiate')
WHERE r.code = 'org_admin' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- accountant
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, v.code FROM roles r
JOIN (VALUES
  ('organization.read'), ('accounting.read'), ('accounting.write'), ('accounting.validate'), ('accounting.correct'), ('accounting.close_period'),
  ('parties.read'), ('parties.write'), ('documents.read'), ('documents.write'), ('invoices.read'), ('invoices.write'), ('invoices.issue'),
  ('tax.read'), ('tax.calculate'), ('declarations.read'), ('declarations.prepare'), ('payroll.read'), ('payroll.write'),
  ('marketplace.read'), ('marketplace.write'), ('marketplace.publish')
) AS v(code) ON true
WHERE r.code = 'accountant' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- preparer
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, v.code FROM roles r
JOIN (VALUES
  ('organization.read'), ('accounting.read'), ('accounting.write'), ('parties.read'), ('parties.write'), ('documents.read'), ('documents.write'),
  ('invoices.read'), ('invoices.write'), ('tax.read'), ('tax.calculate'), ('declarations.read'), ('declarations.prepare'),
  ('marketplace.read'), ('marketplace.write')
) AS v(code) ON true
WHERE r.code = 'preparer' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- approver
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, v.code FROM roles r
JOIN (VALUES
  ('organization.read'), ('accounting.read'), ('invoices.read'), ('tax.read'), ('declarations.read'), ('declarations.approve'), ('payments.read')
) AS v(code) ON true
WHERE r.code = 'approver' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- viewer : tous les .read sauf audit.read
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code FROM roles r JOIN permissions p ON p.scope_kind = 'organization' AND p.code LIKE '%.read' AND p.code <> 'audit.read'
WHERE r.code = 'viewer' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- platform_admin
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, v.code FROM roles r
JOIN (VALUES ('platform.manage_users'), ('platform.manage_references'), ('platform.manage_integrations'), ('platform.read_audit'), ('platform.manage_anomalies'), ('platform.review_apps'), ('platform.manage_marketplace'), ('platform.validate_rules'), ('platform.handle_support')) AS v(code) ON true
WHERE r.code = 'platform_admin' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- rules_validator
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, 'platform.validate_rules' FROM roles r WHERE r.code = 'rules_validator' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- support_agent
INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, 'platform.handle_support' FROM roles r WHERE r.code = 'support_agent' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- ─── Transitions d'état ────────────────────────────────────────────────────
INSERT INTO state_transitions (entity, from_state, to_state) VALUES
  ('accounting_entry', 'draft', 'validated'),
  ('accounting_entry', 'draft', 'cancelled'),
  ('accounting_entry', 'validated', 'corrected'),
  ('accounting_entry', 'validated', 'cancelled'),
  ('invoice', 'draft', 'issued'),
  ('invoice', 'draft', 'cancelled'),
  ('invoice', 'issued', 'cancelled'),
  ('invoice_payment', 'pending_confirmation', 'confirmed'),
  ('invoice_payment', 'pending_confirmation', 'failed'),
  ('invoice_payment', 'confirmed', 'reversed'),
  ('payment_attempt', 'created', 'pending'),
  ('payment_attempt', 'created', 'failed'),
  ('payment_attempt', 'created', 'expired'),
  ('payment_attempt', 'pending', 'succeeded'),
  ('payment_attempt', 'pending', 'failed'),
  ('payment_attempt', 'pending', 'expired'),
  ('payment_attempt', 'succeeded', 'refunded'),
  ('declaration_case', 'draft', 'prepared'),
  ('declaration_case', 'draft', 'cancelled'),
  ('declaration_case', 'prepared', 'draft'),
  ('declaration_case', 'prepared', 'awaiting_review'),
  ('declaration_case', 'prepared', 'ready'),
  ('declaration_case', 'prepared', 'cancelled'),
  ('declaration_case', 'awaiting_review', 'ready'),
  ('declaration_case', 'awaiting_review', 'draft'),
  ('declaration_case', 'ready', 'submitting'),
  ('declaration_case', 'ready', 'draft'),
  ('declaration_case', 'submitting', 'submitted'),
  ('declaration_case', 'submitting', 'error'),
  ('declaration_case', 'submitted', 'accepted'),
  ('declaration_case', 'submitted', 'rejected'),
  ('declaration_case', 'submitted', 'error'),
  ('declaration_case', 'rejected', 'draft'),
  ('declaration_case', 'error', 'submitting'),
  ('declaration_case', 'error', 'draft'),
  ('tax_rule_set', 'draft', 'in_validation'),
  ('tax_rule_set', 'in_validation', 'draft'),
  ('tax_rule_set', 'in_validation', 'validated'),
  ('tax_rule_set', 'validated', 'retired'),
  ('organization_verification', 'to_complete', 'in_verification'),
  ('organization_verification', 'in_verification', 'verified'),
  ('organization_verification', 'in_verification', 'to_correct'),
  ('organization_verification', 'to_correct', 'in_verification'),
  ('organization_verification', 'verified', 'in_verification'),
  ('organization_verification', 'to_complete', 'suspended'),
  ('organization_verification', 'in_verification', 'suspended'),
  ('organization_verification', 'to_correct', 'suspended'),
  ('organization_verification', 'verified', 'suspended'),
  ('organization_verification', 'suspended', 'in_verification'),
  ('support_ticket', 'open', 'waiting_user'),
  ('support_ticket', 'open', 'resolved'),
  ('support_ticket', 'waiting_user', 'open'),
  ('support_ticket', 'waiting_user', 'resolved'),
  ('support_ticket', 'resolved', 'open'),
  ('app_listing', 'draft', 'in_review'),
  ('app_listing', 'in_review', 'draft'),
  ('app_listing', 'in_review', 'published'),
  ('app_listing', 'published', 'suspended'),
  ('app_listing', 'suspended', 'published'),
  ('app_listing', 'published', 'retired'),
  ('app_listing', 'suspended', 'retired'),
  ('app_installation', 'pending', 'active'),
  ('app_installation', 'active', 'suspended'),
  ('app_installation', 'suspended', 'active'),
  ('app_installation', 'pending', 'uninstalled'),
  ('app_installation', 'active', 'uninstalled'),
  ('app_installation', 'suspended', 'uninstalled'),
  ('journal_entry', 'draft', 'posted'),
  ('journal_entry', 'posted', 'reversed'),
  ('import_batch', 'uploaded', 'validated'),
  ('import_batch', 'uploaded', 'failed'),
  ('import_batch', 'uploaded', 'cancelled'),
  ('import_batch', 'validated', 'applied'),
  ('import_batch', 'validated', 'failed'),
  ('import_batch', 'validated', 'cancelled'),
  ('account_plan', 'draft', 'validated'),
  ('account_plan', 'validated', 'retired'),
  ('payroll_run', 'draft', 'finalized'),
  ('payroll_run', 'draft', 'cancelled'),
  ('payroll_run', 'finalized', 'cancelled')
ON CONFLICT DO NOTHING;



-- ═══════════════════════════════════════════════════════════════════════════
-- SEED COMPLET — Intégrations système, plans, fallbacks et paiements
--
-- Objectif : rendre opérationnels TOUS les flux système (OTP, password-reset,
-- welcome, sync FX) et préparer le user-mode (plans free) et les paiements.
--
-- ⚠️ Idempotent : WHERE NOT EXISTS partout (NULL≠NULL sur integration_routes).
-- ⚠️ Exécuter dans l'ordre 1 → 7. Le bloc 8 documente le provisionnement Vault.
-- ⚠️ `integration_kind` contient déjà 'reference' (ajouté par l'utilisateur).
-- ═══════════════════════════════════════════════════════════════════════════

SET search_path = public, extensions;

-- ─────────────────────────────────────────────────────────────────────────
-- 1. PROVIDERS MANQUANTS (avec branding complet)
-- ─────────────────────────────────────────────────────────────────────────
INSERT INTO integration_providers (
  code, name, kind, country_codes, api_availability, docs_url,
  evidence_note, evidence_urls, verified_on,
  short_summary, description, logo_url,
  is_public, is_featured, sort_order
) VALUES
  -- Email fallbacks
  ('resend', 'Resend', 'email', '{}'::char(2)[], 'public_documented',
   'https://resend.com/docs',
   'Documentation développeur publique (API REST v1). Free tier 3 000 emails/mois.',
   ARRAY['https://resend.com/docs'], CURRENT_DATE,
   'Courriels transactionnels modernes',
   'API email moderne avec templates React Email, free tier 3 000 emails/mois.',
   'https://cdn.resend.com/brand/resend-icon-black.svg',
   true, false, 43),
  ('mailgun', 'Mailgun', 'email', '{}'::char(2)[], 'public_documented',
   'https://documentation.mailgun.com/',
   'Documentation développeur publique (API REST v3). Free tier 100 emails/jour.',
   ARRAY['https://documentation.mailgun.com/'], CURRENT_DATE,
   'Courriels transactionnels',
   'API email avec validation et analytics. Free tier 100 emails/jour.',
   'https://cdn.simpleicons.org/mailgun/C22026',
   true, false, 44),
  -- FX rates
  ('ecb', 'European Central Bank (ECB)', 'reference',
   '{}'::char(2)[], 'public_documented', 'https://data.ecb.europa.eu/',
   'API publique documentée par la BCE (SDMX/XML), sans authentification.',
   ARRAY['https://data.ecb.europa.eu/'], CURRENT_DATE,
   'Taux de référence BCE',
   'Taux de change officiels de la Banque Centrale Européenne (EUR base).',
   'https://upload.wikimedia.org/wikipedia/commons/thumb/c/cb/Logo_European_Central_Bank.svg/720px-Logo_European_Central_Bank.svg.png',
   true, true, 50),
  ('openexchange', 'OpenExchangeRates', 'reference',
   '{}'::char(2)[], 'public_documented', 'https://openexchangerates.org/',
   'API publique documentée, free tier 1 000 req/mois.',
   ARRAY['https://openexchangerates.org/'], CURRENT_DATE,
   'Taux de change temps réel',
   'Taux de change pour 200+ devises, mises à jour horaires. Free tier 1 000 req/mois.',
   'https://openexchangerates.org/favicon.ico',
   true, true, 51)
ON CONFLICT (code) DO NOTHING;

-- ─────────────────────────────────────────────────────────────────────────
-- 2. CONNEXIONS PRODUCTION (enabled + access_confirmed + evidence)
-- ─────────────────────────────────────────────────────────────────────────
INSERT INTO integration_connections (
  code, kind, environment, label, is_enabled,
  base_url, secret_reference, access_confirmed, evidence_reference,
  provider_id, country_code, is_primary, sort_order
)
SELECT
  v.code, v.kind::integration_kind,
  'production'::integration_environment,
  v.label, true,
  v.base_url, v.secret_reference, true, v.evidence_reference,
  p.id, NULL, v.is_primary, v.sort_order
FROM (VALUES
  -- Email
  ('sendgrid_production', 'sendgrid', 'email', 'SendGrid — Production',
   'https://api.sendgrid.com', NULL,
   'Documentation https://docs.sendgrid.com/ — API v3 publique', true, 10),
  ('resend_production', 'resend', 'email', 'Resend — Production',
   'https://api.resend.com', NULL,
   'Documentation https://resend.com/docs — API publique', false, 20),
  ('mailgun_production', 'mailgun', 'email', 'Mailgun — Production',
   'https://api.mailgun.net', NULL,
   'Documentation https://documentation.mailgun.com/ — API publique', false, 30),
  -- SMS
  ('africas_talking_production', 'africas_talking', 'sms',
   'Africa''s Talking — Production',
   'https://api.africastalking.com',
   NULL,
   'Documentation https://developers.africastalking.com/ — API publique', true, 40),
  ('twilio_production', 'twilio', 'sms', 'Twilio — Production',
   'https://api.twilio.com', NULL,
   'Documentation https://www.twilio.com/docs — API publique', false, 50),
  -- FX
  ('ecb_production', 'ecb', 'reference', 'ECB — Production',
   'https://data-api.ecb.europa.eu', NULL,
   'API publique sans authentification', true, 60),
  ('openexchange_production', 'openexchange', 'reference',
   'OpenExchangeRates — Production',
   'https://openexchangerates.org', NULL,
   'Documentation https://openexchangerates.org/ — API publique avec appId', false, 70)
) AS v(code, provider_code, kind, label, base_url, secret_reference,
       evidence_reference, is_primary, sort_order)
JOIN integration_providers p ON p.code = v.provider_code
WHERE NOT EXISTS (
  SELECT 1 FROM integration_connections c WHERE c.code = v.code
);

-- 4. Recréer les capabilities (via code, jamais via UUID figé)
INSERT INTO integration_capabilities (
  connection_id, capability_code, mode, is_enabled,
  timeout_ms, max_retries, breaker_threshold, breaker_cooldown_seconds
)
SELECT
  c.id, v.capability_code, v.mode::integration_mode, v.is_enabled,
  v.timeout_ms, v.max_retries, v.breaker_threshold, v.breaker_cooldown_seconds
FROM (VALUES
  ('sendgrid_production',         'messaging.email.send', 'live', true,  10000, 2, 5, 60),
  ('resend_production',           'messaging.email.send', 'disabled', false, 10000, 2, 5, 60),
  ('mailgun_production',          'messaging.email.send', 'disabled', false, 10000, 2, 5, 60),
  ('africas_talking_production',  'messaging.sms.send',   'live', true,  10000, 2, 5, 60),
  ('twilio_production',           'messaging.sms.send',   'live', true,  10000, 2, 5, 60),
  ('ecb_production',              'fx.rates.fetch',       'live', true,  15000, 2, 5, 300),
  ('openexchange_production',     'fx.rates.fetch',       'live', true,  15000, 2, 5, 300)
) AS v(connection_code, capability_code, mode, is_enabled, timeout_ms, max_retries, breaker_threshold, breaker_cooldown_seconds)
JOIN integration_connections c ON c.code = v.connection_code
ON CONFLICT (connection_id, capability_code) DO UPDATE SET
  mode = EXCLUDED.mode,
  is_enabled = EXCLUDED.is_enabled,
  timeout_ms = EXCLUDED.timeout_ms,
  max_retries = EXCLUDED.max_retries,
  breaker_threshold = EXCLUDED.breaker_threshold,
  breaker_cooldown_seconds = EXCLUDED.breaker_cooldown_seconds;



-- ─────────────────────────────────────────────────────────────────────────
-- 5. PLANS FREE (user-mode) — TOUS les providers messaging
-- ─────────────────────────────────────────────────────────────────────────
INSERT INTO integration_plans (
  provider_id, code, name, description,
  price_amount, price_currency, billing_interval,
  trial_days, included_capabilities, is_active, sort_order
)
SELECT p.id, 'free', 'Gratuit',
       'Offre de base, sans frais, pour démarrer avec ' || p.name,
       0, 'XAF', 'monthly', 0,
       CASE p.code
         WHEN 'sendgrid'         THEN ARRAY['messaging.email.send']
         WHEN 'resend'           THEN ARRAY['messaging.email.send']
         WHEN 'mailgun'          THEN ARRAY['messaging.email.send']
         WHEN 'africas_talking'  THEN ARRAY['messaging.sms.send']
         WHEN 'twilio'           THEN ARRAY['messaging.sms.send']
         WHEN 'ecb'              THEN ARRAY['fx.rates.fetch']
         WHEN 'openexchange'     THEN ARRAY['fx.rates.fetch']
         ELSE '{}'
       END,
       true, 10
FROM integration_providers p
WHERE p.is_public = true
  AND NOT EXISTS (
    SELECT 1 FROM integration_plans ip
    WHERE ip.provider_id = p.id AND ip.code = 'free'
  );

-- ─────────────────────────────────────────────────────────────────────────
-- 6. PAYMENT PROVIDERS
-- ─────────────────────────────────────────────────────────────────────────
INSERT INTO payment_providers (
  code, name, kind, is_enabled, is_sandbox,
  supported_countries, supported_currencies, integration_provider_id
)
SELECT v.code, v.name, v.kind::provider_kind, v.is_enabled, v.is_sandbox,
       v.countries, v.currencies, ip.id
FROM (VALUES
  -- MTN MoMo (Cameroon)
  ('mtn_momo_cm', 'MTN Mobile Money Cameroun', 'mobile_money', true, false,
   ARRAY['CM']::char(2)[], ARRAY['XAF']::char(3)[]),
  -- Orange Money (Cameroon)
  ('orange_money_cm', 'Orange Money Cameroun', 'mobile_money', true, false,
   ARRAY['CM']::char(2)[], ARRAY['XAF']::char(3)[]),
  -- GIMAC (CEMAC interbank)
  ('gimac', 'GIMAC', 'bank', false, false,
   ARRAY['CM','GA','CG','TD','CF','GQ']::char(2)[], ARRAY['XAF']::char(3)[]),
  -- Campost Money (Cameroon postal)
  ('campost_mobile', 'Campost Mobile Money', 'mobile_money', false, false,
   ARRAY['CM']::char(2)[], ARRAY['XAF']::char(3)[])
) AS v(code, name, kind, is_enabled, is_sandbox, countries, currencies)
JOIN integration_providers ip ON ip.code = v.code
WHERE NOT EXISTS (
  SELECT 1 FROM payment_providers pp WHERE pp.code = v.code
);

-- ─────────────────────────────────────────────────────────────────────────
-- 7. VÉRIFICATION POST-SEED
-- ─────────────────────────────────────────────────────────────────────────
-- 7a. Providers (doit retourner 8 lignes : sendgrid, resend, mailgun,
--      africas_talking, twilio, ecb, openexchange + les existants)
SELECT code, name, kind, logo_url IS NOT NULL AS has_logo
FROM integration_providers
WHERE code IN ('sendgrid','resend','mailgun','africas_talking','twilio','ecb','openexchange')
ORDER BY code;

-- 7b. Connexions (7 lignes, toutes access_confirmed=true)
SELECT c.code, c.is_enabled, c.access_confirmed, ic.capability_code, ic.mode
FROM integration_connections c
LEFT JOIN integration_capabilities ic ON ic.connection_id = c.id
WHERE c.code IN (
  'sendgrid_production','resend_production','mailgun_production',
  'africas_talking_production','twilio_production','ecb_production','openexchange_production'
)
ORDER BY c.code, ic.capability_code;

-- 7c. Routes (SendGrid + repli email, 2 fournisseurs SMS + repli, 2 FX + repli)
SELECT r.capability_code, r.priority, c.code AS connection_code,
       r.fallback_kind, r.route_scope
FROM integration_routes r
LEFT JOIN integration_capabilities ic ON ic.id = r.capability_id
LEFT JOIN integration_connections c ON c.id = ic.connection_id
WHERE r.organization_id IS NULL AND r.country_code IS NULL
ORDER BY r.capability_code, r.priority;

-- 7d. Plans free (doit couvrir les 7 providers messaging)
SELECT p.code AS provider, ip.code AS plan_code, ip.included_capabilities
FROM integration_plans ip
JOIN integration_providers p ON p.id = ip.provider_id
WHERE ip.code = 'free'
ORDER BY p.code;

-- 7e. Payment providers (4 lignes)
SELECT code, name, kind, is_enabled, is_sandbox
FROM payment_providers
ORDER BY code;


-- ============================================================================
-- SEED — VALIDATEURS FISCAUX NATIONAUX
-- 2 validateurs par pays CEMAC (CM, CG, GA, TD, CF, GQ) = 12 utilisateurs
-- Chacun lié au rôle `rules_validator` avec `tax_scope_country_code` défini.
-- Idempotent : réexécutable sans créer de doublon.
-- ============================================================================

SET LOCAL search_path = public, extensions;

-- ════════════════════════════════════════════════════════════════════════════
-- 1. CRÉATION DES 12 UTILISATEURS VALIDATEURS
-- ════════════════════════════════════════════════════════════════════════════
-- ⚠️ Password hash réutilisé depuis `rules@guc.cm` (même politique).
--    ⚠️ Changer les mots de passe après le seed via l'endpoint admin
--       `/v1/platform/users/:id/reset-password` (ou flow forgot-password).

INSERT INTO public.users (
  id, full_name, email, email_verified_at,
  phone_e164, phone_verified_at, password_hash,
  status, locale, failed_login_count, locked_until,
  last_login_at, password_changed_at, anonymized_at,
  created_at, updated_at, identity_provider, identity_subject
) VALUES
  -- ─── Cameroun ────────────────────────────────────────────────────────
  ('c1c1c1c1-1111-4111-8111-000000000001',
   'Validateur Fiscal Cameroun 1', 'validator-cm-1@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),
  ('c1c1c1c1-1111-4111-8111-000000000002',
   'Validateur Fiscal Cameroun 2', 'validator-cm-2@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),

  -- ─── Congo ───────────────────────────────────────────────────────────
  ('c2c2c2c2-2222-4222-8222-000000000001',
   'Validateur Fiscal Congo 1', 'validator-cg-1@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),
  ('c2c2c2c2-2222-4222-8222-000000000002',
   'Validateur Fiscal Congo 2', 'validator-cg-2@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),

  -- ─── Gabon ───────────────────────────────────────────────────────────
  ('c3c3c3c3-3333-4333-8333-000000000001',
   'Validateur Fiscal Gabon 1', 'validator-ga-1@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),
  ('c3c3c3c3-3333-4333-8333-000000000002',
   'Validateur Fiscal Gabon 2', 'validator-ga-2@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),

  -- ─── Tchad ───────────────────────────────────────────────────────────
  ('c4c4c4c4-4444-4444-8444-000000000001',
   'Validateur Fiscal Tchad 1', 'validator-td-1@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),
  ('c4c4c4c4-4444-4444-8444-000000000002',
   'Validateur Fiscal Tchad 2', 'validator-td-2@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),

  -- ─── République Centrafricaine ───────────────────────────────────────
  ('c5c5c5c5-5555-4555-8555-000000000001',
   'Validateur Fiscal RCA 1', 'validator-cf-1@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),
  ('c5c5c5c5-5555-4555-8555-000000000002',
   'Validateur Fiscal RCA 2', 'validator-cf-2@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'fr', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),

  -- ─── Guinée Équatoriale ──────────────────────────────────────────────
  ('c6c6c6c6-6666-4666-8666-000000000001',
   'Validateur Fiscal GQ 1', 'validator-gq-1@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'es', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL),
  ('c6c6c6c6-6666-4666-8666-000000000002',
   'Validateur Fiscal GQ 2', 'validator-gq-2@guc.cm', now(),
   NULL, NULL,
   '$argon2id$v=19$m=19456,t=2,p=1$wSAeJlVZ1s7Yp1Mgr7uPFg$OuUDbH+Tbza06V6ltWh8PaFk226sx6laJq0fvcLMitQ',
   'active', 'es', 0, NULL, NULL, NULL, NULL, now(), now(), NULL, NULL)
ON CONFLICT (id) DO NOTHING;

-- ════════════════════════════════════════════════════════════════════════════
-- 2. ASSIGNATION DU RÔLE `rules_validator` AVEC SCOPE PAYS
-- ════════════════════════════════════════════════════════════════════════════
-- ⚠️ Le trigger `validate_platform_tax_scope_assignment` vérifie :
--    - le rôle a bien `platform.validate_rules` ;
--    - le pays cible est `is_enabled = true`.
--    Les deux conditions sont satisfaites (rules_validator + countries).

INSERT INTO public.platform_role_assignments (
  id, user_id, role_id, reason, granted_by, granted_at,
  revoked_at, revoked_by, tax_scope_country_code
)
SELECT
  gen_random_uuid(),
  v.user_id,
  (SELECT id FROM public.roles
    WHERE code = 'rules_validator' AND organization_id IS NULL LIMIT 1),
  'Validateur fiscal national — seed ' || v.country_code,
  '5b2c651f-58ab-4083-9286-0d50a5323f01'::uuid,
  now(),
  NULL,
  NULL,
  v.country_code
FROM (VALUES
  ('c1c1c1c1-1111-4111-8111-000000000001'::uuid, 'CM'),
  ('c1c1c1c1-1111-4111-8111-000000000002'::uuid, 'CM'),
  ('c2c2c2c2-2222-4222-8222-000000000001'::uuid, 'CG'),
  ('c2c2c2c2-2222-4222-8222-000000000002'::uuid, 'CG'),
  ('c3c3c3c3-3333-4333-8333-000000000001'::uuid, 'GA'),
  ('c3c3c3c3-3333-4333-8333-000000000002'::uuid, 'GA'),
  ('c4c4c4c4-4444-4444-8444-000000000001'::uuid, 'TD'),
  ('c4c4c4c4-4444-4444-8444-000000000002'::uuid, 'TD'),
  ('c5c5c5c5-5555-4555-8555-000000000001'::uuid, 'CF'),
  ('c5c5c5c5-5555-4555-8555-000000000002'::uuid, 'CF'),
  ('c6c6c6c6-6666-4666-8666-000000000001'::uuid, 'GQ'),
  ('c6c6c6c6-6666-4666-8666-000000000002'::uuid, 'GQ')
) AS v(user_id, country_code)
WHERE NOT EXISTS (
  SELECT 1 FROM public.platform_role_assignments pra
  WHERE pra.user_id = v.user_id
    AND pra.role_id = (SELECT id FROM public.roles
                        WHERE code = 'rules_validator' AND organization_id IS NULL LIMIT 1)
    AND pra.revoked_at IS NULL
);

-- ════════════════════════════════════════════════════════════════════════════
-- 3. VÉRIFICATION
-- ════════════════════════════════════════════════════════════════════════════

-- 3.1 Les 12 validateurs avec leur scope pays
SELECT
  pra.tax_scope_country_code AS country,
  u.email,
  u.full_name,
  r.code                    AS role,
  pra.granted_at
FROM public.platform_role_assignments pra
JOIN public.users u ON u.id = pra.user_id
JOIN public.roles r ON r.id = pra.role_id
WHERE pra.revoked_at IS NULL
  AND r.code = 'rules_validator'
ORDER BY pra.tax_scope_country_code NULLS LAST, u.email;

-- 3.2 Comptage par pays (doit retourner 6 lignes × count = 2)
SELECT
  tax_scope_country_code,
  COUNT(*) AS validators
FROM public.platform_role_assignments
WHERE revoked_at IS NULL
  AND tax_scope_country_code IS NOT NULL
GROUP BY tax_scope_country_code
ORDER BY tax_scope_country_code;


-- ─────────────────────────────────────────────────────────────────────────
-- 8. CONFIGURATION VAULT DES CONNEXIONS DE PROVIDERS
-- ─────────────────────────────────────────────────────────────────────────
-- Les UUIDs de Vault sont générés par `vault.create_secret`; ils ne peuvent
-- pas être choisis à l'avance. Ne pas inscrire d'UUID fictif dans les seeds.
-- Chaque commande ci-dessous crée une valeur JSON, met à jour la connexion
-- correspondante avec sa référence opaque, puis retourne cette référence.
--
-- Remplacer tous les marqueurs `REPLACE_*` par les valeurs du compte
-- fournisseur. Ne jamais coller de credentials réels dans un fichier SQL,
-- un seed, une migration, un dépôt Git ou une sortie de terminal.
--
-- | Code connexion | Provider | Contenu JSON attendu | Provisionnement |
-- |----------------|----------|----------------------|-----------------|
-- | sendgrid_production | SendGrid | apiKey, defaultFrom, webhookPublicKey | requis |
-- | resend_production | Resend | aucun format actif | non disponible : adaptateur stub |
-- | mailgun_production | Mailgun | aucun format actif | non disponible : adaptateur stub |
-- | africas_talking_production | Africa's Talking | username, apiKey, senderId | requis |
-- | twilio_production | Twilio | accountSid, authToken, fromNumber | requis |
-- | ecb_production | ECB | aucun secret (API publique) | inutile |
-- | openexchange_production | OpenExchangeRates | appId | requis |
--
-- `defaultFrom` accepte soit une adresse string, soit {email, name}.
-- Les champs `senderId`, `fromNumber`, `domain` et les clés webhook restent
-- dans le secret propre à la connexion, jamais dans l'environnement.
--
-- Chaque bloc ci-dessous est à exécuter séparément dans l'éditeur SQL
-- privilégié Supabase. Remplacer les valeurs REPLACE_* localement avant
-- l'exécution; ces exemples ne contiennent aucun credential réel.
--
-- SendGrid — API key, expéditeur par défaut et clé publique de webhook :
-- DO $$
-- DECLARE v_id uuid;
-- BEGIN
--   v_id := vault.create_secret(
--     '{"apiKey":"REPLACE_SENDGRID_API_KEY","defaultFrom":{"email":"no-reply@guc.cm","name":"GUC"},"webhookPublicKey":"REPLACE_SENDGRID_WEBHOOK_PUBLIC_KEY"}',
--     'sendgrid_production',
--     'SendGrid transactionnel'
--   );
--   UPDATE public.integration_connections
--      SET secret_reference = 'vault://' || v_id::text
--    WHERE code = 'sendgrid_production';
--   IF NOT FOUND THEN RAISE EXCEPTION 'Connexion SendGrid introuvable'; END IF;
--   RAISE NOTICE 'sendgrid_production secret_reference=vault://%', v_id;
-- END $$;
--
-- Africa's Talking — username, API key et sender ID :
-- DO $$
-- DECLARE v_id uuid;
-- BEGIN
--   v_id := vault.create_secret(
--     '{"username":"REPLACE_AT_USERNAME","apiKey":"REPLACE_AT_API_KEY","senderId":"REPLACE_AT_SENDER_ID"}',
--     'africas_talking_production',
--     'Africa''s Talking SMS'
--   );
--   UPDATE public.integration_connections
--      SET secret_reference = 'vault://' || v_id::text
--    WHERE code = 'africas_talking_production';
--   IF NOT FOUND THEN RAISE EXCEPTION 'Connexion Africa''s Talking introuvable'; END IF;
--   RAISE NOTICE 'africas_talking_production secret_reference=vault://%', v_id;
-- END $$;
--
-- Twilio — Account SID, auth token et numéro expéditeur E.164 :
-- DO $$
-- DECLARE v_id uuid;
-- BEGIN
--   v_id := vault.create_secret(
--     '{"accountSid":"REPLACE_TWILIO_ACCOUNT_SID","authToken":"REPLACE_TWILIO_AUTH_TOKEN","fromNumber":"REPLACE_TWILIO_E164_NUMBER"}',
--     'twilio_production',
--     'Twilio SMS'
--   );
--   UPDATE public.integration_connections
--      SET secret_reference = 'vault://' || v_id::text
--    WHERE code = 'twilio_production';
--   IF NOT FOUND THEN RAISE EXCEPTION 'Connexion Twilio introuvable'; END IF;
--   RAISE NOTICE 'twilio_production secret_reference=vault://%', v_id;
-- END $$;
--
-- OpenExchangeRates — appId :
-- DO $$
-- DECLARE v_id uuid;
-- BEGIN
--   v_id := vault.create_secret(
--     '{"appId":"REPLACE_OPENEXCHANGERATES_APP_ID"}',
--     'openexchange_production',
--     'OpenExchangeRates FX API'
--   );
--   UPDATE public.integration_connections
--      SET secret_reference = 'vault://' || v_id::text
--    WHERE code = 'openexchange_production';
--   IF NOT FOUND THEN RAISE EXCEPTION 'Connexion OpenExchangeRates introuvable'; END IF;
--   RAISE NOTICE 'openexchange_production secret_reference=vault://%', v_id;
-- END $$;
--
-- Resend et Mailgun n'ont pas de secrets à provisionner tant que leurs
-- adaptateurs ne prennent pas en charge l'envoi. ECB est une API publique.
-- `vault.create_secret` génère l'UUID; secret_reference vaut `vault://<uuid>`.
--
-- Après création, vérifier uniquement les références (jamais les valeurs) :
-- SELECT code, secret_reference
--   FROM integration_connections
--  WHERE code IN (
--    'sendgrid_production', 'resend_production', 'mailgun_production',
--    'africas_talking_production', 'twilio_production',
--    'openexchange_production'
--  )
--  ORDER BY code;
--
-- ECB ne requiert ni création Vault ni référence. Les appels authentifiés
-- aux autres adaptateurs nécessitent les secrets correspondants ci-dessus.
