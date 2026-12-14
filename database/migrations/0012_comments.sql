-- =============================================================================
-- Migration 0012 : commentaires initiaux du schéma et des règles métier
-- Prérequis : 0001 à 0011 (objets documentés)
-- Contenu :
--   * descriptions des principales tables et colonnes des domaines initiaux
--   * contexte fonctionnel et sensibilité des données exposées
--   * complétée par la migration 0022 pour couvrir tous les objets
-- =============================================================================
SET LOCAL search_path = public, extensions;

COMMENT ON TABLE users IS 'Compte de connexion d''une personne (UC-01). Ne porte aucune donnée fiscale ni comptable.';
COMMENT ON COLUMN users.email IS 'Courriel normalisé en minuscules. Donnée personnelle. Unique parmi les comptes.';
COMMENT ON COLUMN users.phone_e164 IS 'Téléphone au format E.164. Donnée personnelle. Unique parmi les comptes.';
COMMENT ON COLUMN users.password_hash IS 'Empreinte du mot de passe (algorithme adaptatif, jamais le mot de passe). Nullable tant que la stratégie d''authentification (D-017) n''est pas arrêtée. Secret : jamais journalisé.';
COMMENT ON COLUMN users.status IS 'État du compte. Un compte actif exige un contact vérifié. Un compte anonymisé n''a plus aucune donnée de contact.';
COMMENT ON COLUMN users.failed_login_count IS 'Échecs de connexion consécutifs, base du verrouillage temporaire.';
COMMENT ON COLUMN users.anonymized_at IS 'Date d''anonymisation (effacement des données personnelles en conservant l''identifiant pour l''audit).';
COMMENT ON TABLE user_consents IS 'Preuve des acceptations (conditions d''utilisation, traitement des données) par version de document. Append-only.';
COMMENT ON COLUMN user_consents.document_version IS 'Version du document accepté, pour prouver ce qui a été accepté.';
COMMENT ON TABLE verification_challenges IS 'Codes de vérification de contact, de récupération de compte et d''actions sensibles (UC-01). Le code n''est stocké que sous forme d''empreinte.';
COMMENT ON COLUMN verification_challenges.code_hash IS 'Empreinte du code à usage unique. Secret.';
COMMENT ON COLUMN verification_challenges.attempts IS 'Tentatives de saisie déjà faites. Ne peut dépasser max_attempts.';
COMMENT ON TABLE user_sessions IS 'Sessions ou jetons de rafraîchissement révocables. Alimente aussi l''historique de connexion affiché dans le profil. Hypothèse H-09 (D-017 ouverte).';
COMMENT ON COLUMN user_sessions.token_hash IS 'Empreinte du jeton de session. Secret.';
COMMENT ON COLUMN user_sessions.ip_address IS 'Adresse IP de la session. Donnée personnelle, à purger après la durée de conservation (D-014).';

COMMENT ON TABLE currencies IS 'Devises autorisées. Seule XAF est chargée (D-019 : FCFA uniquement au lancement).';
COMMENT ON COLUMN currencies.minor_unit IS 'Nombre de décimales de la devise (norme ISO 4217). 0 pour XAF.';
COMMENT ON TABLE organizations IS 'Espace de travail d''un contribuable : personne physique (individual) ou entité (legal_entity). Hypothèse H-01 pour D-004 : un seul concept porte profil fiscal et organisation.';
COMMENT ON COLUMN organizations.kind IS 'individual : activité d''une personne physique. legal_entity : société, association, etc.';
COMMENT ON COLUMN organizations.niu IS 'Numéro d''identifiant unique du contribuable. Format volontairement permissif (À CONFIRMER, D-003). Unique parmi les organisations non clôturées.';
COMMENT ON COLUMN organizations.verification_status IS 'Statut interne de vérification du profil. Une saisie ne vaut pas identité officiellement vérifiée.';
COMMENT ON COLUMN organizations.require_declaration_review IS 'Si vrai, toute déclaration exige une approbation par une personne différente du préparateur (principe des quatre yeux). Copié sur chaque dossier à sa création.';
COMMENT ON COLUMN organizations.closed_at IS 'Clôture de l''espace. Les données sont conservées selon la politique de rétention (D-014).';
COMMENT ON TABLE organization_verifications IS 'Historique des vérifications d''identité, de NIU et d''activité avec leur résultat et leur source (UC-02). Append-only.';
COMMENT ON COLUMN organization_verifications.details IS 'Éléments minimisés du contrôle. Ne jamais y mettre de pièce d''identité en clair.';
COMMENT ON TABLE roles IS 'Rôles d''organisation ou de plateforme. Les rôles système (organization_id nul) sont fixes (H-04, D-011).';
COMMENT ON TABLE permissions IS 'Catalogue des permissions atomiques vérifiées côté serveur.';
COMMENT ON TABLE role_permissions IS 'Association rôle - permission.';
COMMENT ON TABLE organization_memberships IS 'Appartenance d''un utilisateur à une organisation (UC-08). Une seule ligne par couple, l''historique de statut passe par l''audit.';
COMMENT ON TABLE access_grants IS 'Rôle attribué à un membre, avec périmètre de période (comptable limité à une période) et durée de validité (UC-08).';
COMMENT ON COLUMN access_grants.period_from IS 'Début du périmètre de données accessible. Nul : sans limite.';
COMMENT ON COLUMN access_grants.valid_until IS 'Fin de validité de l''accès. Nul : jusqu''à révocation.';
COMMENT ON TABLE platform_role_assignments IS 'Rôles de plateforme (administrateur, validateur de règles, support). Motif obligatoire. Aucun droit métier n''en découle.';
COMMENT ON TABLE invitations IS 'Invitation d''un collaborateur ou comptable (UC-08). Le jeton n''est stocké que sous forme d''empreinte.';
COMMENT ON COLUMN invitations.token_hash IS 'Empreinte du jeton d''invitation. Secret.';

COMMENT ON TABLE accounting_categories IS 'Catégories de recettes et de dépenses propres à une organisation. Pas de catégories globales tant que D-005 est ouverte.';
COMMENT ON TABLE accounting_periods IS 'Périodes comptables clôturées ou ouvertes, sans chevauchement. Une période clôturée refuse toute nouvelle validation sans correction tracée.';
COMMENT ON TABLE business_parties IS 'Clients et fournisseurs dans une seule table avec indicateurs de rôle (H-05, D-006).';
COMMENT ON COLUMN business_parties.phone IS 'Téléphone au format E.164. Donnée personnelle.';
COMMENT ON TABLE documents IS 'Métadonnées des pièces justificatives. Le fichier est hors base, référencé par storage_key opaque. Suppression logique uniquement.';
COMMENT ON COLUMN documents.sha256 IS 'Empreinte SHA-256 du contenu, pour détecter doublons et altérations.';
COMMENT ON COLUMN documents.storage_key IS 'Référence opaque dans le stockage objet. Ne contient aucun nom de fichier ni donnée personnelle.';
COMMENT ON COLUMN documents.scan_status IS 'Résultat de l''analyse antivirus. Un document infecté ne peut être rattaché.';
COMMENT ON TABLE accounting_entries IS 'Recettes et dépenses (UC-03). Une écriture sortie du brouillon est immuable : toute modification passe par une écriture de correction tracée.';
COMMENT ON COLUMN accounting_entries.entry_number IS 'Numéro lisible unique par organisation (par exemple TRX-2026-1012), produit avec next_sequence_value.';
COMMENT ON COLUMN accounting_entries.amount IS 'Montant strictement positif, NUMERIC(18,2). Le sens est porté par kind. Arrondi à définir (D-019).';
COMMENT ON COLUMN accounting_entries.corrects_entry_id IS 'Écriture validée que celle-ci corrige. L''originale passe à corrected et reste consultable.';
COMMENT ON COLUMN accounting_entries.status IS 'draft, validated, corrected ou cancelled. Transitions contrôlées par state_transitions.';
COMMENT ON TABLE document_sequences IS 'Compteurs de numérotation par organisation, clé et année. Incrément atomique sans trou dans la transaction appelante.';

COMMENT ON TABLE tax_regimes IS 'Régimes fiscaux du référentiel. Vide : aucun régime n''est inventé (D-007).';
COMMENT ON TABLE organization_regime_assignments IS 'Régime d''une organisation sur une période, avec la source de l''affectation. Pas de chevauchement.';
COMMENT ON TABLE tax_obligation_types IS 'Types d''obligation (déclaration, état, renouvellement) et leur fréquence. Vide : à renseigner avec le validateur fiscal.';
COMMENT ON TABLE tax_rule_sets IS 'Version d''un jeu de règles fiscales : source officielle, validité, validateur. Une version validée est immuable et ne peut chevaucher une autre.';
COMMENT ON COLUMN tax_rule_sets.is_demonstration IS 'Jeu de démonstration. Ne peut jamais être validé ni produire un calcul officiel.';
COMMENT ON COLUMN tax_rule_sets.source_reference IS 'Référence du texte officiel. Obligatoire pour valider.';
COMMENT ON COLUMN tax_rule_sets.valid_during IS 'Période d''application. Obligatoire pour valider, bornée à gauche.';
COMMENT ON COLUMN tax_rule_sets.validated_by IS 'Validateur. Doit différer de l''auteur (H-07).';
COMMENT ON TABLE tax_rules IS 'Règle d''un type d''obligation dans un jeu : applicabilité, formule et échéance sous forme structurée. Aucun code exécutable stocké.';
COMMENT ON COLUMN tax_rules.formula IS 'Formule structurée (JSON objet) interprétée par le moteur de calcul. Validée par le schéma applicatif.';
COMMENT ON TABLE tax_rule_test_cases IS 'Cas de test d''une règle. Au moins un par règle avant validation.';
COMMENT ON TABLE organization_obligations IS 'Obligation applicable à une organisation pour une période, générée depuis une règle. Le statut affiché (retard, échéance proche) est dérivé, voir v_obligations_overview.';
COMMENT ON TABLE tax_calculations IS 'Estimation fiscale figée : entrées, règle, résultat, explication. Append-only. is_official est calculé par la base.';
COMMENT ON COLUMN tax_calculations.is_official IS 'Vrai seulement si le jeu de règles est validé, non démonstratif et valide à la fin de période. Calculé par trigger, non modifiable par l''application.';
COMMENT ON COLUMN tax_calculations.inputs IS 'Données d''entrée figées, pour reproduire le calcul.';
COMMENT ON TABLE tax_calculation_entries IS 'Écritures comptables ayant servi à un calcul. Permet de retrouver l''origine de chaque montant.';
COMMENT ON TABLE declaration_cases IS 'Dossier de déclaration (UC-05, UC-06). status est un statut interne ; la confirmation officielle est portée par external_reference, external_confirmed_at et confirmation_source.';
COMMENT ON COLUMN declaration_cases.status IS 'draft, prepared, awaiting_review, ready, submitting, submitted, accepted, rejected, error ou cancelled. accepted exige une preuve.';
COMMENT ON COLUMN declaration_cases.is_sandbox IS 'Dossier traité en environnement de test. Seul mode permis avec un calcul non officiel.';
COMMENT ON COLUMN declaration_cases.submission_idempotency_key IS 'Clé empêchant une double transmission lors d''un nouvel essai.';
COMMENT ON COLUMN declaration_cases.external_reference IS 'Référence délivrée par l''organisme. Obligatoire pour accepted.';
COMMENT ON COLUMN declaration_cases.confirmation_source IS 'integration : réponse de l''API officielle. manual_proof : preuve déposée par l''utilisateur, avec document déclaré declaration_proof.';
COMMENT ON TABLE declaration_events IS 'Historique des transitions et des échanges d''un dossier. Alimenté par trigger pour les changements de statut. Append-only.';

COMMENT ON TABLE invoices IS 'Devis, factures et avoirs (UC-04). Le brouillon est libre ; après émission, le document est immuable. Les statuts payée, partiellement payée et en retard sont dérivés, voir v_invoice_balances.';
COMMENT ON COLUMN invoices.number IS 'Numéro attribué à l''émission. Règle légale de numérotation À CONFIRMER (D-006).';
COMMENT ON COLUMN invoices.sent_at IS 'Date d''envoi au client. Seule colonne modifiable après émission, avec l''annulation.';
COMMENT ON COLUMN invoices.credited_invoice_id IS 'Facture visée par un avoir.';
COMMENT ON TABLE invoice_lines IS 'Lignes d''un document commercial. Montants nets et taxes figés par l''application, vérifiés à l''émission contre les totaux.';
COMMENT ON COLUMN invoice_lines.tax_rate_percent IS 'Taux appliqué à la ligne. Provient d''un référentiel validé ou d''une saisie explicite, jamais d''une valeur par défaut fiscale.';
COMMENT ON TABLE invoice_payments IS 'Règlements reçus d''un client. manual : enregistré par l''utilisateur. provider : confirmé seulement par une tentative de paiement réussie.';

COMMENT ON TABLE payment_providers IS 'Prestataires de paiement. Un prestataire réel exige une connexion d''intégration ; le prestataire sandbox est signalé et ses reçus aussi.';
COMMENT ON TABLE payment_attempts IS 'Tentative de paiement (UC-07). Statut interne ; succeeded exige un événement vérifié du prestataire. Identité et montant immuables.';
COMMENT ON COLUMN payment_attempts.internal_reference IS 'Référence interne unique transmise au prestataire.';
COMMENT ON COLUMN payment_attempts.idempotency_key IS 'Clé empêchant un double débit lors d''un nouvel essai. Unique par organisation.';
COMMENT ON COLUMN payment_attempts.provider_reference IS 'Identifiant de transaction côté prestataire. Immuable une fois renseigné.';
COMMENT ON COLUMN payment_attempts.confirmed_at IS 'Instant de confirmation par le prestataire. Obligatoire pour succeeded.';
COMMENT ON TABLE payment_events IS 'Callbacks et interrogations du prestataire. Identifiant d''événement unique : un callback rejoué est ignoré. Seul le résultat de traitement est modifiable.';
COMMENT ON COLUMN payment_events.signature_verified IS 'Vrai si l''authenticité de l''événement a été vérifiée côté serveur. Seul un événement vérifié peut confirmer un paiement.';
COMMENT ON COLUMN payment_events.payload IS 'Contenu minimisé de l''événement (16 Ko maximum). Aucune donnée de carte.';
COMMENT ON TABLE payment_receipts IS 'Reçu d''un paiement confirmé. Append-only. is_sandbox reprend le statut du prestataire.';
COMMENT ON TABLE document_links IS 'Rattachement d''une pièce à exactement une cible (écriture, facture, déclaration, paiement ou profil), avec clés étrangères réelles.';

COMMENT ON TABLE notifications IS 'Notification destinée à un utilisateur. Stocke un type et des paramètres, pas le texte, pour la traduction.';
COMMENT ON TABLE notification_deliveries IS 'Envois par canal avec reprise. Le destinataire est résolu à l''envoi, aucune coordonnée n''est dupliquée.';
COMMENT ON TABLE audit_events IS 'Journal d''audit chaîné par empreintes et append-only. La vérification passe par verify_audit_chain().';
COMMENT ON COLUMN audit_events.metadata IS 'Métadonnées minimisées (16 Ko maximum). Jamais de mot de passe, code, jeton ni donnée sensible inutile.';
COMMENT ON COLUMN audit_events.row_hash IS 'Empreinte de la ligne et de la précédente. Toute altération rompt la chaîne.';
COMMENT ON COLUMN audit_events.ip_address IS 'Adresse IP de l''acteur. Donnée personnelle.';
COMMENT ON TABLE support_tickets IS 'Demandes d''assistance. Les agents travaillent via v_support_tickets_masked, sans montants ni documents.';
COMMENT ON TABLE support_ticket_messages IS 'Échanges d''un ticket, notes internes comprises. Append-only.';
COMMENT ON TABLE outbox_events IS 'File transactionnelle d''événements à publier (notifications, transmissions). dedupe_key évite les doublons.';
COMMENT ON TABLE api_idempotency_keys IS 'Clés d''idempotence des requêtes d''écriture de l''API, avec réponse mémorisée jusqu''à expiration.';
COMMENT ON TABLE state_transitions IS 'Transitions d''état autorisées par entité. Source unique des machines à états appliquées par trigger.';

COMMENT ON VIEW v_invoice_balances IS 'Solde et statut affiché des factures. Les règlements en attente ne réduisent pas le solde.';
COMMENT ON VIEW v_accounting_entries_overview IS 'Écritures avec indicateur de justificatif manquant.';
COMMENT ON VIEW v_obligations_overview IS 'Obligations avec dossier lié, jours avant échéance et indicateur de retard. Les libellés comme échéance proche relèvent de l''interface.';
COMMENT ON VIEW v_monthly_cashflow IS 'Recettes et dépenses validées par mois. Les écritures corrigées sont exclues, leurs corrections incluses.';
COMMENT ON VIEW v_user_effective_permissions IS 'Permissions effectives d''un utilisateur par organisation et période, hors accès expirés ou révoqués.';
COMMENT ON VIEW v_support_tickets_masked IS 'Vue de travail des agents de support : nom abrégé et téléphone masqué.';
