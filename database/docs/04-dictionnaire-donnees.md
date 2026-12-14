# Dictionnaire de données GUC

Document généré depuis le catalogue PostgreSQL migré (migrations 0001 à 0041) par `database/scripts/generate_docs.py`. Ne pas modifier à la main : corriger la migration ou son commentaire puis régénérer.

Périmètre : 119 tables, 11 vues, 82 fonctions, 59 types énumérés, 115 triggers, 964 contraintes, 174 index.

Sensibilité : Secret, Personnelle, Financière, Minimisée ou Technique (classement par nom de colonne, à relire avec le responsable des données, D-014).

Les fonctions dont le retour vaut `trigger` ne sont **pas appelables** depuis le backend : ce sont des garde-fous invoqués automatiquement par la base. Les autres fonctions sont utilisables par le backend (utilitaires, calculs, helpers). La colonne « Utilisée par » liste les triggers qui les invoquent.

## Sommaire

- **Identité, sessions et canaux** — tables : [users](#users), [user_consents](#user_consents), [verification_challenges](#verification_challenges), [user_sessions](#user_sessions), [devices](#devices), [mfa_factors](#mfa_factors), [mfa_recovery_codes](#mfa_recovery_codes), [ussd_sessions](#ussd_sessions), [user_identity_providers](#user_identity_providers) · 4 type(s)
- **Référentiels : pays, langues, devises, administrations, identifiants** — tables : [countries](#countries), [locales](#locales), [currencies](#currencies), [exchange_rates](#exchange_rates), [tax_authorities](#tax_authorities), [tax_centres](#tax_centres), [identifier_schemes](#identifier_schemes) · 3 fonction(s) · 1 type(s)
- **Organisations, rôles, accès et branding** — tables : [organizations](#organizations), [organization_verifications](#organization_verifications), [organization_identifiers](#organization_identifiers), [fiscal_years](#fiscal_years), [roles](#roles), [permissions](#permissions), [role_permissions](#role_permissions), [organization_memberships](#organization_memberships), [access_grants](#access_grants), [platform_role_assignments](#platform_role_assignments), [invitations](#invitations) · 9 fonction(s) · 7 type(s)
- **Comptabilité de trésorerie, tiers et pièces** — tables : [accounting_categories](#accounting_categories), [accounting_periods](#accounting_periods), [accounting_entries](#accounting_entries), [business_parties](#business_parties), [documents](#documents), [document_links](#document_links), [document_timestamps](#document_timestamps), [document_sequences](#document_sequences) · 8 fonction(s) · 5 type(s)
- **Facturation, règlements, avances et avoirs** — tables : [invoices](#invoices), [invoice_lines](#invoice_lines), [invoice_payments](#invoice_payments), [invoice_deliveries](#invoice_deliveries), [customer_advances](#customer_advances), [advance_applications](#advance_applications), [credit_note_applications](#credit_note_applications) · 10 fonction(s) · 5 type(s)
- **Référentiel fiscal, obligations et calculs** — tables : [tax_regimes](#tax_regimes), [organization_regime_assignments](#organization_regime_assignments), [tax_obligation_types](#tax_obligation_types), [tax_rule_sets](#tax_rule_sets), [tax_rules](#tax_rules), [tax_rule_test_cases](#tax_rule_test_cases), [organization_obligations](#organization_obligations), [tax_calculations](#tax_calculations), [tax_calculation_entries](#tax_calculation_entries) · 6 fonction(s) · 3 type(s)
- **Dossiers de déclaration** — tables : [declaration_cases](#declaration_cases), [declaration_events](#declaration_events), [declaration_review_flags](#declaration_review_flags) · 3 fonction(s) · 5 type(s)
- **Paiements et reçus** — tables : [payment_providers](#payment_providers), [payment_attempts](#payment_attempts), [payment_events](#payment_events), [payment_receipts](#payment_receipts) · 4 fonction(s) · 4 type(s)
- **Plan comptable et partie double** — tables : [account_plans](#account_plans), [ledger_accounts](#ledger_accounts), [accounting_category_accounts](#accounting_category_accounts), [journals](#journals), [journal_entries](#journal_entries), [journal_lines](#journal_lines) · 4 fonction(s) · 3 type(s)
- **Trésorerie et imports** — tables : [financial_accounts](#financial_accounts), [account_transactions](#account_transactions), [import_batches](#import_batches), [import_rows](#import_rows) · 1 fonction(s) · 6 type(s)
- **Personnel et paie** — tables : [employees](#employees), [payroll_runs](#payroll_runs), [payroll_lines](#payroll_lines) · 3 fonction(s) · 1 type(s)
- **Marketplace : catégories, produits, attributs et vitrine publique** — tables : [product_types](#product_types), [product_categories](#product_categories), [organization_product_categories](#organization_product_categories), [product_attribute_definitions](#product_attribute_definitions), [catalog_items](#catalog_items), [catalog_item_images](#catalog_item_images), [catalog_item_attribute_values](#catalog_item_attribute_values), [product_type_suggestions](#product_type_suggestions) · 4 fonction(s) · 3 type(s)
- **Intégrations : annuaire, capacités, routage, échanges, add-ons** — tables : [integration_providers](#integration_providers), [integration_connections](#integration_connections), [integration_capability_types](#integration_capability_types), [integration_capabilities](#integration_capabilities), [integration_routes](#integration_routes), [integration_health](#integration_health), [integration_inbound_events](#integration_inbound_events), [integration_exchanges](#integration_exchanges), [integration_plans](#integration_plans), [integration_subscriptions](#integration_subscriptions) · 5 fonction(s) · 6 type(s)
- **Plateforme d'applications (modèle Shopify)** — tables : [api_scopes](#api_scopes), [api_rate_limit_policies](#api_rate_limit_policies), [app_listings](#app_listings), [app_versions](#app_versions), [app_credentials](#app_credentials), [app_installations](#app_installations), [app_installation_events](#app_installation_events), [app_access_tokens](#app_access_tokens), [oauth_authorization_codes](#oauth_authorization_codes), [webhook_topics](#webhook_topics), [webhook_subscriptions](#webhook_subscriptions), [webhook_deliveries](#webhook_deliveries), [metafield_definitions](#metafield_definitions), [metafield_values](#metafield_values), [extension_points](#extension_points), [app_extensions](#app_extensions), [app_plans](#app_plans), [app_subscriptions](#app_subscriptions) · 11 fonction(s)
- **Audit, support, notifications, conformité et exploitation** — tables : [audit_events](#audit_events), [support_tickets](#support_tickets), [support_ticket_messages](#support_ticket_messages), [notifications](#notifications), [notification_deliveries](#notification_deliveries), [notification_preferences](#notification_preferences), [message_templates](#message_templates), [outbox_events](#outbox_events), [api_idempotency_keys](#api_idempotency_keys), [data_requests](#data_requests), [retention_policies](#retention_policies), [state_transitions](#state_transitions) · 6 type(s)
- **Fonctions transverses et utilitaires de base de données** — 11 fonction(s)
- **Vues** : [v_accounting_entries_overview](#v_accounting_entries_overview), [v_financial_account_balances](#v_financial_account_balances), [v_installed_apps](#v_installed_apps), [v_invoice_balances](#v_invoice_balances), [v_monthly_cashflow](#v_monthly_cashflow), [v_obligations_overview](#v_obligations_overview), [v_public_catalog_items](#v_public_catalog_items), [v_public_organizations](#v_public_organizations), [v_support_tickets_masked](#v_support_tickets_masked), [v_trial_balance](#v_trial_balance), [v_user_effective_permissions](#v_user_effective_permissions)

## Identité, sessions et canaux

### Tables

#### users

Compte de connexion d'une personne (UC-01). Ne porte aucune donnée fiscale ni comptable.

| Colonne               | Type        | Null | Défaut                                | Clés              | Sensibilité | Description                                                                                                                                       |
| --------------------- | ----------- | ---- | ------------------------------------- | ----------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | uuid        | non  | `gen_random_uuid()`                   | PK                | Technique   | Identifiant unique de la ligne.                                                                                                                   |
| `full_name`           | text        | non  |                                       |                   | Personnelle | Nom complet. Donnée personnelle.                                                                                                                  |
| `email`               | text        | oui  |                                       |                   | Personnelle | Adresse de courriel en minuscules. Donnée personnelle.                                                                                            |
| `email_verified_at`   | timestamptz | oui  |                                       |                   | Technique   | Date et heure : email verified.                                                                                                                   |
| `phone_e164`          | text        | oui  |                                       |                   | Personnelle | Téléphone au format E.164. Donnée personnelle. Unique parmi les comptes.                                                                          |
| `phone_verified_at`   | timestamptz | oui  |                                       |                   | Technique   | Date et heure : phone verified.                                                                                                                   |
| `password_hash`       | text        | oui  |                                       |                   | Secret      | Empreinte : password. Secret.                                                                                                                     |
| `avatar_url`          | text        | oui  |                                       |                   | Technique   | URL HTTPS de l'avatar (profil utilisateur, en-tête, cartes de membre).                                                                            |
| `status`              | user_status | non  | `'pending_verification'::user_status` |                   | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : pending_verification, active, locked, disabled, anonymized. |
| `locale`              | text        | non  | `'fr'::text`                          | FK → locales.code | Technique   | Langue (code ISO 639).                                                                                                                            |
| `failed_login_count`  | integer     | non  | `0`                                   |                   | Technique   | Nombre : failed login.                                                                                                                            |
| `locked_until`        | timestamptz | oui  |                                       |                   | Technique   | Date jusqu'à laquelle le compte est verrouillé après des échecs de connexion.                                                                     |
| `last_login_at`       | timestamptz | oui  |                                       |                   | Technique   | Date et heure : last login.                                                                                                                       |
| `password_changed_at` | timestamptz | oui  |                                       |                   | Technique   | Date et heure : password changed.                                                                                                                 |
| `anonymized_at`       | timestamptz | oui  |                                       |                   | Technique   | Date et heure : anonymized.                                                                                                                       |
| `created_at`          | timestamptz | non  | `now()`                               |                   | Technique   | Date et heure de création.                                                                                                                        |
| `updated_at`          | timestamptz | non  | `now()`                               |                   | Technique   | Date et heure de la dernière modification.                                                                                                        |
| `identity_provider`   | text        | oui  |                                       |                   | Technique   | Fournisseur d'identité externe (par exemple Supabase Auth). Vide en authentification locale.                                                      |
| `identity_subject`    | text        | oui  |                                       |                   | Technique   | Identifiant de l'utilisateur chez le fournisseur d'identité.                                                                                      |

**Clés étrangères**

- `users_locale_fk` : (locale) → locales(code), suppression : NO ACTION

**Contraintes de validité**

- `users_active_needs_verified_contact` : `CHECK (((status <> 'active'::user_status) OR (email_verified_at IS NOT NULL) OR (phone_verified_at IS NOT NULL)))`
- `users_anonymized_is_cleared` : `CHECK (((status <> 'anonymized'::user_status) OR ((email IS NULL) AND (phone_e164 IS NULL) AND (password_hash IS NULL) AND (anonymized_at IS NOT NULL))))`
- `users_avatar_url_check` : `CHECK (((avatar_url IS NULL) OR (avatar_url ~ '^https://'::text)))`
- `users_contact_required` : `CHECK (((email IS NOT NULL) OR (phone_e164 IS NOT NULL) OR (status = 'anonymized'::user_status)))`
- `users_email_check` : `CHECK (((email IS NULL) OR ((email = lower(email)) AND (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'::text))))`
- `users_email_verified_needs_email` : `CHECK (((email_verified_at IS NULL) OR (email IS NOT NULL)))`
- `users_failed_login_count_check` : `CHECK ((failed_login_count >= 0))`
- `users_full_name_check` : `CHECK (((char_length(btrim(full_name)) >= 2) AND (char_length(btrim(full_name)) <= 200)))`
- `users_identity_pair` : `CHECK (((identity_provider IS NULL) = (identity_subject IS NULL)))`
- `users_identity_provider_check` : `CHECK (((identity_provider IS NULL) OR (identity_provider ~ '^[a-z0-9_-]{2,40}$'::text)))`
- `users_identity_subject_check` : `CHECK (((identity_subject IS NULL) OR ((char_length(identity_subject) >= 1) AND (char_length(identity_subject) <= 255))))`
- `users_phone_e164_check` : `CHECK (((phone_e164 IS NULL) OR (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'::text)))`
- `users_phone_verified_needs_phone` : `CHECK (((phone_verified_at IS NULL) OR (phone_e164 IS NOT NULL)))`

**Index**

- `users_email_key` : `CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email) WHERE (email IS NOT NULL)`
- `users_identity_key` : `CREATE UNIQUE INDEX users_identity_key ON public.users USING btree (identity_provider, identity_subject) WHERE (identity_provider IS NOT NULL)`
- `users_phone_key` : `CREATE UNIQUE INDEX users_phone_key ON public.users USING btree (phone_e164) WHERE (phone_e164 IS NOT NULL)`

**Triggers**

- `users_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.

#### user_consents

Preuve des acceptations (conditions d'utilisation, traitement des données) par version de document. Append-only.

| Colonne            | Type         | Null | Défaut              | Clés                                                        | Sensibilité | Description                                                                                                                             |
| ------------------ | ------------ | ---- | ------------------- | ----------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | uuid         | non  | `gen_random_uuid()` | PK                                                          | Technique   | Identifiant unique de la ligne.                                                                                                         |
| `user_id`          | uuid         | non  |                     | FK → users.id<br>UNIQUE(user_id, consent, document_version) | Technique   | Utilisateur concerné.                                                                                                                   |
| `consent`          | consent_type | non  |                     | UNIQUE(user_id, consent, document_version)                  | Technique   | Consentement donné : conditions d'utilisation ou traitement des données personnelles. Valeurs : terms_of_use, personal_data_processing. |
| `document_version` | text         | non  |                     | UNIQUE(user_id, consent, document_version)                  | Technique   | Version du document accepté, pour prouver ce qui a été accepté.                                                                         |
| `accepted_at`      | timestamptz  | non  | `now()`             |                                                             | Technique   | Date et heure d'acceptation du document.                                                                                                |

**Clés étrangères**

- `user_consents_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Unicité composite**

- `user_consents_user_id_consent_document_version_key` : (user_id, consent, document_version)

**Contraintes de validité**

- `user_consents_document_version_check` : `CHECK (((char_length(document_version) >= 1) AND (char_length(document_version) <= 40)))`

**Triggers**

- `user_consents_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.

#### verification_challenges

Codes de vérification de contact, de récupération de compte et d'actions sensibles (UC-01). Le code n'est stocké que sous forme d'empreinte.

| Colonne        | Type              | Null | Défaut              | Clés          | Sensibilité | Description                                                                               |
| -------------- | ----------------- | ---- | ------------------- | ------------- | ----------- | ----------------------------------------------------------------------------------------- |
| `id`           | uuid              | non  | `gen_random_uuid()` | PK            | Technique   | Identifiant unique de la ligne.                                                           |
| `user_id`      | uuid              | non  |                     | FK → users.id | Technique   | Utilisateur concerné.                                                                     |
| `channel`      | contact_channel   | non  |                     |               | Technique   | Canal de diffusion. Valeurs : email, phone.                                               |
| `target`       | text              | non  |                     |               | Personnelle | Adresse ou numéro auquel le code a été envoyé. Donnée personnelle.                        |
| `purpose`      | challenge_purpose | non  |                     |               | Technique   | Finalité de la ligne. Valeurs : signup, contact_change, password_reset, sensitive_action. |
| `code_hash`    | text              | non  |                     |               | Secret      | Empreinte du code. Secret.                                                                |
| `attempts`     | integer           | non  | `0`                 |               | Technique   | Nombre de tentatives déjà effectuées.                                                     |
| `max_attempts` | integer           | non  | `5`                 |               | Technique   | Nombre maximal de saisies du code.                                                        |
| `created_at`   | timestamptz       | non  | `now()`             |               | Technique   | Date et heure de création.                                                                |
| `expires_at`   | timestamptz       | non  |                     |               | Technique   | Date d'expiration.                                                                        |
| `consumed_at`  | timestamptz       | oui  |                     |               | Technique   | Date d'utilisation du code, qui le rend inutilisable.                                     |

**Clés étrangères**

- `verification_challenges_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `verification_challenges_attempts` : `CHECK ((attempts <= max_attempts))`
- `verification_challenges_attempts_check` : `CHECK ((attempts >= 0))`
- `verification_challenges_expiry` : `CHECK ((expires_at > created_at))`
- `verification_challenges_max_attempts_check` : `CHECK (((max_attempts >= 1) AND (max_attempts <= 20)))`

**Index**

- `verification_challenges_active_idx` : `CREATE INDEX verification_challenges_active_idx ON public.verification_challenges USING btree (user_id, purpose, created_at DESC) WHERE (consumed_at IS NULL)`

#### user_sessions

Sessions ou jetons de rafraîchissement révocables. Alimente aussi l'historique de connexion affiché dans le profil. Hypothèse H-09 (D-017 ouverte).

| Colonne             | Type        | Null | Défaut              | Clés                  | Sensibilité | Description                                                                                    |
| ------------------- | ----------- | ---- | ------------------- | --------------------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `id`                | uuid        | non  | `gen_random_uuid()` | PK                    | Technique   | Identifiant unique de la ligne.                                                                |
| `user_id`           | uuid        | non  |                     | FK → users.id         | Technique   | Utilisateur concerné.                                                                          |
| `token_hash`        | text        | non  |                     | UNIQUE                | Secret      | Empreinte du jeton. Secret.                                                                    |
| `ip_address`        | inet        | oui  |                     |                       | Personnelle | Adresse IP de la session. Donnée personnelle, à purger après la durée de conservation (D-014). |
| `user_agent`        | text        | oui  |                     |                       | Personnelle | Navigateur ou application cliente, tronqué à 512 caractères. Donnée personnelle possible.      |
| `created_at`        | timestamptz | non  | `now()`             |                       | Technique   | Date et heure de création.                                                                     |
| `last_seen_at`      | timestamptz | non  | `now()`             |                       | Technique   | Dernière activité.                                                                             |
| `expires_at`        | timestamptz | non  |                     |                       | Technique   | Date d'expiration.                                                                             |
| `revoked_at`        | timestamptz | oui  |                     |                       | Technique   | Date de révocation.                                                                            |
| `revocation_reason` | text        | oui  |                     |                       | Technique   | Motif de la révocation de la session.                                                          |
| `organization_id`   | uuid        | oui  |                     | FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                 |
| `device_id`         | uuid        | oui  |                     | FK → devices.id       | Technique   | Appareil de la session.                                                                        |

**Clés étrangères**

- `user_sessions_device_id_fkey` : (device_id) → devices(id), suppression : NO ACTION
- `user_sessions_organization_id_fkey` : (organization_id) → organizations(id), suppression : SET NULL
- `user_sessions_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `user_sessions_expiry` : `CHECK ((expires_at > created_at))`
- `user_sessions_revocation` : `CHECK (((revoked_at IS NULL) = (revocation_reason IS NULL)))`
- `user_sessions_user_agent_check` : `CHECK (((user_agent IS NULL) OR (char_length(user_agent) <= 512)))`

**Index**

- `user_sessions_context_org_idx` : `CREATE INDEX user_sessions_context_org_idx ON public.user_sessions USING btree (organization_id) WHERE (organization_id IS NOT NULL)`
- `user_sessions_device_idx` : `CREATE INDEX user_sessions_device_idx ON public.user_sessions USING btree (device_id) WHERE (device_id IS NOT NULL)`
- `user_sessions_expiry_idx` : `CREATE INDEX user_sessions_expiry_idx ON public.user_sessions USING btree (expires_at)`
- `user_sessions_live_idx` : `CREATE INDEX user_sessions_live_idx ON public.user_sessions USING btree (user_id) WHERE (revoked_at IS NULL)`

#### devices

Appareils d'un utilisateur : révocation ciblée et notifications push.

| Colonne                | Type        | Null | Défaut              | Clés          | Sensibilité | Description                                                             |
| ---------------------- | ----------- | ---- | ------------------- | ------------- | ----------- | ----------------------------------------------------------------------- |
| `id`                   | uuid        | non  | `gen_random_uuid()` | PK            | Technique   | Identifiant unique de la ligne.                                         |
| `user_id`              | uuid        | non  |                     | FK → users.id | Technique   | Utilisateur concerné.                                                   |
| `platform`             | text        | non  |                     |               | Technique   | Plateforme de l'appareil. Valeurs : web, android, ios, desktop.         |
| `label`                | text        | oui  |                     |               | Technique   | Libellé affiché.                                                        |
| `push_token_reference` | text        | oui  |                     |               | Technique   | Référence vers le jeton de notification push. Jamais le jeton lui-même. |
| `app_version`          | text        | oui  |                     |               | Technique   | Version de l'application cliente.                                       |
| `last_seen_at`         | timestamptz | non  | `now()`             |               | Technique   | Dernière activité.                                                      |
| `created_at`           | timestamptz | non  | `now()`             |               | Technique   | Date et heure de création.                                              |
| `revoked_at`           | timestamptz | oui  |                     |               | Technique   | Date de révocation.                                                     |

**Clés étrangères**

- `devices_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `devices_app_version_check` : `CHECK (((app_version IS NULL) OR (char_length(app_version) <= 40)))`
- `devices_label_check` : `CHECK (((label IS NULL) OR (char_length(label) <= 120)))`
- `devices_platform_check` : `CHECK ((platform = ANY (ARRAY['web'::text, 'android'::text, 'ios'::text, 'desktop'::text])))`

**Index**

- `devices_user_idx` : `CREATE INDEX devices_user_idx ON public.devices USING btree (user_id) WHERE (revoked_at IS NULL)`

#### mfa_factors

Facteurs d'authentification renforcée d'un utilisateur. Aucun secret : une référence vers le coffre ou l'identifiant public d'une clé.

| Colonne            | Type        | Null | Défaut              | Clés          | Sensibilité | Description                                                      |
| ------------------ | ----------- | ---- | ------------------- | ------------- | ----------- | ---------------------------------------------------------------- |
| `id`               | uuid        | non  | `gen_random_uuid()` | PK            | Technique   | Identifiant unique de la ligne.                                  |
| `user_id`          | uuid        | non  |                     | FK → users.id | Technique   | Utilisateur concerné.                                            |
| `kind`             | text        | non  |                     |               | Technique   | Catégorie de l'objet. Valeurs : totp, sms, email, webauthn.      |
| `label`            | text        | oui  |                     |               | Technique   | Libellé affiché.                                                 |
| `secret_reference` | text        | oui  |                     |               | Secret      | Nom du secret dans le gestionnaire de secrets. Jamais la valeur. |
| `credential_id`    | text        | oui  |                     |               | Technique   | Identifiant public de la clé WebAuthn.                           |
| `confirmed_at`     | timestamptz | oui  |                     |               | Technique   | Date de confirmation.                                            |
| `last_used_at`     | timestamptz | oui  |                     |               | Technique   | Dernière utilisation.                                            |
| `created_at`       | timestamptz | non  | `now()`             |               | Technique   | Date et heure de création.                                       |
| `revoked_at`       | timestamptz | oui  |                     |               | Technique   | Date de révocation.                                              |

**Clés étrangères**

- `mfa_factors_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `mfa_factors_kind_check` : `CHECK ((kind = ANY (ARRAY['totp'::text, 'sms'::text, 'email'::text, 'webauthn'::text])))`
- `mfa_factors_label_check` : `CHECK (((label IS NULL) OR (char_length(label) <= 120)))`
- `mfa_factors_totp_needs_secret` : `CHECK (((kind <> 'totp'::text) OR (secret_reference IS NOT NULL)))`
- `mfa_factors_webauthn_needs_credential` : `CHECK (((kind <> 'webauthn'::text) OR (credential_id IS NOT NULL)))`

**Index**

- `mfa_factors_credential_key` : `CREATE UNIQUE INDEX mfa_factors_credential_key ON public.mfa_factors USING btree (credential_id) WHERE (credential_id IS NOT NULL)`
- `mfa_factors_one_totp_key` : `CREATE UNIQUE INDEX mfa_factors_one_totp_key ON public.mfa_factors USING btree (user_id) WHERE ((kind = 'totp'::text) AND (revoked_at IS NULL))`
- `mfa_factors_user_idx` : `CREATE INDEX mfa_factors_user_idx ON public.mfa_factors USING btree (user_id) WHERE (revoked_at IS NULL)`

#### mfa_recovery_codes

Codes de secours à usage unique, stockés sous forme d'empreinte.

| Colonne      | Type        | Null | Défaut              | Clés          | Sensibilité | Description                     |
| ------------ | ----------- | ---- | ------------------- | ------------- | ----------- | ------------------------------- |
| `id`         | uuid        | non  | `gen_random_uuid()` | PK            | Technique   | Identifiant unique de la ligne. |
| `user_id`    | uuid        | non  |                     | FK → users.id | Technique   | Utilisateur concerné.           |
| `code_hash`  | text        | non  |                     | UNIQUE        | Secret      | Empreinte du code. Secret.      |
| `created_at` | timestamptz | non  | `now()`             |               | Technique   | Date et heure de création.      |
| `used_at`    | timestamptz | oui  |                     |               | Technique   | Date d'utilisation du code.     |

**Clés étrangères**

- `mfa_recovery_codes_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Index**

- `mfa_recovery_codes_user_idx` : `CREATE INDEX mfa_recovery_codes_user_idx ON public.mfa_recovery_codes USING btree (user_id) WHERE (used_at IS NULL)`

#### ussd_sessions

Sessions USSD. Le numéro de l'abonné n'est conservé que sous forme d'empreinte.

| Colonne               | Type        | Null | Défaut              | Clés                                   | Sensibilité | Description                                                    |
| --------------------- | ----------- | ---- | ------------------- | -------------------------------------- | ----------- | -------------------------------------------------------------- |
| `id`                  | uuid        | non  | `gen_random_uuid()` | PK                                     | Technique   | Identifiant unique de la ligne.                                |
| `country_code`        | char(2)     | non  |                     | FK → countries.code                    | Technique   | Code pays ISO 3166-1 alpha-2.                                  |
| `shortcode`           | text        | non  |                     | UNIQUE(shortcode, operator_session_id) | Technique   | Code court USSD composé par l'abonné.                          |
| `operator_session_id` | text        | non  |                     | UNIQUE(shortcode, operator_session_id) | Technique   | Identifiant de session chez l'opérateur.                       |
| `msisdn_hash`         | text        | non  |                     |                                        | Technique   | Empreinte du numéro de l'abonné. Le numéro n'est pas conservé. |
| `user_id`             | uuid        | oui  |                     | FK → users.id                          | Technique   | Utilisateur concerné.                                          |
| `state`               | text        | non  | `'start'::text`     |                                        | Technique   | État courant du dialogue USSD.                                 |
| `context`             | jsonb       | non  | `'{}'::jsonb`       |                                        | Technique   | Contexte du dialogue, de taille bornée.                        |
| `created_at`          | timestamptz | non  | `now()`             |                                        | Technique   | Date et heure de création.                                     |
| `last_activity_at`    | timestamptz | non  | `now()`             |                                        | Technique   | Dernière activité de la session.                               |
| `expires_at`          | timestamptz | non  |                     |                                        | Technique   | Date d'expiration.                                             |
| `closed_at`           | timestamptz | oui  |                     |                                        | Technique   | Date de fermeture.                                             |

**Clés étrangères**

- `ussd_sessions_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION
- `ussd_sessions_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Unicité composite**

- `ussd_sessions_shortcode_operator_session_id_key` : (shortcode, operator_session_id)

**Contraintes de validité**

- `ussd_sessions_context_check` : `CHECK (((jsonb_typeof(context) = 'object'::text) AND (pg_column_size(context) <= 4096)))`
- `ussd_sessions_expiry` : `CHECK ((expires_at > created_at))`
- `ussd_sessions_operator_session_id_check` : `CHECK (((char_length(operator_session_id) >= 1) AND (char_length(operator_session_id) <= 120)))`
- `ussd_sessions_shortcode_check` : `CHECK ((shortcode ~ '^[*#0-9]{2,20}$'::text))`
- `ussd_sessions_state_check` : `CHECK ((char_length(state) <= 60))`

**Index**

- `ussd_sessions_expiry_idx` : `CREATE INDEX ussd_sessions_expiry_idx ON public.ussd_sessions USING btree (expires_at) WHERE (closed_at IS NULL)`
- `ussd_sessions_msisdn_idx` : `CREATE INDEX ussd_sessions_msisdn_idx ON public.ussd_sessions USING btree (msisdn_hash, created_at DESC)`

#### user_identity_providers

Association multi-provider OAuth 2.0 — un utilisateur peut lier plusieurs fournisseurs externes (Google, FaceBook, Apple).

| Colonne        | Type        | Null | Défaut              | Clés                                                   | Sensibilité | Description                                                                         |
| -------------- | ----------- | ---- | ------------------- | ------------------------------------------------------ | ----------- | ----------------------------------------------------------------------------------- |
| `id`           | uuid        | non  | `gen_random_uuid()` | PK                                                     | Technique   | Identifiant unique de la ligne.                                                     |
| `user_id`      | uuid        | non  |                     | FK → users.id<br>UNIQUE(user_id, provider)             | Technique   | Utilisateur concerné.                                                               |
| `provider`     | text        | non  |                     | UNIQUE(provider, subject)<br>UNIQUE(user_id, provider) | Technique   | Nom du provider OAuth (google, facebook, apple). Valeurs : google, facebook, apple. |
| `subject`      | text        | non  |                     | UNIQUE(provider, subject)                              | Technique   | Identifiant immuable du compte chez le provider OAuth (champ sub).                  |
| `email`        | text        | oui  |                     |                                                        | Personnelle | Adresse de courriel en minuscules. Donnée personnelle.                              |
| `display_name` | text        | oui  |                     |                                                        | Technique   | Nom affiché retourné par le provider OAuth.                                         |
| `avatar_url`   | text        | oui  |                     |                                                        | Technique   | URL HTTPS de l'avatar (profil utilisateur, en-tête, cartes de membre).              |
| `linked_at`    | timestamptz | non  | `now()`             |                                                        | Technique   | Date et heure de liaison du compte externe.                                         |
| `last_used_at` | timestamptz | oui  |                     |                                                        | Technique   | Dernière utilisation.                                                               |

**Clés étrangères**

- `user_identity_providers_user_id_fkey` : (user_id) → users(id), suppression : CASCADE

**Unicité composite**

- `user_identity_providers_provider_subject_key` : (provider, subject)
- `user_identity_providers_user_provider_key` : (user_id, provider)

**Contraintes de validité**

- `user_identity_providers_avatar_url_check` : `CHECK (((avatar_url IS NULL) OR (avatar_url ~ '^https://'::text)))`
- `user_identity_providers_display_name_check` : `CHECK (((display_name IS NULL) OR (char_length(display_name) <= 200)))`
- `user_identity_providers_email_check` : `CHECK (((email IS NULL) OR ((email = lower(email)) AND (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text))))`
- `user_identity_providers_provider_check` : `CHECK ((provider = ANY (ARRAY['google'::text, 'facebook'::text, 'apple'::text])))`
- `user_identity_providers_subject_check` : `CHECK (((char_length(btrim(subject)) >= 1) AND (char_length(btrim(subject)) <= 255)))`

### Types (énumérations)

| Type                | Valeurs                                                              | Description                                                                               |
| ------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `challenge_purpose` | `signup`, `contact_change`, `password_reset`, `sensitive_action`     | Énumération challenge purpose : signup, contact_change, password_reset, sensitive_action. |
| `consent_type`      | `terms_of_use`, `personal_data_processing`                           | Énumération consent type : terms_of_use, personal_data_processing.                        |
| `contact_channel`   | `email`, `phone`                                                     | Énumération contact channel : email, phone.                                               |
| `user_status`       | `pending_verification`, `active`, `locked`, `disabled`, `anonymized` | Énumération user status : pending_verification, active, locked, disabled, anonymized.     |

## Référentiels : pays, langues, devises, administrations, identifiants

### Tables

#### countries

Pays d'exercice : devise et langue par défaut, fuseau horaire, appartenance à la CEMAC et à l'OHADA. Les six États de la CEMAC sont chargés.

| Colonne            | Type    | Null | Défaut  | Clés                 | Sensibilité | Description                                                       |
| ------------------ | ------- | ---- | ------- | -------------------- | ----------- | ----------------------------------------------------------------- |
| `code`             | char(2) | non  |         | PK                   | Technique   | Code court stable, utilisé dans les échanges et la configuration. |
| `name_fr`          | text    | non  |         |                      | Technique   | Nom en français.                                                  |
| `name_en`          | text    | non  |         |                      | Technique   | Nom en anglais.                                                   |
| `phone_prefix`     | text    | non  |         |                      | Technique   | Indicatif téléphonique international.                             |
| `default_currency` | char(3) | non  |         | FK → currencies.code | Technique   | Devise par défaut du pays.                                        |
| `logo_url`         | text    | oui  |         |                      | Technique   | URL HTTPS du logo.                                                |
| `default_locale`   | text    | non  |         | FK → locales.code    | Technique   | Langue par défaut du pays.                                        |
| `timezone`         | text    | non  |         |                      | Technique   | Fuseau horaire (nom IANA).                                        |
| `is_cemac`         | boolean | non  | `false` |                      | Technique   | Vrai si le pays appartient à la CEMAC.                            |
| `is_ohada`         | boolean | non  | `false` |                      | Technique   | Vrai si le pays appartient à l'OHADA.                             |
| `is_enabled`       | boolean | non  | `false` |                      | Technique   | Vrai si l'élément est activé.                                     |

**Clés étrangères**

- `countries_default_currency_fkey` : (default_currency) → currencies(code), suppression : NO ACTION
- `countries_default_locale_fkey` : (default_locale) → locales(code), suppression : NO ACTION

**Contraintes de validité**

- `countries_code_check` : `CHECK ((code ~ '^[A-Z]{2}$'::text))`
- `countries_logo_url_check` : `CHECK (((logo_url IS NULL) OR (logo_url ~ '^https://'::text)))`
- `countries_phone_prefix_check` : `CHECK ((phone_prefix ~ '^\+[0-9]{1,4}$'::text))`

#### locales

Langues d'interface disponibles, avec le sens d'écriture (droite à gauche pour l'arabe).

| Colonne      | Type    | Null | Défaut  | Clés | Sensibilité | Description                                                       |
| ------------ | ------- | ---- | ------- | ---- | ----------- | ----------------------------------------------------------------- |
| `code`       | text    | non  |         | PK   | Technique   | Code court stable, utilisé dans les échanges et la configuration. |
| `name`       | text    | non  |         |      | Technique   | Nom ou libellé.                                                   |
| `logo_url`   | text    | oui  |         |      | Technique   | URL HTTPS du logo.                                                |
| `is_rtl`     | boolean | non  | `false` |      | Technique   | Vrai si la langue s'écrit de droite à gauche.                     |
| `is_enabled` | boolean | non  | `true`  |      | Technique   | Vrai si l'élément est activé.                                     |

**Contraintes de validité**

- `locales_code_check` : `CHECK ((code ~ '^[a-z]{2,3}$'::text))`
- `locales_logo_url_check` : `CHECK (((logo_url IS NULL) OR (logo_url ~ '^https://'::text)))`

#### currencies

Devises autorisées. Seule XAF est chargée (D-019 : FCFA uniquement au lancement).

| Colonne      | Type     | Null | Défaut | Clés | Sensibilité | Description                                                       |
| ------------ | -------- | ---- | ------ | ---- | ----------- | ----------------------------------------------------------------- |
| `code`       | char(3)  | non  |        | PK   | Technique   | Code court stable, utilisé dans les échanges et la configuration. |
| `name`       | text     | non  |        |      | Technique   | Nom ou libellé.                                                   |
| `minor_unit` | smallint | non  |        |      | Technique   | Nombre de décimales de la devise.                                 |
| `is_enabled` | boolean  | non  | `true` |      | Technique   | Vrai si l'élément est activé.                                     |

**Contraintes de validité**

- `currencies_code_check` : `CHECK ((code ~ '^[A-Z]{3}$'::text))`
- `currencies_minor_unit_check` : `CHECK (((minor_unit >= 0) AND (minor_unit <= 4)))`

#### exchange_rates

Taux de change historisés avec leur source. La parité fixe du franc CFA avec l'euro est chargée. Ajout seul.

| Colonne            | Type                 | Null | Défaut              | Clés                                                                             | Sensibilité | Description                                                                                    |
| ------------------ | -------------------- | ---- | ------------------- | -------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `id`               | uuid                 | non  | `gen_random_uuid()` | PK                                                                               | Technique   | Identifiant unique de la ligne.                                                                |
| `base_currency`    | char(3)              | non  |                     | FK → currencies.code<br>UNIQUE(base_currency, quote_currency, rate_date, source) | Technique   | Devise de référence (ou, pour un taux, devise unitaire).                                       |
| `quote_currency`   | char(3)              | non  |                     | FK → currencies.code<br>UNIQUE(base_currency, quote_currency, rate_date, source) | Technique   | Devise dans laquelle le taux est exprimé : une unité de base vaut rate unités de cette devise. |
| `rate`             | numeric(20,10)       | non  |                     |                                                                                  | Technique   | Taux de conversion, NUMERIC(20,10).                                                            |
| `rate_date`        | date                 | non  |                     | UNIQUE(base_currency, quote_currency, rate_date, source)                         | Technique   | Date de validité du taux.                                                                      |
| `source`           | exchange_rate_source | non  |                     | UNIQUE(base_currency, quote_currency, rate_date, source)                         | Technique   | Origine de la donnée. Valeurs : fixed_parity, central_bank, provider, manual.                  |
| `source_reference` | text                 | non  |                     |                                                                                  | Technique   | Référence du texte ou du document officiel.                                                    |
| `is_fixed`         | boolean              | non  | `false`             |                                                                                  | Technique   | Vrai pour une parité officielle fixe.                                                          |
| `recorded_by`      | uuid                 | oui  |                     | FK → users.id                                                                    | Technique   | Utilisateur qui a enregistré la ligne.                                                         |
| `recorded_at`      | timestamptz          | non  | `now()`             |                                                                                  | Technique   | Date d'enregistrement.                                                                         |

**Clés étrangères**

- `exchange_rates_base_currency_fkey` : (base_currency) → currencies(code), suppression : NO ACTION
- `exchange_rates_quote_currency_fkey` : (quote_currency) → currencies(code), suppression : NO ACTION
- `exchange_rates_recorded_by_fkey` : (recorded_by) → users(id), suppression : NO ACTION

**Unicité composite**

- `exchange_rates_base_currency_quote_currency_rate_date_sourc_key` : (base_currency, quote_currency, rate_date, source)

**Contraintes de validité**

- `exchange_rates_distinct_currencies` : `CHECK ((base_currency <> quote_currency))`
- `exchange_rates_fixed_source` : `CHECK ((is_fixed = (source = 'fixed_parity'::exchange_rate_source)))`
- `exchange_rates_rate_check` : `CHECK ((rate > (0)::numeric))`
- `exchange_rates_source_reference_check` : `CHECK ((char_length(btrim(source_reference)) > 0))`

**Index**

- `exchange_rates_lookup_idx` : `CREATE INDEX exchange_rates_lookup_idx ON public.exchange_rates USING btree (base_currency, quote_currency, rate_date DESC)`

**Triggers**

- `exchange_rates_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.

#### tax_authorities

Administrations fiscales par pays (DGI et équivalents). Rattachement d'une organisation et des jeux de règles.

| Colonne        | Type        | Null | Défaut              | Clés                                            | Sensibilité | Description                                                                     |
| -------------- | ----------- | ---- | ------------------- | ----------------------------------------------- | ----------- | ------------------------------------------------------------------------------- |
| `id`           | uuid        | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, country_code)                  | Technique   | Identifiant unique de la ligne.                                                 |
| `country_code` | char(2)     | non  |                     | FK → countries.code<br>UNIQUE(id, country_code) | Technique   | Code pays ISO 3166-1 alpha-2.                                                   |
| `code`         | text        | non  |                     | UNIQUE                                          | Technique   | Code court stable, utilisé dans les échanges et la configuration.               |
| `name`         | text        | non  |                     |                                                 | Technique   | Nom ou libellé.                                                                 |
| `kind`         | text        | non  |                     |                                                 | Technique   | Catégorie de l'objet. Valeurs : tax, customs, social_security, treasury, other. |
| `logo_url`     | text        | oui  |                     |                                                 | Technique   | URL HTTPS du logo.                                                              |
| `website_url`  | text        | oui  |                     |                                                 | Technique   | Adresse du site officiel.                                                       |
| `created_at`   | timestamptz | non  | `now()`             |                                                 | Technique   | Date et heure de création.                                                      |

**Clés étrangères**

- `tax_authorities_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION

**Unicité composite**

- `tax_authorities_id_country_code_key` : (id, country_code)

**Contraintes de validité**

- `tax_authorities_code_check` : `CHECK ((code ~ '^[a-z0-9_]+$'::text))`
- `tax_authorities_kind_check` : `CHECK ((kind = ANY (ARRAY['tax'::text, 'customs'::text, 'social_security'::text, 'treasury'::text, 'other'::text])))`
- `tax_authorities_logo_url_check` : `CHECK (((logo_url IS NULL) OR (logo_url ~ '^https://'::text)))`
- `tax_authorities_website_url_check` : `CHECK (((website_url IS NULL) OR (website_url ~ '^https://'::text)))`

**Index**

- `tax_authorities_country_idx` : `CREATE INDEX tax_authorities_country_idx ON public.tax_authorities USING btree (country_code)`

#### tax_centres

Centres de rattachement d'une administration fiscale (centre des grandes entreprises, centre des impôts, etc.). Vide : à alimenter avec l'administration.

| Colonne        | Type    | Null | Défaut              | Clés                                                                              | Sensibilité | Description                                                       |
| -------------- | ------- | ---- | ------------------- | --------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------- |
| `id`           | uuid    | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, authority_id)                                                    | Technique   | Identifiant unique de la ligne.                                   |
| `authority_id` | uuid    | non  |                     | FK → tax_authorities.id<br>UNIQUE(authority_id, code)<br>UNIQUE(id, authority_id) | Technique   | Administration fiscale.                                           |
| `code`         | text    | non  |                     | UNIQUE(authority_id, code)                                                        | Technique   | Code court stable, utilisé dans les échanges et la configuration. |
| `name`         | text    | non  |                     |                                                                                   | Technique   | Nom ou libellé.                                                   |
| `category`     | text    | oui  |                     |                                                                                   | Technique   | Catégorie.                                                        |
| `city`         | text    | oui  |                     |                                                                                   | Personnelle | Ville. Donnée personnelle quand elle se rapporte à une personne.  |
| `is_active`    | boolean | non  | `true`              |                                                                                   | Technique   | Vrai si l'élément est utilisable.                                 |

**Clés étrangères**

- `tax_centres_authority_id_fkey` : (authority_id) → tax_authorities(id), suppression : NO ACTION

**Unicité composite**

- `tax_centres_authority_id_code_key` : (authority_id, code)
- `tax_centres_id_authority_id_key` : (id, authority_id)

**Contraintes de validité**

- `tax_centres_code_check` : `CHECK ((code ~ '^[a-z0-9_]+$'::text))`

#### identifier_schemes

Types d'identifiants officiels par pays (NIU, RCCM...). Le format n'est contrôlé que s'il a été confirmé.

| Colonne            | Type    | Null | Défaut  | Clés                | Sensibilité | Description                                                                                    |
| ------------------ | ------- | ---- | ------- | ------------------- | ----------- | ---------------------------------------------------------------------------------------------- |
| `code`             | text    | non  |         | PK                  | Technique   | Code court stable, utilisé dans les échanges et la configuration.                              |
| `country_code`     | char(2) | oui  |         | FK → countries.code | Technique   | Code pays ISO 3166-1 alpha-2.                                                                  |
| `kind`             | text    | non  |         |                     | Technique   | Catégorie de l'objet. Valeurs : tax_id, company_registry, national_id, social_security, other. |
| `label`            | text    | non  |         |                     | Technique   | Libellé affiché.                                                                               |
| `format_regex`     | text    | oui  |         |                     | Technique   | Expression régulière du format, renseignée seulement si le format est confirmé.                |
| `format_confirmed` | boolean | non  | `false` |                     | Technique   | Vrai si le format a été confirmé par une source officielle.                                    |
| `is_enabled`       | boolean | non  | `true`  |                     | Technique   | Vrai si l'élément est activé.                                                                  |

**Clés étrangères**

- `identifier_schemes_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION

**Contraintes de validité**

- `identifier_schemes_code_check` : `CHECK ((code ~ '^[a-z0-9_]+$'::text))`
- `identifier_schemes_kind_check` : `CHECK ((kind = ANY (ARRAY['tax_id'::text, 'company_registry'::text, 'national_id'::text, 'social_security'::text, 'other'::text])))`
- `identifier_schemes_regex_needs_confirmation` : `CHECK (((format_regex IS NULL) OR format_confirmed))`

### Fonctions

| Nom                    | Arguments                                              | Retour    | Appelable (backend) | Utilisée par (triggers) | Description                                                                                                                                                                            |
| ---------------------- | ------------------------------------------------------ | --------- | ------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fx_rate`              | `p_from character, p_to character, p_on date`          | `numeric` | Oui                 | —                       | Retourne le taux de conversion entre deux devises à une date, en direct, inverse ou via l'euro. NULL si aucun taux.                                                                    |
| `fx_tolerance`         | `p_currency character`                                 | `numeric` | Oui                 | —                       | Tolérance d'arrondi d'une devise : une demi-unité de sa plus petite décimale.                                                                                                          |
| `sync_ensure_currency` | `p_code character, p_name text, p_minor_unit smallint` | `void`    | Oui                 | —                       | Auto-crée une devise désactivée (is_enabled = false) si absente. Utilisée exclusivement par SyncExchangeRatesUseCase. SECURITY DEFINER pour contourner le REVOKE de la migration 0011. |

### Types (énumérations)

| Type                   | Valeurs                                              | Description                                                                      |
| ---------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------- |
| `exchange_rate_source` | `fixed_parity`, `central_bank`, `provider`, `manual` | Énumération exchange rate source : fixed_parity, central_bank, provider, manual. |

## Organisations, rôles, accès et branding

### Tables

#### organizations

Espace de travail d'un contribuable : personne physique (individual) ou entité (legal_entity). Hypothèse H-01 pour D-004 : un seul concept porte profil fiscal et organisation.

| Colonne                      | Type                | Null | Défaut                               | Clés                                                     | Sensibilité | Description                                                                                                                                                     |
| ---------------------------- | ------------------- | ---- | ------------------------------------ | -------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                         | uuid                | non  | `gen_random_uuid()`                  | PK                                                       | Technique   | Identifiant unique de la ligne.                                                                                                                                 |
| `kind`                       | organization_kind   | non  |                                      |                                                          | Technique   | Catégorie de l'objet. Valeurs : individual, legal_entity.                                                                                                       |
| `legal_name`                 | text                | non  |                                      |                                                          | Personnelle | Dénomination légale. Pour une activité individuelle, c'est le nom de la personne : donnée personnelle.                                                          |
| `trade_name`                 | text                | oui  |                                      |                                                          | Personnelle | Nom commercial.                                                                                                                                                 |
| `sector`                     | text                | oui  |                                      |                                                          | Technique   | Secteur d'activité.                                                                                                                                             |
| `country_code`               | char(2)             | non  | `'CM'::bpchar`                       | FK → countries.code                                      | Technique   | Code pays ISO 3166-1 alpha-2.                                                                                                                                   |
| `region`                     | text                | oui  |                                      |                                                          | Technique   | Région administrative.                                                                                                                                          |
| `city`                       | text                | oui  |                                      |                                                          | Personnelle | Ville. Donnée personnelle quand elle se rapporte à une personne.                                                                                                |
| `address`                    | text                | oui  |                                      |                                                          | Personnelle | Adresse postale. Donnée personnelle.                                                                                                                            |
| `base_currency`              | char(3)             | non  | `'XAF'::bpchar`                      | FK → currencies.code                                     | Technique   | Devise de référence (ou, pour un taux, devise unitaire).                                                                                                        |
| `verification_status`        | verification_status | non  | `'to_complete'::verification_status` |                                                          | Technique   | Statut interne de vérification du profil. Une saisie ne vaut pas identité officiellement vérifiée.                                                              |
| `verified_at`                | timestamptz         | oui  |                                      |                                                          | Technique   | Date de vérification.                                                                                                                                           |
| `require_declaration_review` | boolean             | non  | `false`                              |                                                          | Technique   | Si vrai, toute déclaration exige une approbation par une personne différente du préparateur (principe des quatre yeux). Copié sur chaque dossier à sa création. |
| `created_by`                 | uuid                | non  |                                      | FK → users.id                                            | Technique   | Utilisateur qui a créé la ligne.                                                                                                                                |
| `created_at`                 | timestamptz         | non  | `now()`                              |                                                          | Technique   | Date et heure de création.                                                                                                                                      |
| `updated_at`                 | timestamptz         | non  | `now()`                              |                                                          | Technique   | Date et heure de la dernière modification.                                                                                                                      |
| `closed_at`                  | timestamptz         | oui  |                                      |                                                          | Technique   | Date de fermeture.                                                                                                                                              |
| `closed_by`                  | uuid                | oui  |                                      | FK → users.id                                            | Technique   | Référence vers users(id).                                                                                                                                       |
| `closed_reason`              | text                | oui  |                                      |                                                          | Technique   | Motif de la fermeture (3–500 chars). NULL si active ou motif non renseigné.                                                                                     |
| `tax_authority_id`           | uuid                | oui  |                                      | FK → tax_authorities.id<br>FK → tax_centres.authority_id | Technique   | Administration fiscale compétente.                                                                                                                              |
| `tax_centre_id`              | uuid                | oui  |                                      | FK → tax_centres.id                                      | Technique   | Centre de rattachement fiscal.                                                                                                                                  |
| `fiscal_year_start_month`    | smallint            | non  | `1`                                  |                                                          | Technique   | Mois de début de l'exercice fiscal, de 1 à 12.                                                                                                                  |
| `account_plan_id`            | uuid                | oui  |                                      | FK → account_plans.id                                    | Technique   | Plan comptable de l'organisation. Doit être validé pour comptabiliser.                                                                                          |
| `row_version`                | integer             | non  | `1`                                  |                                                          | Technique   | Version de la ligne, incrémentée à chaque modification, pour détecter les conflits d'édition hors connexion.                                                    |
| `slug`                       | text                | oui  |                                      |                                                          | Technique   | Identifiant URL-safe unique pour la marketplace et les sous-domaines (ex. acme-cm). Nullable, obligatoire si is_marketplace_public.                             |
| `logo_url`                   | text                | oui  |                                      |                                                          | Technique   | URL HTTPS du logo (Supabase Storage). Affiché dans la marketplace et les pages de connexion personnalisées.                                                     |
| `cover_url`                  | text                | oui  |                                      |                                                          | Technique   | URL HTTPS de l'image de couverture (bannière marketplace et page de connexion).                                                                                 |
| `website_url`                | text                | oui  |                                      |                                                          | Technique   | Site officiel de l'organisation.                                                                                                                                |
| `contact_email`              | text                | oui  |                                      |                                                          | Technique   | Email de contact public. Donnée commerciale.                                                                                                                    |
| `contact_phone`              | text                | oui  |                                      |                                                          | Technique   | Téléphone de contact public (E.164).                                                                                                                            |
| `short_description`          | text                | oui  |                                      |                                                          | Technique   | Accroche marketing (max 200 caractères).                                                                                                                        |
| `long_description`           | text                | oui  |                                      |                                                          | Technique   | Description longue (markdown) affichée sur la page marketplace.                                                                                                 |
| `login_hero_text`            | text                | oui  |                                      |                                                          | Technique   | Texte d'accroche des pages de connexion (max 300 caractères).                                                                                                   |
| `login_background_url`       | text                | oui  |                                      |                                                          | Technique   | URL HTTPS de l'image de fond des pages de connexion/inscription.                                                                                                |
| `theme`                      | jsonb               | non  | `'{}'::jsonb`                        |                                                          | Technique   | Thème JSONB des pages de connexion : { primaryColor, secondaryColor, accentColor, fontFamily, borderRadius }. Validé côté Zod.                                  |
| `is_marketplace_public`      | boolean             | non  | `false`                              |                                                          | Technique   | Vrai si l'organisation est visible dans la marketplace. Requiert un slug.                                                                                       |
| `is_featured`                | boolean             | non  | `false`                              |                                                          | Technique   | Vrai si l'organisation est mise en avant dans la marketplace.                                                                                                   |
| `sort_order`                 | smallint            | non  | `0`                                  |                                                          | Technique   | Ordre d'affichage dans la marketplace (petites valeurs d'abord).                                                                                                |
| `marketplace_published_at`   | timestamptz         | oui  |                                      |                                                          | Technique   | Date de première publication dans la marketplace. Maintenue automatiquement par organizations_marketplace_publish_guard.                                        |

**Clés étrangères**

- `organizations_account_plan_id_fkey` : (account_plan_id) → account_plans(id), suppression : NO ACTION
- `organizations_base_currency_fkey` : (base_currency) → currencies(code), suppression : NO ACTION
- `organizations_closed_by_fkey` : (closed_by) → users(id), suppression : NO ACTION
- `organizations_country_fk` : (country_code) → countries(code), suppression : NO ACTION
- `organizations_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `organizations_tax_authority_id_fkey` : (tax_authority_id) → tax_authorities(id), suppression : NO ACTION
- `organizations_tax_centre_fk` : (tax_centre_id, tax_authority_id) → tax_centres(id, authority_id), suppression : NO ACTION

**Contraintes de validité**

- `organizations_closed_reason_check` : `CHECK (((closed_reason IS NULL) OR ((char_length(btrim(closed_reason)) >= 3) AND (char_length(closed_reason) <= 500))))`
- `organizations_closure_consistency` : `CHECK (((closed_at IS NULL) = (closed_by IS NULL)))`
- `organizations_contact_email_check` : `CHECK (((contact_email IS NULL) OR ((contact_email = lower(contact_email)) AND (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text))))`
- `organizations_contact_phone_check` : `CHECK (((contact_phone IS NULL) OR (contact_phone ~ '^\+[1-9][0-9]{7,14}$'::text)))`
- `organizations_country_code_check` : `CHECK ((country_code ~ '^[A-Z]{2}$'::text))`
- `organizations_cover_url_check` : `CHECK (((cover_url IS NULL) OR (cover_url ~ '^https://'::text)))`
- `organizations_fiscal_year_start_month_check` : `CHECK (((fiscal_year_start_month >= 1) AND (fiscal_year_start_month <= 12)))`
- `organizations_legal_name_check` : `CHECK (((char_length(btrim(legal_name)) >= 2) AND (char_length(btrim(legal_name)) <= 250)))`
- `organizations_login_background_url_check` : `CHECK (((login_background_url IS NULL) OR (login_background_url ~ '^https://'::text)))`
- `organizations_login_hero_text_check` : `CHECK (((login_hero_text IS NULL) OR (char_length(login_hero_text) <= 300)))`
- `organizations_logo_url_check` : `CHECK (((logo_url IS NULL) OR (logo_url ~ '^https://'::text)))`
- `organizations_public_needs_slug` : `CHECK (((NOT is_marketplace_public) OR (slug IS NOT NULL)))`
- `organizations_short_description_check` : `CHECK (((short_description IS NULL) OR (char_length(short_description) <= 200)))`
- `organizations_slug_check` : `CHECK (((slug IS NULL) OR ((slug = lower(slug)) AND (slug ~ '^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$'::text))))`
- `organizations_tax_centre_needs_authority` : `CHECK (((tax_centre_id IS NULL) OR (tax_authority_id IS NOT NULL)))`
- `organizations_theme_check` : `CHECK (((jsonb_typeof(theme) = 'object'::text) AND (pg_column_size(theme) <= 4096)))`
- `organizations_trade_name_check` : `CHECK (((trade_name IS NULL) OR ((char_length(btrim(trade_name)) >= 1) AND (char_length(btrim(trade_name)) <= 250))))`
- `organizations_verified_has_date` : `CHECK (((verification_status <> 'verified'::verification_status) OR (verified_at IS NOT NULL)))`
- `organizations_website_url_check` : `CHECK (((website_url IS NULL) OR (website_url ~ '^https://'::text)))`

**Index**

- `organizations_closed_at_idx` : `CREATE INDEX organizations_closed_at_idx ON public.organizations USING btree (closed_at) WHERE (closed_at IS NOT NULL)`
- `organizations_created_by_idx` : `CREATE INDEX organizations_created_by_idx ON public.organizations USING btree (created_by)`
- `organizations_marketplace_idx` : `CREATE INDEX organizations_marketplace_idx ON public.organizations USING btree (sort_order, is_featured DESC, legal_name) WHERE (is_marketplace_public AND (closed_at IS NULL))`
- `organizations_slug_key` : `CREATE UNIQUE INDEX organizations_slug_key ON public.organizations USING btree (slug) WHERE ((slug IS NOT NULL) AND (closed_at IS NULL))`

**Triggers**

- `organizations_base_currency_guard` : BEFORE UPDATE OF base_currency → `organization_base_currency_guard()` — La devise de référence ne change plus dès que l'organisation a des données comptables.
- `organizations_close_identifiers` : AFTER UPDATE OF closed_at → `organization_close_identifiers()` — Libère les identifiants d'une organisation clôturée.
- `organizations_close_pending_invitations` : AFTER UPDATE OF closed_at → `organization_close_pending_invitations()` — Révoque les invitations en attente à la clôture de l'organisation.
- `organizations_marketplace_publish` : BEFORE UPDATE → `organizations_marketplace_publish_guard()` — Met à jour marketplace_published_at quand is_marketplace_public bascule de false à true (publie) ou true à false (dépublie).
- `organizations_row_version` : BEFORE UPDATE → `bump_row_version()` — Incrémente la version de ligne à chaque modification pour la détection de conflit hors connexion.
- `organizations_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.
- `organizations_tax_authority_guard` : BEFORE INSERT OR UPDATE OF country_code, tax_authority_id → `organization_tax_authority_guard()` — L'administration fiscale d'une organisation appartient à son pays.
- `organizations_verification_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### organization_verifications

Historique des vérifications d'identité, de NIU et d'activité avec leur résultat et leur source (UC-02). Append-only.

| Colonne              | Type                | Null | Défaut              | Clés                  | Sensibilité | Description                                                                                                                         |
| -------------------- | ------------------- | ---- | ------------------- | --------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | uuid                | non  | `gen_random_uuid()` | PK                    | Technique   | Identifiant unique de la ligne.                                                                                                     |
| `organization_id`    | uuid                | non  |                     | FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                      |
| `check_type`         | text                | non  |                     |                       | Technique   | Nature du contrôle : identifiant fiscal, identité ou activité. Valeurs : niu, identity, activity.                                   |
| `result`             | verification_result | non  |                     |                       | Technique   | Résultat de la vérification : en attente, vérifié, échec ou service indisponible. Valeurs : pending, verified, failed, unavailable. |
| `source`             | verification_source | non  |                     |                       | Technique   | Origine de la donnée. Valeurs : manual_review, integration.                                                                         |
| `external_reference` | text                | oui  |                     |                       | Technique   | Référence attribuée par le système ou l'organisme externe.                                                                          |
| `checked_by`         | uuid                | oui  |                     | FK → users.id         | Technique   | Référence vers users(id).                                                                                                           |
| `checked_at`         | timestamptz         | non  | `now()`             |                       | Technique   | Date et heure : checked.                                                                                                            |
| `details`            | jsonb               | non  | `'{}'::jsonb`       |                       | Technique   | Détails structurés minimisés.                                                                                                       |

**Clés étrangères**

- `organization_verifications_checked_by_fkey` : (checked_by) → users(id), suppression : NO ACTION
- `organization_verifications_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Contraintes de validité**

- `organization_verifications_actor` : `CHECK (((source = 'integration'::verification_source) OR (checked_by IS NOT NULL)))`
- `organization_verifications_check_type_check` : `CHECK ((check_type = ANY (ARRAY['niu'::text, 'identity'::text, 'activity'::text])))`
- `organization_verifications_details_check` : `CHECK ((jsonb_typeof(details) = 'object'::text))`

**Index**

- `organization_verifications_org_idx` : `CREATE INDEX organization_verifications_org_idx ON public.organization_verifications USING btree (organization_id, checked_at DESC)`

**Triggers**

- `organization_verifications_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.

#### organization_identifiers

Identifiants officiels d'une organisation selon le schéma du pays, avec leur résultat de vérification. Un identifiant ne peut appartenir qu'à une organisation active.

| Colonne               | Type                | Null | Défaut                           | Clés                                                                 | Sensibilité | Description                                                                                       |
| --------------------- | ------------------- | ---- | -------------------------------- | -------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------- |
| `id`                  | uuid                | non  | `gen_random_uuid()`              | PK                                                                   | Technique   | Identifiant unique de la ligne.                                                                   |
| `organization_id`     | uuid                | non  |                                  | FK → organizations.id<br>UNIQUE(organization_id, scheme_code)        | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                    |
| `scheme_code`         | text                | non  |                                  | FK → identifier_schemes.code<br>UNIQUE(organization_id, scheme_code) | Technique   | Schéma d'identifiant utilisé.                                                                     |
| `value`               | text                | non  |                                  |                                                                      | Technique   | Valeur de l'identifiant officiel (normalisée en majuscules).                                      |
| `verification_result` | verification_result | non  | `'pending'::verification_result` |                                                                      | Technique   | Résultat de la vérification de l'identifiant. Valeurs : pending, verified, failed, unavailable.   |
| `verification_source` | verification_source | oui  |                                  |                                                                      | Technique   | Origine de la vérification : revue manuelle ou intégration. Valeurs : manual_review, integration. |
| `verified_at`         | timestamptz         | oui  |                                  |                                                                      | Technique   | Date de vérification.                                                                             |
| `is_primary`          | boolean             | non  | `false`                          |                                                                      | Technique   | Vrai pour l'identifiant ou la connexion principale dans son contexte.                             |
| `active`              | boolean             | non  | `true`                           |                                                                      | Technique   | Vrai tant que l'organisation propriétaire n'est pas clôturée. Libère l'identifiant à la clôture.  |
| `created_at`          | timestamptz         | non  | `now()`                          |                                                                      | Technique   | Date et heure de création.                                                                        |

**Clés étrangères**

- `organization_identifiers_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `organization_identifiers_scheme_code_fkey` : (scheme_code) → identifier_schemes(code), suppression : NO ACTION

**Unicité composite**

- `organization_identifiers_organization_id_scheme_code_key` : (organization_id, scheme_code)

**Contraintes de validité**

- `organization_identifiers_value_check` : `CHECK (((value = upper(btrim(value))) AND ((char_length(value) >= 3) AND (char_length(value) <= 40)) AND (value ~ '^[A-Z0-9./-]+$'::text)))`
- `organization_identifiers_verified_trace` : `CHECK (((verification_result = 'verified'::verification_result) = ((verified_at IS NOT NULL) AND (verification_source IS NOT NULL))))`

**Index**

- `organization_identifiers_active_value_key` : `CREATE UNIQUE INDEX organization_identifiers_active_value_key ON public.organization_identifiers USING btree (scheme_code, value) WHERE active`
- `organization_identifiers_primary_key` : `CREATE UNIQUE INDEX organization_identifiers_primary_key ON public.organization_identifiers USING btree (organization_id) WHERE is_primary`

**Triggers**

- `organization_identifiers_guard` : BEFORE INSERT OR UPDATE OF scheme_code, value, organization_id → `organization_identifier_guard()` — Un identifiant respecte le schéma de son pays et le format confirmé.

#### fiscal_years

Exercices fiscaux d'une organisation, sans chevauchement. Un exercice clôturé n'accepte plus de comptabilisation.

| Colonne           | Type          | Null | Défaut                  | Clés                                                                                   | Sensibilité | Description                                                                                         |
| ----------------- | ------------- | ---- | ----------------------- | -------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------- |
| `id`              | uuid          | non  | `gen_random_uuid()`     | PK<br>UNIQUE(id, organization_id)                                                      | Technique   | Identifiant unique de la ligne.                                                                     |
| `organization_id` | uuid          | non  |                         | FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, label) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                      |
| `label`           | text          | non  |                         | UNIQUE(organization_id, label)                                                         | Technique   | Libellé affiché.                                                                                    |
| `period`          | daterange     | non  |                         |                                                                                        | Technique   | Intervalle de dates borné, début inclus et fin exclue.                                              |
| `status`          | period_status | non  | `'open'::period_status` |                                                                                        | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : open, closed. |
| `closed_at`       | timestamptz   | oui  |                         |                                                                                        | Technique   | Date de fermeture.                                                                                  |
| `closed_by`       | uuid          | oui  |                         | FK → users.id                                                                          | Technique   | Référence vers users(id).                                                                           |

**Clés étrangères**

- `fiscal_years_closed_by_fkey` : (closed_by) → users(id), suppression : NO ACTION
- `fiscal_years_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `fiscal_years_id_organization_id_key` : (id, organization_id)
- `fiscal_years_organization_id_label_key` : (organization_id, label)

**Contraintes de validité**

- `fiscal_years_bounded` : `CHECK (((NOT isempty(period)) AND (NOT lower_inf(period)) AND (NOT upper_inf(period))))`
- `fiscal_years_closure` : `CHECK (((status = 'closed'::period_status) = ((closed_at IS NOT NULL) AND (closed_by IS NOT NULL))))`
- `fiscal_years_label_check` : `CHECK (((char_length(btrim(label)) >= 1) AND (char_length(btrim(label)) <= 40)))`
- `fiscal_years_no_overlap` : `EXCLUDE USING gist (organization_id WITH =, period WITH &&)`

#### roles

Rôles d'organisation ou de plateforme. Les rôles système (organization_id nul) sont fixes (H-04, D-011).

| Colonne           | Type            | Null | Défaut              | Clés                  | Sensibilité | Description                                                                                        |
| ----------------- | --------------- | ---- | ------------------- | --------------------- | ----------- | -------------------------------------------------------------------------------------------------- |
| `id`              | uuid            | non  | `gen_random_uuid()` | PK                    | Technique   | Identifiant unique de la ligne.                                                                    |
| `code`            | text            | non  |                     |                       | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                  |
| `label`           | text            | non  |                     |                       | Technique   | Libellé affiché.                                                                                   |
| `scope_kind`      | role_scope_kind | non  |                     |                       | Technique   | Portée du rôle ou de la permission : organisation ou plateforme. Valeurs : organization, platform. |
| `organization_id` | uuid            | oui  |                     | FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                     |
| `is_system`       | boolean         | non  | `true`              |                       | Technique   | Vrai pour un rôle fourni par GUC.                                                                  |
| `created_at`      | timestamptz     | non  | `now()`             |                       | Technique   | Date et heure de création.                                                                         |

**Clés étrangères**

- `roles_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Contraintes de validité**

- `roles_code_check` : `CHECK ((code ~ '^[a-z_]+$'::text))`
- `roles_custom_needs_organization` : `CHECK ((is_system OR (organization_id IS NOT NULL)))`
- `roles_platform_has_no_organization` : `CHECK (((scope_kind = 'organization'::role_scope_kind) OR (organization_id IS NULL)))`

**Index**

- `roles_code_key` : `CREATE UNIQUE INDEX roles_code_key ON public.roles USING btree (code, COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid))`

#### permissions

Catalogue des permissions atomiques vérifiées côté serveur.

| Colonne       | Type            | Null | Défaut | Clés | Sensibilité | Description                                                                                        |
| ------------- | --------------- | ---- | ------ | ---- | ----------- | -------------------------------------------------------------------------------------------------- |
| `code`        | text            | non  |        | PK   | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                  |
| `scope_kind`  | role_scope_kind | non  |        |      | Technique   | Portée du rôle ou de la permission : organisation ou plateforme. Valeurs : organization, platform. |
| `description` | text            | non  |        |      | Technique   | Texte descriptif.                                                                                  |

**Contraintes de validité**

- `permissions_code_check` : `CHECK ((code ~ '^[a-z_]+\.[a-z_]+$'::text))`

#### role_permissions

Association rôle - permission.

| Colonne           | Type | Null | Défaut | Clés                        | Sensibilité | Description                                   |
| ----------------- | ---- | ---- | ------ | --------------------------- | ----------- | --------------------------------------------- |
| `role_id`         | uuid | non  |        | FK → roles.id<br>PK         | Technique   | Référence vers roles(id).                     |
| `permission_code` | text | non  |        | FK → permissions.code<br>PK | Technique   | Permission interne correspondant à la portée. |

**Clés étrangères**

- `role_permissions_permission_code_fkey` : (permission_code) → permissions(code), suppression : NO ACTION
- `role_permissions_role_id_fkey` : (role_id) → roles(id), suppression : CASCADE

**Index**

- `role_permissions_permission_idx` : `CREATE INDEX role_permissions_permission_idx ON public.role_permissions USING btree (permission_code)`

#### organization_memberships

Appartenance d'un utilisateur à une organisation (UC-08). Une seule ligne par couple, l'historique de statut passe par l'audit.

| Colonne           | Type              | Null | Défaut                        | Clés                                                                                     | Sensibilité | Description                                                                                                       |
| ----------------- | ----------------- | ---- | ----------------------------- | ---------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------- |
| `id`              | uuid              | non  | `gen_random_uuid()`           | PK<br>UNIQUE(id, organization_id)                                                        | Technique   | Identifiant unique de la ligne.                                                                                   |
| `organization_id` | uuid              | non  |                               | FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, user_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                    |
| `user_id`         | uuid              | non  |                               | FK → users.id<br>UNIQUE(organization_id, user_id)                                        | Technique   | Utilisateur concerné.                                                                                             |
| `status`          | membership_status | non  | `'active'::membership_status` |                                                                                          | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : active, suspended, revoked. |
| `joined_at`       | timestamptz       | non  | `now()`                       |                                                                                          | Technique   | Date et heure : joined.                                                                                           |
| `revoked_at`      | timestamptz       | oui  |                               |                                                                                          | Technique   | Date de révocation.                                                                                               |
| `revoked_by`      | uuid              | oui  |                               | FK → users.id                                                                            | Technique   | Référence vers users(id).                                                                                         |
| `created_at`      | timestamptz       | non  | `now()`                       |                                                                                          | Technique   | Date et heure de création.                                                                                        |

**Clés étrangères**

- `organization_memberships_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `organization_memberships_revoked_by_fkey` : (revoked_by) → users(id), suppression : NO ACTION
- `organization_memberships_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Unicité composite**

- `organization_memberships_id_organization_id_key` : (id, organization_id)
- `organization_memberships_organization_id_user_id_key` : (organization_id, user_id)

**Contraintes de validité**

- `organization_memberships_revocation` : `CHECK (((status = 'revoked'::membership_status) = (revoked_at IS NOT NULL)))`

**Index**

- `organization_memberships_user_idx` : `CREATE INDEX organization_memberships_user_idx ON public.organization_memberships USING btree (user_id) WHERE (status = 'active'::membership_status)`

**Triggers**

- `organization_memberships_cascade` : AFTER UPDATE OF status → `membership_revocation_cascade()` — Révoquer un membre révoque tous ses droits.
- `organization_memberships_keep_owner` : AFTER UPDATE → `organization_keeps_owner()` — Une organisation conserve toujours un propriétaire actif.

#### access_grants

Rôle attribué à un membre, avec périmètre de période (comptable limité à une période) et durée de validité (UC-08).

| Colonne         | Type         | Null | Défaut                   | Clés                             | Sensibilité | Description                                                                                            |
| --------------- | ------------ | ---- | ------------------------ | -------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| `id`            | uuid         | non  | `gen_random_uuid()`      | PK                               | Technique   | Identifiant unique de la ligne.                                                                        |
| `membership_id` | uuid         | non  |                          | FK → organization_memberships.id | Technique   | Référence vers organization_memberships(id).                                                           |
| `role_id`       | uuid         | non  |                          | FK → roles.id                    | Technique   | Référence vers roles(id).                                                                              |
| `status`        | grant_status | non  | `'active'::grant_status` |                                  | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : active, revoked. |
| `period_from`   | date         | oui  |                          |                                  | Technique   | Début de la période de données accessible. Vide : sans limite.                                         |
| `period_to`     | date         | oui  |                          |                                  | Technique   | Fin de la période de données accessible. Vide : sans limite.                                           |
| `valid_until`   | timestamptz  | oui  |                          |                                  | Technique   | Fin de validité de l'accès. Nul : jusqu'à révocation.                                                  |
| `granted_by`    | uuid         | non  |                          | FK → users.id                    | Technique   | Référence vers users(id).                                                                              |
| `granted_at`    | timestamptz  | non  | `now()`                  |                                  | Technique   | Date et heure : granted.                                                                               |
| `revoked_at`    | timestamptz  | oui  |                          |                                  | Technique   | Date de révocation.                                                                                    |
| `revoked_by`    | uuid         | oui  |                          | FK → users.id                    | Technique   | Référence vers users(id).                                                                              |

**Clés étrangères**

- `access_grants_granted_by_fkey` : (granted_by) → users(id), suppression : NO ACTION
- `access_grants_membership_id_fkey` : (membership_id) → organization_memberships(id), suppression : NO ACTION
- `access_grants_revoked_by_fkey` : (revoked_by) → users(id), suppression : NO ACTION
- `access_grants_role_id_fkey` : (role_id) → roles(id), suppression : NO ACTION

**Contraintes de validité**

- `access_grants_period` : `CHECK (((period_from IS NULL) OR (period_to IS NULL) OR (period_to >= period_from)))`
- `access_grants_revocation` : `CHECK (((status = 'revoked'::grant_status) = (revoked_at IS NOT NULL)))`

**Index**

- `access_grants_active_key` : `CREATE UNIQUE INDEX access_grants_active_key ON public.access_grants USING btree (membership_id, role_id, COALESCE(period_from, '-infinity'::date), COALESCE(period_to, 'infinity'::date)) WHERE (status = 'active'::grant_status)`
- `access_grants_role_idx` : `CREATE INDEX access_grants_role_idx ON public.access_grants USING btree (role_id)`

**Triggers**

- `access_grants_keep_owner` : AFTER UPDATE → `organization_keeps_owner()` — Une organisation conserve toujours un propriétaire actif.
- `access_grants_scope` : BEFORE INSERT OR UPDATE OF role_id, membership_id → `access_scope_guard()` — Un rôle d'organisation ne s'attribue pas comme rôle de plateforme et inversement.

#### platform_role_assignments

Rôles de plateforme (administrateur, validateur de règles, support). Motif obligatoire. Aucun droit métier n'en découle.

| Colonne      | Type        | Null | Défaut              | Clés          | Sensibilité | Description                     |
| ------------ | ----------- | ---- | ------------------- | ------------- | ----------- | ------------------------------- |
| `id`         | uuid        | non  | `gen_random_uuid()` | PK            | Technique   | Identifiant unique de la ligne. |
| `user_id`    | uuid        | non  |                     | FK → users.id | Technique   | Utilisateur concerné.           |
| `role_id`    | uuid        | non  |                     | FK → roles.id | Technique   | Référence vers roles(id).       |
| `reason`     | text        | non  |                     |               | Technique   | Motif.                          |
| `granted_by` | uuid        | non  |                     | FK → users.id | Technique   | Référence vers users(id).       |
| `granted_at` | timestamptz | non  | `now()`             |               | Technique   | Date et heure : granted.        |
| `revoked_at` | timestamptz | oui  |                     |               | Technique   | Date de révocation.             |
| `revoked_by` | uuid        | oui  |                     | FK → users.id | Technique   | Référence vers users(id).       |

**Clés étrangères**

- `platform_role_assignments_granted_by_fkey` : (granted_by) → users(id), suppression : NO ACTION
- `platform_role_assignments_revoked_by_fkey` : (revoked_by) → users(id), suppression : NO ACTION
- `platform_role_assignments_role_id_fkey` : (role_id) → roles(id), suppression : NO ACTION
- `platform_role_assignments_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `platform_role_assignments_reason_check` : `CHECK ((char_length(btrim(reason)) >= 5))`

**Index**

- `platform_role_assignments_active_key` : `CREATE UNIQUE INDEX platform_role_assignments_active_key ON public.platform_role_assignments USING btree (user_id, role_id) WHERE (revoked_at IS NULL)`

**Triggers**

- `platform_role_assignments_scope` : BEFORE INSERT OR UPDATE OF role_id → `access_scope_guard()` — Un rôle d'organisation ne s'attribue pas comme rôle de plateforme et inversement.

#### invitations

Invitation d'un collaborateur ou comptable (UC-08). Le jeton n'est stocké que sous forme d'empreinte.

| Colonne           | Type        | Null | Défaut              | Clés                  | Sensibilité | Description                                                                                          |
| ----------------- | ----------- | ---- | ------------------- | --------------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| `id`              | uuid        | non  | `gen_random_uuid()` | PK                    | Technique   | Identifiant unique de la ligne.                                                                      |
| `organization_id` | uuid        | non  |                     | FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                       |
| `invitee_email`   | text        | oui  |                     |                       | Personnelle | Adresse invitée en minuscules. Donnée personnelle.                                                   |
| `invitee_phone`   | text        | oui  |                     |                       | Personnelle | Téléphone invité au format E.164. Donnée personnelle.                                                |
| `role_id`         | uuid        | oui  |                     | FK → roles.id         | Technique   | Référence vers roles(id).                                                                            |
| `period_from`     | date        | oui  |                     |                       | Technique   | Début de la période de données accessible. Vide : sans limite.                                       |
| `period_to`       | date        | oui  |                     |                       | Technique   | Fin de la période de données accessible. Vide : sans limite.                                         |
| `token_hash`      | text        | non  |                     | UNIQUE                | Secret      | Empreinte du jeton. Secret.                                                                          |
| `invited_by`      | uuid        | non  |                     | FK → users.id         | Technique   | Utilisateur qui a invité ce tiers (traçabilité).                                                     |
| `created_at`      | timestamptz | non  | `now()`             |                       | Technique   | Date et heure de création.                                                                           |
| `expires_at`      | timestamptz | non  |                     |                       | Technique   | Date d'expiration.                                                                                   |
| `accepted_at`     | timestamptz | oui  |                     |                       | Technique   | Date et heure d'acceptation de l'invitation.                                                         |
| `accepted_by`     | uuid        | oui  |                     | FK → users.id         | Technique   | Référence vers users(id).                                                                            |
| `revoked_at`      | timestamptz | oui  |                     |                       | Technique   | Date de révocation.                                                                                  |
| `invitation_kind` | text        | non  | `'staff'::text`     |                       | Technique   | Nature de l'invitation : staff (rôle sur l'organisation), customer (client), supplier (fournisseur). |

**Clés étrangères**

- `invitations_accepted_by_fkey` : (accepted_by) → users(id), suppression : NO ACTION
- `invitations_invited_by_fkey` : (invited_by) → users(id), suppression : NO ACTION
- `invitations_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `invitations_role_id_fkey` : (role_id) → roles(id), suppression : NO ACTION

**Contraintes de validité**

- `invitations_accepted_has_user` : `CHECK (((accepted_at IS NULL) = (accepted_by IS NULL)))`
- `invitations_expiry` : `CHECK ((expires_at > created_at))`
- `invitations_invitation_kind_check` : `CHECK ((invitation_kind = ANY (ARRAY['staff'::text, 'customer'::text, 'supplier'::text])))`
- `invitations_invitee_email_check` : `CHECK (((invitee_email IS NULL) OR (invitee_email = lower(invitee_email))))`
- `invitations_invitee_phone_check` : `CHECK (((invitee_phone IS NULL) OR (invitee_phone ~ '^\+[1-9][0-9]{7,14}$'::text)))`
- `invitations_period` : `CHECK (((period_from IS NULL) OR (period_to IS NULL) OR (period_to >= period_from)))`
- `invitations_role_kind` : `CHECK (((invitation_kind = 'staff'::text) = (role_id IS NOT NULL)))`
- `invitations_single_outcome` : `CHECK (((accepted_at IS NULL) OR (revoked_at IS NULL)))`
- `invitations_target` : `CHECK (((invitee_email IS NOT NULL) OR (invitee_phone IS NOT NULL)))`

**Index**

- `invitations_pending_idx` : `CREATE INDEX invitations_pending_idx ON public.invitations USING btree (organization_id) WHERE ((accepted_at IS NULL) AND (revoked_at IS NULL))`

**Triggers**

- `invitations_scope` : BEFORE INSERT OR UPDATE OF role_id → `access_scope_guard()` — Un rôle d'organisation ne s'attribue pas comme rôle de plateforme et inversement.

### Fonctions

| Nom                                       | Arguments | Retour    | Appelable (backend) | Utilisée par (triggers)                                                       | Description                                                                                                                  |
| ----------------------------------------- | --------- | --------- | ------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `access_scope_guard`                      | `—`       | `trigger` | Non (trigger)       | `access_grants_scope`, `invitations_scope`, `platform_role_assignments_scope` | Un rôle d'organisation ne s'attribue pas comme rôle de plateforme et inversement.                                            |
| `membership_revocation_cascade`           | `—`       | `trigger` | Non (trigger)       | `organization_memberships_cascade`                                            | Révoquer un membre révoque tous ses droits.                                                                                  |
| `organization_base_currency_guard`        | `—`       | `trigger` | Non (trigger)       | `organizations_base_currency_guard`                                           | La devise de référence ne change plus dès que l'organisation a des données comptables.                                       |
| `organization_close_identifiers`          | `—`       | `trigger` | Non (trigger)       | `organizations_close_identifiers`                                             | Libère les identifiants d'une organisation clôturée.                                                                         |
| `organization_close_pending_invitations`  | `—`       | `trigger` | Non (trigger)       | `organizations_close_pending_invitations`                                     | Révoque les invitations en attente à la clôture de l'organisation.                                                           |
| `organization_identifier_guard`           | `—`       | `trigger` | Non (trigger)       | `organization_identifiers_guard`                                              | Un identifiant respecte le schéma de son pays et le format confirmé.                                                         |
| `organization_keeps_owner`                | `—`       | `trigger` | Non (trigger)       | `access_grants_keep_owner`, `organization_memberships_keep_owner`             | Une organisation conserve toujours un propriétaire actif.                                                                    |
| `organization_tax_authority_guard`        | `—`       | `trigger` | Non (trigger)       | `organizations_tax_authority_guard`                                           | L'administration fiscale d'une organisation appartient à son pays.                                                           |
| `organizations_marketplace_publish_guard` | `—`       | `trigger` | Non (trigger)       | `organizations_marketplace_publish`                                           | Met à jour marketplace_published_at quand is_marketplace_public bascule de false à true (publie) ou true à false (dépublie). |

### Types (énumérations)

| Type                  | Valeurs                                                                 | Description                                                                                      |
| --------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `grant_status`        | `active`, `revoked`                                                     | Énumération grant status : active, revoked.                                                      |
| `membership_status`   | `active`, `suspended`, `revoked`                                        | Énumération membership status : active, suspended, revoked.                                      |
| `organization_kind`   | `individual`, `legal_entity`                                            | Énumération organization kind : individual, legal_entity.                                        |
| `role_scope_kind`     | `organization`, `platform`                                              | Énumération role scope kind : organization, platform.                                            |
| `verification_result` | `pending`, `verified`, `failed`, `unavailable`                          | Énumération verification result : pending, verified, failed, unavailable.                        |
| `verification_source` | `manual_review`, `integration`                                          | Énumération verification source : manual_review, integration.                                    |
| `verification_status` | `to_complete`, `in_verification`, `verified`, `to_correct`, `suspended` | Énumération verification status : to_complete, in_verification, verified, to_correct, suspended. |

## Comptabilité de trésorerie, tiers et pièces

### Tables

#### accounting_categories

Catégories de recettes et de dépenses. Une catégorie peut être partagée au niveau système (`is_system = true`) ou appartenir à une organisation (`is_system = false`). Les catégories système sont administrées par la plateforme; chaque organisation conserve également ses catégories propres.

| Colonne           | Type        | Null | Défaut              | Clés                                                                      | Sensibilité | Description                                                                                |
| ----------------- | ----------- | ---- | ------------------- | ------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| `id`              | uuid        | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                                         | Technique   | Identifiant unique de la ligne.                                                            |
| `organization_id` | uuid        | oui  |                     | FK → organizations.id<br>UNIQUE(organization_id, kind, code)              | Technique   | Organisation propriétaire; `NULL` pour une catégorie système partagée.                     |
| `is_system`       | boolean     | non  | `false`             | CHECK de portée                                                           | Technique   | Indique une catégorie système partagée; immuable après création.                           |
| `kind`            | entry_kind  | non  |                     | UNIQUE(organization_id, kind, code)<br>UNIQUE(kind, code) partiel système | Technique   | Nature de la catégorie : `income` ou `expense`; immuable après création.                   |
| `code`            | text        | non  |                     | UNIQUE(organization_id, kind, code)<br>UNIQUE(kind, code) partiel système | Technique   | Code court stable, utilisé dans les échanges et la configuration; immuable après création. |
| `label`           | text        | non  |                     |                                                                           | Technique   | Libellé affiché, modifiable.                                                               |
| `is_active`       | boolean     | non  | `true`              |                                                                           | Technique   | Vrai si l'élément est utilisable; le désactiver conserve les références historiques.       |
| `created_at`      | timestamptz | non  | `now()`             |                                                                           | Technique   | Date et heure de création.                                                                 |

**Clés étrangères**

- `accounting_categories_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION; applicable aux catégories d'organisation.

**Unicité composite**

- `accounting_categories_id_organization_id_key` : (id, organization_id)
- `accounting_categories_organization_id_kind_code_key` : (organization_id, kind, code)
- `accounting_categories_system_kind_code_key` : (kind, code), index unique partiel `WHERE is_system`.

**Contraintes de validité**

- `accounting_categories_code_check` : `CHECK ((code ~ '^[a-z0-9_]+$'::text))`
- `accounting_categories_label_check` : `CHECK (((char_length(btrim(label)) >= 1) AND (char_length(btrim(label)) <= 120)))`
- `accounting_categories_scope_check` : `is_system = true` implique `organization_id IS NULL`; sinon l'organisation est obligatoire.
- Les triggers rendent `organization_id`, `is_system`, `kind` et `code` immuables et interdisent la suppression des catégories système.

#### accounting_periods

Périodes comptables clôturées ou ouvertes, sans chevauchement. Une période clôturée refuse toute nouvelle validation sans correction tracée.

| Colonne           | Type          | Null | Défaut                  | Clés                  | Sensibilité | Description                                                                                         |
| ----------------- | ------------- | ---- | ----------------------- | --------------------- | ----------- | --------------------------------------------------------------------------------------------------- |
| `id`              | uuid          | non  | `gen_random_uuid()`     | PK                    | Technique   | Identifiant unique de la ligne.                                                                     |
| `organization_id` | uuid          | non  |                         | FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                      |
| `period`          | daterange     | non  |                         |                       | Technique   | Intervalle de dates borné, début inclus et fin exclue.                                              |
| `status`          | period_status | non  | `'open'::period_status` |                       | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : open, closed. |
| `closed_at`       | timestamptz   | oui  |                         |                       | Technique   | Date de fermeture.                                                                                  |
| `closed_by`       | uuid          | oui  |                         | FK → users.id         | Technique   | Référence vers users(id).                                                                           |

**Clés étrangères**

- `accounting_periods_closed_by_fkey` : (closed_by) → users(id), suppression : NO ACTION
- `accounting_periods_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Contraintes de validité**

- `accounting_periods_bounded` : `CHECK (((NOT isempty(period)) AND (NOT lower_inf(period)) AND (NOT upper_inf(period))))`
- `accounting_periods_closure` : `CHECK (((status = 'closed'::period_status) = ((closed_at IS NOT NULL) AND (closed_by IS NOT NULL))))`
- `accounting_periods_no_overlap` : `EXCLUDE USING gist (organization_id WITH =, period WITH &&)`

#### accounting_entries

Recettes et dépenses (UC-03). Les catégories système peuvent être utilisées par plusieurs organisations, tandis que les catégories locales restent propres à leur organisation. Une écriture sortie du brouillon est immuable : toute modification passe par une écriture de correction tracée.

| Colonne                | Type           | Null | Défaut                  | Clés                                                                                                                                                                                                                                                                 | Sensibilité | Description                                                                                                                   |
| ---------------------- | -------------- | ---- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `id`                   | uuid           | non  | `gen_random_uuid()`     | PK<br>UNIQUE(id, organization_id)                                                                                                                                                                                                                                    | Technique   | Identifiant unique de la ligne.                                                                                               |
| `organization_id`      | uuid           | non  |                         | FK → accounting_entries.organization_id<br>FK → financial_accounts.organization_id<br>FK → journal_entries.organization_id<br>FK → organizations.id<br>FK → business_parties.organization_id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, entry_number) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                |
| `entry_number`         | text           | non  |                         | UNIQUE(organization_id, entry_number)                                                                                                                                                                                                                                | Technique   | Numéro lisible unique par organisation (par exemple TRX-2026-1012), produit avec next_sequence_value.                         |
| `kind`                 | entry_kind     | non  |                         |                                                                                                                                                                                                                                                                      | Technique   | Catégorie de l'objet. Valeurs : income, expense.                                                                              |
| `entry_date`           | date           | non  |                         |                                                                                                                                                                                                                                                                      | Technique   | Date de l'opération.                                                                                                          |
| `amount`               | numeric(18,2)  | non  |                         |                                                                                                                                                                                                                                                                      | Financière  | Montant en devise de la ligne, NUMERIC(18,2).                                                                                 |
| `currency`             | char(3)        | non  | `'XAF'::bpchar`         | FK → currencies.code                                                                                                                                                                                                                                                 | Technique   | Devise du montant (code ISO 4217).                                                                                            |
| `category_id`          | uuid           | non  |                         | FK → accounting_categories.id                                                                                                                                                                                                                                        | Technique   | Catégorie comptable de l'écriture (recette ou dépense) — table accounting_categories.                                         |
| `description`          | text           | non  |                         |                                                                                                                                                                                                                                                                      | Technique   | Texte descriptif.                                                                                                             |
| `payment_method`       | payment_method | oui  |                         |                                                                                                                                                                                                                                                                      | Technique   | Mode de paiement connu de l'opération. Valeurs : cash, bank_transfer, mobile_money, other.                                    |
| `party_id`             | uuid           | oui  |                         | FK → business_parties.id                                                                                                                                                                                                                                             | Technique   | Client ou fournisseur concerné.                                                                                               |
| `status`               | entry_status   | non  | `'draft'::entry_status` |                                                                                                                                                                                                                                                                      | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : draft, validated, corrected, cancelled. |
| `created_by`           | uuid           | non  |                         | FK → users.id                                                                                                                                                                                                                                                        | Technique   | Utilisateur qui a créé la ligne.                                                                                              |
| `created_at`           | timestamptz    | non  | `now()`                 |                                                                                                                                                                                                                                                                      | Technique   | Date et heure de création.                                                                                                    |
| `updated_at`           | timestamptz    | non  | `now()`                 |                                                                                                                                                                                                                                                                      | Technique   | Date et heure de la dernière modification.                                                                                    |
| `validated_at`         | timestamptz    | oui  |                         |                                                                                                                                                                                                                                                                      | Technique   | Date et heure : validated.                                                                                                    |
| `validated_by`         | uuid           | oui  |                         | FK → users.id                                                                                                                                                                                                                                                        | Technique   | Référence vers users(id).                                                                                                     |
| `corrects_entry_id`    | uuid           | oui  |                         | FK → accounting_entries.id                                                                                                                                                                                                                                           | Technique   | Référence vers accounting_entries(id).                                                                                        |
| `correction_reason`    | text           | oui  |                         |                                                                                                                                                                                                                                                                      | Technique   | Motif de la correction, obligatoire pour une écriture corrective.                                                             |
| `cancelled_at`         | timestamptz    | oui  |                         |                                                                                                                                                                                                                                                                      | Technique   | Date d'annulation.                                                                                                            |
| `cancelled_by`         | uuid           | oui  |                         | FK → users.id                                                                                                                                                                                                                                                        | Technique   | Référence vers users(id).                                                                                                     |
| `cancellation_reason`  | text           | oui  |                         |                                                                                                                                                                                                                                                                      | Technique   | Motif de l'annulation, obligatoire pour annuler.                                                                              |
| `exchange_rate`        | numeric(20,10) | non  | `1`                     |                                                                                                                                                                                                                                                                      | Technique   | Taux de conversion appliqué vers la devise de comparaison. 1 si la devise est identique.                                      |
| `amount_base`          | numeric(18,2)  | non  |                         |                                                                                                                                                                                                                                                                      | Financière  | Montant converti dans la devise de référence de l'organisation, utilisé pour les totaux et le calcul fiscal.                  |
| `exchange_rate_id`     | uuid           | oui  |                         | FK → exchange_rates.id                                                                                                                                                                                                                                               | Technique   | Taux de la table exchange_rates qui sert de justification, facultatif.                                                        |
| `financial_account_id` | uuid           | oui  |                         | FK → financial_accounts.id                                                                                                                                                                                                                                           | Technique   | Compte de trésorerie concerné.                                                                                                |
| `journal_entry_id`     | uuid           | oui  |                         | FK → journal_entries.id                                                                                                                                                                                                                                              | Technique   | Écriture de journal.                                                                                                          |
| `row_version`          | integer        | non  | `1`                     |                                                                                                                                                                                                                                                                      | Technique   | Version de la ligne, incrémentée à chaque modification, pour détecter les conflits d'édition hors connexion.                  |

**Clés étrangères**

- `accounting_entries_cancelled_by_fkey` : (cancelled_by) → users(id), suppression : NO ACTION
- `accounting_entries_category_id_fkey` : (category_id) → accounting_categories(id), suppression : NO ACTION
- `accounting_entries_corrects_entry_id_organization_id_fkey` : (corrects_entry_id, organization_id) → accounting_entries(id, organization_id), suppression : NO ACTION
- `accounting_entries_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `accounting_entries_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `accounting_entries_exchange_rate_id_fkey` : (exchange_rate_id) → exchange_rates(id), suppression : NO ACTION
- `accounting_entries_financial_account_fk` : (financial_account_id, organization_id) → financial_accounts(id, organization_id), suppression : NO ACTION
- `accounting_entries_journal_entry_fk` : (journal_entry_id, organization_id) → journal_entries(id, organization_id), suppression : NO ACTION
- `accounting_entries_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `accounting_entries_party_id_organization_id_fkey` : (party_id, organization_id) → business_parties(id, organization_id), suppression : NO ACTION
- `accounting_entries_validated_by_fkey` : (validated_by) → users(id), suppression : NO ACTION

**Unicité composite**

- `accounting_entries_id_organization_id_key` : (id, organization_id)
- `accounting_entries_organization_id_entry_number_key` : (organization_id, entry_number)

**Contraintes de validité**

- `accounting_entries_amount_base_positive` : `CHECK ((amount_base > (0)::numeric))`
- `accounting_entries_amount_check` : `CHECK ((amount > (0)::numeric))`
- `accounting_entries_cancelled_trace` : `CHECK (((status = 'cancelled'::entry_status) = ((cancelled_at IS NOT NULL) AND (cancellation_reason IS NOT NULL) AND (cancelled_by IS NOT NULL))))`
- `accounting_entries_correction_reason` : `CHECK (((corrects_entry_id IS NULL) OR (char_length(btrim(COALESCE(correction_reason, ''::text))) >= 3)))`
- `accounting_entries_description_check` : `CHECK (((char_length(btrim(description)) >= 1) AND (char_length(btrim(description)) <= 500)))`
- `accounting_entries_exchange_rate_check` : `CHECK ((exchange_rate > (0)::numeric))`
- `accounting_entries_not_self_correcting` : `CHECK (((corrects_entry_id IS NULL) OR (corrects_entry_id <> id)))`
- `accounting_entries_validated_trace` : `CHECK (((status = 'draft'::entry_status) OR (status = 'cancelled'::entry_status) OR ((validated_at IS NOT NULL) AND (validated_by IS NOT NULL))))`

**Index**

- `accounting_entries_category_idx` : `CREATE INDEX accounting_entries_category_idx ON public.accounting_entries USING btree (category_id)`
- `accounting_entries_corrects_idx` : `CREATE INDEX accounting_entries_corrects_idx ON public.accounting_entries USING btree (corrects_entry_id) WHERE (corrects_entry_id IS NOT NULL)`
- `accounting_entries_description_trgm_idx` : `CREATE INDEX accounting_entries_description_trgm_idx ON public.accounting_entries USING gin (description extensions.gin_trgm_ops)`
- `accounting_entries_duplicate_idx` : `CREATE INDEX accounting_entries_duplicate_idx ON public.accounting_entries USING btree (organization_id, entry_date, amount, kind, party_id) WHERE (status <> 'cancelled'::entry_status)`
- `accounting_entries_exchange_rate_idx` : `CREATE INDEX accounting_entries_exchange_rate_idx ON public.accounting_entries USING btree (exchange_rate_id) WHERE (exchange_rate_id IS NOT NULL)`
- `accounting_entries_financial_account_idx` : `CREATE INDEX accounting_entries_financial_account_idx ON public.accounting_entries USING btree (financial_account_id) WHERE (financial_account_id IS NOT NULL)`
- `accounting_entries_journal_entry_key` : `CREATE UNIQUE INDEX accounting_entries_journal_entry_key ON public.accounting_entries USING btree (journal_entry_id) WHERE (journal_entry_id IS NOT NULL)`
- `accounting_entries_org_date_idx` : `CREATE INDEX accounting_entries_org_date_idx ON public.accounting_entries USING btree (organization_id, entry_date DESC, id)`
- `accounting_entries_org_kind_status_idx` : `CREATE INDEX accounting_entries_org_kind_status_idx ON public.accounting_entries USING btree (organization_id, kind, status, entry_date)`
- `accounting_entries_party_idx` : `CREATE INDEX accounting_entries_party_idx ON public.accounting_entries USING btree (party_id) WHERE (party_id IS NOT NULL)`

**Triggers**

- `accounting_entries_account_guard` : BEFORE INSERT OR UPDATE OF financial_account_id, currency → `accounting_entry_account_guard()` — Une écriture rattachée à un compte de trésorerie en partage la devise et le compte est ouvert.
- `accounting_entries_category_scope_guard` : BEFORE INSERT OR UPDATE OF category_id, organization_id, kind → `accounting_entry_category_scope_guard()` — Une catégorie locale doit appartenir à l'organisation; une catégorie système est partageable et doit garder le même type de recette ou dépense.
- `accounting_entries_flag_declarations` : AFTER UPDATE OF status → `accounting_entry_flag_declarations()` — Lève une alerte quand une écriture utilisée dans une déclaration envoyée est corrigée ou annulée.
- `accounting_entries_fx` : BEFORE INSERT OR UPDATE OF currency, amount, exchange_rate, amount_base, exchange_rate_id → `accounting_entry_fx()` — Fixe ou contrôle le taux et le montant de référence d'une écriture en devise.
- `accounting_entries_guard` : BEFORE INSERT OR DELETE OR UPDATE → `accounting_entry_guard()` — Garde-fou des écritures : immuabilité hors brouillon, corrections tracées, périodes clôturées.
- `accounting_entries_publish_event` : AFTER UPDATE OF status → `publish_entry_event()` — Publie les événements de validation et de correction des écritures.
- `accounting_entries_row_version` : BEFORE UPDATE → `bump_row_version()` — Incrémente la version de ligne à chaque modification pour la détection de conflit hors connexion.
- `accounting_entries_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.
- `accounting_entries_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### business_parties

Clients et fournisseurs dans une seule table avec indicateurs de rôle (H-05, D-006).

| Colonne                 | Type        | Null | Défaut              | Clés                                                 | Sensibilité | Description                                                                                                                                                                                                                             |
| ----------------------- | ----------- | ---- | ------------------- | ---------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                    | uuid        | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                    | Technique   | Identifiant unique de la ligne.                                                                                                                                                                                                         |
| `organization_id`       | uuid        | non  |                     | FK → organizations.id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                                                                                                                          |
| `name`                  | text        | non  |                     |                                                      | Technique   | Nom ou libellé.                                                                                                                                                                                                                         |
| `is_customer`           | boolean     | non  | `false`             |                                                      | Technique   | Vrai si le tiers peut être facturé.                                                                                                                                                                                                     |
| `is_supplier`           | boolean     | non  | `false`             |                                                      | Technique   | Vrai si le tiers est un fournisseur.                                                                                                                                                                                                    |
| `phone`                 | text        | oui  |                     |                                                      | Personnelle | Téléphone au format E.164. Donnée personnelle.                                                                                                                                                                                          |
| `email`                 | text        | oui  |                     |                                                      | Personnelle | Adresse de courriel en minuscules. Donnée personnelle.                                                                                                                                                                                  |
| `city`                  | text        | oui  |                     |                                                      | Personnelle | Ville. Donnée personnelle quand elle se rapporte à une personne.                                                                                                                                                                        |
| `address`               | text        | oui  |                     |                                                      | Personnelle | Adresse postale. Donnée personnelle.                                                                                                                                                                                                    |
| `logo_url`              | text        | oui  |                     |                                                      | Technique   | URL HTTPS du logo.                                                                                                                                                                                                                      |
| `tax_identifier`        | text        | oui  |                     |                                                      | Technique   | Identifiant fiscal du tiers, selon son schéma. Donnée personnelle.                                                                                                                                                                      |
| `notes`                 | text        | oui  |                     |                                                      | Technique   | Notes libres.                                                                                                                                                                                                                           |
| `created_at`            | timestamptz | non  | `now()`             |                                                      | Technique   | Date et heure de création.                                                                                                                                                                                                              |
| `updated_at`            | timestamptz | non  | `now()`             |                                                      | Technique   | Date et heure de la dernière modification.                                                                                                                                                                                              |
| `archived_at`           | timestamptz | oui  |                     |                                                      | Technique   | Date et heure : archived.                                                                                                                                                                                                               |
| `country_code`          | char(2)     | oui  |                     | FK → countries.code                                  | Technique   | Code pays ISO 3166-1 alpha-2.                                                                                                                                                                                                           |
| `tax_identifier_scheme` | text        | oui  |                     | FK → identifier_schemes.code                         | Technique   | Schéma de l'identifiant fiscal du tiers.                                                                                                                                                                                                |
| `row_version`           | integer     | non  | `1`                 |                                                      | Technique   | Version de la ligne, incrémentée à chaque modification, pour détecter les conflits d'édition hors connexion.                                                                                                                            |
| `user_id`               | uuid        | oui  |                     | FK → users.id                                        | Technique   | Compte applicatif lié à ce tiers (client/fournisseur). Nullable : un tiers peut exister sans compte (saisie manuelle). Un compte lié n'a AUCUN droit sur l'organisation — il voit uniquement ses propres factures et paiements via RLS. |
| `signup_source`         | text        | oui  |                     |                                                      | Technique   | Origine du rattachement : landing (page de l'org), marketplace, invitation, manual, import.                                                                                                                                             |
| `invited_by`            | uuid        | oui  |                     | FK → users.id                                        | Technique   | Utilisateur qui a invité ce tiers (traçabilité).                                                                                                                                                                                        |
| `signup_at`             | timestamptz | oui  |                     |                                                      | Technique   | Date à laquelle le compte a été rattaché à ce tiers.                                                                                                                                                                                    |

**Clés étrangères**

- `business_parties_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION
- `business_parties_invited_by_fkey` : (invited_by) → users(id), suppression : NO ACTION
- `business_parties_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `business_parties_tax_identifier_scheme_fkey` : (tax_identifier_scheme) → identifier_schemes(code), suppression : NO ACTION
- `business_parties_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Unicité composite**

- `business_parties_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `business_parties_email_check` : `CHECK (((email IS NULL) OR (email = lower(email))))`
- `business_parties_has_role` : `CHECK ((is_customer OR is_supplier))`
- `business_parties_identifier_pair` : `CHECK (((tax_identifier IS NULL) = (tax_identifier_scheme IS NULL)))`
- `business_parties_logo_url_check` : `CHECK (((logo_url IS NULL) OR (logo_url ~ '^https://'::text)))`
- `business_parties_name_check` : `CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 250)))`
- `business_parties_niu_check` : `CHECK (((tax_identifier IS NULL) OR ((tax_identifier = upper(tax_identifier)) AND (tax_identifier ~ '^[A-Z0-9]{5,30}$'::text))))`
- `business_parties_phone_check` : `CHECK (((phone IS NULL) OR (phone ~ '^\+[1-9][0-9]{7,14}$'::text)))`
- `business_parties_signup_source_check` : `CHECK (((signup_source IS NULL) OR (signup_source = ANY (ARRAY['landing'::text, 'marketplace'::text, 'invitation'::text, 'manual'::text, 'import'::text]))))`

**Index**

- `business_parties_name_trgm_idx` : `CREATE INDEX business_parties_name_trgm_idx ON public.business_parties USING gin (name extensions.gin_trgm_ops)`
- `business_parties_org_idx` : `CREATE INDEX business_parties_org_idx ON public.business_parties USING btree (organization_id) WHERE (archived_at IS NULL)`
- `business_parties_org_user_key` : `CREATE UNIQUE INDEX business_parties_org_user_key ON public.business_parties USING btree (organization_id, user_id) WHERE (user_id IS NOT NULL)`
- `business_parties_user_idx` : `CREATE INDEX business_parties_user_idx ON public.business_parties USING btree (user_id) WHERE ((user_id IS NOT NULL) AND (archived_at IS NULL))`

**Triggers**

- `business_parties_row_version` : BEFORE UPDATE → `bump_row_version()` — Incrémente la version de ligne à chaque modification pour la détection de conflit hors connexion.
- `business_parties_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.

#### documents

Métadonnées des pièces justificatives. Le fichier est hors base, référencé par storage_key opaque. Suppression logique uniquement.

| Colonne             | Type          | Null | Défaut                   | Clés                                                 | Sensibilité | Description                                                                                                                              |
| ------------------- | ------------- | ---- | ------------------------ | ---------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                | uuid          | non  | `gen_random_uuid()`      | PK<br>UNIQUE(id, organization_id)                    | Technique   | Identifiant unique de la ligne.                                                                                                          |
| `organization_id`   | uuid          | non  |                          | FK → organizations.id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                           |
| `uploaded_by`       | uuid          | non  |                          | FK → users.id                                        | Technique   | Référence vers users(id).                                                                                                                |
| `kind`              | document_kind | non  |                          |                                                      | Technique   | Catégorie de l'objet. Valeurs : receipt, invoice_pdf, supporting_document, identity_document, payment_receipt, declaration_proof, other. |
| `original_filename` | text          | non  |                          |                                                      | Personnelle | Nom du fichier tel que déposé. Donnée personnelle possible.                                                                              |
| `mime_type`         | text          | non  |                          |                                                      | Technique   | Type de média du fichier.                                                                                                                |
| `size_bytes`        | bigint        | non  |                          |                                                      | Technique   | Taille du fichier en octets.                                                                                                             |
| `sha256`            | text          | non  |                          |                                                      | Technique   | Empreinte SHA-256 du contenu, pour détecter doublons et altérations.                                                                     |
| `storage_key`       | text          | non  |                          | UNIQUE                                               | Technique   | Référence opaque dans le stockage objet. Ne contient aucun nom de fichier ni donnée personnelle.                                         |
| `scan_status`       | scan_status   | non  | `'pending'::scan_status` |                                                      | Technique   | Résultat de l'analyse antivirus. Un document infecté ne peut être rattaché.                                                              |
| `scanned_at`        | timestamptz   | oui  |                          |                                                      | Technique   | Date et heure : scanned.                                                                                                                 |
| `created_at`        | timestamptz   | non  | `now()`                  |                                                      | Technique   | Date et heure de création.                                                                                                               |
| `deleted_at`        | timestamptz   | oui  |                          |                                                      | Technique   | Date et heure : deleted.                                                                                                                 |
| `deleted_by`        | uuid          | oui  |                          | FK → users.id                                        | Technique   | Référence vers users(id).                                                                                                                |

**Clés étrangères**

- `documents_deleted_by_fkey` : (deleted_by) → users(id), suppression : NO ACTION
- `documents_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `documents_uploaded_by_fkey` : (uploaded_by) → users(id), suppression : NO ACTION

**Unicité composite**

- `documents_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `documents_deletion` : `CHECK (((deleted_at IS NULL) = (deleted_by IS NULL)))`
- `documents_mime_type_check` : `CHECK ((mime_type ~ '^[a-z]+/[a-z0-9.+-]+$'::text))`
- `documents_original_filename_check` : `CHECK (((char_length(original_filename) >= 1) AND (char_length(original_filename) <= 255)))`
- `documents_scanned_has_date` : `CHECK (((scan_status = 'pending'::scan_status) OR (scanned_at IS NOT NULL)))`
- `documents_sha256_check` : `CHECK ((sha256 ~ '^[0-9a-f]{64}$'::text))`
- `documents_size_bytes_check` : `CHECK ((size_bytes > 0))`

**Index**

- `documents_hash_idx` : `CREATE INDEX documents_hash_idx ON public.documents USING btree (organization_id, sha256)`
- `documents_org_created_idx` : `CREATE INDEX documents_org_created_idx ON public.documents USING btree (organization_id, created_at DESC) WHERE (deleted_at IS NULL)`

**Triggers**

- `documents_guard` : BEFORE DELETE OR UPDATE → `document_guard()` — Pièces : suppression logique seule, métadonnées immuables.

#### document_links

Rattachement d'une pièce à exactement une cible (écriture, facture, déclaration, paiement ou profil), avec clés étrangères réelles.

| Colonne                | Type        | Null | Défaut              | Clés                                                                                                                                                                                                                   | Sensibilité | Description                                                                    |
| ---------------------- | ----------- | ---- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `id`                   | uuid        | non  | `gen_random_uuid()` | PK                                                                                                                                                                                                                     | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id`      | uuid        | non  |                     | FK → accounting_entries.organization_id<br>FK → declaration_cases.organization_id<br>FK → documents.organization_id<br>FK → invoices.organization_id<br>FK → organizations.id<br>FK → payment_attempts.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `document_id`          | uuid        | non  |                     | FK → documents.id                                                                                                                                                                                                      | Technique   | Référence vers documents(id).                                                  |
| `accounting_entry_id`  | uuid        | oui  |                     | FK → accounting_entries.id                                                                                                                                                                                             | Technique   | Écriture comptable liée.                                                       |
| `invoice_id`           | uuid        | oui  |                     | FK → invoices.id                                                                                                                                                                                                       | Technique   | Facture concernée.                                                             |
| `declaration_case_id`  | uuid        | oui  |                     | FK → declaration_cases.id                                                                                                                                                                                              | Technique   | Dossier de déclaration concerné.                                               |
| `payment_attempt_id`   | uuid        | oui  |                     | FK → payment_attempts.id                                                                                                                                                                                               | Technique   | Référence vers payment_attempts(id).                                           |
| `organization_profile` | boolean     | non  | `false`             |                                                                                                                                                                                                                        | Technique   | Vrai si la pièce se rattache au profil de l'organisation.                      |
| `linked_by`            | uuid        | non  |                     | FK → users.id                                                                                                                                                                                                          | Technique   | Référence vers users(id).                                                      |
| `linked_at`            | timestamptz | non  | `now()`             |                                                                                                                                                                                                                        | Technique   | Date et heure de liaison du compte externe.                                    |

**Clés étrangères**

- `document_links_accounting_entry_id_organization_id_fkey` : (accounting_entry_id, organization_id) → accounting_entries(id, organization_id), suppression : NO ACTION
- `document_links_declaration_case_id_organization_id_fkey` : (declaration_case_id, organization_id) → declaration_cases(id, organization_id), suppression : NO ACTION
- `document_links_document_id_organization_id_fkey` : (document_id, organization_id) → documents(id, organization_id), suppression : NO ACTION
- `document_links_invoice_id_organization_id_fkey` : (invoice_id, organization_id) → invoices(id, organization_id), suppression : NO ACTION
- `document_links_linked_by_fkey` : (linked_by) → users(id), suppression : NO ACTION
- `document_links_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `document_links_payment_attempt_id_organization_id_fkey` : (payment_attempt_id, organization_id) → payment_attempts(id, organization_id), suppression : NO ACTION

**Contraintes de validité**

- `document_links_exactly_one_target` : `CHECK (((num_nonnulls(accounting_entry_id, invoice_id, declaration_case_id, payment_attempt_id) + CASE     WHEN organization_profile THEN 1     ELSE 0 END) = 1))`

**Index**

- `document_links_declaration_idx` : `CREATE INDEX document_links_declaration_idx ON public.document_links USING btree (declaration_case_id) WHERE (declaration_case_id IS NOT NULL)`
- `document_links_declaration_key` : `CREATE UNIQUE INDEX document_links_declaration_key ON public.document_links USING btree (document_id, declaration_case_id) WHERE (declaration_case_id IS NOT NULL)`
- `document_links_entry_idx` : `CREATE INDEX document_links_entry_idx ON public.document_links USING btree (accounting_entry_id) WHERE (accounting_entry_id IS NOT NULL)`
- `document_links_entry_key` : `CREATE UNIQUE INDEX document_links_entry_key ON public.document_links USING btree (document_id, accounting_entry_id) WHERE (accounting_entry_id IS NOT NULL)`
- `document_links_invoice_idx` : `CREATE INDEX document_links_invoice_idx ON public.document_links USING btree (invoice_id) WHERE (invoice_id IS NOT NULL)`
- `document_links_invoice_key` : `CREATE UNIQUE INDEX document_links_invoice_key ON public.document_links USING btree (document_id, invoice_id) WHERE (invoice_id IS NOT NULL)`
- `document_links_payment_idx` : `CREATE INDEX document_links_payment_idx ON public.document_links USING btree (payment_attempt_id) WHERE (payment_attempt_id IS NOT NULL)`
- `document_links_payment_key` : `CREATE UNIQUE INDEX document_links_payment_key ON public.document_links USING btree (document_id, payment_attempt_id) WHERE (payment_attempt_id IS NOT NULL)`
- `document_links_profile_key` : `CREATE UNIQUE INDEX document_links_profile_key ON public.document_links USING btree (document_id) WHERE organization_profile`

**Triggers**

- `document_links_guard` : BEFORE INSERT → `document_link_guard()` — Une pièce supprimée ou infectée ne se rattache à rien.

#### document_timestamps

Preuves d'horodatage d'un document (jeton signé par une autorité). Immuables, seule la première vérification s'enregistre.

| Colonne           | Type        | Null | Défaut              | Clés                                                            | Sensibilité | Description                                                                    |
| ----------------- | ----------- | ---- | ------------------- | --------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `id`              | uuid        | non  | `gen_random_uuid()` | PK                                                              | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id` | uuid        | non  |                     | FK → documents.organization_id<br>FK → organizations.id         | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `document_id`     | uuid        | non  |                     | FK → documents.id<br>UNIQUE(document_id, authority, stamped_at) | Technique   | Référence vers documents(id).                                                  |
| `authority`       | text        | non  |                     | UNIQUE(document_id, authority, stamped_at)                      | Technique   | Autorité d'horodatage.                                                         |
| `hash_algorithm`  | text        | non  |                     |                                                                 | Technique   | Algorithme de l'empreinte horodatée.                                           |
| `token`           | bytea       | non  |                     |                                                                 | Technique   | Jeton d'horodatage signé par l'autorité.                                       |
| `stamped_at`      | timestamptz | non  |                     | UNIQUE(document_id, authority, stamped_at)                      | Technique   | Instant attesté par l'autorité.                                                |
| `verified_at`     | timestamptz | oui  |                     |                                                                 | Technique   | Date de vérification.                                                          |
| `created_at`      | timestamptz | non  | `now()`             |                                                                 | Technique   | Date et heure de création.                                                     |

**Clés étrangères**

- `document_timestamps_document_id_organization_id_fkey` : (document_id, organization_id) → documents(id, organization_id), suppression : NO ACTION
- `document_timestamps_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `document_timestamps_document_id_authority_stamped_at_key` : (document_id, authority, stamped_at)

**Contraintes de validité**

- `document_timestamps_authority_check` : `CHECK ((char_length(btrim(authority)) > 0))`
- `document_timestamps_hash_algorithm_check` : `CHECK ((hash_algorithm = 'sha256'::text))`
- `document_timestamps_token_check` : `CHECK (((octet_length(token) >= 1) AND (octet_length(token) <= 65536)))`

**Index**

- `document_timestamps_document_idx` : `CREATE INDEX document_timestamps_document_idx ON public.document_timestamps USING btree (document_id)`

**Triggers**

- `document_timestamps_guard` : BEFORE DELETE OR UPDATE → `document_timestamp_guard()` — Preuve d'horodatage immuable, hors première vérification.

#### document_sequences

Compteurs de numérotation par organisation, clé et année. Incrément atomique sans trou dans la transaction appelante.

| Colonne           | Type    | Null | Défaut | Clés                        | Sensibilité | Description                                                                    |
| ----------------- | ------- | ---- | ------ | --------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `organization_id` | uuid    | non  |        | FK → organizations.id<br>PK | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `sequence_key`    | text    | non  |        | PK                          | Technique   | Nom de la séquence.                                                            |
| `sequence_year`   | integer | non  |        | PK                          | Technique   | Année de la séquence.                                                          |
| `last_value`      | bigint  | non  | `0`    |                             | Technique   | Dernier numéro attribué.                                                       |

**Clés étrangères**

- `document_sequences_organization_fk` : (organization_id) → organizations(id), suppression : NO ACTION

**Contraintes de validité**

- `document_sequences_last_value_check` : `CHECK ((last_value >= 0))`
- `document_sequences_sequence_key_check` : `CHECK ((sequence_key ~ '^[a-z_]+$'::text))`
- `document_sequences_sequence_year_check` : `CHECK (((sequence_year >= 2000) AND (sequence_year <= 9999)))`

### Fonctions

| Nom                                  | Arguments | Retour    | Appelable (backend) | Utilisée par (triggers)                | Description                                                                                       |
| ------------------------------------ | --------- | --------- | ------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `accounting_entry_account_guard`     | `—`       | `trigger` | Non (trigger)       | `accounting_entries_account_guard`     | Une écriture rattachée à un compte de trésorerie en partage la devise et le compte est ouvert.    |
| `accounting_entry_flag_declarations` | `—`       | `trigger` | Non (trigger)       | `accounting_entries_flag_declarations` | Lève une alerte quand une écriture utilisée dans une déclaration envoyée est corrigée ou annulée. |
| `accounting_entry_fx`                | `—`       | `trigger` | Non (trigger)       | `accounting_entries_fx`                | Fixe ou contrôle le taux et le montant de référence d'une écriture en devise.                     |
| `accounting_entry_guard`             | `—`       | `trigger` | Non (trigger)       | `accounting_entries_guard`             | Garde-fou des écritures : immuabilité hors brouillon, corrections tracées, périodes clôturées.    |
| `document_guard`                     | `—`       | `trigger` | Non (trigger)       | `documents_guard`                      | Pièces : suppression logique seule, métadonnées immuables.                                        |
| `document_link_guard`                | `—`       | `trigger` | Non (trigger)       | `document_links_guard`                 | Une pièce supprimée ou infectée ne se rattache à rien.                                            |
| `document_timestamp_guard`           | `—`       | `trigger` | Non (trigger)       | `document_timestamps_guard`            | Preuve d'horodatage immuable, hors première vérification.                                         |
| `publish_entry_event`                | `—`       | `trigger` | Non (trigger)       | `accounting_entries_publish_event`     | Publie les événements de validation et de correction des écritures.                               |

### Types (énumérations)

| Type            | Valeurs                                                                                                               | Description                                                                                                                          |
| --------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `document_kind` | `receipt`, `invoice_pdf`, `supporting_document`, `identity_document`, `payment_receipt`, `declaration_proof`, `other` | Énumération document kind : receipt, invoice_pdf, supporting_document, identity_document, payment_receipt, declaration_proof, other. |
| `entry_kind`    | `income`, `expense`                                                                                                   | Énumération entry kind : income, expense.                                                                                            |
| `entry_status`  | `draft`, `validated`, `corrected`, `cancelled`                                                                        | Énumération entry status : draft, validated, corrected, cancelled.                                                                   |
| `period_status` | `open`, `closed`                                                                                                      | Énumération period status : open, closed.                                                                                            |
| `scan_status`   | `pending`, `clean`, `infected`, `failed`                                                                              | Énumération scan status : pending, clean, infected, failed.                                                                          |

## Facturation, règlements, avances et avoirs

### Tables

#### invoices

Devis, factures et avoirs (UC-04). Le brouillon est libre ; après émission, le document est immuable. Les statuts payée, partiellement payée et en retard sont dérivés, voir v_invoice_balances.

| Colonne               | Type             | Null | Défaut                        | Clés                                                                                                                                                                        | Sensibilité | Description                                                                                                     |
| --------------------- | ---------------- | ---- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| `id`                  | uuid             | non  | `gen_random_uuid()`           | PK<br>UNIQUE(id, organization_id)                                                                                                                                           | Technique   | Identifiant unique de la ligne.                                                                                 |
| `organization_id`     | uuid             | non  |                               | FK → invoices.organization_id<br>FK → organizations.id<br>FK → business_parties.organization_id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, doc_type, number) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                  |
| `doc_type`            | invoice_doc_type | non  | `'invoice'::invoice_doc_type` | UNIQUE(organization_id, doc_type, number)                                                                                                                                   | Technique   | Type de document : facture, devis ou avoir. Valeurs : invoice, quote, credit_note.                              |
| `number`              | text             | oui  |                               | UNIQUE(organization_id, doc_type, number)                                                                                                                                   | Technique   | Numéro du compte, composé de chiffres.                                                                          |
| `status`              | invoice_status   | non  | `'draft'::invoice_status`     |                                                                                                                                                                             | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : draft, issued, cancelled. |
| `party_id`            | uuid             | non  |                               | FK → business_parties.id                                                                                                                                                    | Technique   | Client ou fournisseur concerné.                                                                                 |
| `issue_date`          | date             | non  | `CURRENT_DATE`                |                                                                                                                                                                             | Technique   | Date d'émission du document.                                                                                    |
| `due_date`            | date             | oui  |                               |                                                                                                                                                                             | Technique   | Date d'échéance.                                                                                                |
| `currency`            | char(3)          | non  | `'XAF'::bpchar`               | FK → currencies.code                                                                                                                                                        | Technique   | Devise du montant (code ISO 4217).                                                                              |
| `subtotal`            | numeric(18,2)    | non  | `0`                           |                                                                                                                                                                             | Financière  | Total hors taxe du document, dans sa devise.                                                                    |
| `tax_total`           | numeric(18,2)    | non  | `0`                           |                                                                                                                                                                             | Financière  | Montant : tax total.                                                                                            |
| `total`               | numeric(18,2)    | non  | `0`                           |                                                                                                                                                                             | Financière  | Total toutes taxes comprises du document, dans sa devise.                                                       |
| `notes`               | text             | oui  |                               |                                                                                                                                                                             | Technique   | Notes libres.                                                                                                   |
| `template_version`    | text             | oui  |                               |                                                                                                                                                                             | Technique   | Version du modèle de document utilisée à l'émission.                                                            |
| `credited_invoice_id` | uuid             | oui  |                               | FK → invoices.id                                                                                                                                                            | Technique   | Référence vers invoices(id).                                                                                    |
| `source_quote_id`     | uuid             | oui  |                               | FK → invoices.id                                                                                                                                                            | Technique   | Référence vers invoices(id).                                                                                    |
| `created_by`          | uuid             | non  |                               | FK → users.id                                                                                                                                                               | Technique   | Utilisateur qui a créé la ligne.                                                                                |
| `created_at`          | timestamptz      | non  | `now()`                       |                                                                                                                                                                             | Technique   | Date et heure de création.                                                                                      |
| `updated_at`          | timestamptz      | non  | `now()`                       |                                                                                                                                                                             | Technique   | Date et heure de la dernière modification.                                                                      |
| `issued_at`           | timestamptz      | oui  |                               |                                                                                                                                                                             | Technique   | Date et heure : issued.                                                                                         |
| `issued_by`           | uuid             | oui  |                               | FK → users.id                                                                                                                                                               | Technique   | Référence vers users(id).                                                                                       |
| `sent_at`             | timestamptz      | oui  |                               |                                                                                                                                                                             | Technique   | Date d'envoi.                                                                                                   |
| `cancelled_at`        | timestamptz      | oui  |                               |                                                                                                                                                                             | Technique   | Date d'annulation.                                                                                              |
| `cancelled_by`        | uuid             | oui  |                               | FK → users.id                                                                                                                                                               | Technique   | Référence vers users(id).                                                                                       |
| `cancellation_reason` | text             | oui  |                               |                                                                                                                                                                             | Technique   | Motif de l'annulation, obligatoire pour annuler.                                                                |
| `exchange_rate`       | numeric(20,10)   | non  | `1`                           |                                                                                                                                                                             | Technique   | Taux de conversion appliqué vers la devise de comparaison. 1 si la devise est identique.                        |
| `subtotal_base`       | numeric(18,2)    | non  | `0`                           |                                                                                                                                                                             | Financière  | Total hors taxe converti dans la devise de référence.                                                           |
| `tax_total_base`      | numeric(18,2)    | non  | `0`                           |                                                                                                                                                                             | Financière  | Taxes converties dans la devise de référence.                                                                   |
| `total_base`          | numeric(18,2)    | non  | `0`                           |                                                                                                                                                                             | Financière  | Total converti dans la devise de référence.                                                                     |
| `exchange_rate_id`    | uuid             | oui  |                               | FK → exchange_rates.id                                                                                                                                                      | Technique   | Taux de la table exchange_rates qui sert de justification, facultatif.                                          |
| `row_version`         | integer          | non  | `1`                           |                                                                                                                                                                             | Technique   | Version de la ligne, incrémentée à chaque modification, pour détecter les conflits d'édition hors connexion.    |

**Clés étrangères**

- `invoices_cancelled_by_fkey` : (cancelled_by) → users(id), suppression : NO ACTION
- `invoices_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `invoices_credited_invoice_id_organization_id_fkey` : (credited_invoice_id, organization_id) → invoices(id, organization_id), suppression : NO ACTION
- `invoices_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `invoices_exchange_rate_id_fkey` : (exchange_rate_id) → exchange_rates(id), suppression : NO ACTION
- `invoices_issued_by_fkey` : (issued_by) → users(id), suppression : NO ACTION
- `invoices_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `invoices_party_id_organization_id_fkey` : (party_id, organization_id) → business_parties(id, organization_id), suppression : NO ACTION
- `invoices_source_quote_id_organization_id_fkey` : (source_quote_id, organization_id) → invoices(id, organization_id), suppression : NO ACTION

**Unicité composite**

- `invoices_id_organization_id_key` : (id, organization_id)
- `invoices_organization_id_doc_type_number_key` : (organization_id, doc_type, number)

**Contraintes de validité**

- `invoices_base_amounts_valid` : `CHECK (((subtotal_base >= (0)::numeric) AND (tax_total_base >= (0)::numeric) AND (total_base = (subtotal_base + tax_total_base))))`
- `invoices_cancel_trace` : `CHECK (((status = 'cancelled'::invoice_status) = ((cancelled_at IS NOT NULL) AND (cancelled_by IS NOT NULL) AND (cancellation_reason IS NOT NULL))))`
- `invoices_credit_note_target` : `CHECK (((doc_type = 'credit_note'::invoice_doc_type) = (credited_invoice_id IS NOT NULL)))`
- `invoices_due_after_issue` : `CHECK (((due_date IS NULL) OR (due_date >= issue_date)))`
- `invoices_exchange_rate_check` : `CHECK ((exchange_rate > (0)::numeric))`
- `invoices_issue_trace` : `CHECK ((((status = 'draft'::invoice_status) = (issued_at IS NULL)) OR (status = 'cancelled'::invoice_status)))`
- `invoices_number_when_issued` : `CHECK (((status = 'draft'::invoice_status) OR (number IS NOT NULL)))`
- `invoices_quote_source` : `CHECK (((source_quote_id IS NULL) OR (doc_type = 'invoice'::invoice_doc_type)))`
- `invoices_sent_after_issue` : `CHECK (((sent_at IS NULL) OR (issued_at IS NOT NULL)))`
- `invoices_subtotal_check` : `CHECK ((subtotal >= (0)::numeric))`
- `invoices_tax_total_check` : `CHECK ((tax_total >= (0)::numeric))`
- `invoices_total_check` : `CHECK ((total >= (0)::numeric))`
- `invoices_total_consistency` : `CHECK ((total = (subtotal + tax_total)))`

**Index**

- `invoices_credited_idx` : `CREATE INDEX invoices_credited_idx ON public.invoices USING btree (credited_invoice_id) WHERE (credited_invoice_id IS NOT NULL)`
- `invoices_open_due_idx` : `CREATE INDEX invoices_open_due_idx ON public.invoices USING btree (organization_id, due_date) WHERE ((status = 'issued'::invoice_status) AND (doc_type = 'invoice'::invoice_doc_type))`
- `invoices_org_issue_idx` : `CREATE INDEX invoices_org_issue_idx ON public.invoices USING btree (organization_id, issue_date DESC, id)`
- `invoices_party_idx` : `CREATE INDEX invoices_party_idx ON public.invoices USING btree (party_id)`

**Triggers**

- `invoices_fx_guard` : BEFORE INSERT OR UPDATE OF status, currency, subtotal, tax_total, total, exchange_rate, subtotal_base, tax_total_base, total_base → `invoice_fx()` — Fixe ou contrôle les montants de référence d'une facture en devise.
- `invoices_guard` : BEFORE INSERT OR DELETE OR UPDATE → `invoice_guard()` — Garde-fou des documents commerciaux : naissance en brouillon, contrôle d'émission, immuabilité, annulation.
- `invoices_publish_event` : AFTER UPDATE OF status → `publish_invoice_event()` — Publie les événements d'émission et d'annulation des documents commerciaux.
- `invoices_row_version` : BEFORE UPDATE → `bump_row_version()` — Incrémente la version de ligne à chaque modification pour la détection de conflit hors connexion.
- `invoices_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.
- `invoices_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### invoice_lines

Lignes d'un document commercial. Montants nets et taxes figés par l'application, vérifiés à l'émission contre les totaux.

| Colonne            | Type          | Null | Défaut              | Clés                                                                | Sensibilité | Description                                                                                                                   |
| ------------------ | ------------- | ---- | ------------------- | ------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `id`               | uuid          | non  | `gen_random_uuid()` | PK                                                                  | Technique   | Identifiant unique de la ligne.                                                                                               |
| `organization_id`  | uuid          | non  |                     | FK → catalog_items.organization_id<br>FK → invoices.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                |
| `invoice_id`       | uuid          | non  |                     | FK → invoices.id<br>UNIQUE(invoice_id, position)                    | Technique   | Facture concernée.                                                                                                            |
| `position`         | integer       | non  |                     | UNIQUE(invoice_id, position)                                        | Technique   | Rang d'affichage dans le document.                                                                                            |
| `description`      | text          | non  |                     |                                                                     | Technique   | Texte descriptif.                                                                                                             |
| `quantity`         | numeric(18,4) | non  |                     |                                                                     | Financière  | Quantité facturée, strictement positive.                                                                                      |
| `unit_price`       | numeric(18,4) | non  |                     |                                                                     | Financière  | Prix unitaire.                                                                                                                |
| `discount_amount`  | numeric(18,2) | non  | `0`                 |                                                                     | Financière  | Montant : discount amount.                                                                                                    |
| `tax_rate_percent` | numeric(7,4)  | non  | `0`                 |                                                                     | Financière  | Taux appliqué à la ligne. Provient d'un référentiel validé ou d'une saisie explicite, jamais d'une valeur par défaut fiscale. |
| `tax_rule_id`      | uuid          | oui  |                     | FK → tax_rules.id                                                   | Technique   | Référence vers tax_rules(id).                                                                                                 |
| `line_net`         | numeric(18,2) | non  |                     |                                                                     | Financière  | Montant net de la ligne hors taxe, après remise.                                                                              |
| `line_tax`         | numeric(18,2) | non  |                     |                                                                     | Financière  | Taxe de la ligne.                                                                                                             |
| `catalog_item_id`  | uuid          | oui  |                     | FK → catalog_items.id                                               | Technique   | Article du catalogue repris dans la ligne.                                                                                    |

**Clés étrangères**

- `invoice_lines_catalog_item_fk` : (catalog_item_id, organization_id) → catalog_items(id, organization_id), suppression : NO ACTION
- `invoice_lines_invoice_id_organization_id_fkey` : (invoice_id, organization_id) → invoices(id, organization_id), suppression : CASCADE
- `invoice_lines_tax_rule_id_fkey` : (tax_rule_id) → tax_rules(id), suppression : NO ACTION

**Unicité composite**

- `invoice_lines_invoice_id_position_key` : (invoice_id, position)

**Contraintes de validité**

- `invoice_lines_description_check` : `CHECK (((char_length(btrim(description)) >= 1) AND (char_length(btrim(description)) <= 500)))`
- `invoice_lines_discount_amount_check` : `CHECK ((discount_amount >= (0)::numeric))`
- `invoice_lines_line_net_check` : `CHECK ((line_net >= (0)::numeric))`
- `invoice_lines_line_tax_check` : `CHECK ((line_tax >= (0)::numeric))`
- `invoice_lines_position_check` : `CHECK (("position" > 0))`
- `invoice_lines_quantity_check` : `CHECK ((quantity > (0)::numeric))`
- `invoice_lines_tax_rate_percent_check` : `CHECK (((tax_rate_percent >= (0)::numeric) AND (tax_rate_percent <= (100)::numeric)))`
- `invoice_lines_unit_price_check` : `CHECK ((unit_price >= (0)::numeric))`

**Index**

- `invoice_lines_catalog_item_idx` : `CREATE INDEX invoice_lines_catalog_item_idx ON public.invoice_lines USING btree (catalog_item_id) WHERE (catalog_item_id IS NOT NULL)`
- `invoice_lines_org_idx` : `CREATE INDEX invoice_lines_org_idx ON public.invoice_lines USING btree (organization_id)`
- `invoice_lines_tax_rule_idx` : `CREATE INDEX invoice_lines_tax_rule_idx ON public.invoice_lines USING btree (tax_rule_id) WHERE (tax_rule_id IS NOT NULL)`

**Triggers**

- `invoice_lines_guard` : BEFORE INSERT OR DELETE OR UPDATE → `invoice_line_guard()` — Interdit de modifier les lignes d'un document qui n'est plus un brouillon.

#### invoice_payments

Règlements reçus d'un client. manual : enregistré par l'utilisateur. provider : confirmé seulement par une tentative de paiement réussie.

| Colonne               | Type                   | Null | Défaut              | Clés                                                                                                                                       | Sensibilité | Description                                                                                                                              |
| --------------------- | ---------------------- | ---- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | uuid                   | non  | `gen_random_uuid()` | PK                                                                                                                                         | Technique   | Identifiant unique de la ligne.                                                                                                          |
| `organization_id`     | uuid                   | non  |                     | FK → accounting_entries.organization_id<br>FK → invoices.organization_id<br>FK → organizations.id<br>FK → payment_attempts.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                           |
| `invoice_id`          | uuid                   | non  |                     | FK → invoices.id                                                                                                                           | Technique   | Facture concernée.                                                                                                                       |
| `amount`              | numeric(18,2)          | non  |                     |                                                                                                                                            | Financière  | Montant en devise de la ligne, NUMERIC(18,2).                                                                                            |
| `currency`            | char(3)                | non  | `'XAF'::bpchar`     | FK → currencies.code                                                                                                                       | Technique   | Devise du montant (code ISO 4217).                                                                                                       |
| `paid_on`             | date                   | non  |                     |                                                                                                                                            | Technique   | Date du règlement.                                                                                                                       |
| `method`              | payment_method         | non  |                     |                                                                                                                                            | Technique   | Moyen de paiement. Valeurs : cash, bank_transfer, mobile_money, other.                                                                   |
| `source`              | invoice_payment_source | non  |                     |                                                                                                                                            | Technique   | Origine de la donnée. Valeurs : manual, provider.                                                                                        |
| `status`              | invoice_payment_status | non  |                     |                                                                                                                                            | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : pending_confirmation, confirmed, failed, reversed. |
| `payment_attempt_id`  | uuid                   | oui  |                     | FK → payment_attempts.id<br>UNIQUE                                                                                                         | Technique   | Référence vers payment_attempts(id).                                                                                                     |
| `accounting_entry_id` | uuid                   | oui  |                     | FK → accounting_entries.id<br>UNIQUE                                                                                                       | Technique   | Écriture comptable liée.                                                                                                                 |
| `note`                | text                   | oui  |                     |                                                                                                                                            | Technique   | Note libre.                                                                                                                              |
| `failure_reason`      | text                   | oui  |                     |                                                                                                                                            | Technique   | Motif de l'échec, obligatoire pour un règlement en échec.                                                                                |
| `created_by`          | uuid                   | non  |                     | FK → users.id                                                                                                                              | Technique   | Utilisateur qui a créé la ligne.                                                                                                         |
| `created_at`          | timestamptz            | non  | `now()`             |                                                                                                                                            | Technique   | Date et heure de création.                                                                                                               |
| `confirmed_at`        | timestamptz            | oui  |                     |                                                                                                                                            | Technique   | Date de confirmation.                                                                                                                    |
| `exchange_rate`       | numeric(20,10)         | non  | `1`                 |                                                                                                                                            | Technique   | Taux de conversion appliqué vers la devise de comparaison. 1 si la devise est identique.                                                 |
| `applied_amount`      | numeric(18,2)          | non  |                     |                                                                                                                                            | Financière  | Montant imputé sur la facture, exprimé dans la devise de la facture.                                                                     |
| `exchange_rate_id`    | uuid                   | oui  |                     | FK → exchange_rates.id                                                                                                                     | Technique   | Taux de la table exchange_rates qui sert de justification, facultatif.                                                                   |

**Clés étrangères**

- `invoice_payments_accounting_entry_id_organization_id_fkey` : (accounting_entry_id, organization_id) → accounting_entries(id, organization_id), suppression : NO ACTION
- `invoice_payments_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `invoice_payments_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `invoice_payments_exchange_rate_id_fkey` : (exchange_rate_id) → exchange_rates(id), suppression : NO ACTION
- `invoice_payments_invoice_id_organization_id_fkey` : (invoice_id, organization_id) → invoices(id, organization_id), suppression : NO ACTION
- `invoice_payments_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `invoice_payments_payment_attempt_id_organization_id_fkey` : (payment_attempt_id, organization_id) → payment_attempts(id, organization_id), suppression : NO ACTION

**Contraintes de validité**

- `invoice_payments_amount_check` : `CHECK ((amount > (0)::numeric))`
- `invoice_payments_applied_positive` : `CHECK ((applied_amount > (0)::numeric))`
- `invoice_payments_confirmed_date` : `CHECK (((status = ANY (ARRAY['confirmed'::invoice_payment_status, 'reversed'::invoice_payment_status])) = (confirmed_at IS NOT NULL)))`
- `invoice_payments_exchange_rate_check` : `CHECK ((exchange_rate > (0)::numeric))`
- `invoice_payments_failed_reason` : `CHECK (((status <> 'failed'::invoice_payment_status) OR (failure_reason IS NOT NULL)))`
- `invoice_payments_source_link` : `CHECK (((source = 'provider'::invoice_payment_source) = (payment_attempt_id IS NOT NULL)))`

**Index**

- `invoice_payments_invoice_idx` : `CREATE INDEX invoice_payments_invoice_idx ON public.invoice_payments USING btree (invoice_id, status)`
- `invoice_payments_org_idx` : `CREATE INDEX invoice_payments_org_idx ON public.invoice_payments USING btree (organization_id, paid_on DESC)`

**Triggers**

- `invoice_payments_fx` : BEFORE INSERT OR UPDATE OF currency, amount, applied_amount, exchange_rate, invoice_id → `invoice_payment_fx()` — Fixe ou contrôle le montant imputé d'un règlement en devise différente de la facture.
- `invoice_payments_guard` : BEFORE INSERT OR UPDATE → `invoice_payment_guard()` — Garde-fou des règlements : facture émise, preuve du prestataire, total non dépassé.
- `invoice_payments_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### invoice_deliveries

Envois d'une facture au client par courriel, WhatsApp, SMS, lien ou téléchargement.

| Colonne               | Type            | Null | Défaut                      | Clés                                                   | Sensibilité | Description                                                                                                            |
| --------------------- | --------------- | ---- | --------------------------- | ------------------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| `id`                  | uuid            | non  | `gen_random_uuid()`         | PK                                                     | Technique   | Identifiant unique de la ligne.                                                                                        |
| `organization_id`     | uuid            | non  |                             | FK → invoices.organization_id<br>FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                         |
| `invoice_id`          | uuid            | non  |                             | FK → invoices.id                                       | Technique   | Facture concernée.                                                                                                     |
| `channel`             | text            | non  |                             |                                                        | Technique   | Canal de diffusion. Valeurs : email, whatsapp, sms, link, download.                                                    |
| `status`              | delivery_status | non  | `'queued'::delivery_status` |                                                        | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : queued, sent, failed, cancelled. |
| `share_token_hash`    | text            | oui  |                             | UNIQUE                                                 | Technique   | Empreinte du jeton d'un lien de partage. Secret.                                                                       |
| `expires_at`          | timestamptz     | oui  |                             |                                                        | Technique   | Date d'expiration.                                                                                                     |
| `provider_message_id` | text            | oui  |                             |                                                        | Technique   | Identifiant du message chez le fournisseur d'envoi.                                                                    |
| `sent_at`             | timestamptz     | oui  |                             |                                                        | Technique   | Date d'envoi.                                                                                                          |
| `opened_at`           | timestamptz     | oui  |                             |                                                        | Technique   | Date de première ouverture par le destinataire.                                                                        |
| `created_by`          | uuid            | non  |                             | FK → users.id                                          | Technique   | Utilisateur qui a créé la ligne.                                                                                       |
| `created_at`          | timestamptz     | non  | `now()`                     |                                                        | Technique   | Date et heure de création.                                                                                             |

**Clés étrangères**

- `invoice_deliveries_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `invoice_deliveries_invoice_id_organization_id_fkey` : (invoice_id, organization_id) → invoices(id, organization_id), suppression : NO ACTION
- `invoice_deliveries_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Contraintes de validité**

- `invoice_deliveries_channel_check` : `CHECK ((channel = ANY (ARRAY['email'::text, 'whatsapp'::text, 'sms'::text, 'link'::text, 'download'::text])))`
- `invoice_deliveries_link_needs_token` : `CHECK (((channel = 'link'::text) = (share_token_hash IS NOT NULL)))`
- `invoice_deliveries_sent_date` : `CHECK (((status = 'sent'::delivery_status) = (sent_at IS NOT NULL)))`

**Index**

- `invoice_deliveries_invoice_idx` : `CREATE INDEX invoice_deliveries_invoice_idx ON public.invoice_deliveries USING btree (invoice_id, created_at DESC)`

#### customer_advances

Sommes reçues d'un client avant facturation ou en excédent. Le solde restant ne change que par imputation.

| Colonne                     | Type           | Null | Défaut                   | Clés                                                                                                                                                                              | Sensibilité | Description                                                                                                      |
| --------------------------- | -------------- | ---- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------- |
| `id`                        | uuid           | non  | `gen_random_uuid()`      | PK<br>UNIQUE(id, organization_id)                                                                                                                                                 | Technique   | Identifiant unique de la ligne.                                                                                  |
| `organization_id`           | uuid           | non  |                          | FK → accounting_entries.organization_id<br>FK → organizations.id<br>FK → business_parties.organization_id<br>FK → payment_attempts.organization_id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                   |
| `party_id`                  | uuid           | non  |                          | FK → business_parties.id                                                                                                                                                          | Technique   | Client ou fournisseur concerné.                                                                                  |
| `amount`                    | numeric(18,2)  | non  |                          |                                                                                                                                                                                   | Financière  | Montant en devise de la ligne, NUMERIC(18,2).                                                                    |
| `remaining`                 | numeric(18,2)  | non  |                          |                                                                                                                                                                                   | Technique   | Solde de l'avance encore disponible.                                                                             |
| `currency`                  | char(3)        | non  |                          | FK → currencies.code                                                                                                                                                              | Technique   | Devise du montant (code ISO 4217).                                                                               |
| `received_on`               | date           | non  |                          |                                                                                                                                                                                   | Technique   | Date de réception des fonds.                                                                                     |
| `status`                    | advance_status | non  | `'open'::advance_status` |                                                                                                                                                                                   | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : open, exhausted, refunded. |
| `source_payment_attempt_id` | uuid           | oui  |                          | FK → payment_attempts.id                                                                                                                                                          | Technique   | Tentative de paiement à l'origine de l'avance.                                                                   |
| `accounting_entry_id`       | uuid           | oui  |                          | FK → accounting_entries.id                                                                                                                                                        | Technique   | Écriture comptable liée.                                                                                         |
| `created_by`                | uuid           | non  |                          | FK → users.id                                                                                                                                                                     | Technique   | Utilisateur qui a créé la ligne.                                                                                 |
| `created_at`                | timestamptz    | non  | `now()`                  |                                                                                                                                                                                   | Technique   | Date et heure de création.                                                                                       |

**Clés étrangères**

- `customer_advances_accounting_entry_id_organization_id_fkey` : (accounting_entry_id, organization_id) → accounting_entries(id, organization_id), suppression : NO ACTION
- `customer_advances_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `customer_advances_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `customer_advances_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `customer_advances_party_id_organization_id_fkey` : (party_id, organization_id) → business_parties(id, organization_id), suppression : NO ACTION
- `customer_advances_source_payment_attempt_id_organization_i_fkey` : (source_payment_attempt_id, organization_id) → payment_attempts(id, organization_id), suppression : NO ACTION

**Unicité composite**

- `customer_advances_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `customer_advances_amount_check` : `CHECK ((amount > (0)::numeric))`
- `customer_advances_remaining_bounds` : `CHECK (((remaining >= (0)::numeric) AND (remaining <= amount)))`
- `customer_advances_status_matches` : `CHECK (((status = 'refunded'::advance_status) OR ((remaining = (0)::numeric) = (status = 'exhausted'::advance_status))))`

**Index**

- `customer_advances_party_idx` : `CREATE INDEX customer_advances_party_idx ON public.customer_advances USING btree (party_id, status)`

**Triggers**

- `customer_advances_guard` : BEFORE INSERT OR UPDATE → `customer_advance_guard()` — Une avance naît entière et son solde ne change que par imputation.

#### advance_applications

Imputation d'une avance client sur une facture. Ajout seul.

| Colonne           | Type           | Null | Défaut              | Clés                                                                                             | Sensibilité | Description                                                                              |
| ----------------- | -------------- | ---- | ------------------- | ------------------------------------------------------------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------- |
| `id`              | uuid           | non  | `gen_random_uuid()` | PK                                                                                               | Technique   | Identifiant unique de la ligne.                                                          |
| `organization_id` | uuid           | non  |                     | FK → customer_advances.organization_id<br>FK → invoices.organization_id<br>FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.           |
| `advance_id`      | uuid           | non  |                     | FK → customer_advances.id                                                                        | Technique   | Référence vers customer_advances(id).                                                    |
| `invoice_id`      | uuid           | non  |                     | FK → invoices.id                                                                                 | Technique   | Facture concernée.                                                                       |
| `amount_taken`    | numeric(18,2)  | non  |                     |                                                                                                  | Financière  | Montant prélevé sur l'avance, dans la devise de l'avance.                                |
| `amount_applied`  | numeric(18,2)  | non  |                     |                                                                                                  | Financière  | Montant imputé sur la facture, dans la devise de la facture.                             |
| `exchange_rate`   | numeric(20,10) | non  | `1`                 |                                                                                                  | Technique   | Taux de conversion appliqué vers la devise de comparaison. 1 si la devise est identique. |
| `applied_at`      | timestamptz    | non  | `now()`             |                                                                                                  | Technique   | Date d'application.                                                                      |
| `applied_by`      | uuid           | non  |                     | FK → users.id                                                                                    | Technique   | Utilisateur qui a appliqué.                                                              |

**Clés étrangères**

- `advance_applications_advance_id_organization_id_fkey` : (advance_id, organization_id) → customer_advances(id, organization_id), suppression : NO ACTION
- `advance_applications_applied_by_fkey` : (applied_by) → users(id), suppression : NO ACTION
- `advance_applications_invoice_id_organization_id_fkey` : (invoice_id, organization_id) → invoices(id, organization_id), suppression : NO ACTION
- `advance_applications_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Contraintes de validité**

- `advance_applications_amount_applied_check` : `CHECK ((amount_applied > (0)::numeric))`
- `advance_applications_amount_taken_check` : `CHECK ((amount_taken > (0)::numeric))`
- `advance_applications_exchange_rate_check` : `CHECK ((exchange_rate > (0)::numeric))`

**Index**

- `advance_applications_advance_idx` : `CREATE INDEX advance_applications_advance_idx ON public.advance_applications USING btree (advance_id)`
- `advance_applications_invoice_idx` : `CREATE INDEX advance_applications_invoice_idx ON public.advance_applications USING btree (invoice_id)`

**Triggers**

- `advance_applications_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.
- `advance_applications_guard` : BEFORE INSERT → `advance_application_guard()` — Imputation d'une avance : même client, solde suffisant, facture non dépassée, solde mis à jour.

#### credit_note_applications

Imputation d'un avoir sur la facture qu'il crédite. Ajout seul.

| Colonne           | Type          | Null | Défaut              | Clés                                                   | Sensibilité | Description                                                                    |
| ----------------- | ------------- | ---- | ------------------- | ------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------ |
| `id`              | uuid          | non  | `gen_random_uuid()` | PK                                                     | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id` | uuid          | non  |                     | FK → invoices.organization_id<br>FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `credit_note_id`  | uuid          | non  |                     | FK → invoices.id                                       | Technique   | Avoir imputé.                                                                  |
| `invoice_id`      | uuid          | non  |                     | FK → invoices.id                                       | Technique   | Facture concernée.                                                             |
| `amount_applied`  | numeric(18,2) | non  |                     |                                                        | Financière  | Montant imputé sur la facture, dans la devise de la facture.                   |
| `applied_at`      | timestamptz   | non  | `now()`             |                                                        | Technique   | Date d'application.                                                            |
| `applied_by`      | uuid          | non  |                     | FK → users.id                                          | Technique   | Utilisateur qui a appliqué.                                                    |

**Clés étrangères**

- `credit_note_applications_applied_by_fkey` : (applied_by) → users(id), suppression : NO ACTION
- `credit_note_applications_credit_note_id_organization_id_fkey` : (credit_note_id, organization_id) → invoices(id, organization_id), suppression : NO ACTION
- `credit_note_applications_invoice_id_organization_id_fkey` : (invoice_id, organization_id) → invoices(id, organization_id), suppression : NO ACTION
- `credit_note_applications_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Contraintes de validité**

- `credit_note_applications_amount_applied_check` : `CHECK ((amount_applied > (0)::numeric))`

**Index**

- `credit_note_applications_credit_note_idx` : `CREATE INDEX credit_note_applications_credit_note_idx ON public.credit_note_applications USING btree (credit_note_id)`
- `credit_note_applications_invoice_idx` : `CREATE INDEX credit_note_applications_invoice_idx ON public.credit_note_applications USING btree (invoice_id)`

**Triggers**

- `credit_note_applications_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.
- `credit_note_applications_guard` : BEFORE INSERT → `credit_note_application_guard()` — Imputation d'un avoir : facture visée, même devise, totaux non dépassés.

### Fonctions

| Nom                             | Arguments                        | Retour    | Appelable (backend) | Utilisée par (triggers)          | Description                                                                                                 |
| ------------------------------- | -------------------------------- | --------- | ------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `advance_application_guard`     | `—`                              | `trigger` | Non (trigger)       | `advance_applications_guard`     | Imputation d'une avance : même client, solde suffisant, facture non dépassée, solde mis à jour.             |
| `credit_note_application_guard` | `—`                              | `trigger` | Non (trigger)       | `credit_note_applications_guard` | Imputation d'un avoir : facture visée, même devise, totaux non dépassés.                                    |
| `customer_advance_guard`        | `—`                              | `trigger` | Non (trigger)       | `customer_advances_guard`        | Une avance naît entière et son solde ne change que par imputation.                                          |
| `invoice_fx`                    | `—`                              | `trigger` | Non (trigger)       | `invoices_fx_guard`              | Fixe ou contrôle les montants de référence d'une facture en devise.                                         |
| `invoice_guard`                 | `—`                              | `trigger` | Non (trigger)       | `invoices_guard`                 | Garde-fou des documents commerciaux : naissance en brouillon, contrôle d'émission, immuabilité, annulation. |
| `invoice_line_guard`            | `—`                              | `trigger` | Non (trigger)       | `invoice_lines_guard`            | Interdit de modifier les lignes d'un document qui n'est plus un brouillon.                                  |
| `invoice_payment_fx`            | `—`                              | `trigger` | Non (trigger)       | `invoice_payments_fx`            | Fixe ou contrôle le montant imputé d'un règlement en devise différente de la facture.                       |
| `invoice_payment_guard`         | `—`                              | `trigger` | Non (trigger)       | `invoice_payments_guard`         | Garde-fou des règlements : facture émise, preuve du prestataire, total non dépassé.                         |
| `invoice_settled_amount`        | `p_invoice uuid, p_exclude uuid` | `numeric` | Oui                 | —                                | Somme réglée d'une facture : paiements confirmés, avances et avoirs imputés.                                |
| `publish_invoice_event`         | `—`                              | `trigger` | Non (trigger)       | `invoices_publish_event`         | Publie les événements d'émission et d'annulation des documents commerciaux.                                 |

### Types (énumérations)

| Type                     | Valeurs                                                   | Description                                                                             |
| ------------------------ | --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `advance_status`         | `open`, `exhausted`, `refunded`                           | Énumération advance status : open, exhausted, refunded.                                 |
| `invoice_doc_type`       | `invoice`, `quote`, `credit_note`                         | Énumération invoice doc type : invoice, quote, credit_note.                             |
| `invoice_payment_source` | `manual`, `provider`                                      | Énumération invoice payment source : manual, provider.                                  |
| `invoice_payment_status` | `pending_confirmation`, `confirmed`, `failed`, `reversed` | Énumération invoice payment status : pending_confirmation, confirmed, failed, reversed. |
| `invoice_status`         | `draft`, `issued`, `cancelled`                            | Énumération invoice status : draft, issued, cancelled.                                  |

## Référentiel fiscal, obligations et calculs

### Tables

#### tax_regimes

Régimes fiscaux du référentiel. Vide : aucun régime n'est inventé (D-007).

| Colonne       | Type        | Null | Défaut              | Clés   | Sensibilité | Description                                                       |
| ------------- | ----------- | ---- | ------------------- | ------ | ----------- | ----------------------------------------------------------------- |
| `id`          | uuid        | non  | `gen_random_uuid()` | PK     | Technique   | Identifiant unique de la ligne.                                   |
| `code`        | text        | non  |                     | UNIQUE | Technique   | Code court stable, utilisé dans les échanges et la configuration. |
| `label`       | text        | non  |                     |        | Technique   | Libellé affiché.                                                  |
| `description` | text        | oui  |                     |        | Technique   | Texte descriptif.                                                 |
| `created_at`  | timestamptz | non  | `now()`             |        | Technique   | Date et heure de création.                                        |

**Contraintes de validité**

- `tax_regimes_code_check` : `CHECK ((code ~ '^[a-z0-9_]+$'::text))`

#### organization_regime_assignments

Régime d'une organisation sur une période, avec la source de l'affectation. Pas de chevauchement.

| Colonne           | Type        | Null | Défaut              | Clés                  | Sensibilité | Description                                                                                   |
| ----------------- | ----------- | ---- | ------------------- | --------------------- | ----------- | --------------------------------------------------------------------------------------------- |
| `id`              | uuid        | non  | `gen_random_uuid()` | PK                    | Technique   | Identifiant unique de la ligne.                                                               |
| `organization_id` | uuid        | non  |                     | FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                |
| `regime_id`       | uuid        | non  |                     | FK → tax_regimes.id   | Technique   | Référence vers tax_regimes(id).                                                               |
| `valid_during`    | daterange   | non  |                     |                       | Technique   | Période de validité, début inclus.                                                            |
| `source`          | text        | non  |                     |                       | Technique   | Origine de la donnée. Valeurs : declared_by_user, determined_by_rules, official_confirmation. |
| `assigned_by`     | uuid        | oui  |                     | FK → users.id         | Technique   | Référence vers users(id).                                                                     |
| `created_at`      | timestamptz | non  | `now()`             |                       | Technique   | Date et heure de création.                                                                    |

**Clés étrangères**

- `organization_regime_assignments_assigned_by_fkey` : (assigned_by) → users(id), suppression : NO ACTION
- `organization_regime_assignments_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `organization_regime_assignments_regime_id_fkey` : (regime_id) → tax_regimes(id), suppression : NO ACTION

**Contraintes de validité**

- `organization_regime_assignments_range` : `CHECK (((NOT isempty(valid_during)) AND (NOT lower_inf(valid_during))))`
- `organization_regime_assignments_source_check` : `CHECK ((source = ANY (ARRAY['declared_by_user'::text, 'determined_by_rules'::text, 'official_confirmation'::text])))`
- `organization_regime_assignments_no_overlap` : `EXCLUDE USING gist (organization_id WITH =, valid_during WITH &&)`

**Index**

- `organization_regime_assignments_regime_idx` : `CREATE INDEX organization_regime_assignments_regime_idx ON public.organization_regime_assignments USING btree (regime_id)`

#### tax_obligation_types

Types d'obligation (déclaration, état, renouvellement) et leur fréquence. Vide : à renseigner avec le validateur fiscal.

| Colonne        | Type          | Null | Défaut              | Clés                | Sensibilité | Description                                                                                                                    |
| -------------- | ------------- | ---- | ------------------- | ------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `id`           | uuid          | non  | `gen_random_uuid()` | PK                  | Technique   | Identifiant unique de la ligne.                                                                                                |
| `code`         | text          | non  |                     | UNIQUE              | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                                              |
| `label`        | text          | non  |                     |                     | Technique   | Libellé affiché.                                                                                                               |
| `description`  | text          | oui  |                     |                     | Technique   | Texte descriptif.                                                                                                              |
| `frequency`    | tax_frequency | non  |                     |                     | Technique   | Périodicité de l'obligation : mensuelle, trimestrielle, annuelle ou ponctuelle. Valeurs : monthly, quarterly, annual, one_off. |
| `created_at`   | timestamptz   | non  | `now()`             |                     | Technique   | Date et heure de création.                                                                                                     |
| `country_code` | char(2)       | oui  |                     | FK → countries.code | Technique   | Code pays ISO 3166-1 alpha-2.                                                                                                  |

**Clés étrangères**

- `tax_obligation_types_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION

**Contraintes de validité**

- `tax_obligation_types_code_check` : `CHECK ((code ~ '^[a-z0-9_]+$'::text))`

#### tax_rule_sets

Version d'un jeu de règles fiscales : source officielle, validité, validateur. Une version validée est immuable et ne peut chevaucher une autre.

| Colonne            | Type            | Null | Défaut                     | Clés                                                       | Sensibilité | Description                                                                                                                     |
| ------------------ | --------------- | ---- | -------------------------- | ---------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | uuid            | non  | `gen_random_uuid()`        | PK                                                         | Technique   | Identifiant unique de la ligne.                                                                                                 |
| `code`             | text            | non  |                            | UNIQUE(country_code, code, version)                        | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                                               |
| `version`          | integer         | non  |                            | UNIQUE(country_code, code, version)                        | Technique   | Numéro de version.                                                                                                              |
| `name`             | text            | non  |                            |                                                            | Technique   | Nom ou libellé.                                                                                                                 |
| `status`           | rule_set_status | non  | `'draft'::rule_set_status` |                                                            | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : draft, in_validation, validated, retired. |
| `is_demonstration` | boolean         | non  | `false`                    |                                                            | Technique   | Vrai pour un jeu de démonstration, jamais présenté comme officiel.                                                              |
| `source_reference` | text            | oui  |                            |                                                            | Technique   | Référence du texte ou du document officiel.                                                                                     |
| `source_url`       | text            | oui  |                            |                                                            | Technique   | Adresse : source.                                                                                                               |
| `published_on`     | date            | oui  |                            |                                                            | Technique   | Date de publication du texte officiel, si connue.                                                                               |
| `valid_during`     | daterange       | oui  |                            |                                                            | Technique   | Période de validité, début inclus.                                                                                              |
| `created_by`       | uuid            | non  |                            | FK → users.id                                              | Technique   | Utilisateur qui a créé la ligne.                                                                                                |
| `created_at`       | timestamptz     | non  | `now()`                    |                                                            | Technique   | Date et heure de création.                                                                                                      |
| `validated_by`     | uuid            | oui  |                            | FK → users.id                                              | Technique   | Référence vers users(id).                                                                                                       |
| `validated_at`     | timestamptz     | oui  |                            |                                                            | Technique   | Date et heure : validated.                                                                                                      |
| `retired_at`       | timestamptz     | oui  |                            |                                                            | Technique   | Date et heure : retired.                                                                                                        |
| `country_code`     | char(2)         | non  | `'CM'::bpchar`             | FK → countries.code<br>UNIQUE(country_code, code, version) | Technique   | Code pays ISO 3166-1 alpha-2.                                                                                                   |
| `authority_id`     | uuid            | oui  |                            | FK → tax_authorities.id                                    | Technique   | Administration fiscale.                                                                                                         |

**Clés étrangères**

- `tax_rule_sets_authority_id_fkey` : (authority_id) → tax_authorities(id), suppression : NO ACTION
- `tax_rule_sets_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION
- `tax_rule_sets_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `tax_rule_sets_validated_by_fkey` : (validated_by) → users(id), suppression : NO ACTION

**Unicité composite**

- `tax_rule_sets_country_code_version_key` : (country_code, code, version)

**Contraintes de validité**

- `tax_rule_sets_code_check` : `CHECK ((code ~ '^[a-z0-9_.-]+$'::text))`
- `tax_rule_sets_demo_never_validated` : `CHECK ((NOT (is_demonstration AND (status = ANY (ARRAY['validated'::rule_set_status, 'retired'::rule_set_status])))))`
- `tax_rule_sets_retired_has_date` : `CHECK (((status = 'retired'::rule_set_status) = (retired_at IS NOT NULL)))`
- `tax_rule_sets_two_person_validation` : `CHECK ((is_demonstration OR (validated_by IS NULL) OR (validated_by <> created_by)))`
- `tax_rule_sets_validated_is_documented` : `CHECK (((status <> ALL (ARRAY['validated'::rule_set_status, 'retired'::rule_set_status])) OR is_demonstration OR ((source_reference IS NOT NULL) AND (char_length(btrim(source_reference)) > 0) AND (validated_by IS NOT NULL) AND (validated_at IS NOT NULL) AND (valid_during IS NOT NULL))))`
- `tax_rule_sets_validity_range` : `CHECK (((valid_during IS NULL) OR ((NOT isempty(valid_during)) AND (NOT lower_inf(valid_during)))))`
- `tax_rule_sets_version_check` : `CHECK ((version > 0))`
- `tax_rule_sets_no_overlapping_validity` : `EXCLUDE USING gist (country_code WITH =, code WITH =, valid_during WITH &&) WHERE (((status = 'validated'::rule_set_status) AND (NOT is_demonstration)))`

**Triggers**

- `tax_rule_sets_guard` : BEFORE DELETE OR UPDATE → `tax_rule_set_guard()` — Garde-fou des jeux de règles : immuabilité après validation, règles et tests requis.
- `tax_rule_sets_insert_guard` : BEFORE INSERT → `tax_rule_set_insert_guard()` — Un jeu de règles naît en brouillon.
- `tax_rule_sets_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### tax_rules

Règle d'un type d'obligation dans un jeu : applicabilité, formule et échéance sous forme structurée. Aucun code exécutable stocké.

| Colonne              | Type        | Null | Défaut              | Clés                                                                    | Sensibilité | Description                                                                                            |
| -------------------- | ----------- | ---- | ------------------- | ----------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| `id`                 | uuid        | non  | `gen_random_uuid()` | PK                                                                      | Technique   | Identifiant unique de la ligne.                                                                        |
| `rule_set_id`        | uuid        | non  |                     | FK → tax_rule_sets.id<br>UNIQUE(rule_set_id, obligation_type_id)        | Technique   | Référence vers tax_rule_sets(id).                                                                      |
| `obligation_type_id` | uuid        | non  |                     | FK → tax_obligation_types.id<br>UNIQUE(rule_set_id, obligation_type_id) | Technique   | Référence vers tax_obligation_types(id).                                                               |
| `applicability`      | jsonb       | non  | `'{}'::jsonb`       |                                                                         | Technique   | Conditions d'application de la règle, sous forme structurée.                                           |
| `formula`            | jsonb       | non  |                     |                                                                         | Technique   | Formule structurée (JSON objet) interprétée par le moteur de calcul. Validée par le schéma applicatif. |
| `due_date_rule`      | jsonb       | non  |                     |                                                                         | Technique   | Règle de calcul de l'échéance, sous forme structurée.                                                  |
| `created_at`         | timestamptz | non  | `now()`             |                                                                         | Technique   | Date et heure de création.                                                                             |

**Clés étrangères**

- `tax_rules_obligation_type_id_fkey` : (obligation_type_id) → tax_obligation_types(id), suppression : NO ACTION
- `tax_rules_rule_set_id_fkey` : (rule_set_id) → tax_rule_sets(id), suppression : NO ACTION

**Unicité composite**

- `tax_rules_rule_set_id_obligation_type_id_key` : (rule_set_id, obligation_type_id)

**Contraintes de validité**

- `tax_rules_applicability_check` : `CHECK ((jsonb_typeof(applicability) = 'object'::text))`
- `tax_rules_due_date_rule_check` : `CHECK ((jsonb_typeof(due_date_rule) = 'object'::text))`
- `tax_rules_formula_check` : `CHECK ((jsonb_typeof(formula) = 'object'::text))`

**Index**

- `tax_rules_obligation_type_idx` : `CREATE INDEX tax_rules_obligation_type_idx ON public.tax_rules USING btree (obligation_type_id)`

**Triggers**

- `tax_rules_lock` : BEFORE INSERT OR DELETE OR UPDATE → `tax_rule_lock()` — Verrouille les règles et cas de test d'un jeu validé.

#### tax_rule_test_cases

Cas de test d'une règle. Au moins un par règle avant validation.

| Colonne      | Type        | Null | Défaut              | Clés                                       | Sensibilité | Description                                                    |
| ------------ | ----------- | ---- | ------------------- | ------------------------------------------ | ----------- | -------------------------------------------------------------- |
| `id`         | uuid        | non  | `gen_random_uuid()` | PK                                         | Technique   | Identifiant unique de la ligne.                                |
| `rule_id`    | uuid        | non  |                     | FK → tax_rules.id<br>UNIQUE(rule_id, name) | Technique   | Référence vers tax_rules(id).                                  |
| `name`       | text        | non  |                     | UNIQUE(rule_id, name)                      | Technique   | Nom ou libellé.                                                |
| `inputs`     | jsonb       | non  |                     |                                            | Technique   | Données d'entrée figées, pour reproduire le calcul ou le test. |
| `expected`   | jsonb       | non  |                     |                                            | Technique   | Résultat attendu du cas de test.                               |
| `created_at` | timestamptz | non  | `now()`             |                                            | Technique   | Date et heure de création.                                     |

**Clés étrangères**

- `tax_rule_test_cases_rule_id_fkey` : (rule_id) → tax_rules(id), suppression : NO ACTION

**Unicité composite**

- `tax_rule_test_cases_rule_id_name_key` : (rule_id, name)

**Contraintes de validité**

- `tax_rule_test_cases_expected_check` : `CHECK ((jsonb_typeof(expected) = 'object'::text))`
- `tax_rule_test_cases_inputs_check` : `CHECK ((jsonb_typeof(inputs) = 'object'::text))`

**Triggers**

- `tax_rule_test_cases_lock` : BEFORE INSERT OR DELETE OR UPDATE → `tax_rule_lock()` — Verrouille les règles et cas de test d'un jeu validé.

#### organization_obligations

Obligation applicable à une organisation pour une période, générée depuis une règle. Le statut affiché (retard, échéance proche) est dérivé, voir v_obligations_overview.

| Colonne              | Type              | Null | Défaut                      | Clés                                                                                                                          | Sensibilité | Description                                                                                                    |
| -------------------- | ----------------- | ---- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------- |
| `id`                 | uuid              | non  | `gen_random_uuid()`         | PK<br>UNIQUE(id, organization_id)                                                                                             | Technique   | Identifiant unique de la ligne.                                                                                |
| `organization_id`    | uuid              | non  |                             | FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, obligation_type_id, period_start, period_end) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                 |
| `obligation_type_id` | uuid              | non  |                             | FK → tax_obligation_types.id<br>UNIQUE(organization_id, obligation_type_id, period_start, period_end)                         | Technique   | Référence vers tax_obligation_types(id).                                                                       |
| `rule_id`            | uuid              | non  |                             | FK → tax_rules.id                                                                                                             | Technique   | Référence vers tax_rules(id).                                                                                  |
| `period_start`       | date              | non  |                             | UNIQUE(organization_id, obligation_type_id, period_start, period_end)                                                         | Technique   | Début de la période.                                                                                           |
| `period_end`         | date              | non  |                             | UNIQUE(organization_id, obligation_type_id, period_start, period_end)                                                         | Technique   | Fin de la période.                                                                                             |
| `due_date`           | date              | non  |                             |                                                                                                                               | Technique   | Date d'échéance.                                                                                               |
| `status`             | obligation_status | non  | `'open'::obligation_status` |                                                                                                                               | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : open, completed, waived. |
| `generated_at`       | timestamptz       | non  | `now()`                     |                                                                                                                               | Technique   | Date et heure : generated.                                                                                     |
| `completed_at`       | timestamptz       | oui  |                             |                                                                                                                               | Technique   | Date et heure : completed.                                                                                     |
| `waived_reason`      | text              | oui  |                             |                                                                                                                               | Technique   | Motif de la dispense d'obligation.                                                                             |

**Clés étrangères**

- `organization_obligations_obligation_type_id_fkey` : (obligation_type_id) → tax_obligation_types(id), suppression : NO ACTION
- `organization_obligations_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `organization_obligations_rule_id_fkey` : (rule_id) → tax_rules(id), suppression : NO ACTION

**Unicité composite**

- `organization_obligations_id_organization_id_key` : (id, organization_id)
- `organization_obligations_organization_id_obligation_type_id_key` : (organization_id, obligation_type_id, period_start, period_end)

**Contraintes de validité**

- `organization_obligations_completed` : `CHECK (((status = 'completed'::obligation_status) = (completed_at IS NOT NULL)))`
- `organization_obligations_period` : `CHECK ((period_end >= period_start))`
- `organization_obligations_waived` : `CHECK (((status = 'waived'::obligation_status) = (waived_reason IS NOT NULL)))`

**Index**

- `organization_obligations_due_idx` : `CREATE INDEX organization_obligations_due_idx ON public.organization_obligations USING btree (organization_id, due_date) WHERE (status = 'open'::obligation_status)`
- `organization_obligations_rule_idx` : `CREATE INDEX organization_obligations_rule_idx ON public.organization_obligations USING btree (rule_id)`

**Triggers**

- `organization_obligations_guard` : BEFORE INSERT OR UPDATE OF rule_id, obligation_type_id → `organization_obligation_guard()` — Une obligation utilise une règle du bon type et du pays de l'organisation.

#### tax_calculations

Estimation fiscale figée : entrées, règle, résultat, explication. Append-only. is_official est calculé par la base.

| Colonne            | Type          | Null | Défaut              | Clés                                                                                                                                                                                | Sensibilité | Description                                                                    |
| ------------------ | ------------- | ---- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `id`               | uuid          | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                                                                                                                                                   | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id`  | uuid          | non  |                     | FK → organization_obligations.organization_id<br>FK → organizations.id<br>FK → payroll_runs.organization_id<br>FK → tax_calculations.organization_id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `obligation_id`    | uuid          | non  |                     | FK → organization_obligations.id                                                                                                                                                    | Technique   | Référence vers organization_obligations(id).                                   |
| `rule_id`          | uuid          | non  |                     | FK → tax_rules.id                                                                                                                                                                   | Technique   | Référence vers tax_rules(id).                                                  |
| `period_start`     | date          | non  |                     |                                                                                                                                                                                     | Technique   | Début de la période.                                                           |
| `period_end`       | date          | non  |                     |                                                                                                                                                                                     | Technique   | Fin de la période.                                                             |
| `inputs`           | jsonb         | non  |                     |                                                                                                                                                                                     | Technique   | Données d'entrée figées, pour reproduire le calcul ou le test.                 |
| `result_amount`    | numeric(18,2) | non  |                     |                                                                                                                                                                                     | Financière  | Montant : result amount.                                                       |
| `currency`         | char(3)       | non  | `'XAF'::bpchar`     | FK → currencies.code                                                                                                                                                                | Technique   | Devise du montant (code ISO 4217).                                             |
| `explanation`      | jsonb         | non  |                     |                                                                                                                                                                                     | Technique   | Explication détaillée du calcul, étape par étape. Valeurs : object, array.     |
| `is_official`      | boolean       | non  | `false`             |                                                                                                                                                                                     | Technique   | Indique si official.                                                           |
| `is_demonstration` | boolean       | non  | `false`             |                                                                                                                                                                                     | Technique   | Vrai pour un jeu de démonstration, jamais présenté comme officiel.             |
| `calculated_by`    | uuid          | non  |                     | FK → users.id                                                                                                                                                                       | Technique   | Référence vers users(id).                                                      |
| `calculated_at`    | timestamptz   | non  | `now()`             |                                                                                                                                                                                     | Technique   | Date et heure : calculated.                                                    |
| `supersedes_id`    | uuid          | oui  |                     | FK → tax_calculations.id                                                                                                                                                            | Technique   | Référence vers tax_calculations(id).                                           |
| `payroll_run_id`   | uuid          | oui  |                     | FK → payroll_runs.id                                                                                                                                                                | Technique   | Paie concernée.                                                                |

**Clés étrangères**

- `tax_calculations_calculated_by_fkey` : (calculated_by) → users(id), suppression : NO ACTION
- `tax_calculations_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `tax_calculations_obligation_id_organization_id_fkey` : (obligation_id, organization_id) → organization_obligations(id, organization_id), suppression : NO ACTION
- `tax_calculations_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `tax_calculations_payroll_run_fk` : (payroll_run_id, organization_id) → payroll_runs(id, organization_id), suppression : NO ACTION
- `tax_calculations_rule_id_fkey` : (rule_id) → tax_rules(id), suppression : NO ACTION
- `tax_calculations_supersedes_id_organization_id_fkey` : (supersedes_id, organization_id) → tax_calculations(id, organization_id), suppression : NO ACTION

**Unicité composite**

- `tax_calculations_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `tax_calculations_demo_not_official` : `CHECK ((NOT (is_demonstration AND is_official)))`
- `tax_calculations_explanation_check` : `CHECK ((jsonb_typeof(explanation) = ANY (ARRAY['object'::text, 'array'::text])))`
- `tax_calculations_inputs_check` : `CHECK ((jsonb_typeof(inputs) = 'object'::text))`
- `tax_calculations_period` : `CHECK ((period_end >= period_start))`
- `tax_calculations_result_amount_check` : `CHECK ((result_amount >= (0)::numeric))`

**Index**

- `tax_calculations_obligation_idx` : `CREATE INDEX tax_calculations_obligation_idx ON public.tax_calculations USING btree (obligation_id, calculated_at DESC)`
- `tax_calculations_payroll_run_idx` : `CREATE INDEX tax_calculations_payroll_run_idx ON public.tax_calculations USING btree (payroll_run_id) WHERE (payroll_run_id IS NOT NULL)`
- `tax_calculations_rule_idx` : `CREATE INDEX tax_calculations_rule_idx ON public.tax_calculations USING btree (rule_id)`

**Triggers**

- `tax_calculations_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.
- `tax_calculations_guard` : BEFORE INSERT → `tax_calculation_guard()` — Détermine le caractère officiel d'un calcul et contrôle sa cohérence avec l'obligation, la période et la devise.

#### tax_calculation_entries

Écritures comptables ayant servi à un calcul. Permet de retrouver l'origine de chaque montant.

| Colonne               | Type          | Null | Défaut | Clés                                                                             | Sensibilité | Description                                                                                          |
| --------------------- | ------------- | ---- | ------ | -------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| `calculation_id`      | uuid          | non  |        | FK → tax_calculations.id<br>PK                                                   | Technique   | Référence vers tax_calculations(id).                                                                 |
| `accounting_entry_id` | uuid          | non  |        | FK → accounting_entries.id<br>PK                                                 | Technique   | Écriture comptable liée.                                                                             |
| `organization_id`     | uuid          | non  |        | FK → accounting_entries.organization_id<br>FK → tax_calculations.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                       |
| `amount_used`         | numeric(18,2) | non  |        |                                                                                  | Financière  | Part du montant de l'écriture retenue dans le calcul, dans la devise de référence de l'organisation. |

**Clés étrangères**

- `tax_calculation_entries_accounting_entry_id_organization_i_fkey` : (accounting_entry_id, organization_id) → accounting_entries(id, organization_id), suppression : NO ACTION
- `tax_calculation_entries_calculation_id_organization_id_fkey` : (calculation_id, organization_id) → tax_calculations(id, organization_id), suppression : NO ACTION

**Contraintes de validité**

- `tax_calculation_entries_amount_used_check` : `CHECK ((amount_used > (0)::numeric))`

**Index**

- `tax_calculation_entries_entry_idx` : `CREATE INDEX tax_calculation_entries_entry_idx ON public.tax_calculation_entries USING btree (accounting_entry_id)`

**Triggers**

- `tax_calculation_entries_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.
- `tax_calculation_entries_guard` : BEFORE INSERT → `tax_calculation_entry_guard()` — Seules des écritures validées de la période, dans la limite de leur montant de référence, alimentent un calcul.

### Fonctions

| Nom                             | Arguments | Retour    | Appelable (backend) | Utilisée par (triggers)                      | Description                                                                                                      |
| ------------------------------- | --------- | --------- | ------------------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `organization_obligation_guard` | `—`       | `trigger` | Non (trigger)       | `organization_obligations_guard`             | Une obligation utilise une règle du bon type et du pays de l'organisation.                                       |
| `tax_calculation_entry_guard`   | `—`       | `trigger` | Non (trigger)       | `tax_calculation_entries_guard`              | Seules des écritures validées de la période, dans la limite de leur montant de référence, alimentent un calcul.  |
| `tax_calculation_guard`         | `—`       | `trigger` | Non (trigger)       | `tax_calculations_guard`                     | Détermine le caractère officiel d'un calcul et contrôle sa cohérence avec l'obligation, la période et la devise. |
| `tax_rule_lock`                 | `—`       | `trigger` | Non (trigger)       | `tax_rule_test_cases_lock`, `tax_rules_lock` | Verrouille les règles et cas de test d'un jeu validé.                                                            |
| `tax_rule_set_guard`            | `—`       | `trigger` | Non (trigger)       | `tax_rule_sets_guard`                        | Garde-fou des jeux de règles : immuabilité après validation, règles et tests requis.                             |
| `tax_rule_set_insert_guard`     | `—`       | `trigger` | Non (trigger)       | `tax_rule_sets_insert_guard`                 | Un jeu de règles naît en brouillon.                                                                              |

### Types (énumérations)

| Type                | Valeurs                                          | Description                                                             |
| ------------------- | ------------------------------------------------ | ----------------------------------------------------------------------- |
| `obligation_status` | `open`, `completed`, `waived`                    | Énumération obligation status : open, completed, waived.                |
| `rule_set_status`   | `draft`, `in_validation`, `validated`, `retired` | Énumération rule set status : draft, in_validation, validated, retired. |
| `tax_frequency`     | `monthly`, `quarterly`, `annual`, `one_off`      | Énumération tax frequency : monthly, quarterly, annual, one_off.        |

## Dossiers de déclaration

### Tables

#### declaration_cases

Dossier de déclaration (UC-05, UC-06). status est un statut interne ; la confirmation officielle est portée par external_reference, external_confirmed_at et confirmation_source.

| Colonne                      | Type                | Null | Défaut                         | Clés                                                                                                                                                                                                                                                                | Sensibilité | Description                                                                                                                                                                                 |
| ---------------------------- | ------------------- | ---- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                         | uuid                | non  | `gen_random_uuid()`            | PK<br>UNIQUE(id, organization_id)                                                                                                                                                                                                                                   | Technique   | Identifiant unique de la ligne.                                                                                                                                                             |
| `organization_id`            | uuid                | non  |                                | FK → declaration_cases.organization_id<br>FK → tax_calculations.organization_id<br>FK → fiscal_years.organization_id<br>FK → organization_obligations.organization_id<br>FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, reference) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                                                                              |
| `reference`                  | text                | non  |                                | UNIQUE(organization_id, reference)                                                                                                                                                                                                                                  | Technique   | Référence lisible unique dans son contexte.                                                                                                                                                 |
| `obligation_id`              | uuid                | non  |                                | FK → organization_obligations.id                                                                                                                                                                                                                                    | Technique   | Référence vers organization_obligations(id).                                                                                                                                                |
| `calculation_id`             | uuid                | oui  |                                | FK → tax_calculations.id                                                                                                                                                                                                                                            | Technique   | Référence vers tax_calculations(id).                                                                                                                                                        |
| `status`                     | declaration_status  | non  | `'draft'::declaration_status`  |                                                                                                                                                                                                                                                                     | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : draft, prepared, awaiting_review, ready, submitting, submitted, accepted, rejected, error, cancelled. |
| `is_sandbox`                 | boolean             | non  | `false`                        |                                                                                                                                                                                                                                                                     | Technique   | Vrai pour un environnement de test : aucune valeur officielle.                                                                                                                              |
| `review_required`            | boolean             | non  | `false`                        |                                                                                                                                                                                                                                                                     | Technique   | Vrai si une personne autre que le préparateur doit approuver avant l'envoi. Copié de l'organisation à la création.                                                                          |
| `prepared_by`                | uuid                | oui  |                                | FK → users.id                                                                                                                                                                                                                                                       | Technique   | Référence vers users(id).                                                                                                                                                                   |
| `prepared_at`                | timestamptz         | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Date et heure : prepared.                                                                                                                                                                   |
| `reviewed_by`                | uuid                | oui  |                                | FK → users.id                                                                                                                                                                                                                                                       | Technique   | Réviseur de la plateforme.                                                                                                                                                                  |
| `reviewed_at`                | timestamptz         | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Date de la revue.                                                                                                                                                                           |
| `review_note`                | text                | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Note du relecteur.                                                                                                                                                                          |
| `submission_mode`            | submission_mode     | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Mode d'envoi : par intégration ou manuel. Valeurs : integration, manual.                                                                                                                    |
| `submission_idempotency_key` | uuid                | oui  |                                | UNIQUE                                                                                                                                                                                                                                                              | Technique   | Clé empêchant une double transmission lors d'un nouvel essai.                                                                                                                               |
| `submitted_by`               | uuid                | oui  |                                | FK → users.id                                                                                                                                                                                                                                                       | Technique   | Référence vers users(id).                                                                                                                                                                   |
| `submitted_at`               | timestamptz         | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Date et heure : submitted.                                                                                                                                                                  |
| `external_reference`         | text                | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Référence attribuée par le système ou l'organisme externe.                                                                                                                                  |
| `external_confirmed_at`      | timestamptz         | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Date et heure : external confirmed.                                                                                                                                                         |
| `confirmation_source`        | confirmation_source | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | integration : réponse de l'API officielle. manual_proof : preuve déposée par l'utilisateur, avec document déclaré declaration_proof.                                                        |
| `rejection_reason`           | text                | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Motif de rejet communiqué par l'organisme, obligatoire pour un rejet.                                                                                                                       |
| `error_detail`               | text                | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Détail de l'erreur, sans donnée sensible.                                                                                                                                                   |
| `created_by`                 | uuid                | non  |                                | FK → users.id                                                                                                                                                                                                                                                       | Technique   | Utilisateur qui a créé la ligne.                                                                                                                                                            |
| `created_at`                 | timestamptz         | non  | `now()`                        |                                                                                                                                                                                                                                                                     | Technique   | Date et heure de création.                                                                                                                                                                  |
| `updated_at`                 | timestamptz         | non  | `now()`                        |                                                                                                                                                                                                                                                                     | Technique   | Date et heure de la dernière modification.                                                                                                                                                  |
| `kind`                       | declaration_kind    | non  | `'original'::declaration_kind` |                                                                                                                                                                                                                                                                     | Technique   | Catégorie de l'objet. Valeurs : original, amending.                                                                                                                                         |
| `amends_declaration_id`      | uuid                | oui  |                                | FK → declaration_cases.id                                                                                                                                                                                                                                           | Technique   | Déclaration envoyée ou acceptée que cette déclaration rectifie.                                                                                                                             |
| `amendment_reason`           | text                | oui  |                                |                                                                                                                                                                                                                                                                     | Technique   | Motif de la rectification.                                                                                                                                                                  |
| `tax_authority_id`           | uuid                | oui  |                                | FK → tax_authorities.id                                                                                                                                                                                                                                             | Technique   | Administration fiscale compétente.                                                                                                                                                          |
| `fiscal_year_id`             | uuid                | oui  |                                | FK → fiscal_years.id                                                                                                                                                                                                                                                | Technique   | Exercice fiscal concerné.                                                                                                                                                                   |
| `row_version`                | integer             | non  | `1`                            |                                                                                                                                                                                                                                                                     | Technique   | Version de la ligne, incrémentée à chaque modification, pour détecter les conflits d'édition hors connexion.                                                                                |

**Clés étrangères**

- `declaration_cases_amends_fk` : (amends_declaration_id, organization_id) → declaration_cases(id, organization_id), suppression : NO ACTION
- `declaration_cases_calculation_id_organization_id_fkey` : (calculation_id, organization_id) → tax_calculations(id, organization_id), suppression : NO ACTION
- `declaration_cases_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `declaration_cases_fiscal_year_fk` : (fiscal_year_id, organization_id) → fiscal_years(id, organization_id), suppression : NO ACTION
- `declaration_cases_obligation_id_organization_id_fkey` : (obligation_id, organization_id) → organization_obligations(id, organization_id), suppression : NO ACTION
- `declaration_cases_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `declaration_cases_prepared_by_fkey` : (prepared_by) → users(id), suppression : NO ACTION
- `declaration_cases_reviewed_by_fkey` : (reviewed_by) → users(id), suppression : NO ACTION
- `declaration_cases_submitted_by_fkey` : (submitted_by) → users(id), suppression : NO ACTION
- `declaration_cases_tax_authority_id_fkey` : (tax_authority_id) → tax_authorities(id), suppression : NO ACTION

**Unicité composite**

- `declaration_cases_id_organization_id_key` : (id, organization_id)
- `declaration_cases_organization_id_reference_key` : (organization_id, reference)

**Contraintes de validité**

- `declaration_cases_accepted_needs_proof` : `CHECK (((status <> 'accepted'::declaration_status) OR ((external_reference IS NOT NULL) AND (external_confirmed_at IS NOT NULL) AND (confirmation_source IS NOT NULL))))`
- `declaration_cases_amending_shape` : `CHECK ((((kind = 'amending'::declaration_kind) = (amends_declaration_id IS NOT NULL)) AND ((kind = 'original'::declaration_kind) OR (char_length(btrim(COALESCE(amendment_reason, ''::text))) >= 3))))`
- `declaration_cases_calculation_required` : `CHECK (((status = ANY (ARRAY['draft'::declaration_status, 'cancelled'::declaration_status])) OR (calculation_id IS NOT NULL)))`
- `declaration_cases_confirmation_only_when_accepted` : `CHECK (((external_confirmed_at IS NULL) OR (status = 'accepted'::declaration_status)))`
- `declaration_cases_not_self_amending` : `CHECK ((amends_declaration_id IS DISTINCT FROM id))`
- `declaration_cases_prepared_trace` : `CHECK (((status = ANY (ARRAY['draft'::declaration_status, 'cancelled'::declaration_status])) OR ((prepared_by IS NOT NULL) AND (prepared_at IS NOT NULL))))`
- `declaration_cases_reference_check` : `CHECK ((reference ~ '^[A-Z]{2,5}-[0-9]{4}-[0-9]{3,6}$'::text))`
- `declaration_cases_rejection_reason` : `CHECK (((status <> 'rejected'::declaration_status) OR ((rejection_reason IS NOT NULL) AND (char_length(btrim(rejection_reason)) > 0))))`
- `declaration_cases_review_trace` : `CHECK (((NOT review_required) OR (status <> ALL (ARRAY['ready'::declaration_status, 'submitting'::declaration_status, 'submitted'::declaration_status, 'accepted'::declaration_status])) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL) AND (reviewed_by <> prepared_by))))`
- `declaration_cases_submission_trace` : `CHECK (((status <> ALL (ARRAY['submitting'::declaration_status, 'submitted'::declaration_status, 'accepted'::declaration_status])) OR ((submitted_by IS NOT NULL) AND (submission_mode IS NOT NULL) AND (submission_idempotency_key IS NOT NULL))))`
- `declaration_cases_submitted_date` : `CHECK (((status <> ALL (ARRAY['submitted'::declaration_status, 'accepted'::declaration_status])) OR (submitted_at IS NOT NULL)))`

**Index**

- `declaration_cases_active_amendment_key` : `CREATE UNIQUE INDEX declaration_cases_active_amendment_key ON public.declaration_cases USING btree (amends_declaration_id) WHERE ((status <> 'cancelled'::declaration_status) AND (kind = 'amending'::declaration_kind))`
- `declaration_cases_active_original_key` : `CREATE UNIQUE INDEX declaration_cases_active_original_key ON public.declaration_cases USING btree (obligation_id) WHERE ((status <> 'cancelled'::declaration_status) AND (kind = 'original'::declaration_kind))`
- `declaration_cases_authority_idx` : `CREATE INDEX declaration_cases_authority_idx ON public.declaration_cases USING btree (tax_authority_id) WHERE (tax_authority_id IS NOT NULL)`
- `declaration_cases_calculation_idx` : `CREATE INDEX declaration_cases_calculation_idx ON public.declaration_cases USING btree (calculation_id) WHERE (calculation_id IS NOT NULL)`
- `declaration_cases_fiscal_year_idx` : `CREATE INDEX declaration_cases_fiscal_year_idx ON public.declaration_cases USING btree (fiscal_year_id) WHERE (fiscal_year_id IS NOT NULL)`
- `declaration_cases_org_status_idx` : `CREATE INDEX declaration_cases_org_status_idx ON public.declaration_cases USING btree (organization_id, status, created_at DESC)`

**Triggers**

- `declaration_cases_guard` : BEFORE INSERT OR UPDATE → `declaration_case_guard()` — Garde-fou des déclarations : preuves, revue, rectifications, intégration confirmée, contenu figé.
- `declaration_cases_history` : AFTER INSERT OR UPDATE → `declaration_case_history()` — Historise chaque changement de statut d'une déclaration et clôt l'obligation à l'acceptation.
- `declaration_cases_publish_event` : AFTER UPDATE OF status → `publish_declaration_event()` — Publie les changements de statut et l'acceptation d'une déclaration.
- `declaration_cases_row_version` : BEFORE UPDATE → `bump_row_version()` — Incrémente la version de ligne à chaque modification pour la détection de conflit hors connexion.
- `declaration_cases_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.
- `declaration_cases_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### declaration_events

Historique des transitions et des échanges d'un dossier. Alimenté par trigger pour les changements de statut. Append-only.

| Colonne               | Type                   | Null | Défaut  | Clés                                   | Sensibilité | Description                                                                                                                                 |
| --------------------- | ---------------------- | ---- | ------- | -------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | bigint                 | non  |         | PK                                     | Technique   | Identifiant unique de la ligne.                                                                                                             |
| `declaration_case_id` | uuid                   | non  |         | FK → declaration_cases.id              | Technique   | Dossier de déclaration concerné.                                                                                                            |
| `organization_id`     | uuid                   | non  |         | FK → declaration_cases.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                              |
| `event_type`          | declaration_event_type | non  |         |                                        | Technique   | Type d'événement. Valeurs : status_change, submission_request, submission_response, review, note.                                           |
| `from_status`         | declaration_status     | oui  |         |                                        | Technique   | Statut avant le changement. Valeurs : draft, prepared, awaiting_review, ready, submitting, submitted, accepted, rejected, error, cancelled. |
| `to_status`           | declaration_status     | oui  |         |                                        | Technique   | Statut après le changement. Valeurs : draft, prepared, awaiting_review, ready, submitting, submitted, accepted, rejected, error, cancelled. |
| `actor_user_id`       | uuid                   | oui  |         | FK → users.id                          | Technique   | Utilisateur à l'origine de l'action.                                                                                                        |
| `actor_system`        | text                   | oui  |         |                                        | Technique   | Nom du composant technique à l'origine de l'événement quand il n'y a pas d'utilisateur.                                                     |
| `external_reference`  | text                   | oui  |         |                                        | Technique   | Référence attribuée par le système ou l'organisme externe.                                                                                  |
| `request_summary`     | jsonb                  | oui  |         |                                        | Technique   | Résumé nettoyé de la requête envoyée.                                                                                                       |
| `response_summary`    | jsonb                  | oui  |         |                                        | Technique   | Résumé nettoyé de la réponse reçue.                                                                                                         |
| `note`                | text                   | oui  |         |                                        | Technique   | Note libre.                                                                                                                                 |
| `idempotency_key`     | text                   | oui  |         |                                        | Technique   | Clé d'idempotence : la même clé ne produit son effet qu'une fois.                                                                           |
| `occurred_at`         | timestamptz            | non  | `now()` |                                        | Technique   | Date et heure de l'événement.                                                                                                               |

**Clés étrangères**

- `declaration_events_actor_user_id_fkey` : (actor_user_id) → users(id), suppression : NO ACTION
- `declaration_events_declaration_case_id_organization_id_fkey` : (declaration_case_id, organization_id) → declaration_cases(id, organization_id), suppression : NO ACTION

**Contraintes de validité**

- `declaration_events_actor` : `CHECK (((actor_user_id IS NOT NULL) OR (actor_system IS NOT NULL)))`
- `declaration_events_request_summary_check` : `CHECK (((request_summary IS NULL) OR (jsonb_typeof(request_summary) = 'object'::text)))`
- `declaration_events_response_summary_check` : `CHECK (((response_summary IS NULL) OR (jsonb_typeof(response_summary) = 'object'::text)))`
- `declaration_events_status_change` : `CHECK (((event_type <> 'status_change'::declaration_event_type) OR (to_status IS NOT NULL)))`

**Index**

- `declaration_events_case_idx` : `CREATE INDEX declaration_events_case_idx ON public.declaration_events USING btree (declaration_case_id, occurred_at)`
- `declaration_events_idempotency_key` : `CREATE UNIQUE INDEX declaration_events_idempotency_key ON public.declaration_events USING btree (declaration_case_id, idempotency_key) WHERE (idempotency_key IS NOT NULL)`

**Triggers**

- `declaration_events_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.

#### declaration_review_flags

Alertes levées quand une écriture utilisée dans une déclaration déjà envoyée est corrigée ou annulée. Résolues par une déclaration rectificative ou une note.

| Colonne                      | Type        | Null | Défaut              | Clés                                                                                                       | Sensibilité | Description                                                                    |
| ---------------------------- | ----------- | ---- | ------------------- | ---------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `id`                         | uuid        | non  | `gen_random_uuid()` | PK                                                                                                         | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id`            | uuid        | non  |                     | FK → accounting_entries.organization_id<br>FK → declaration_cases.organization_id<br>FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `declaration_case_id`        | uuid        | non  |                     | FK → declaration_cases.id<br>UNIQUE(declaration_case_id, accounting_entry_id, reason)                      | Technique   | Dossier de déclaration concerné.                                               |
| `accounting_entry_id`        | uuid        | non  |                     | FK → accounting_entries.id<br>UNIQUE(declaration_case_id, accounting_entry_id, reason)                     | Technique   | Écriture comptable liée.                                                       |
| `reason`                     | text        | non  |                     | UNIQUE(declaration_case_id, accounting_entry_id, reason)                                                   | Technique   | Motif. Valeurs : entry_corrected, entry_cancelled.                             |
| `detected_at`                | timestamptz | non  | `now()`             |                                                                                                            | Technique   | Date de détection.                                                             |
| `resolved_at`                | timestamptz | oui  |                     |                                                                                                            | Technique   | Date de résolution.                                                            |
| `resolved_by`                | uuid        | oui  |                     | FK → users.id                                                                                              | Technique   | Utilisateur qui a résolu.                                                      |
| `resolved_by_declaration_id` | uuid        | oui  |                     | FK → declaration_cases.id                                                                                  | Technique   | Déclaration rectificative qui résout l'alerte.                                 |
| `note`                       | text        | oui  |                     |                                                                                                            | Technique   | Note libre.                                                                    |

**Clés étrangères**

- `declaration_review_flags_accounting_entry_id_organization__fkey` : (accounting_entry_id, organization_id) → accounting_entries(id, organization_id), suppression : NO ACTION
- `declaration_review_flags_declaration_case_id_organization__fkey` : (declaration_case_id, organization_id) → declaration_cases(id, organization_id), suppression : NO ACTION
- `declaration_review_flags_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `declaration_review_flags_resolved_by_declaration_id_organi_fkey` : (resolved_by_declaration_id, organization_id) → declaration_cases(id, organization_id), suppression : NO ACTION
- `declaration_review_flags_resolved_by_fkey` : (resolved_by) → users(id), suppression : NO ACTION

**Unicité composite**

- `declaration_review_flags_declaration_case_id_accounting_ent_key` : (declaration_case_id, accounting_entry_id, reason)

**Contraintes de validité**

- `declaration_review_flags_reason_check` : `CHECK ((reason = ANY (ARRAY['entry_corrected'::text, 'entry_cancelled'::text])))`
- `declaration_review_flags_resolution` : `CHECK (((resolved_at IS NULL) = (resolved_by IS NULL)))`

**Index**

- `declaration_review_flags_entry_idx` : `CREATE INDEX declaration_review_flags_entry_idx ON public.declaration_review_flags USING btree (accounting_entry_id)`
- `declaration_review_flags_open_idx` : `CREATE INDEX declaration_review_flags_open_idx ON public.declaration_review_flags USING btree (organization_id, detected_at DESC) WHERE (resolved_at IS NULL)`

### Fonctions

| Nom                         | Arguments | Retour    | Appelable (backend) | Utilisée par (triggers)           | Description                                                                                       |
| --------------------------- | --------- | --------- | ------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------- |
| `declaration_case_guard`    | `—`       | `trigger` | Non (trigger)       | `declaration_cases_guard`         | Garde-fou des déclarations : preuves, revue, rectifications, intégration confirmée, contenu figé. |
| `declaration_case_history`  | `—`       | `trigger` | Non (trigger)       | `declaration_cases_history`       | Historise chaque changement de statut d'une déclaration et clôt l'obligation à l'acceptation.     |
| `publish_declaration_event` | `—`       | `trigger` | Non (trigger)       | `declaration_cases_publish_event` | Publie les changements de statut et l'acceptation d'une déclaration.                              |

### Types (énumérations)

| Type                     | Valeurs                                                                                                                  | Description                                                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `confirmation_source`    | `integration`, `manual_proof`                                                                                            | Énumération confirmation source : integration, manual_proof.                                                                           |
| `declaration_event_type` | `status_change`, `submission_request`, `submission_response`, `review`, `note`                                           | Énumération declaration event type : status_change, submission_request, submission_response, review, note.                             |
| `declaration_kind`       | `original`, `amending`                                                                                                   | Énumération declaration kind : original, amending.                                                                                     |
| `declaration_status`     | `draft`, `prepared`, `awaiting_review`, `ready`, `submitting`, `submitted`, `accepted`, `rejected`, `error`, `cancelled` | Énumération declaration status : draft, prepared, awaiting_review, ready, submitting, submitted, accepted, rejected, error, cancelled. |
| `submission_mode`        | `integration`, `manual`                                                                                                  | Énumération submission mode : integration, manual.                                                                                     |

## Paiements et reçus

### Tables

#### payment_providers

Prestataires de paiement. Un prestataire réel exige une connexion d'intégration ; le prestataire sandbox est signalé et ses reçus aussi.

| Colonne                   | Type          | Null | Défaut              | Clés                          | Sensibilité | Description                                                                                        |
| ------------------------- | ------------- | ---- | ------------------- | ----------------------------- | ----------- | -------------------------------------------------------------------------------------------------- |
| `id`                      | uuid          | non  | `gen_random_uuid()` | PK                            | Technique   | Identifiant unique de la ligne.                                                                    |
| `code`                    | text          | non  |                     | UNIQUE                        | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                  |
| `name`                    | text          | non  |                     |                               | Technique   | Nom ou libellé.                                                                                    |
| `kind`                    | provider_kind | non  |                     |                               | Technique   | Catégorie de l'objet. Valeurs : mobile_money, bank, card, sandbox.                                 |
| `is_enabled`              | boolean       | non  | `false`             |                               | Technique   | Vrai si l'élément est activé.                                                                      |
| `is_sandbox`              | boolean       | non  | `false`             |                               | Technique   | Vrai pour un environnement de test : aucune valeur officielle.                                     |
| `created_at`              | timestamptz   | non  | `now()`             |                               | Technique   | Date et heure de création.                                                                         |
| `supported_countries`     | char(2)[]     | non  | `'{}'::bpchar[]`    |                               | Technique   | Pays pris en charge par le prestataire. Vide : tous.                                               |
| `supported_currencies`    | char(3)[]     | non  | `'{}'::bpchar[]`    |                               | Technique   | Devises prises en charge par le prestataire. Vide : toutes.                                        |
| `integration_provider_id` | uuid          | oui  |                     | FK → integration_providers.id | Technique   | Système externe de l'annuaire que ce connecteur représente (remplace `integration_connection_id`). |

**Clés étrangères**

- `payment_providers_integration_provider_id_fkey` : (integration_provider_id) → integration_providers(id), suppression : NO ACTION

**Contraintes de validité**

- `payment_providers_code_check` : `CHECK ((code ~ '^[a-z0-9_-]+$'::text))`
- `payment_providers_enabled_needs_provider` : `CHECK (((NOT is_enabled) OR (kind = 'sandbox'::provider_kind) OR (integration_provider_id IS NOT NULL)))`
- `payment_providers_sandbox_flag` : `CHECK (((kind = 'sandbox'::provider_kind) = is_sandbox))`

#### payment_attempts

Tentative de paiement (UC-07). Statut interne ; succeeded exige un événement vérifié du prestataire. Identité et montant immuables.

| Colonne               | Type            | Null | Défaut                      | Clés                                                                                                                                       | Sensibilité | Description                                                                                                                                   |
| --------------------- | --------------- | ---- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                  | uuid            | non  | `gen_random_uuid()`         | PK<br>UNIQUE(id, organization_id)                                                                                                          | Technique   | Identifiant unique de la ligne.                                                                                                               |
| `organization_id`     | uuid            | non  |                             | FK → declaration_cases.organization_id<br>FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, idempotency_key) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                                |
| `purpose`             | payment_purpose | non  |                             |                                                                                                                                            | Technique   | Finalité de la ligne. Valeurs : tax_obligation, invoice_collection.                                                                           |
| `declaration_case_id` | uuid            | oui  |                             | FK → declaration_cases.id                                                                                                                  | Technique   | Dossier de déclaration concerné.                                                                                                              |
| `provider_id`         | uuid            | non  |                             | FK → payment_providers.id                                                                                                                  | Technique   | Prestataire ou système externe concerné.                                                                                                      |
| `internal_reference`  | text            | non  |                             | UNIQUE                                                                                                                                     | Technique   | Référence interne unique transmise au prestataire.                                                                                            |
| `idempotency_key`     | text            | non  |                             | UNIQUE(organization_id, idempotency_key)                                                                                                   | Technique   | Clé d'idempotence : la même clé ne produit son effet qu'une fois.                                                                             |
| `amount`              | numeric(18,2)   | non  |                             |                                                                                                                                            | Financière  | Montant en devise de la ligne, NUMERIC(18,2).                                                                                                 |
| `currency`            | char(3)         | non  | `'XAF'::bpchar`             | FK → currencies.code                                                                                                                       | Technique   | Devise du montant (code ISO 4217).                                                                                                            |
| `method`              | payment_method  | non  |                             |                                                                                                                                            | Technique   | Moyen de paiement. Valeurs : cash, bank_transfer, mobile_money, other.                                                                        |
| `provider_reference`  | text            | oui  |                             |                                                                                                                                            | Technique   | Référence de la transaction chez le prestataire.                                                                                              |
| `status`              | payment_status  | non  | `'created'::payment_status` |                                                                                                                                            | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : created, pending, succeeded, failed, expired, refunded. |
| `status_reason`       | text            | oui  |                             |                                                                                                                                            | Technique   | Motif lié au statut, par exemple la cause d'un échec.                                                                                         |
| `requested_by`        | uuid            | non  |                             | FK → users.id                                                                                                                              | Technique   | Référence vers users(id).                                                                                                                     |
| `requested_at`        | timestamptz     | non  | `now()`                     |                                                                                                                                            | Technique   | Date et heure : requested.                                                                                                                    |
| `expires_at`          | timestamptz     | oui  |                             |                                                                                                                                            | Technique   | Date d'expiration.                                                                                                                            |
| `confirmed_at`        | timestamptz     | oui  |                             |                                                                                                                                            | Technique   | Date de confirmation.                                                                                                                         |
| `failed_at`           | timestamptz     | oui  |                             |                                                                                                                                            | Technique   | Date et heure : failed.                                                                                                                       |

**Clés étrangères**

- `payment_attempts_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `payment_attempts_declaration_case_id_organization_id_fkey` : (declaration_case_id, organization_id) → declaration_cases(id, organization_id), suppression : NO ACTION
- `payment_attempts_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `payment_attempts_provider_id_fkey` : (provider_id) → payment_providers(id), suppression : NO ACTION
- `payment_attempts_requested_by_fkey` : (requested_by) → users(id), suppression : NO ACTION

**Unicité composite**

- `payment_attempts_id_organization_id_key` : (id, organization_id)
- `payment_attempts_organization_id_idempotency_key_key` : (organization_id, idempotency_key)

**Contraintes de validité**

- `payment_attempts_amount_check` : `CHECK ((amount > (0)::numeric))`
- `payment_attempts_expiry` : `CHECK (((status <> 'expired'::payment_status) OR (expires_at IS NOT NULL)))`
- `payment_attempts_failure_date` : `CHECK (((status <> 'failed'::payment_status) OR (failed_at IS NOT NULL)))`
- `payment_attempts_idempotency_key_check` : `CHECK (((char_length(idempotency_key) >= 8) AND (char_length(idempotency_key) <= 120)))`
- `payment_attempts_internal_reference_check` : `CHECK ((internal_reference ~ '^[A-Z0-9-]{8,40}$'::text))`
- `payment_attempts_purpose_target` : `CHECK (((purpose = 'tax_obligation'::payment_purpose) = (declaration_case_id IS NOT NULL)))`
- `payment_attempts_success_needs_proof` : `CHECK (((status <> ALL (ARRAY['succeeded'::payment_status, 'refunded'::payment_status])) OR ((confirmed_at IS NOT NULL) AND (provider_reference IS NOT NULL))))`

**Index**

- `payment_attempts_declaration_idx` : `CREATE INDEX payment_attempts_declaration_idx ON public.payment_attempts USING btree (declaration_case_id) WHERE (declaration_case_id IS NOT NULL)`
- `payment_attempts_org_status_idx` : `CREATE INDEX payment_attempts_org_status_idx ON public.payment_attempts USING btree (organization_id, status, requested_at DESC)`
- `payment_attempts_pending_idx` : `CREATE INDEX payment_attempts_pending_idx ON public.payment_attempts USING btree (expires_at) WHERE (status = ANY (ARRAY['created'::payment_status, 'pending'::payment_status]))`
- `payment_attempts_provider_reference_key` : `CREATE UNIQUE INDEX payment_attempts_provider_reference_key ON public.payment_attempts USING btree (provider_id, provider_reference) WHERE (provider_reference IS NOT NULL)`

**Triggers**

- `payment_attempts_guard` : BEFORE INSERT OR UPDATE → `payment_attempt_guard()` — Garde-fou des tentatives de paiement : prestataire actif, devise et pays pris en charge, preuve vérifiée avant succès.
- `payment_attempts_publish_event` : AFTER UPDATE OF status → `publish_payment_event()` — Publie le succès ou l'échec d'un paiement.
- `payment_attempts_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### payment_events

Callbacks et interrogations du prestataire. Identifiant d'événement unique : un callback rejoué est ignoré. Seul le résultat de traitement est modifiable.

| Colonne              | Type           | Null | Défaut        | Clés                                                                | Sensibilité | Description                                                                                                    |
| -------------------- | -------------- | ---- | ------------- | ------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------- |
| `id`                 | bigint         | non  |               | PK                                                                  | Technique   | Identifiant unique de la ligne.                                                                                |
| `payment_attempt_id` | uuid           | non  |               | FK → payment_attempts.id                                            | Technique   | Référence vers payment_attempts(id).                                                                           |
| `provider_id`        | uuid           | non  |               | FK → payment_providers.id<br>UNIQUE(provider_id, provider_event_id) | Technique   | Prestataire ou système externe concerné.                                                                       |
| `provider_event_id`  | text           | non  |               | UNIQUE(provider_id, provider_event_id)                              | Technique   | Identifiant de l'événement côté système externe, unique : un événement rejoué est ignoré.                      |
| `event_type`         | text           | non  |               |                                                                     | Technique   | Type d'événement.                                                                                              |
| `reported_status`    | payment_status | oui  |               |                                                                     | Technique   | Statut normalisé annoncé par le prestataire. Valeurs : created, pending, succeeded, failed, expired, refunded. |
| `raw_status`         | text           | oui  |               |                                                                     | Technique   | Statut tel que reçu du prestataire, avant normalisation.                                                       |
| `payload`            | jsonb          | non  | `'{}'::jsonb` |                                                                     | Technique   | Contenu minimisé de l'événement, de taille bornée.                                                             |
| `signature_verified` | boolean        | non  |               |                                                                     | Technique   | Vrai si l'authenticité de l'événement a été vérifiée côté serveur.                                             |
| `received_at`        | timestamptz    | non  | `now()`       |                                                                     | Technique   | Date de réception.                                                                                             |
| `processed_at`       | timestamptz    | oui  |               |                                                                     | Technique   | Date de traitement de l'événement.                                                                             |
| `processing_error`   | text           | oui  |               |                                                                     | Technique   | Erreur survenue au traitement, le cas échéant.                                                                 |

**Clés étrangères**

- `payment_events_payment_attempt_id_fkey` : (payment_attempt_id) → payment_attempts(id), suppression : NO ACTION
- `payment_events_provider_id_fkey` : (provider_id) → payment_providers(id), suppression : NO ACTION

**Unicité composite**

- `payment_events_provider_id_provider_event_id_key` : (provider_id, provider_event_id)

**Contraintes de validité**

- `payment_events_payload_check` : `CHECK (((jsonb_typeof(payload) = 'object'::text) AND (pg_column_size(payload) <= 16384)))`

**Index**

- `payment_events_attempt_idx` : `CREATE INDEX payment_events_attempt_idx ON public.payment_events USING btree (payment_attempt_id, received_at)`
- `payment_events_unprocessed_idx` : `CREATE INDEX payment_events_unprocessed_idx ON public.payment_events USING btree (received_at) WHERE (processed_at IS NULL)`

**Triggers**

- `payment_events_guard` : BEFORE INSERT OR DELETE OR UPDATE → `payment_event_guard()` — Garde-fou des événements de paiement : prestataire cohérent, contenu immuable.

#### payment_receipts

Reçu d'un paiement confirmé. Append-only. is_sandbox reprend le statut du prestataire.

| Colonne                      | Type          | Null | Défaut              | Clés                                                                                                                                        | Sensibilité | Description                                                                    |
| ---------------------------- | ------------- | ---- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `id`                         | uuid          | non  | `gen_random_uuid()` | PK                                                                                                                                          | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id`            | uuid          | non  |                     | FK → documents.organization_id<br>FK → organizations.id<br>FK → payment_attempts.organization_id<br>UNIQUE(organization_id, receipt_number) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `payment_attempt_id`         | uuid          | non  |                     | FK → payment_attempts.id<br>UNIQUE                                                                                                          | Technique   | Référence vers payment_attempts(id).                                           |
| `receipt_number`             | text          | non  |                     | UNIQUE(organization_id, receipt_number)                                                                                                     | Technique   | Numéro du reçu, unique par organisation.                                       |
| `provider_receipt_reference` | text          | oui  |                     |                                                                                                                                             | Technique   | Numéro de reçu fourni par le prestataire.                                      |
| `amount`                     | numeric(18,2) | non  |                     |                                                                                                                                             | Financière  | Montant en devise de la ligne, NUMERIC(18,2).                                  |
| `currency`                   | char(3)       | non  |                     | FK → currencies.code                                                                                                                        | Technique   | Devise du montant (code ISO 4217).                                             |
| `is_sandbox`                 | boolean       | non  |                     |                                                                                                                                             | Technique   | Vrai pour un environnement de test : aucune valeur officielle.                 |
| `document_id`                | uuid          | oui  |                     | FK → documents.id                                                                                                                           | Technique   | Référence vers documents(id).                                                  |
| `issued_at`                  | timestamptz   | non  | `now()`             |                                                                                                                                             | Technique   | Date et heure : issued.                                                        |

**Clés étrangères**

- `payment_receipts_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `payment_receipts_document_id_organization_id_fkey` : (document_id, organization_id) → documents(id, organization_id), suppression : NO ACTION
- `payment_receipts_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `payment_receipts_payment_attempt_id_organization_id_fkey` : (payment_attempt_id, organization_id) → payment_attempts(id, organization_id), suppression : NO ACTION

**Unicité composite**

- `payment_receipts_organization_id_receipt_number_key` : (organization_id, receipt_number)

**Contraintes de validité**

- `payment_receipts_amount_check` : `CHECK ((amount > (0)::numeric))`

**Triggers**

- `payment_receipts_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.
- `payment_receipts_guard` : BEFORE INSERT → `payment_receipt_guard()` — Un reçu n'existe que pour un paiement réussi, au même montant, avec le bon drapeau de test.

### Fonctions

| Nom                     | Arguments | Retour    | Appelable (backend) | Utilisée par (triggers)          | Description                                                                                                            |
| ----------------------- | --------- | --------- | ------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `payment_attempt_guard` | `—`       | `trigger` | Non (trigger)       | `payment_attempts_guard`         | Garde-fou des tentatives de paiement : prestataire actif, devise et pays pris en charge, preuve vérifiée avant succès. |
| `payment_event_guard`   | `—`       | `trigger` | Non (trigger)       | `payment_events_guard`           | Garde-fou des événements de paiement : prestataire cohérent, contenu immuable.                                         |
| `payment_receipt_guard` | `—`       | `trigger` | Non (trigger)       | `payment_receipts_guard`         | Un reçu n'existe que pour un paiement réussi, au même montant, avec le bon drapeau de test.                            |
| `publish_payment_event` | `—`       | `trigger` | Non (trigger)       | `payment_attempts_publish_event` | Publie le succès ou l'échec d'un paiement.                                                                             |

### Types (énumérations)

| Type              | Valeurs                                                            | Description                                                                          |
| ----------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `payment_method`  | `cash`, `bank_transfer`, `mobile_money`, `other`                   | Énumération payment method : cash, bank_transfer, mobile_money, other.               |
| `payment_purpose` | `tax_obligation`, `invoice_collection`                             | Énumération payment purpose : tax_obligation, invoice_collection.                    |
| `payment_status`  | `created`, `pending`, `succeeded`, `failed`, `expired`, `refunded` | Énumération payment status : created, pending, succeeded, failed, expired, refunded. |
| `provider_kind`   | `mobile_money`, `bank`, `card`, `sandbox`                          | Énumération provider kind : mobile_money, bank, card, sandbox.                       |

## Plan comptable et partie double

### Tables

#### account_plans

Plans comptables (par exemple le référentiel OHADA). Un plan n'est utilisable qu'une fois validé par une seconde personne avec sa source. Aucun compte n'est chargé : contenu à confirmer avec un expert-comptable.

| Colonne            | Type        | Null | Défaut              | Clés                  | Sensibilité | Description                                                                                                      |
| ------------------ | ----------- | ---- | ------------------- | --------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------- |
| `id`               | uuid        | non  | `gen_random_uuid()` | PK                    | Technique   | Identifiant unique de la ligne.                                                                                  |
| `code`             | text        | non  |                     | UNIQUE(code, version) | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                                |
| `version`          | text        | non  |                     | UNIQUE(code, version) | Technique   | Numéro de version.                                                                                               |
| `name`             | text        | non  |                     |                       | Technique   | Nom ou libellé.                                                                                                  |
| `country_code`     | char(2)     | oui  |                     | FK → countries.code   | Technique   | Code pays ISO 3166-1 alpha-2.                                                                                    |
| `status`           | text        | non  | `'draft'::text`     |                       | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : draft, validated, retired. |
| `source_reference` | text        | oui  |                     |                       | Technique   | Référence du texte ou du document officiel.                                                                      |
| `validated_by`     | uuid        | oui  |                     | FK → users.id         | Technique   | Référence vers users(id).                                                                                        |
| `validated_at`     | timestamptz | oui  |                     |                       | Technique   | Date et heure : validated.                                                                                       |
| `created_by`       | uuid        | non  |                     | FK → users.id         | Technique   | Utilisateur qui a créé la ligne.                                                                                 |
| `created_at`       | timestamptz | non  | `now()`             |                       | Technique   | Date et heure de création.                                                                                       |

**Clés étrangères**

- `account_plans_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION
- `account_plans_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `account_plans_validated_by_fkey` : (validated_by) → users(id), suppression : NO ACTION

**Unicité composite**

- `account_plans_code_version_key` : (code, version)

**Contraintes de validité**

- `account_plans_code_check` : `CHECK ((code ~ '^[a-z0-9_]+$'::text))`
- `account_plans_status_check` : `CHECK ((status = ANY (ARRAY['draft'::text, 'validated'::text, 'retired'::text])))`
- `account_plans_two_person_validation` : `CHECK (((validated_by IS NULL) OR (validated_by <> created_by)))`
- `account_plans_validated_documented` : `CHECK (((status = 'draft'::text) OR ((source_reference IS NOT NULL) AND (char_length(btrim(source_reference)) > 0) AND (validated_by IS NOT NULL) AND (validated_at IS NOT NULL))))`
- `account_plans_version_check` : `CHECK (((char_length(version) >= 1) AND (char_length(version) <= 20)))`

**Triggers**

- `account_plans_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### ledger_accounts

Comptes d'un plan comptable ou comptes propres à une organisation. Le numéro commence par la classe du compte. Immuables une fois le plan validé.

| Colonne           | Type                | Null | Défaut              | Clés                                                              | Sensibilité | Description                                                                       |
| ----------------- | ------------------- | ---- | ------------------- | ----------------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------- |
| `id`              | uuid                | non  | `gen_random_uuid()` | PK                                                                | Technique   | Identifiant unique de la ligne.                                                   |
| `plan_id`         | uuid                | non  |                     | FK → account_plans.id<br>UNIQUE(plan_id, organization_id, number) | Technique   | Plan comptable.                                                                   |
| `organization_id` | uuid                | oui  |                     | FK → organizations.id<br>UNIQUE(plan_id, organization_id, number) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.    |
| `number`          | text                | non  |                     | UNIQUE(plan_id, organization_id, number)                          | Technique   | Numéro du compte, composé de chiffres.                                            |
| `label`           | text                | non  |                     |                                                                   | Technique   | Libellé affiché.                                                                  |
| `class`           | smallint            | non  |                     |                                                                   | Technique   | Classe du compte, premier chiffre du numéro.                                      |
| `kind`            | ledger_account_kind | non  |                     |                                                                   | Technique   | Catégorie de l'objet. Valeurs : asset, liability, equity, income, expense, other. |
| `parent_id`       | uuid                | oui  |                     | FK → ledger_accounts.id                                           | Technique   | Compte parent dans la hiérarchie du plan comptable.                               |
| `is_postable`     | boolean             | non  | `true`              |                                                                   | Technique   | Vrai si le compte accepte des écritures. Faux pour un compte de regroupement.     |
| `is_active`       | boolean             | non  | `true`              |                                                                   | Technique   | Vrai si l'élément est utilisable.                                                 |

**Clés étrangères**

- `ledger_accounts_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `ledger_accounts_parent_id_fkey` : (parent_id) → ledger_accounts(id), suppression : NO ACTION
- `ledger_accounts_plan_id_fkey` : (plan_id) → account_plans(id), suppression : NO ACTION

**Unicité composite**

- `ledger_accounts_plan_id_organization_id_number_key` : (plan_id, organization_id, number)

**Contraintes de validité**

- `ledger_accounts_class_check` : `CHECK (((class >= 1) AND (class <= 9)))`
- `ledger_accounts_class_matches_number` : `CHECK (("left"(number, 1) = (class)::text))`
- `ledger_accounts_label_check` : `CHECK ((char_length(btrim(label)) > 0))`
- `ledger_accounts_number_check` : `CHECK ((number ~ '^[0-9]{1,10}$'::text))`

**Index**

- `ledger_accounts_parent_idx` : `CREATE INDEX ledger_accounts_parent_idx ON public.ledger_accounts USING btree (parent_id) WHERE (parent_id IS NOT NULL)`
- `ledger_accounts_plan_idx` : `CREATE INDEX ledger_accounts_plan_idx ON public.ledger_accounts USING btree (plan_id, number)`

**Triggers**

- `ledger_accounts_guard` : BEFORE INSERT OR DELETE OR UPDATE → `ledger_account_guard()` — Comptes d'un plan validé immuables ; parent dans le même plan.

#### accounting_category_accounts

Correspondance entre une catégorie de recette ou de dépense (système ou locale) et un compte du plan comptable d'une organisation, pour produire les écritures de journal.

| Colonne             | Type | Null | Défaut | Clés                                | Sensibilité | Description                                                       |
| ------------------- | ---- | ---- | ------ | ----------------------------------- | ----------- | ----------------------------------------------------------------- |
| `organization_id`   | uuid | non  |        | PK<br>FK → organizations.id         | Technique   | Organisation propriétaire de la correspondance.                   |
| `category_id`       | uuid | non  |        | PK<br>FK → accounting_categories.id | Technique   | Catégorie de recette ou de dépense rattachée au compte comptable. |
| `ledger_account_id` | uuid | non  |        | FK → ledger_accounts.id             | Technique   | Compte du plan comptable.                                         |

**Clés étrangères**

- `accounting_category_accounts_category_id_fkey` : (category_id) → accounting_categories(id), suppression : NO ACTION
- `accounting_category_accounts_ledger_account_id_fkey` : (ledger_account_id) → ledger_accounts(id), suppression : NO ACTION
- `accounting_category_accounts_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Index**

- `accounting_category_accounts_account_idx` : `CREATE INDEX accounting_category_accounts_account_idx ON public.accounting_category_accounts USING btree (ledger_account_id)`

**Triggers**

- `accounting_category_accounts_scope_guard` : BEFORE INSERT OR UPDATE OF category_id, organization_id → `accounting_category_account_scope_guard()` — Une catégorie locale doit appartenir à l'organisation; une catégorie système peut être configurée séparément pour chaque organisation.

#### journals

Journaux comptables d'une organisation (ventes, achats, banque, caisse, opérations diverses...).

| Colonne           | Type         | Null | Défaut              | Clés                                                                                  | Sensibilité | Description                                                                                            |
| ----------------- | ------------ | ---- | ------------------- | ------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------ |
| `id`              | uuid         | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                                                     | Technique   | Identifiant unique de la ligne.                                                                        |
| `organization_id` | uuid         | non  |                     | FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, code) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                         |
| `code`            | text         | non  |                     | UNIQUE(organization_id, code)                                                         | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                      |
| `label`           | text         | non  |                     |                                                                                       | Technique   | Libellé affiché.                                                                                       |
| `kind`            | journal_kind | non  |                     |                                                                                       | Technique   | Catégorie de l'objet. Valeurs : sales, purchases, bank, cash, mobile_money, general, opening, closing. |
| `is_active`       | boolean      | non  | `true`              |                                                                                       | Technique   | Vrai si l'élément est utilisable.                                                                      |

**Clés étrangères**

- `journals_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `journals_id_organization_id_key` : (id, organization_id)
- `journals_organization_id_code_key` : (organization_id, code)

**Contraintes de validité**

- `journals_code_check` : `CHECK ((code ~ '^[A-Z0-9_]{2,10}$'::text))`

#### journal_entries

Écritures de journal en partie double. Brouillon, puis comptabilisée, puis éventuellement extournée. Immuable après comptabilisation.

| Colonne             | Type                 | Null | Défaut                          | Clés                                                                                                                          | Sensibilité | Description                                                                                                    |
| ------------------- | -------------------- | ---- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------- |
| `id`                | uuid                 | non  | `gen_random_uuid()`             | PK<br>UNIQUE(id, organization_id)                                                                                             | Technique   | Identifiant unique de la ligne.                                                                                |
| `organization_id`   | uuid                 | non  |                                 | FK → journals.organization_id<br>FK → organizations.id<br>FK → journal_entries.organization_id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                 |
| `journal_id`        | uuid                 | non  |                                 | FK → journals.id                                                                                                              | Technique   | Journal de l'écriture.                                                                                         |
| `entry_date`        | date                 | non  |                                 |                                                                                                                               | Technique   | Date de l'opération.                                                                                           |
| `reference`         | text                 | oui  |                                 |                                                                                                                               | Technique   | Référence lisible unique dans son contexte.                                                                    |
| `description`       | text                 | non  |                                 |                                                                                                                               | Technique   | Texte descriptif.                                                                                              |
| `status`            | journal_entry_status | non  | `'draft'::journal_entry_status` |                                                                                                                               | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : draft, posted, reversed. |
| `source_type`       | text                 | oui  |                                 |                                                                                                                               | Technique   | Type de la ressource source. Valeurs : accounting_entry, invoice, invoice_payment, payroll_run, manual.        |
| `source_id`         | uuid                 | oui  |                                 |                                                                                                                               | Technique   | Identifiant de la ressource source.                                                                            |
| `currency`          | char(3)              | non  |                                 | FK → currencies.code                                                                                                          | Technique   | Devise du montant (code ISO 4217).                                                                             |
| `created_by`        | uuid                 | non  |                                 | FK → users.id                                                                                                                 | Technique   | Utilisateur qui a créé la ligne.                                                                               |
| `created_at`        | timestamptz          | non  | `now()`                         |                                                                                                                               | Technique   | Date et heure de création.                                                                                     |
| `posted_at`         | timestamptz          | oui  |                                 |                                                                                                                               | Technique   | Date de comptabilisation.                                                                                      |
| `posted_by`         | uuid                 | oui  |                                 | FK → users.id                                                                                                                 | Technique   | Utilisateur qui a comptabilisé.                                                                                |
| `reversed_at`       | timestamptz          | oui  |                                 |                                                                                                                               | Technique   | Date de l'extourne.                                                                                            |
| `reversal_entry_id` | uuid                 | oui  |                                 | FK → journal_entries.id                                                                                                       | Technique   | Écriture d'extourne qui annule celle-ci.                                                                       |

**Clés étrangères**

- `journal_entries_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `journal_entries_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `journal_entries_journal_id_organization_id_fkey` : (journal_id, organization_id) → journals(id, organization_id), suppression : NO ACTION
- `journal_entries_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `journal_entries_posted_by_fkey` : (posted_by) → users(id), suppression : NO ACTION
- `journal_entries_reversal_entry_id_organization_id_fkey` : (reversal_entry_id, organization_id) → journal_entries(id, organization_id), suppression : NO ACTION

**Unicité composite**

- `journal_entries_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `journal_entries_description_check` : `CHECK (((char_length(btrim(description)) >= 1) AND (char_length(btrim(description)) <= 500)))`
- `journal_entries_post_trace` : `CHECK (((status = 'draft'::journal_entry_status) = ((posted_at IS NULL) AND (posted_by IS NULL))))`
- `journal_entries_reversal_trace` : `CHECK (((status = 'reversed'::journal_entry_status) = ((reversal_entry_id IS NOT NULL) AND (reversed_at IS NOT NULL))))`
- `journal_entries_source_pair` : `CHECK (((source_type IS NULL) = (source_id IS NULL)))`
- `journal_entries_source_type_check` : `CHECK ((source_type = ANY (ARRAY['accounting_entry'::text, 'invoice'::text, 'invoice_payment'::text, 'payroll_run'::text, 'manual'::text])))`

**Index**

- `journal_entries_org_date_idx` : `CREATE INDEX journal_entries_org_date_idx ON public.journal_entries USING btree (organization_id, entry_date DESC)`
- `journal_entries_reference_key` : `CREATE UNIQUE INDEX journal_entries_reference_key ON public.journal_entries USING btree (organization_id, journal_id, reference) WHERE (reference IS NOT NULL)`
- `journal_entries_source_key` : `CREATE UNIQUE INDEX journal_entries_source_key ON public.journal_entries USING btree (organization_id, source_type, source_id) WHERE ((source_type IS NOT NULL) AND (source_type <> 'manual'::text) AND (status <> 'reversed'::journal_entry_status))`

**Triggers**

- `journal_entries_guard` : BEFORE INSERT OR DELETE OR UPDATE → `journal_entry_guard()` — Comptabilisation : équilibre, comptes autorisés, période et exercice ouverts. Extourne cohérente. Immuabilité.
- `journal_entries_publish_event` : AFTER UPDATE OF status → `publish_journal_event()` — Publie la comptabilisation d'une écriture de journal.
- `journal_entries_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### journal_lines

Lignes débit ou crédit d'une écriture de journal, avec devise d'origine facultative. La comptabilisation exige l'équilibre.

| Colonne             | Type           | Null | Défaut              | Clés                                                                          | Sensibilité | Description                                                                              |
| ------------------- | -------------- | ---- | ------------------- | ----------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------- |
| `id`                | uuid           | non  | `gen_random_uuid()` | PK                                                                            | Technique   | Identifiant unique de la ligne.                                                          |
| `organization_id`   | uuid           | non  |                     | FK → journal_entries.organization_id<br>FK → business_parties.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.           |
| `journal_entry_id`  | uuid           | non  |                     | FK → journal_entries.id<br>UNIQUE(journal_entry_id, line_no)                  | Technique   | Écriture de journal.                                                                     |
| `line_no`           | integer        | non  |                     | UNIQUE(journal_entry_id, line_no)                                             | Technique   | Numéro de ligne dans l'écriture.                                                         |
| `ledger_account_id` | uuid           | non  |                     | FK → ledger_accounts.id                                                       | Technique   | Compte du plan comptable.                                                                |
| `debit`             | numeric(18,2)  | non  | `0`                 |                                                                               | Technique   | Montant au débit, nul si la ligne est au crédit.                                         |
| `credit`            | numeric(18,2)  | non  | `0`                 |                                                                               | Technique   | Montant au crédit, nul si la ligne est au débit.                                         |
| `description`       | text           | oui  |                     |                                                                               | Technique   | Texte descriptif.                                                                        |
| `party_id`          | uuid           | oui  |                     | FK → business_parties.id                                                      | Technique   | Client ou fournisseur concerné.                                                          |
| `original_currency` | char(3)        | oui  |                     | FK → currencies.code                                                          | Technique   | Devise d'origine de la ligne, si elle diffère de celle du journal.                       |
| `original_amount`   | numeric(18,2)  | oui  |                     |                                                                               | Financière  | Montant dans la devise d'origine.                                                        |
| `exchange_rate`     | numeric(20,10) | oui  |                     |                                                                               | Technique   | Taux de conversion appliqué vers la devise de comparaison. 1 si la devise est identique. |

**Clés étrangères**

- `journal_lines_journal_entry_id_organization_id_fkey` : (journal_entry_id, organization_id) → journal_entries(id, organization_id), suppression : CASCADE
- `journal_lines_ledger_account_id_fkey` : (ledger_account_id) → ledger_accounts(id), suppression : NO ACTION
- `journal_lines_original_currency_fkey` : (original_currency) → currencies(code), suppression : NO ACTION
- `journal_lines_party_id_organization_id_fkey` : (party_id, organization_id) → business_parties(id, organization_id), suppression : NO ACTION

**Unicité composite**

- `journal_lines_journal_entry_id_line_no_key` : (journal_entry_id, line_no)

**Contraintes de validité**

- `journal_lines_credit_check` : `CHECK ((credit >= (0)::numeric))`
- `journal_lines_debit_check` : `CHECK ((debit >= (0)::numeric))`
- `journal_lines_exchange_rate_check` : `CHECK (((exchange_rate IS NULL) OR (exchange_rate > (0)::numeric)))`
- `journal_lines_line_no_check` : `CHECK ((line_no > 0))`
- `journal_lines_one_side` : `CHECK (((debit = (0)::numeric) <> (credit = (0)::numeric)))`
- `journal_lines_original_amount` : `CHECK ((((original_currency IS NULL) = (original_amount IS NULL)) AND ((original_currency IS NULL) = (exchange_rate IS NULL))))`

**Index**

- `journal_lines_account_idx` : `CREATE INDEX journal_lines_account_idx ON public.journal_lines USING btree (ledger_account_id)`
- `journal_lines_org_idx` : `CREATE INDEX journal_lines_org_idx ON public.journal_lines USING btree (organization_id)`
- `journal_lines_party_idx` : `CREATE INDEX journal_lines_party_idx ON public.journal_lines USING btree (party_id) WHERE (party_id IS NOT NULL)`

**Triggers**

- `journal_lines_guard` : BEFORE INSERT OR DELETE OR UPDATE → `journal_line_guard()` — Interdit de modifier les lignes d'une écriture comptabilisée.

### Fonctions

| Nom                     | Arguments | Retour    | Appelable (backend) | Utilisée par (triggers)         | Description                                                                                                    |
| ----------------------- | --------- | --------- | ------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `journal_entry_guard`   | `—`       | `trigger` | Non (trigger)       | `journal_entries_guard`         | Comptabilisation : équilibre, comptes autorisés, période et exercice ouverts. Extourne cohérente. Immuabilité. |
| `journal_line_guard`    | `—`       | `trigger` | Non (trigger)       | `journal_lines_guard`           | Interdit de modifier les lignes d'une écriture comptabilisée.                                                  |
| `ledger_account_guard`  | `—`       | `trigger` | Non (trigger)       | `ledger_accounts_guard`         | Comptes d'un plan validé immuables ; parent dans le même plan.                                                 |
| `publish_journal_event` | `—`       | `trigger` | Non (trigger)       | `journal_entries_publish_event` | Publie la comptabilisation d'une écriture de journal.                                                          |

### Types (énumérations)

| Type                   | Valeurs                                                                               | Description                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `journal_entry_status` | `draft`, `posted`, `reversed`                                                         | Énumération journal entry status : draft, posted, reversed.                                       |
| `journal_kind`         | `sales`, `purchases`, `bank`, `cash`, `mobile_money`, `general`, `opening`, `closing` | Énumération journal kind : sales, purchases, bank, cash, mobile_money, general, opening, closing. |
| `ledger_account_kind`  | `asset`, `liability`, `equity`, `income`, `expense`, `other`                          | Énumération ledger account kind : asset, liability, equity, income, expense, other.               |

## Trésorerie et imports

### Tables

#### financial_accounts

Comptes de trésorerie d'une organisation : caisse, banque, compte de monnaie mobile. Seuls les derniers chiffres de la référence sont conservés.

| Colonne             | Type                   | Null | Défaut              | Clés                                                                                  | Sensibilité | Description                                                                    |
| ------------------- | ---------------------- | ---- | ------------------- | ------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `id`                | uuid                   | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                                                     | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id`   | uuid                   | non  |                     | FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, name) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `kind`              | financial_account_kind | non  |                     |                                                                                       | Technique   | Catégorie de l'objet. Valeurs : cash, bank, mobile_money, other.               |
| `name`              | text                   | non  |                     | UNIQUE(organization_id, name)                                                         | Technique   | Nom ou libellé.                                                                |
| `currency`          | char(3)                | non  |                     | FK → currencies.code                                                                  | Technique   | Devise du montant (code ISO 4217).                                             |
| `provider_label`    | text                   | oui  |                     |                                                                                       | Technique   | Nom de la banque ou de l'opérateur.                                            |
| `masked_reference`  | text                   | oui  |                     |                                                                                       | Technique   | Derniers chiffres de la référence du compte. Jamais le numéro complet.         |
| `opening_balance`   | numeric(18,2)          | non  | `0`                 |                                                                                       | Technique   | Solde à l'ouverture du compte.                                                 |
| `opening_date`      | date                   | non  | `CURRENT_DATE`      |                                                                                       | Technique   | Date d'ouverture du compte.                                                    |
| `ledger_account_id` | uuid                   | oui  |                     | FK → ledger_accounts.id                                                               | Technique   | Compte du plan comptable.                                                      |
| `created_at`        | timestamptz            | non  | `now()`             |                                                                                       | Technique   | Date et heure de création.                                                     |
| `closed_at`         | timestamptz            | oui  |                     |                                                                                       | Technique   | Date de fermeture.                                                             |

**Clés étrangères**

- `financial_accounts_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `financial_accounts_ledger_account_id_fkey` : (ledger_account_id) → ledger_accounts(id), suppression : NO ACTION
- `financial_accounts_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `financial_accounts_id_organization_id_key` : (id, organization_id)
- `financial_accounts_organization_id_name_key` : (organization_id, name)

**Contraintes de validité**

- `financial_accounts_masked_reference_check` : `CHECK (((masked_reference IS NULL) OR (char_length(masked_reference) <= 12)))`
- `financial_accounts_name_check` : `CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 120)))`

#### account_transactions

Mouvements d'un compte de trésorerie (saisis, importés ou reçus d'une API), rapprochables d'une écriture comptable validée.

| Colonne                | Type                     | Null | Défaut                                  | Clés                                                                                                                                                                              | Sensibilité | Description                                                                                                  |
| ---------------------- | ------------------------ | ---- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------ |
| `id`                   | uuid                     | non  | `gen_random_uuid()`                     | PK<br>UNIQUE(id, organization_id)                                                                                                                                                 | Technique   | Identifiant unique de la ligne.                                                                              |
| `organization_id`      | uuid                     | non  |                                         | FK → accounting_entries.organization_id<br>FK → financial_accounts.organization_id<br>FK → import_batches.organization_id<br>FK → organizations.id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                               |
| `financial_account_id` | uuid                     | non  |                                         | FK → financial_accounts.id                                                                                                                                                        | Technique   | Compte de trésorerie concerné.                                                                               |
| `occurred_on`          | date                     | non  |                                         |                                                                                                                                                                                   | Technique   | Date de valeur du mouvement.                                                                                 |
| `amount`               | numeric(18,2)            | non  |                                         |                                                                                                                                                                                   | Financière  | Montant en devise de la ligne, NUMERIC(18,2).                                                                |
| `currency`             | char(3)                  | non  |                                         | FK → currencies.code                                                                                                                                                              | Technique   | Devise du montant (code ISO 4217).                                                                           |
| `description`          | text                     | non  |                                         |                                                                                                                                                                                   | Technique   | Texte descriptif.                                                                                            |
| `external_id`          | text                     | oui  |                                         |                                                                                                                                                                                   | Technique   | Identifiant du mouvement dans la source (banque, opérateur). Sert à éviter les doublons.                     |
| `source`               | transaction_source       | non  |                                         |                                                                                                                                                                                   | Technique   | Origine de la donnée. Valeurs : manual, import, api, provider.                                               |
| `match_status`         | transaction_match_status | non  | `'unmatched'::transaction_match_status` |                                                                                                                                                                                   | Technique   | Rapprochement : non rapproché, rapproché avec une écriture ou ignoré. Valeurs : unmatched, matched, ignored. |
| `accounting_entry_id`  | uuid                     | oui  |                                         | FK → accounting_entries.id                                                                                                                                                        | Technique   | Écriture comptable liée.                                                                                     |
| `import_batch_id`      | uuid                     | oui  |                                         | FK → import_batches.id                                                                                                                                                            | Technique   | Lot d'import d'origine.                                                                                      |
| `created_at`           | timestamptz              | non  | `now()`                                 |                                                                                                                                                                                   | Technique   | Date et heure de création.                                                                                   |

**Clés étrangères**

- `account_transactions_accounting_entry_id_organization_id_fkey` : (accounting_entry_id, organization_id) → accounting_entries(id, organization_id), suppression : NO ACTION
- `account_transactions_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `account_transactions_financial_account_id_organization_id_fkey` : (financial_account_id, organization_id) → financial_accounts(id, organization_id), suppression : NO ACTION
- `account_transactions_import_batch_id_organization_id_fkey` : (import_batch_id, organization_id) → import_batches(id, organization_id), suppression : NO ACTION
- `account_transactions_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `account_transactions_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `account_transactions_amount_check` : `CHECK ((amount <> (0)::numeric))`
- `account_transactions_description_check` : `CHECK (((char_length(btrim(description)) >= 1) AND (char_length(btrim(description)) <= 500)))`
- `account_transactions_match_link` : `CHECK (((match_status = 'matched'::transaction_match_status) = (accounting_entry_id IS NOT NULL)))`

**Index**

- `account_transactions_account_date_idx` : `CREATE INDEX account_transactions_account_date_idx ON public.account_transactions USING btree (financial_account_id, occurred_on DESC)`
- `account_transactions_entry_key` : `CREATE UNIQUE INDEX account_transactions_entry_key ON public.account_transactions USING btree (accounting_entry_id) WHERE (accounting_entry_id IS NOT NULL)`
- `account_transactions_external_key` : `CREATE UNIQUE INDEX account_transactions_external_key ON public.account_transactions USING btree (financial_account_id, external_id) WHERE (external_id IS NOT NULL)`
- `account_transactions_unmatched_idx` : `CREATE INDEX account_transactions_unmatched_idx ON public.account_transactions USING btree (organization_id, occurred_on) WHERE (match_status = 'unmatched'::transaction_match_status)`

**Triggers**

- `account_transactions_guard` : BEFORE INSERT OR UPDATE OF financial_account_id, occurred_on, amount, currency, accounting_entry_id → `account_transaction_guard()` — Un mouvement respecte la devise et la date d'ouverture du compte, et reflète l'écriture rapprochée.

#### import_batches

Lots d'import (relevé, écritures, tiers, factures) avec compteurs d'acceptation, de rejet et de doublons.

| Colonne                | Type          | Null | Défaut                      | Clés                                                                                                                              | Sensibilité | Description                                                                                                                            |
| ---------------------- | ------------- | ---- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                   | uuid          | non  | `gen_random_uuid()`         | PK<br>UNIQUE(id, organization_id)                                                                                                 | Technique   | Identifiant unique de la ligne.                                                                                                        |
| `organization_id`      | uuid          | non  |                             | FK → financial_accounts.organization_id<br>FK → organizations.id<br>FK → documents.organization_id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                         |
| `kind`                 | import_kind   | non  |                             |                                                                                                                                   | Technique   | Catégorie de l'objet. Valeurs : bank_statement, accounting_entries, parties, invoices.                                                 |
| `source_document_id`   | uuid          | oui  |                             | FK → documents.id                                                                                                                 | Technique   | Document importé à l'origine du lot.                                                                                                   |
| `financial_account_id` | uuid          | oui  |                             | FK → financial_accounts.id                                                                                                        | Technique   | Compte de trésorerie concerné.                                                                                                         |
| `status`               | import_status | non  | `'uploaded'::import_status` |                                                                                                                                   | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : uploaded, validated, applied, failed, cancelled. |
| `total_rows`           | integer       | non  | `0`                         |                                                                                                                                   | Financière  | Nombre de lignes du fichier.                                                                                                           |
| `accepted_rows`        | integer       | non  | `0`                         |                                                                                                                                   | Technique   | Lignes acceptées.                                                                                                                      |
| `rejected_rows`        | integer       | non  | `0`                         |                                                                                                                                   | Technique   | Lignes rejetées.                                                                                                                       |
| `duplicate_rows`       | integer       | non  | `0`                         |                                                                                                                                   | Technique   | Lignes écartées comme doublons.                                                                                                        |
| `error_summary`        | text          | oui  |                             |                                                                                                                                   | Technique   | Synthèse des erreurs du lot.                                                                                                           |
| `created_by`           | uuid          | non  |                             | FK → users.id                                                                                                                     | Technique   | Utilisateur qui a créé la ligne.                                                                                                       |
| `created_at`           | timestamptz   | non  | `now()`                     |                                                                                                                                   | Technique   | Date et heure de création.                                                                                                             |
| `applied_at`           | timestamptz   | oui  |                             |                                                                                                                                   | Technique   | Date d'application.                                                                                                                    |
| `applied_by`           | uuid          | oui  |                             | FK → users.id                                                                                                                     | Technique   | Utilisateur qui a appliqué.                                                                                                            |

**Clés étrangères**

- `import_batches_applied_by_fkey` : (applied_by) → users(id), suppression : NO ACTION
- `import_batches_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `import_batches_financial_account_id_organization_id_fkey` : (financial_account_id, organization_id) → financial_accounts(id, organization_id), suppression : NO ACTION
- `import_batches_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `import_batches_source_document_id_organization_id_fkey` : (source_document_id, organization_id) → documents(id, organization_id), suppression : NO ACTION

**Unicité composite**

- `import_batches_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `import_batches_accepted_rows_check` : `CHECK ((accepted_rows >= 0))`
- `import_batches_applied_trace` : `CHECK (((status = 'applied'::import_status) = ((applied_at IS NOT NULL) AND (applied_by IS NOT NULL))))`
- `import_batches_counts` : `CHECK ((((accepted_rows + rejected_rows) + duplicate_rows) <= total_rows))`
- `import_batches_duplicate_rows_check` : `CHECK ((duplicate_rows >= 0))`
- `import_batches_rejected_rows_check` : `CHECK ((rejected_rows >= 0))`
- `import_batches_statement_account` : `CHECK (((kind <> 'bank_statement'::import_kind) OR (financial_account_id IS NOT NULL)))`
- `import_batches_total_rows_check` : `CHECK ((total_rows >= 0))`

**Index**

- `import_batches_org_idx` : `CREATE INDEX import_batches_org_idx ON public.import_batches USING btree (organization_id, created_at DESC)`

**Triggers**

- `import_batches_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### import_rows

Lignes d'un lot d'import avec leur statut, l'empreinte de dédoublonnage, l'erreur éventuelle et l'objet créé.

| Colonne           | Type              | Null | Défaut | Clés                                                   | Sensibilité | Description                                                                                                          |
| ----------------- | ----------------- | ---- | ------ | ------------------------------------------------------ | ----------- | -------------------------------------------------------------------------------------------------------------------- |
| `id`              | bigint            | non  |        | PK                                                     | Technique   | Identifiant unique de la ligne.                                                                                      |
| `batch_id`        | uuid              | non  |        | FK → import_batches.id<br>UNIQUE(batch_id, row_number) | Technique   | Lot d'import.                                                                                                        |
| `organization_id` | uuid              | non  |        | FK → import_batches.organization_id                    | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                       |
| `row_number`      | integer           | non  |        | UNIQUE(batch_id, row_number)                           | Technique   | Numéro de ligne dans le fichier source.                                                                              |
| `status`          | import_row_status | non  |        |                                                        | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : accepted, rejected, duplicate. |
| `fingerprint`     | text              | oui  |        |                                                        | Technique   | Empreinte de la ligne source pour détecter les doublons.                                                             |
| `raw`             | jsonb             | non  |        |                                                        | Technique   | Contenu brut de la ligne source, de taille bornée.                                                                   |
| `error_code`      | text              | oui  |        |                                                        | Technique   | Code d'erreur de rejet ou d'échange.                                                                                 |
| `error_detail`    | text              | oui  |        |                                                        | Technique   | Détail de l'erreur, sans donnée sensible.                                                                            |
| `target_type`     | text              | oui  |        |                                                        | Technique   | Type de l'objet créé ou visé.                                                                                        |
| `target_id`       | uuid              | oui  |        |                                                        | Technique   | Identifiant de l'objet créé ou visé.                                                                                 |

**Clés étrangères**

- `import_rows_batch_id_organization_id_fkey` : (batch_id, organization_id) → import_batches(id, organization_id), suppression : CASCADE

**Unicité composite**

- `import_rows_batch_id_row_number_key` : (batch_id, row_number)

**Contraintes de validité**

- `import_rows_raw_check` : `CHECK (((jsonb_typeof(raw) = 'object'::text) AND (pg_column_size(raw) <= 16384)))`
- `import_rows_rejected_has_error` : `CHECK (((status <> 'rejected'::import_row_status) OR (error_code IS NOT NULL)))`
- `import_rows_row_number_check` : `CHECK ((row_number >= 1))`
- `import_rows_target_pair` : `CHECK (((target_type IS NULL) = (target_id IS NULL)))`

**Index**

- `import_rows_fingerprint_idx` : `CREATE INDEX import_rows_fingerprint_idx ON public.import_rows USING btree (organization_id, fingerprint) WHERE (fingerprint IS NOT NULL)`
- `import_rows_status_idx` : `CREATE INDEX import_rows_status_idx ON public.import_rows USING btree (batch_id, status)`

### Fonctions

| Nom                         | Arguments | Retour    | Appelable (backend) | Utilisée par (triggers)      | Description                                                                                         |
| --------------------------- | --------- | --------- | ------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------- |
| `account_transaction_guard` | `—`       | `trigger` | Non (trigger)       | `account_transactions_guard` | Un mouvement respecte la devise et la date d'ouverture du compte, et reflète l'écriture rapprochée. |

### Types (énumérations)

| Type                       | Valeurs                                                       | Description                                                                      |
| -------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `financial_account_kind`   | `cash`, `bank`, `mobile_money`, `other`                       | Énumération financial account kind : cash, bank, mobile_money, other.            |
| `import_kind`              | `bank_statement`, `accounting_entries`, `parties`, `invoices` | Énumération import kind : bank_statement, accounting_entries, parties, invoices. |
| `import_row_status`        | `accepted`, `rejected`, `duplicate`                           | Énumération import row status : accepted, rejected, duplicate.                   |
| `import_status`            | `uploaded`, `validated`, `applied`, `failed`, `cancelled`     | Énumération import status : uploaded, validated, applied, failed, cancelled.     |
| `transaction_match_status` | `unmatched`, `matched`, `ignored`                             | Énumération transaction match status : unmatched, matched, ignored.              |
| `transaction_source`       | `manual`, `import`, `api`, `provider`                         | Énumération transaction source : manual, import, api, provider.                  |

## Personnel et paie

### Tables

#### employees

Registre du personnel d'une organisation. Données personnelles.

| Colonne           | Type        | Null | Défaut              | Clés                                                                                             | Sensibilité | Description                                                                    |
| ----------------- | ----------- | ---- | ------------------- | ------------------------------------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------------------ |
| `id`              | uuid        | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                                                                | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id` | uuid        | non  |                     | FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, employee_number) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `employee_number` | text        | non  |                     | UNIQUE(organization_id, employee_number)                                                         | Technique   | Matricule, unique par organisation.                                            |
| `full_name`       | text        | non  |                     |                                                                                                  | Personnelle | Nom complet. Donnée personnelle.                                               |
| `position_title`  | text        | oui  |                     |                                                                                                  | Technique   | Intitulé du poste.                                                             |
| `hire_date`       | date        | non  |                     |                                                                                                  | Technique   | Date d'embauche.                                                               |
| `end_date`        | date        | oui  |                     |                                                                                                  | Technique   | Date de fin de contrat.                                                        |
| `created_at`      | timestamptz | non  | `now()`             |                                                                                                  | Technique   | Date et heure de création.                                                     |

**Clés étrangères**

- `employees_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `employees_id_organization_id_key` : (id, organization_id)
- `employees_organization_id_employee_number_key` : (organization_id, employee_number)

**Contraintes de validité**

- `employees_dates` : `CHECK (((end_date IS NULL) OR (end_date >= hire_date)))`
- `employees_employee_number_check` : `CHECK ((employee_number ~ '^[A-Za-z0-9._-]{1,30}$'::text))`
- `employees_full_name_check` : `CHECK (((char_length(btrim(full_name)) >= 2) AND (char_length(btrim(full_name)) <= 200)))`

#### payroll_runs

Paies d'une période. Le total et le nombre de salariés doivent correspondre aux lignes pour finaliser. Immuable une fois finalisée.

| Colonne            | Type               | Null | Défaut                        | Clés                                                 | Sensibilité | Description                                                                                                        |
| ------------------ | ------------------ | ---- | ----------------------------- | ---------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------ |
| `id`               | uuid               | non  | `gen_random_uuid()`           | PK<br>UNIQUE(id, organization_id)                    | Technique   | Identifiant unique de la ligne.                                                                                    |
| `organization_id`  | uuid               | non  |                               | FK → organizations.id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                     |
| `period_start`     | date               | non  |                               |                                                      | Technique   | Début de la période.                                                                                               |
| `period_end`       | date               | non  |                               |                                                      | Technique   | Fin de la période.                                                                                                 |
| `status`           | payroll_run_status | non  | `'draft'::payroll_run_status` |                                                      | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : draft, finalized, cancelled. |
| `currency`         | char(3)            | non  |                               | FK → currencies.code                                 | Technique   | Devise du montant (code ISO 4217).                                                                                 |
| `employee_count`   | integer            | non  | `0`                           |                                                      | Technique   | Nombre de salariés de la paie.                                                                                     |
| `gross_total`      | numeric(18,2)      | non  | `0`                           |                                                      | Financière  | Total brut de la paie.                                                                                             |
| `deductions_total` | numeric(18,2)      | non  | `0`                           |                                                      | Financière  | Total des retenues.                                                                                                |
| `created_by`       | uuid               | non  |                               | FK → users.id                                        | Technique   | Utilisateur qui a créé la ligne.                                                                                   |
| `created_at`       | timestamptz        | non  | `now()`                       |                                                      | Technique   | Date et heure de création.                                                                                         |
| `finalized_at`     | timestamptz        | oui  |                               |                                                      | Technique   | Date de finalisation.                                                                                              |
| `finalized_by`     | uuid               | oui  |                               | FK → users.id                                        | Technique   | Utilisateur qui a finalisé.                                                                                        |

**Clés étrangères**

- `payroll_runs_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `payroll_runs_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `payroll_runs_finalized_by_fkey` : (finalized_by) → users(id), suppression : NO ACTION
- `payroll_runs_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `payroll_runs_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `payroll_runs_deductions_total_check` : `CHECK ((deductions_total >= (0)::numeric))`
- `payroll_runs_employee_count_check` : `CHECK ((employee_count >= 0))`
- `payroll_runs_finalized_trace` : `CHECK (((status = 'draft'::payroll_run_status) OR (status = 'cancelled'::payroll_run_status) OR ((finalized_at IS NOT NULL) AND (finalized_by IS NOT NULL))))`
- `payroll_runs_gross_total_check` : `CHECK ((gross_total >= (0)::numeric))`
- `payroll_runs_period` : `CHECK ((period_end >= period_start))`

**Index**

- `payroll_runs_period_key` : `CREATE UNIQUE INDEX payroll_runs_period_key ON public.payroll_runs USING btree (organization_id, period_start, period_end) WHERE (status <> 'cancelled'::payroll_run_status)`

**Triggers**

- `payroll_runs_guard` : BEFORE INSERT OR DELETE OR UPDATE → `payroll_run_guard()` — Paie : naissance en brouillon, totaux cohérents pour finaliser, immuabilité.
- `payroll_runs_publish_event` : AFTER UPDATE OF status → `publish_payroll_event()` — Publie la finalisation d'une paie.
- `payroll_runs_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### payroll_lines

Ligne de paie d'un salarié : brut, retenues et net. Les montants sont calculés par le moteur de règles validées, la base ne fait que les garder cohérents.

| Colonne             | Type          | Null | Défaut              | Clés                                                                | Sensibilité | Description                                                                    |
| ------------------- | ------------- | ---- | ------------------- | ------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `id`                | uuid          | non  | `gen_random_uuid()` | PK                                                                  | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id`   | uuid          | non  |                     | FK → employees.organization_id<br>FK → payroll_runs.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `payroll_run_id`    | uuid          | non  |                     | FK → payroll_runs.id<br>UNIQUE(payroll_run_id, employee_id)         | Technique   | Paie concernée.                                                                |
| `employee_id`       | uuid          | non  |                     | FK → employees.id<br>UNIQUE(payroll_run_id, employee_id)            | Technique   | Salarié concerné.                                                              |
| `gross_amount`      | numeric(18,2) | non  |                     |                                                                     | Financière  | Salaire brut.                                                                  |
| `deductions_total`  | numeric(18,2) | non  |                     |                                                                     | Financière  | Total des retenues.                                                            |
| `net_amount`        | numeric(18,2) | non  |                     |                                                                     | Financière  | Salaire net, égal au brut moins les retenues.                                  |
| `deductions_detail` | jsonb         | non  | `'{}'::jsonb`       |                                                                     | Technique   | Détail des retenues par nature, calculé par le moteur de règles.               |

**Clés étrangères**

- `payroll_lines_employee_id_organization_id_fkey` : (employee_id, organization_id) → employees(id, organization_id), suppression : NO ACTION
- `payroll_lines_payroll_run_id_organization_id_fkey` : (payroll_run_id, organization_id) → payroll_runs(id, organization_id), suppression : CASCADE

**Unicité composite**

- `payroll_lines_payroll_run_id_employee_id_key` : (payroll_run_id, employee_id)

**Contraintes de validité**

- `payroll_lines_deductions_detail_check` : `CHECK (((jsonb_typeof(deductions_detail) = 'object'::text) AND (pg_column_size(deductions_detail) <= 8192)))`
- `payroll_lines_deductions_total_check` : `CHECK ((deductions_total >= (0)::numeric))`
- `payroll_lines_gross_amount_check` : `CHECK ((gross_amount >= (0)::numeric))`
- `payroll_lines_net_amount_check` : `CHECK ((net_amount >= (0)::numeric))`
- `payroll_lines_net_consistency` : `CHECK ((net_amount = (gross_amount - deductions_total)))`

**Index**

- `payroll_lines_employee_idx` : `CREATE INDEX payroll_lines_employee_idx ON public.payroll_lines USING btree (employee_id)`

**Triggers**

- `payroll_lines_guard` : BEFORE INSERT OR DELETE OR UPDATE → `payroll_line_guard()` — Une ligne de paie concerne un salarié présent sur la période et une paie en brouillon.

### Fonctions

| Nom                     | Arguments | Retour    | Appelable (backend) | Utilisée par (triggers)      | Description                                                                            |
| ----------------------- | --------- | --------- | ------------------- | ---------------------------- | -------------------------------------------------------------------------------------- |
| `payroll_line_guard`    | `—`       | `trigger` | Non (trigger)       | `payroll_lines_guard`        | Une ligne de paie concerne un salarié présent sur la période et une paie en brouillon. |
| `payroll_run_guard`     | `—`       | `trigger` | Non (trigger)       | `payroll_runs_guard`         | Paie : naissance en brouillon, totaux cohérents pour finaliser, immuabilité.           |
| `publish_payroll_event` | `—`       | `trigger` | Non (trigger)       | `payroll_runs_publish_event` | Publie la finalisation d'une paie.                                                     |

### Types (énumérations)

| Type                 | Valeurs                           | Description                                                   |
| -------------------- | --------------------------------- | ------------------------------------------------------------- |
| `payroll_run_status` | `draft`, `finalized`, `cancelled` | Énumération payroll run status : draft, finalized, cancelled. |

## Marketplace : catégories, produits, attributs et vitrine publique

### Tables

#### product_types

Référentiel global des types de produits (t-shirt, téléphone, légume...) avec indices d'attributs par défaut pour le frontend.

| Colonne      | Type               | Null | Défaut  | Clés | Sensibilité | Description                                                                                                                                                                                     |
| ------------ | ------------------ | ---- | ------- | ---- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code`       | text               | non  |         | PK   | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                                                                                                               |
| `label`      | text               | non  |         |      | Technique   | Libellé affiché.                                                                                                                                                                                |
| `scope`      | product_type_scope | non  |         |      | Technique   | Portée métier du type de produit (mode, électronique, alimentaire, cosmétique, service, digital, autre). Valeurs : fashion, footwear, electronics, food, home, beauty, service, digital, other. |
| `icon_name`  | text               | oui  |         |      | Technique   | Nom de l'icône (référence à une bibliothèque d'icônes côté frontend).                                                                                                                           |
| `is_active`  | boolean            | non  | `true`  |      | Technique   | Vrai si l'élément est utilisable.                                                                                                                                                               |
| `sort_order` | smallint           | non  | `0`     |      | Technique   | Ordre d'affichage au sein d'une liste (petites valeurs d'abord).                                                                                                                                |
| `created_at` | timestamptz        | non  | `now()` |      | Technique   | Date et heure de création.                                                                                                                                                                      |

**Contraintes de validité**

- `product_types_code_check` : `CHECK ((code ~ '^[a-z][a-z0-9_]{1,40}$'::text))`
- `product_types_icon_name_check` : `CHECK (((icon_name IS NULL) OR (char_length(icon_name) <= 60)))`
- `product_types_label_check` : `CHECK (((char_length(btrim(label)) >= 1) AND (char_length(btrim(label)) <= 60)))`

**Index**

- `product_types_scope_idx` : `CREATE INDEX product_types_scope_idx ON public.product_types USING btree (scope) WHERE is_active`

#### product_categories

Référentiel hiérarchique global, administré par la plateforme. Une organisation n'utilise que les catégories présentes dans `organization_product_categories`.

| Colonne       | Type        | Null | Défaut              | Clés                       | Sensibilité | Description                                                                      |
| ------------- | ----------- | ---- | ------------------- | -------------------------- | ----------- | -------------------------------------------------------------------------------- |
| `id`          | uuid        | non  | `gen_random_uuid()` | PK                         | Technique   | Identifiant stable de la catégorie globale.                                      |
| `parent_id`   | uuid        | oui  |                     | FK → product_categories.id | Technique   | Catégorie parente dans le référentiel global.                                    |
| `code`        | text        | non  |                     |                            | Technique   | Code stable; une organisation ne peut sélectionner deux catégories du même code. |
| `name`        | text        | non  |                     |                            | Technique   | Nom ou libellé.                                                                  |
| `description` | text        | oui  |                     |                            | Technique   | Texte descriptif.                                                                |
| `image_url`   | text        | oui  |                     |                            | Technique   | URL HTTPS de l'image de couverture de la catégorie.                              |
| `icon_name`   | text        | oui  |                     |                            | Technique   | Nom de l'icône (référence à une bibliothèque d'icônes côté frontend).            |
| `sort_order`  | smallint    | non  | `0`                 |                            | Technique   | Ordre d'affichage au sein d'une liste (petites valeurs d'abord).                 |
| `is_active`   | boolean     | non  | `true`              |                            | Technique   | Vrai si l'élément est sélectionnable et utilisable.                              |
| `created_at`  | timestamptz | non  | `now()`             |                            | Technique   | Date et heure de création.                                                       |
| `updated_at`  | timestamptz | non  | `now()`             |                            | Technique   | Date et heure de la dernière modification.                                       |

**Clés étrangères**

- `product_categories_parent_id_fkey` : (parent_id) → product_categories(id), suppression : NO ACTION

**Contraintes de validité**

- `product_categories_code_check` : `CHECK ((code ~ '^[a-z0-9_]{1,40}$'::text))`
- `product_categories_description_check` : `CHECK (((description IS NULL) OR (char_length(description) <= 2000)))`
- `product_categories_icon_name_check` : `CHECK (((icon_name IS NULL) OR (char_length(icon_name) <= 60)))`
- `product_categories_image_url_check` : `CHECK (((image_url IS NULL) OR (image_url ~ '^https://'::text)))`
- `product_categories_name_check` : `CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 100)))`
- `product_categories_no_self_parent` : `CHECK (((parent_id IS NULL) OR (parent_id <> id)))`

**Index**

- `product_categories_active_sort_idx` : `CREATE INDEX product_categories_active_sort_idx ON public.product_categories USING btree (sort_order, name, id) WHERE is_active`
- `product_categories_parent_idx` : `CREATE INDEX product_categories_parent_idx ON public.product_categories USING btree (parent_id) WHERE (parent_id IS NOT NULL)`

**Triggers**

- `product_categories_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.
- `product_categories_shared_identity_guard` : empêche de modifier le code; vérifie la sélection du nouveau parent par les organisations concernées.

#### organization_product_categories

Association entre une organisation et les catégories globales qu'elle autorise dans son catalogue. Les lignes historiques sont rétroactivement créées lors de la migration de portée.

| Colonne           | Type        | Null | Défaut  | Clés                              | Sensibilité | Description                                                     |
| ----------------- | ----------- | ---- | ------- | --------------------------------- | ----------- | --------------------------------------------------------------- |
| `organization_id` | uuid        | non  |         | PK<br>FK → organizations.id       | Technique   | Organisation qui a sélectionné la catégorie.                    |
| `category_id`     | uuid        | non  |         | PK<br>FK → product_categories.id  | Technique   | Catégorie globale sélectionnée.                                 |
| `selected_by`     | uuid        | oui  |         | FK → users.id, ON DELETE SET NULL | Technique   | Utilisateur ayant effectué la sélection, NULL pour le backfill. |
| `created_at`      | timestamptz | non  | `now()` |                                   | Technique   | Date de sélection ou de reprise des données historiques.        |

**Contraintes et index**

- `organization_product_categories_pkey` : clé primaire `(organization_id, category_id)`
- `organization_product_categories_category_idx` : index `(category_id, organization_id)`
- Le trigger `organization_product_categories_selection_guard` exige une catégorie active, le parent déjà sélectionné et un code unique dans la sélection de l'organisation.
- Le trigger `organization_product_categories_parent_selection_guard` empêche le retrait d'un parent tant que des enfants restent sélectionnés.

#### product_attribute_definitions

Définitions d'attributs par organisation (couleur, taille, matière, etc.) — chaque organisation peut définir ses propres axes d'attributs.

| Colonne           | Type                         | Null | Défaut              | Clés                                                                                  | Sensibilité | Description                                                                                                                                                          |
| ----------------- | ---------------------------- | ---- | ------------------- | ------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | uuid                         | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                                                     | Technique   | Identifiant unique de la ligne.                                                                                                                                      |
| `organization_id` | uuid                         | non  |                     | FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, code) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                                                       |
| `code`            | text                         | non  |                     | UNIQUE(organization_id, code)                                                         | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                                                                                    |
| `name`            | text                         | non  |                     |                                                                                       | Technique   | Nom ou libellé.                                                                                                                                                      |
| `value_type`      | product_attribute_value_type | non  |                     |                                                                                       | Technique   | Type de valeur : texte, nombre, couleur (hex #RRGGBB), sélection unique, sélection multiple ou booléen. Valeurs : text, number, color, select, multiselect, boolean. |
| `possible_values` | jsonb                        | oui  |                     |                                                                                       | Technique   | Valeurs possibles pour les types select et multiselect.                                                                                                              |
| `is_required`     | boolean                      | non  | `false`             |                                                                                       | Technique   | Indique si required.                                                                                                                                                 |
| `sort_order`      | smallint                     | non  | `0`                 |                                                                                       | Technique   | Ordre d'affichage au sein d'une liste (petites valeurs d'abord).                                                                                                     |
| `is_active`       | boolean                      | non  | `true`              |                                                                                       | Technique   | Vrai si l'élément est utilisable.                                                                                                                                    |
| `created_at`      | timestamptz                  | non  | `now()`             |                                                                                       | Technique   | Date et heure de création.                                                                                                                                           |
| `updated_at`      | timestamptz                  | non  | `now()`             |                                                                                       | Technique   | Date et heure de la dernière modification.                                                                                                                           |

**Clés étrangères**

- `product_attribute_definitions_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `product_attribute_definitions_id_organization_id_key` : (id, organization_id)
- `product_attribute_definitions_organization_id_code_key` : (organization_id, code)

**Contraintes de validité**

- `product_attribute_definitions_code_check` : `CHECK ((code ~ '^[a-z][a-z0-9_]{1,40}$'::text))`
- `product_attribute_definitions_name_check` : `CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 60)))`
- `product_attribute_definitions_possible_values_check` : `CHECK (((possible_values IS NULL) OR ((jsonb_typeof(possible_values) = 'array'::text) AND (jsonb_array_length(possible_values) > 0))))`
- `product_attribute_no_values_for_scalar` : `CHECK (((value_type = ANY (ARRAY['select'::product_attribute_value_type, 'multiselect'::product_attribute_value_type])) OR (possible_values IS NULL)))`
- `product_attribute_select_needs_values` : `CHECK (((value_type <> ALL (ARRAY['select'::product_attribute_value_type, 'multiselect'::product_attribute_value_type])) OR (possible_values IS NOT NULL)))`

**Index**

- `product_attribute_definitions_org_idx` : `CREATE INDEX product_attribute_definitions_org_idx ON public.product_attribute_definitions USING btree (organization_id) WHERE is_active`

**Triggers**

- `product_attribute_definitions_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.

#### catalog_items

Catalogue des produits et services d'une organisation, repris dans les lignes de facture.

| Colonne                    | Type              | Null | Défaut              | Clés                                                                         | Sensibilité | Description                                                                                                                                |
| -------------------------- | ----------------- | ---- | ------------------- | ---------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                       | uuid              | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                                            | Technique   | Identifiant unique de la ligne.                                                                                                            |
| `organization_id`          | uuid              | non  |                     | FK → organizations.id<br>UNIQUE(id, organization_id)                         | Technique   | Organisation propriétaire de l'article; la catégorie est validée via la sélection de cette organisation.                                   |
| `kind`                     | catalog_item_kind | non  |                     |                                                                              | Technique   | Catégorie de l'objet. Valeurs : product, service.                                                                                          |
| `sku`                      | text              | oui  |                     |                                                                              | Technique   | Référence de l'article, unique par organisation.                                                                                           |
| `sku_normalized`           | text              | oui  | `upper(btrim(sku))` |                                                                              | Technique   | SKU normalisé (majuscules, espaces retirés) — généré automatiquement pour l'unicité insensible à la casse.                                 |
| `name`                     | text              | non  |                     |                                                                              | Technique   | Nom ou libellé.                                                                                                                            |
| `slug`                     | text              | oui  |                     |                                                                              | Technique   | Identifiant URL-safe unique par organisation, pour la page marketplace de l'article.                                                       |
| `description`              | text              | oui  |                     |                                                                              | Technique   | Texte descriptif.                                                                                                                          |
| `unit`                     | text              | oui  |                     |                                                                              | Technique   | Unité de vente.                                                                                                                            |
| `unit_price`               | numeric(18,4)     | non  |                     |                                                                              | Financière  | Prix unitaire.                                                                                                                             |
| `currency`                 | char(3)           | non  |                     | FK → currencies.code                                                         | Technique   | Devise du montant (code ISO 4217).                                                                                                         |
| `image_url`                | text              | oui  |                     |                                                                              | Technique   | URL HTTPS de l'image du produit/service (fiche catalogue et marketplace).                                                                  |
| `default_tax_rate_percent` | numeric(7,4)      | oui  |                     |                                                                              | Financière  | Taux de taxe proposé par défaut, en pourcentage. Provient d'un référentiel validé ou d'une saisie explicite.                               |
| `category_id`              | uuid              | oui  |                     | FK composite → organization_product_categories(organization_id, category_id) | Technique   | Catégorie globale sélectionnée par l'organisation pour son catalogue.                                                                      |
| `product_type_code`        | text              | oui  |                     | FK → product_types.code                                                      | Technique   | Code du type de produit (référentiel global product_types). Oriente le frontend et l'assistant IA.                                         |
| `metadata`                 | jsonb             | non  | `'{}'::jsonb`       |                                                                              | Technique   | Métadonnées libres JSON de l'article (max 8 Ko), pour les attributs spécifiques à l'activité non couverts par les définitions structurées. |
| `tags`                     | text[]            | non  | `'{}'::text[]`      |                                                                              | Technique   | Étiquettes libres pour la recherche marketplace (index GIN).                                                                               |
| `is_featured`              | boolean           | non  | `false`             |                                                                              | Technique   | Vrai si l'article est mis en avant dans la marketplace de l'organisation.                                                                  |
| `view_count`               | integer           | non  | `0`                 |                                                                              | Technique   | Compteur de vues de la page marketplace de l'article (analytics).                                                                          |
| `stock_quantity`           | integer           | oui  |                     |                                                                              | Financière  | Quantité en stock (optionnel — NULL si le suivi de stock n'est pas activé pour cet article).                                               |
| `is_active`                | boolean           | non  | `true`              |                                                                              | Technique   | Vrai si l'élément est utilisable.                                                                                                          |
| `created_at`               | timestamptz       | non  | `now()`             |                                                                              | Technique   | Date et heure de création.                                                                                                                 |
| `updated_at`               | timestamptz       | non  | `now()`             |                                                                              | Technique   | Date et heure de la dernière modification.                                                                                                 |

**Clés étrangères**

- `catalog_items_category_fk` : (organization_id, category_id) → organization_product_categories(organization_id, category_id), suppression : NO ACTION
- `catalog_items_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION
- `catalog_items_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `catalog_items_product_type_code_fkey` : (product_type_code) → product_types(code), suppression : NO ACTION

**Unicité composite**

- `catalog_items_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `catalog_items_default_tax_rate_percent_check` : `CHECK (((default_tax_rate_percent IS NULL) OR ((default_tax_rate_percent >= (0)::numeric) AND (default_tax_rate_percent <= (100)::numeric))))`
- `catalog_items_image_url_check` : `CHECK (((image_url IS NULL) OR (image_url ~ '^https://'::text)))`
- `catalog_items_metadata_check` : `CHECK (((jsonb_typeof(metadata) = 'object'::text) AND (pg_column_size(metadata) <= 8192)))`
- `catalog_items_name_check` : `CHECK (((char_length(btrim(name)) >= 1) AND (char_length(btrim(name)) <= 200)))`
- `catalog_items_sku_check` : `CHECK (((sku IS NULL) OR (sku ~ '^[A-Za-z0-9._-]{1,40}$'::text)))`
- `catalog_items_slug_check` : `CHECK (((slug IS NULL) OR ((slug = lower(slug)) AND (slug ~ '^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$'::text))))`
- `catalog_items_stock_quantity_check` : `CHECK (((stock_quantity IS NULL) OR (stock_quantity >= 0)))`
- `catalog_items_unit_price_check` : `CHECK ((unit_price >= (0)::numeric))`
- `catalog_items_view_count_check` : `CHECK ((view_count >= 0))`

**Index**

- `catalog_items_category_idx` : `CREATE INDEX catalog_items_category_idx ON public.catalog_items USING btree (category_id) WHERE (category_id IS NOT NULL)`
- `catalog_items_featured_idx` : `CREATE INDEX catalog_items_featured_idx ON public.catalog_items USING btree (organization_id, is_featured DESC, created_at DESC) WHERE (is_active AND is_featured)`
- `catalog_items_name_trgm_idx` : `CREATE INDEX catalog_items_name_trgm_idx ON public.catalog_items USING gin (name extensions.gin_trgm_ops)`
- `catalog_items_org_slug_key` : `CREATE UNIQUE INDEX catalog_items_org_slug_key ON public.catalog_items USING btree (organization_id, slug) WHERE (slug IS NOT NULL)`
- `catalog_items_product_type_idx` : `CREATE INDEX catalog_items_product_type_idx ON public.catalog_items USING btree (product_type_code) WHERE (product_type_code IS NOT NULL)`
- `catalog_items_sku_normalized_key` : `CREATE UNIQUE INDEX catalog_items_sku_normalized_key ON public.catalog_items USING btree (organization_id, sku_normalized) WHERE (sku_normalized IS NOT NULL)`
- `catalog_items_tags_idx` : `CREATE INDEX catalog_items_tags_idx ON public.catalog_items USING gin (tags)`

**Triggers**

- `catalog_items_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.

#### catalog_item_images

Galerie multi-images par article — position d'affichage, texte alternatif, dimensions. Au plus une image primaire par article.

| Colonne           | Type        | Null | Défaut              | Clés                                                              | Sensibilité | Description                                                                    |
| ----------------- | ----------- | ---- | ------------------- | ----------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `id`              | uuid        | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                                 | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id` | uuid        | non  |                     | FK → catalog_items.organization_id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `catalog_item_id` | uuid        | non  |                     | FK → catalog_items.id<br>UNIQUE(catalog_item_id, position)        | Technique   | Article du catalogue repris dans la ligne.                                     |
| `url`             | text        | non  |                     |                                                                   | Technique   | URL HTTPS de la ressource (image, document, etc.).                             |
| `alt_text`        | text        | oui  |                     |                                                                   | Technique   | Texte alternatif de l'image (accessibilité, SEO).                              |
| `position`        | smallint    | non  |                     | UNIQUE(catalog_item_id, position)                                 | Technique   | Rang d'affichage dans le document.                                             |
| `is_primary`      | boolean     | non  | `false`             |                                                                   | Technique   | Vrai pour l'identifiant ou la connexion principale dans son contexte.          |
| `width`           | integer     | oui  |                     |                                                                   | Technique   | Largeur de l'image en pixels (optionnel).                                      |
| `height`          | integer     | oui  |                     |                                                                   | Technique   | Hauteur de l'image en pixels (optionnel).                                      |
| `created_at`      | timestamptz | non  | `now()`             |                                                                   | Technique   | Date et heure de création.                                                     |

**Clés étrangères**

- `catalog_item_images_catalog_item_id_organization_id_fkey` : (catalog_item_id, organization_id) → catalog_items(id, organization_id), suppression : CASCADE

**Unicité composite**

- `catalog_item_images_catalog_item_id_position_key` : (catalog_item_id, position)
- `catalog_item_images_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `catalog_item_images_alt_text_check` : `CHECK (((alt_text IS NULL) OR (char_length(alt_text) <= 200)))`
- `catalog_item_images_height_check` : `CHECK (((height IS NULL) OR (height > 0)))`
- `catalog_item_images_position_check` : `CHECK ((("position" >= 0) AND ("position" <= 20)))`
- `catalog_item_images_url_check` : `CHECK ((url ~ '^https://'::text))`
- `catalog_item_images_width_check` : `CHECK (((width IS NULL) OR (width > 0)))`

**Index**

- `catalog_item_images_item_idx` : `CREATE INDEX catalog_item_images_item_idx ON public.catalog_item_images USING btree (catalog_item_id, "position")`
- `catalog_item_images_primary_key` : `CREATE UNIQUE INDEX catalog_item_images_primary_key ON public.catalog_item_images USING btree (catalog_item_id) WHERE is_primary`

**Triggers**

- `catalog_item_images_sync` : AFTER INSERT OR DELETE OR UPDATE → `catalog_item_primary_image_sync()` — Synchronise catalog_items.image_url avec l'URL de l'image is_primary=true de la galerie (NULL si aucune primaire).

#### catalog_item_attribute_values

Valeurs d'attributs par article — la forme JSONB dépend du type défini dans product_attribute_definitions.

| Colonne                   | Type  | Null | Défaut | Clés                                                                                     | Sensibilité | Description                                                                                                                      |
| ------------------------- | ----- | ---- | ------ | ---------------------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `catalog_item_id`         | uuid  | non  |        | FK → catalog_items.id<br>PK                                                              | Technique   | Article du catalogue repris dans la ligne.                                                                                       |
| `attribute_definition_id` | uuid  | non  |        | FK → product_attribute_definitions.id<br>PK                                              | Technique   | Référence vers product_attribute_definitions(id).                                                                                |
| `organization_id`         | uuid  | non  |        | FK → product_attribute_definitions.organization_id<br>FK → catalog_items.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                   |
| `value`                   | jsonb | non  |        |                                                                                          | Technique   | Valeur de l'attribut — forme JSONB dépendant du type défini dans product_attribute_definitions (string, number, boolean, array). |

**Clés étrangères**

- `catalog_item_attribute_values_attribute_definition_id_orga_fkey` : (attribute_definition_id, organization_id) → product_attribute_definitions(id, organization_id), suppression : NO ACTION
- `catalog_item_attribute_values_catalog_item_id_organization_fkey` : (catalog_item_id, organization_id) → catalog_items(id, organization_id), suppression : CASCADE

**Contraintes de validité**

- `catalog_item_attribute_values_value_check` : `CHECK ((pg_column_size(value) <= 2048))`

**Index**

- `catalog_item_attribute_values_attr_idx` : `CREATE INDEX catalog_item_attribute_values_attr_idx ON public.catalog_item_attribute_values USING btree (attribute_definition_id)`

#### product_type_suggestions

Historique des suggestions de type de produit fournies par l'assistant IA — audit, feedback et base d'entraînement future.

| Colonne                | Type         | Null | Défaut              | Clés                    | Sensibilité | Description                                                                                                         |
| ---------------------- | ------------ | ---- | ------------------- | ----------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `id`                   | uuid         | non  | `gen_random_uuid()` | PK                      | Technique   | Identifiant unique de la ligne.                                                                                     |
| `organization_id`      | uuid         | non  |                     | FK → organizations.id   | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                      |
| `input_text`           | text         | non  |                     |                         | Technique   | Description saisie par l'utilisateur pour demander une suggestion IA.                                               |
| `input_images`         | text[]       | non  | `'{}'::text[]`      |                         | Technique   | URLs HTTPS des images fournies à l'IA pour aider à la classification.                                               |
| `suggested_type_code`  | text         | oui  |                     | FK → product_types.code | Technique   | Code du type de produit suggéré par l'IA.                                                                           |
| `suggested_attributes` | jsonb        | non  | `'{}'::jsonb`       |                         | Technique   | Attributs extraits ou suggérés par l'IA (couleur, taille, matière, etc.).                                           |
| `confidence`           | numeric(3,2) | oui  |                     |                         | Technique   | Score de confiance de l'IA (0 = incertain, 1 = certain).                                                            |
| `accepted`             | boolean      | oui  |                     |                         | Technique   | Vrai si l'utilisateur a accepté la suggestion, faux s'il l'a explicitement refusée, NULL si en attente de décision. |
| `accepted_at`          | timestamptz  | oui  |                     |                         | Technique   | Date d'acceptation ou de refus de la suggestion.                                                                    |
| `created_by`           | uuid         | non  |                     | FK → users.id           | Technique   | Utilisateur qui a créé la ligne.                                                                                    |
| `created_at`           | timestamptz  | non  | `now()`             |                         | Technique   | Date et heure de création.                                                                                          |

**Clés étrangères**

- `product_type_suggestions_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `product_type_suggestions_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `product_type_suggestions_suggested_type_code_fkey` : (suggested_type_code) → product_types(code), suppression : NO ACTION

**Contraintes de validité**

- `product_type_suggestions_accepted_trace` : `CHECK ((((accepted IS NULL) AND (accepted_at IS NULL)) OR ((accepted IS NOT NULL) AND (accepted_at IS NOT NULL))))`
- `product_type_suggestions_confidence_check` : `CHECK (((confidence IS NULL) OR ((confidence >= (0)::numeric) AND (confidence <= (1)::numeric))))`
- `product_type_suggestions_input_text_check` : `CHECK (((char_length(btrim(input_text)) >= 1) AND (char_length(btrim(input_text)) <= 500)))`
- `product_type_suggestions_suggested_attributes_check` : `CHECK (((jsonb_typeof(suggested_attributes) = 'object'::text) AND (pg_column_size(suggested_attributes) <= 4096)))`

**Index**

- `product_type_suggestions_org_idx` : `CREATE INDEX product_type_suggestions_org_idx ON public.product_type_suggestions USING btree (organization_id, created_at DESC)`

### Fonctions

| Nom                               | Arguments | Retour    | Appelable (backend) | Utilisée par (triggers)    | Description                                                                                                        |
| --------------------------------- | --------- | --------- | ------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `catalog_item_primary_image_sync` | `—`       | `trigger` | Non (trigger)       | `catalog_item_images_sync` | Synchronise catalog_items.image_url avec l'URL de l'image is_primary=true de la galerie (NULL si aucune primaire). |

### Types (énumérations)

| Type                           | Valeurs                                                                                       | Description                                                                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `catalog_item_kind`            | `product`, `service`                                                                          | Énumération catalog item kind : product, service.                                                             |
| `product_attribute_value_type` | `text`, `number`, `color`, `select`, `multiselect`, `boolean`                                 | Énumération product attribute value type : text, number, color, select, multiselect, boolean.                 |
| `product_type_scope`           | `fashion`, `footwear`, `electronics`, `food`, `home`, `beauty`, `service`, `digital`, `other` | Énumération product type scope : fashion, footwear, electronics, food, home, beauty, service, digital, other. |

## Intégrations : annuaire, capacités, routage, échanges, add-ons

### Tables

#### integration_providers

Annuaire des systèmes externes connus, avec le niveau de preuve de l'existence de leur API (documentée, sur demande, portail seul, inconnue) et les sources consultées.

| Colonne            | Type             | Null | Défaut                        | Clés   | Sensibilité | Description                                                                                                                                                                                                                                                            |
| ------------------ | ---------------- | ---- | ----------------------------- | ------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | uuid             | non  | `gen_random_uuid()`           | PK     | Technique   | Identifiant unique de la ligne.                                                                                                                                                                                                                                        |
| `code`             | text             | non  |                               | UNIQUE | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                                                                                                                                                                                      |
| `name`             | text             | non  |                               |        | Technique   | Nom ou libellé.                                                                                                                                                                                                                                                        |
| `kind`             | integration_kind | non  |                               |        | Technique   | Catégorie de l'objet. Valeurs : tax_administration, taxpayer_identity, payment, sms, email, push, accounting_import, ussd.                                                                                                                                             |
| `country_codes`    | char(2)[]        | non  | `'{}'::bpchar[]`              |        | Technique   | Pays où le service est disponible. Vide : tous les pays.                                                                                                                                                                                                               |
| `api_availability` | api_availability | non  | `'unknown'::api_availability` |        | Technique   | Niveau de preuve de l'existence d'une API : documentée, sur demande, annoncée par le fournisseur, signalée sans confirmation, portail seul ou inconnue. Valeurs : public_documented, access_on_request, vendor_advertised, reported_unconfirmed, portal_only, unknown. |
| `docs_url`         | text             | oui  |                               |        | Technique   | Adresse de la documentation technique.                                                                                                                                                                                                                                 |
| `portal_url`       | text             | oui  |                               |        | Technique   | Adresse du portail web.                                                                                                                                                                                                                                                |
| `evidence_note`    | text             | non  |                               |        | Technique   | Résumé de ce qui a été constaté et de ce qui reste à confirmer.                                                                                                                                                                                                        |
| `evidence_urls`    | text[]           | non  | `'{}'::text[]`                |        | Technique   | Adresses des sources consultées pour établir le niveau de disponibilité de l'API.                                                                                                                                                                                      |
| `verified_on`      | date             | non  |                               |        | Technique   | Date à laquelle les sources ont été consultées.                                                                                                                                                                                                                        |
| `created_at`       | timestamptz      | non  | `now()`                       |        | Technique   | Date et heure de création.                                                                                                                                                                                                                                             |
| `short_summary`    | text             | oui  |                               |        | Technique   | Accroche d'une ligne (max 140 caractères) pour la carte du catalogue.                                                                                                                                                                                                  |
| `description`      | text             | oui  |                               |        | Technique   | Description longue du provider (markdown), affichée dans la fiche produit.                                                                                                                                                                                             |
| `logo_url`         | text             | oui  |                               |        | Technique   | URL HTTPS du logo du provider (Supabase Storage), affiché dans la boutique d'add-ons.                                                                                                                                                                                  |
| `cover_url`        | text             | oui  |                               |        | Technique   | URL HTTPS de l'image de couverture du provider (optionnel).                                                                                                                                                                                                            |
| `contact_email`    | text             | oui  |                               |        | Technique   | Contact vendor (propriétaire du provider), remplace l'ancien `connection.owner_contact`.                                                                                                                                                                               |
| `contact_url`      | text             | oui  |                               |        | Technique   | URL du support vendor (page d'aide ou contact).                                                                                                                                                                                                                        |
| `is_public`        | boolean          | non  | `false`                       |        | Technique   | Vrai si le provider est visible dans le catalogue public d'add-ons.                                                                                                                                                                                                    |
| `is_featured`      | boolean          | non  | `false`                       |        | Technique   | Vrai si le provider est mis en avant dans la boutique.                                                                                                                                                                                                                 |
| `sort_order`       | smallint         | non  | `0`                           |        | Technique   | Ordre d'affichage au sein d'une liste (petites valeurs d'abord).                                                                                                                                                                                                       |

**Contraintes de validité**

- `integration_providers_code_check` : `CHECK ((code ~ '^[a-z0-9_]+$'::text))`
- `integration_providers_contact_email_check` : `CHECK (((contact_email IS NULL) OR (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text)))`
- `integration_providers_contact_url_check` : `CHECK (((contact_url IS NULL) OR (contact_url ~ '^https://'::text)))`
- `integration_providers_cover_url_check` : `CHECK (((cover_url IS NULL) OR (cover_url ~ '^https://'::text)))`
- `integration_providers_docs_url_check` : `CHECK (((docs_url IS NULL) OR (docs_url ~ '^https://'::text)))`
- `integration_providers_evidence` : `CHECK (((api_availability = 'unknown'::api_availability) OR (cardinality(evidence_urls) > 0)))`
- `integration_providers_evidence_note_check` : `CHECK ((char_length(btrim(evidence_note)) > 0))`
- `integration_providers_logo_url_check` : `CHECK (((logo_url IS NULL) OR (logo_url ~ '^https://'::text)))`
- `integration_providers_portal_url_check` : `CHECK (((portal_url IS NULL) OR (portal_url ~ '^https://'::text)))`
- `integration_providers_short_summary_check` : `CHECK (((short_summary IS NULL) OR (char_length(short_summary) <= 140)))`

**Index**

- `integration_providers_kind_idx` : `CREATE INDEX integration_providers_kind_idx ON public.integration_providers USING btree (kind)`

#### integration_connections

Connexions d'intégration. Aucune connexion de production ne peut être activée sans accès confirmé et preuve. Aucun secret : seulement une référence vers le coffre.

| Colonne              | Type                    | Null | Défaut              | Clés                          | Sensibilité | Description                                                                                                                         |
| -------------------- | ----------------------- | ---- | ------------------- | ----------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | uuid                    | non  | `gen_random_uuid()` | PK                            | Technique   | Identifiant unique de la ligne.                                                                                                     |
| `code`               | text                    | non  |                     | UNIQUE                        | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                                                   |
| `kind`               | integration_kind        | non  |                     |                               | Technique   | Catégorie de l'objet. Valeurs : tax_administration, taxpayer_identity, payment, sms, email, push, accounting_import, ussd.          |
| `environment`        | integration_environment | non  |                     |                               | Technique   | Environnement de la connexion : test ou production. Valeurs : sandbox, production.                                                  |
| `label`              | text                    | non  |                     |                               | Technique   | Libellé affiché de la connexion (ex. « NotchPay Production »).                                                                      |
| `is_enabled`         | boolean                 | non  | `false`             |                               | Technique   | Vrai si l'élément est activé.                                                                                                       |
| `base_url`           | text                    | oui  |                     |                               | Technique   | Adresse HTTPS de base de l'API distante.                                                                                            |
| `secret_reference`   | text                    | oui  |                     |                               | Secret      | Nom du secret dans le gestionnaire de secrets. Jamais la valeur.                                                                    |
| `access_confirmed`   | boolean                 | non  | `false`             |                               | Technique   | Vrai si l'accès à l'API distante a été confirmé par contrat, autorisation ou documentation. Obligatoire pour activer la production. |
| `evidence_reference` | text                    | oui  |                     |                               | Technique   | Référence du contrat, de l'autorisation ou de la documentation prouvant l'accès.                                                    |
| `created_at`         | timestamptz             | non  | `now()`             |                               | Technique   | Date et heure de création.                                                                                                          |
| `updated_at`         | timestamptz             | non  | `now()`             |                               | Technique   | Date et heure de la dernière modification.                                                                                          |
| `provider_id`        | uuid                    | oui  |                     | FK → integration_providers.id | Technique   | Prestataire ou système externe concerné.                                                                                            |
| `country_code`       | char(2)                 | oui  |                     | FK → countries.code           | Technique   | Code pays ISO 3166-1 alpha-2.                                                                                                       |
| `secret_rotated_at`  | timestamptz             | oui  |                     |                               | Technique   | Date de la dernière rotation du secret.                                                                                             |
| `secret_expires_at`  | timestamptz             | oui  |                     |                               | Technique   | Date d'expiration du secret.                                                                                                        |
| `is_primary`         | boolean                 | non  | `false`             |                               | Technique   | Connexion primaire pour ce (provider, environment). Une seule par couple. Utilisée par RouteExecutor par défaut.                    |
| `sort_order`         | smallint                | non  | `0`                 |                               | Technique   | Ordre d'affichage au sein d'une liste (petites valeurs d'abord).                                                                    |

**Clés étrangères**

- `integration_connections_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION
- `integration_connections_provider_id_fkey` : (provider_id) → integration_providers(id), suppression : NO ACTION

**Contraintes de validité**

- `integration_connections_base_url_check` : `CHECK (((base_url IS NULL) OR (base_url ~ '^https://'::text)))`
- `integration_connections_code_check` : `CHECK ((code ~ '^[a-z0-9_-]+$'::text))`
- `integration_connections_production_needs_proof` : `CHECK (((NOT (is_enabled AND (environment = 'production'::integration_environment))) OR (access_confirmed AND (evidence_reference IS NOT NULL) AND (char_length(btrim(evidence_reference)) > 0))))`

**Index**

- `integration_connections_primary_key` : `CREATE UNIQUE INDEX integration_connections_primary_key ON public.integration_connections USING btree (provider_id, environment) WHERE (is_primary AND is_enabled)`
- `integration_connections_provider_idx` : `CREATE INDEX integration_connections_provider_idx ON public.integration_connections USING btree (provider_id) WHERE (provider_id IS NOT NULL)`

**Triggers**

- `integration_connections_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.

#### integration_capability_types

Catalogue des capacités d'intégration que GUC sait demander à un système externe (transmettre une déclaration, encaisser, envoyer un SMS...).

| Colonne       | Type | Null | Défaut | Clés | Sensibilité | Description                                                       |
| ------------- | ---- | ---- | ------ | ---- | ----------- | ----------------------------------------------------------------- |
| `code`        | text | non  |        | PK   | Technique   | Code court stable, utilisé dans les échanges et la configuration. |
| `category`    | text | non  |        |      | Technique   | Catégorie.                                                        |
| `description` | text | non  |        |      | Technique   | Texte descriptif.                                                 |

**Contraintes de validité**

- `integration_capability_types_code_check` : `CHECK ((code ~ '^[a-z]+(\.[a-z_]+)+$'::text))`

#### integration_capabilities

Capacités activées sur une connexion d'intégration, avec mode (réel, test, assisté, désactivé), délais, reprises et seuil du disjoncteur.

| Colonne                    | Type             | Null | Défaut                         | Clés                                                                             | Sensibilité | Description                                                                                          |
| -------------------------- | ---------------- | ---- | ------------------------------ | -------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------- |
| `id`                       | uuid             | non  | `gen_random_uuid()`            | PK                                                                               | Technique   | Identifiant unique de la ligne.                                                                      |
| `connection_id`            | uuid             | non  |                                | FK → integration_connections.id<br>UNIQUE(connection_id, capability_code)        | Technique   | Connexion d'intégration concernée.                                                                   |
| `capability_code`          | text             | non  |                                | FK → integration_capability_types.code<br>UNIQUE(connection_id, capability_code) | Technique   | Capacité demandée au système externe.                                                                |
| `mode`                     | integration_mode | non  | `'disabled'::integration_mode` |                                                                                  | Technique   | Mode d'exploitation : réel, test, assisté ou désactivé. Valeurs : live, sandbox, assisted, disabled. |
| `is_enabled`               | boolean          | non  | `false`                        |                                                                                  | Technique   | Vrai si l'élément est activé.                                                                        |
| `timeout_ms`               | integer          | non  | `10000`                        |                                                                                  | Technique   | Délai maximal d'un appel, en millisecondes.                                                          |
| `max_retries`              | smallint         | non  | `3`                            |                                                                                  | Technique   | Nombre maximal de nouvelles tentatives.                                                              |
| `breaker_threshold`        | smallint         | non  | `5`                            |                                                                                  | Technique   | Nombre d'échecs consécutifs qui ouvre le disjoncteur.                                                |
| `breaker_cooldown_seconds` | integer          | non  | `60`                           |                                                                                  | Technique   | Attente en secondes avant de retenter une capacité dont le disjoncteur est ouvert.                   |
| `last_verified_at`         | timestamptz      | oui  |                                |                                                                                  | Technique   | Dernière vérification de la capacité auprès du système distant.                                      |

**Clés étrangères**

- `integration_capabilities_capability_code_fkey` : (capability_code) → integration_capability_types(code), suppression : NO ACTION
- `integration_capabilities_connection_id_fkey` : (connection_id) → integration_connections(id), suppression : NO ACTION

**Unicité composite**

- `integration_capabilities_connection_id_capability_code_key` : (connection_id, capability_code)

**Contraintes de validité**

- `integration_capabilities_breaker_cooldown_seconds_check` : `CHECK ((breaker_cooldown_seconds >= 1))`
- `integration_capabilities_breaker_threshold_check` : `CHECK ((breaker_threshold >= 1))`
- `integration_capabilities_enabled_mode` : `CHECK (((NOT is_enabled) OR (mode <> 'disabled'::integration_mode)))`
- `integration_capabilities_max_retries_check` : `CHECK (((max_retries >= 0) AND (max_retries <= 10)))`
- `integration_capabilities_timeout_ms_check` : `CHECK (((timeout_ms >= 500) AND (timeout_ms <= 120000)))`

**Index**

- `integration_capabilities_code_idx` : `CREATE INDEX integration_capabilities_code_idx ON public.integration_capabilities USING btree (capability_code) WHERE is_enabled`

**Triggers**

- `integration_capabilities_guard` : BEFORE INSERT OR UPDATE OF connection_id, mode, is_enabled → `integration_capability_guard()` — Une capacité réelle exige une connexion de production activée et confirmée.

#### integration_routes

Ordre d'essai des connexions pour une capacité, par organisation, par pays ou globalement, avec repli manuel ou différé en dernier recours.

| Colonne           | Type     | Null | Défaut              | Clés                                                                                                       | Sensibilité | Description                                                                                                                                 |
| ----------------- | -------- | ---- | ------------------- | ---------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | uuid     | non  | `gen_random_uuid()` | PK                                                                                                         | Technique   | Identifiant unique de la ligne.                                                                                                             |
| `capability_code` | text     | non  |                     | FK → integration_capability_types.code<br>UNIQUE(capability_code, country_code, organization_id, priority) | Technique   | Capacité demandée au système externe.                                                                                                       |
| `country_code`    | char(2)  | oui  |                     | FK → countries.code<br>UNIQUE(capability_code, country_code, organization_id, priority)                    | Technique   | Code pays ISO 3166-1 alpha-2.                                                                                                               |
| `organization_id` | uuid     | oui  |                     | FK → organizations.id<br>UNIQUE(capability_code, country_code, organization_id, priority)                  | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                              |
| `priority`        | smallint | non  |                     | UNIQUE(capability_code, country_code, organization_id, priority)                                           | Technique   | Ordre d'essai ou d'importance. Les petites valeurs passent d'abord pour un routage.                                                         |
| `capability_id`   | uuid     | oui  |                     | FK → integration_capabilities.id                                                                           | Technique   | Capacité activée utilisée par cette route. Vide pour une étape de repli.                                                                    |
| `fallback_kind`   | text     | oui  |                     |                                                                                                            | Technique   | Repli lorsqu'aucune route réelle n'est disponible : manuel (action de l'utilisateur) ou différé (file de reprise). Valeurs : manual, queue. |
| `is_enabled`      | boolean  | non  | `true`              |                                                                                                            | Technique   | Vrai si l'élément est activé.                                                                                                               |
| `route_scope`     | text     | non  | `'platform'::text`  |                                                                                                            | Technique   | Portée de la route : platform (défaut), organization ou country.                                                                            |

**Clés étrangères**

- `integration_routes_capability_code_fkey` : (capability_code) → integration_capability_types(code), suppression : NO ACTION
- `integration_routes_capability_id_fkey` : (capability_id) → integration_capabilities(id), suppression : NO ACTION
- `integration_routes_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION
- `integration_routes_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `integration_routes_capability_code_country_code_organizatio_key` : (capability_code, country_code, organization_id, priority)

**Contraintes de validité**

- `integration_routes_fallback_kind_check` : `CHECK ((fallback_kind = ANY (ARRAY['manual'::text, 'queue'::text])))`
- `integration_routes_priority_check` : `CHECK ((priority >= 1))`
- `integration_routes_route_scope_check` : `CHECK ((route_scope = ANY (ARRAY['platform'::text, 'organization'::text, 'country'::text])))`
- `integration_routes_single_scope` : `CHECK (((organization_id IS NULL) OR (country_code IS NULL)))`
- `integration_routes_step_kind` : `CHECK (((capability_id IS NULL) = (fallback_kind IS NOT NULL)))`

**Index**

- `integration_routes_lookup_idx` : `CREATE INDEX integration_routes_lookup_idx ON public.integration_routes USING btree (capability_code) WHERE is_enabled`

**Triggers**

- `integration_routes_guard` : BEFORE INSERT OR UPDATE OF capability_code, capability_id → `integration_route_guard()` — Une route correspond à son type de capacité et respecte la propriété de la connexion.

#### integration_health

État de santé d'une capacité (disjoncteur fermé, ouvert ou semi-ouvert) pour éviter de marteler un service en panne.

| Colonne                | Type          | Null | Défaut                    | Clés                                   | Sensibilité | Description                                                                       |
| ---------------------- | ------------- | ---- | ------------------------- | -------------------------------------- | ----------- | --------------------------------------------------------------------------------- |
| `capability_id`        | uuid          | non  |                           | FK → integration_capabilities.id<br>PK | Technique   | Capacité activée utilisée par cette route. Vide pour une étape de repli.          |
| `state`                | circuit_state | non  | `'closed'::circuit_state` |                                        | Technique   | État du disjoncteur (closed, open, half_open). Valeurs : closed, open, half_open. |
| `consecutive_failures` | integer       | non  | `0`                       |                                        | Technique   | Échecs consécutifs depuis le dernier succès.                                      |
| `last_success_at`      | timestamptz   | oui  |                           |                                        | Technique   | Date et heure : last success.                                                     |
| `last_failure_at`      | timestamptz   | oui  |                           |                                        | Technique   | Date et heure : last failure.                                                     |
| `last_error_code`      | text          | oui  |                           |                                        | Technique   | Dernier code d'erreur reçu.                                                       |
| `opened_at`            | timestamptz   | oui  |                           |                                        | Technique   | Date d'ouverture du disjoncteur.                                                  |
| `next_probe_at`        | timestamptz   | oui  |                           |                                        | Technique   | Date à partir de laquelle une nouvelle tentative de sonde est permise.            |
| `updated_at`           | timestamptz   | non  | `now()`                   |                                        | Technique   | Date et heure de la dernière modification.                                        |

**Clés étrangères**

- `integration_health_capability_id_fkey` : (capability_id) → integration_capabilities(id), suppression : CASCADE

**Contraintes de validité**

- `integration_health_consecutive_failures_check` : `CHECK ((consecutive_failures >= 0))`
- `integration_health_open_has_probe` : `CHECK (((state = 'closed'::circuit_state) OR (next_probe_at IS NOT NULL)))`

#### integration_inbound_events

Événements reçus d'un système externe (webhooks entrants), dédupliqués par identifiant et en ajout seul hors résultat de traitement.

| Colonne              | Type        | Null | Défaut        | Clés                                                                        | Sensibilité | Description                                                                               |
| -------------------- | ----------- | ---- | ------------- | --------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------- |
| `id`                 | bigint      | non  |               | PK                                                                          | Technique   | Identifiant unique de la ligne.                                                           |
| `connection_id`      | uuid        | non  |               | FK → integration_connections.id<br>UNIQUE(connection_id, provider_event_id) | Technique   | Connexion d'intégration concernée.                                                        |
| `provider_event_id`  | text        | non  |               | UNIQUE(connection_id, provider_event_id)                                    | Technique   | Identifiant de l'événement côté système externe, unique : un événement rejoué est ignoré. |
| `event_type`         | text        | non  |               |                                                                             | Technique   | Type d'événement.                                                                         |
| `signature_verified` | boolean     | non  |               |                                                                             | Technique   | Vrai si l'authenticité de l'événement a été vérifiée côté serveur.                        |
| `payload`            | jsonb       | non  | `'{}'::jsonb` |                                                                             | Technique   | Contenu minimisé de l'événement, de taille bornée.                                        |
| `received_at`        | timestamptz | non  | `now()`       |                                                                             | Technique   | Date de réception.                                                                        |
| `processed_at`       | timestamptz | oui  |               |                                                                             | Technique   | Date de traitement de l'événement.                                                        |
| `processing_error`   | text        | oui  |               |                                                                             | Technique   | Erreur survenue au traitement, le cas échéant.                                            |

**Clés étrangères**

- `integration_inbound_events_connection_id_fkey` : (connection_id) → integration_connections(id), suppression : NO ACTION

**Unicité composite**

- `integration_inbound_events_connection_id_provider_event_id_key` : (connection_id, provider_event_id)

**Contraintes de validité**

- `integration_inbound_events_payload_check` : `CHECK (((jsonb_typeof(payload) = 'object'::text) AND (pg_column_size(payload) <= 32768)))`

**Index**

- `integration_inbound_events_pending_idx` : `CREATE INDEX integration_inbound_events_pending_idx ON public.integration_inbound_events USING btree (received_at) WHERE (processed_at IS NULL)`

**Triggers**

- `integration_inbound_events_guard` : BEFORE DELETE OR UPDATE → `integration_inbound_guard()` — Événements entrants : suppression refusée, seul le résultat de traitement change.

#### integration_exchanges

Journal des échanges avec les systèmes externes, sans secrets ni contenu complet. Append-only.

| Colonne               | Type               | Null | Défaut        | Clés                                   | Sensibilité | Description                                                                                                     |
| --------------------- | ------------------ | ---- | ------------- | -------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------- |
| `id`                  | bigint             | non  |               | PK                                     | Technique   | Identifiant unique de la ligne.                                                                                 |
| `connection_id`       | uuid               | non  |               | FK → integration_connections.id        | Technique   | Connexion d'intégration concernée.                                                                              |
| `direction`           | exchange_direction | non  |               |                                        | Technique   | Sens de l'échange : sortant (GUC appelle) ou entrant (le système externe appelle). Valeurs : outbound, inbound. |
| `operation`           | text               | non  |               |                                        | Technique   | Opération appelée sur le système externe.                                                                       |
| `correlation_id`      | uuid               | oui  |               |                                        | Technique   | Identifiant de requête qui relie les traces d'un même traitement.                                               |
| `related_object_type` | text               | oui  |               |                                        | Technique   | Type de la ressource liée.                                                                                      |
| `related_object_id`   | uuid               | oui  |               |                                        | Technique   | Identifiant de la ressource liée.                                                                               |
| `request_meta`        | jsonb              | non  | `'{}'::jsonb` |                                        | Technique   | Éléments non sensibles de la requête envoyée.                                                                   |
| `response_meta`       | jsonb              | non  | `'{}'::jsonb` |                                        | Technique   | Éléments non sensibles de la réponse reçue.                                                                     |
| `http_status`         | integer            | oui  |               |                                        | Technique   | Code HTTP de la réponse, de 100 à 599.                                                                          |
| `error_code`          | text               | oui  |               |                                        | Technique   | Code d'erreur de rejet ou d'échange.                                                                            |
| `duration_ms`         | integer            | oui  |               |                                        | Technique   | Durée de l'échange en millisecondes.                                                                            |
| `occurred_at`         | timestamptz        | non  | `now()`       |                                        | Technique   | Date et heure de l'événement.                                                                                   |
| `capability_code`     | text               | oui  |               | FK → integration_capability_types.code | Technique   | Capacité demandée au système externe.                                                                           |
| `route_step`          | smallint           | oui  |               |                                        | Technique   | Rang de la route essayée dans l'ordre de repli.                                                                 |
| `attempt_no`          | smallint           | non  | `1`           |                                        | Technique   | Numéro de la tentative pour cet échange.                                                                        |
| `fallback_reason`     | text               | oui  |               |                                        | Technique   | Raison du passage à l'étape suivante.                                                                           |

**Clés étrangères**

- `integration_exchanges_capability_code_fkey` : (capability_code) → integration_capability_types(code), suppression : NO ACTION
- `integration_exchanges_connection_id_fkey` : (connection_id) → integration_connections(id), suppression : NO ACTION

**Contraintes de validité**

- `integration_exchanges_attempt_no_check` : `CHECK ((attempt_no >= 1))`
- `integration_exchanges_duration_ms_check` : `CHECK (((duration_ms IS NULL) OR (duration_ms >= 0)))`
- `integration_exchanges_http_status_check` : `CHECK (((http_status IS NULL) OR ((http_status >= 100) AND (http_status <= 599))))`
- `integration_exchanges_request_meta_check` : `CHECK ((jsonb_typeof(request_meta) = 'object'::text))`
- `integration_exchanges_response_meta_check` : `CHECK ((jsonb_typeof(response_meta) = 'object'::text))`
- `integration_exchanges_route_step_check` : `CHECK (((route_step IS NULL) OR (route_step >= 1)))`

**Index**

- `integration_exchanges_connection_idx` : `CREATE INDEX integration_exchanges_connection_idx ON public.integration_exchanges USING btree (connection_id, occurred_at DESC)`
- `integration_exchanges_object_idx` : `CREATE INDEX integration_exchanges_object_idx ON public.integration_exchanges USING btree (related_object_type, related_object_id) WHERE (related_object_id IS NOT NULL)`

**Triggers**

- `integration_exchanges_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.

#### integration_plans

Offres tarifaires par provider d'intégration (free, standard, enterprise). Le prix du catalogue est MIN(price_amount) des plans actifs.

| Colonne                 | Type          | Null | Défaut              | Clés                                                       | Sensibilité | Description                                                                |
| ----------------------- | ------------- | ---- | ------------------- | ---------------------------------------------------------- | ----------- | -------------------------------------------------------------------------- |
| `id`                    | uuid          | non  | `gen_random_uuid()` | PK                                                         | Technique   | Identifiant unique de la ligne.                                            |
| `provider_id`           | uuid          | non  |                     | FK → integration_providers.id<br>UNIQUE(provider_id, code) | Technique   | Prestataire ou système externe concerné.                                   |
| `code`                  | text          | non  |                     | UNIQUE(provider_id, code)                                  | Technique   | Code court stable, utilisé dans les échanges et la configuration.          |
| `name`                  | text          | non  |                     |                                                            | Technique   | Nom ou libellé.                                                            |
| `description`           | text          | oui  |                     |                                                            | Technique   | Texte descriptif.                                                          |
| `price_amount`          | numeric(18,2) | non  | `0`                 |                                                            | Financière  | Prix du plan, NUMERIC(18,2), dans la devise `price_currency`.              |
| `price_currency`        | char(3)       | non  |                     | FK → currencies.code                                       | Technique   | Devise du prix du plan (code ISO 4217).                                    |
| `billing_interval`      | text          | non  |                     |                                                            | Technique   | Périodicité de la facturation. Valeurs : one_time, monthly, annual, usage. |
| `trial_days`            | smallint      | non  | `0`                 |                                                            | Technique   | Jours d'essai gratuit.                                                     |
| `included_capabilities` | text[]        | non  | `'{}'::text[]`      |                                                            | Technique   | Codes de capacités inclus dans ce plan tarifaire.                          |
| `is_active`             | boolean       | non  | `true`              |                                                            | Technique   | Vrai si l'élément est utilisable.                                          |
| `sort_order`            | smallint      | non  | `0`                 |                                                            | Technique   | Ordre d'affichage au sein d'une liste (petites valeurs d'abord).           |
| `created_at`            | timestamptz   | non  | `now()`             |                                                            | Technique   | Date et heure de création.                                                 |

**Clés étrangères**

- `integration_plans_price_currency_fkey` : (price_currency) → currencies(code), suppression : NO ACTION
- `integration_plans_provider_id_fkey` : (provider_id) → integration_providers(id), suppression : NO ACTION

**Unicité composite**

- `integration_plans_provider_id_code_key` : (provider_id, code)

**Contraintes de validité**

- `integration_plans_billing_interval_check` : `CHECK ((billing_interval = ANY (ARRAY['one_time'::text, 'monthly'::text, 'annual'::text, 'usage'::text])))`
- `integration_plans_code_check` : `CHECK ((code ~ '^[a-z0-9_-]{2,40}$'::text))`
- `integration_plans_name_check` : `CHECK (((char_length(btrim(name)) >= 2) AND (char_length(btrim(name)) <= 80)))`
- `integration_plans_price_amount_check` : `CHECK ((price_amount >= (0)::numeric))`
- `integration_plans_trial_days_check` : `CHECK (((trial_days >= 0) AND (trial_days <= 365)))`

#### integration_subscriptions

Add-on : abonnement d'une organisation à un provider d'intégration. Une ligne active donne accès à toutes les capacités des connexions du provider, filtrées par le plan.

| Colonne              | Type        | Null | Défaut              | Clés                          | Sensibilité | Description                                                                               |
| -------------------- | ----------- | ---- | ------------------- | ----------------------------- | ----------- | ----------------------------------------------------------------------------------------- |
| `id`                 | uuid        | non  | `gen_random_uuid()` | PK                            | Technique   | Identifiant unique de la ligne.                                                           |
| `organization_id`    | uuid        | non  |                     | FK → organizations.id         | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.            |
| `provider_id`        | uuid        | non  |                     | FK → integration_providers.id | Technique   | Prestataire ou système externe concerné.                                                  |
| `plan_id`            | uuid        | non  |                     | FK → integration_plans.id     | Technique   | Plan tarifaire souscrit.                                                                  |
| `status`             | text        | non  | `'pending'::text`   |                               | Technique   | Cycle de vie de l'add-on : pending, trialing, active, suspended, cancelled, expired.      |
| `subscribed_at`      | timestamptz | non  | `now()`             |                               | Technique   | Date de souscription à l'add-on (peut précéder l'activation).                             |
| `activated_at`       | timestamptz | oui  |                     |                               | Technique   | Date d'activation.                                                                        |
| `trial_ends_at`      | timestamptz | oui  |                     |                               | Technique   | Fin de l'essai gratuit.                                                                   |
| `current_period_end` | timestamptz | oui  |                     |                               | Technique   | Fin de la période facturée en cours. Requis pour status=active (contrainte active_trace). |
| `cancelled_at`       | timestamptz | oui  |                     |                               | Technique   | Date d'annulation.                                                                        |
| `billing_reference`  | text        | oui  |                     |                               | Technique   | Référence de facturation chez l'émetteur.                                                 |
| `created_at`         | timestamptz | non  | `now()`             |                               | Technique   | Date et heure de création.                                                                |
| `updated_at`         | timestamptz | non  | `now()`             |                               | Technique   | Date et heure de la dernière modification.                                                |

**Clés étrangères**

- `integration_subscriptions_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `integration_subscriptions_plan_id_fkey` : (plan_id) → integration_plans(id), suppression : NO ACTION
- `integration_subscriptions_provider_id_fkey` : (provider_id) → integration_providers(id), suppression : NO ACTION

**Contraintes de validité**

- `integration_subscriptions_active_trace` : `CHECK (((status <> 'active'::text) OR ((activated_at IS NOT NULL) AND (current_period_end IS NOT NULL))))`
- `integration_subscriptions_cancelled_trace` : `CHECK (((status = 'cancelled'::text) = (cancelled_at IS NOT NULL)))`
- `integration_subscriptions_status_check` : `CHECK ((status = ANY (ARRAY['pending'::text, 'trialing'::text, 'active'::text, 'suspended'::text, 'cancelled'::text, 'expired'::text])))`

**Index**

- `integration_subscriptions_live_key` : `CREATE UNIQUE INDEX integration_subscriptions_live_key ON public.integration_subscriptions USING btree (organization_id, provider_id) WHERE (status = ANY (ARRAY['pending'::text, 'trialing'::text, 'active'::text]))`
- `integration_subscriptions_org_idx` : `CREATE INDEX integration_subscriptions_org_idx ON public.integration_subscriptions USING btree (organization_id, status)`

**Triggers**

- `integration_subscriptions_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.

### Fonctions

| Nom                            | Arguments                                                         | Retour                                                                                                                  | Appelable (backend) | Utilisée par (triggers)            | Description                                                                                                     |
| ------------------------------ | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `integration_capability_guard` | `—`                                                               | `trigger`                                                                                                               | Non (trigger)       | `integration_capabilities_guard`   | Une capacité réelle exige une connexion de production activée et confirmée.                                     |
| `integration_inbound_guard`    | `—`                                                               | `trigger`                                                                                                               | Non (trigger)       | `integration_inbound_events_guard` | Événements entrants : suppression refusée, seul le résultat de traitement change.                               |
| `integration_route_guard`      | `—`                                                               | `trigger`                                                                                                               | Non (trigger)       | `integration_routes_guard`         | Une route correspond à son type de capacité et respecte la propriété de la connexion.                           |
| `record_integration_result`    | `p_capability uuid, p_success boolean, p_error_code text`         | `circuit_state`                                                                                                         | Oui                 | —                                  | Enregistre un succès ou un échec et fait évoluer le disjoncteur.                                                |
| `resolve_integration_route`    | `p_organization uuid, p_capability text, p_allow_sandbox boolean` | `TABLE(step integer, route_id uuid, capability_id uuid, connection_id uuid, mode integration_mode, fallback_kind text)` | Oui                 | —                                  | Retourne dans l'ordre les routes utilisables pour une capacité et une organisation : réelles saines puis repli. |

### Types (énumérations)

| Type                      | Valeurs                                                                                                         | Description                                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `api_availability`        | `public_documented`, `access_on_request`, `vendor_advertised`, `reported_unconfirmed`, `portal_only`, `unknown` | Énumération api availability : public_documented, access_on_request, vendor_advertised, reported_unconfirmed, portal_only, unknown. |
| `circuit_state`           | `closed`, `open`, `half_open`                                                                                   | Énumération circuit state : closed, open, half_open.                                                                                |
| `exchange_direction`      | `outbound`, `inbound`                                                                                           | Énumération exchange direction : outbound, inbound.                                                                                 |
| `integration_environment` | `sandbox`, `production`                                                                                         | Énumération integration environment : sandbox, production.                                                                          |
| `integration_kind`        | `tax_administration`, `taxpayer_identity`, `payment`, `sms`, `email`, `push`, `accounting_import`, `ussd`       | Énumération integration kind : tax_administration, taxpayer_identity, payment, sms, email, push, accounting_import, ussd.           |
| `integration_mode`        | `live`, `sandbox`, `assisted`, `disabled`                                                                       | Énumération integration mode : live, sandbox, assisted, disabled.                                                                   |

## Plateforme d'applications (modèle Shopify)

### Tables

#### api_scopes

Catalogue des portées d'accès de l'API publique, rattachées aux permissions internes.

| Colonne           | Type    | Null | Défaut  | Clés                  | Sensibilité | Description                                                                              |
| ----------------- | ------- | ---- | ------- | --------------------- | ----------- | ---------------------------------------------------------------------------------------- |
| `code`            | text    | non  |         | PK                    | Technique   | Code court stable, utilisé dans les échanges et la configuration.                        |
| `description`     | text    | non  |         |                       | Technique   | Texte descriptif.                                                                        |
| `permission_code` | text    | oui  |         | FK → permissions.code | Technique   | Permission interne correspondant à la portée.                                            |
| `is_sensitive`    | boolean | non  | `false` |                       | Technique   | Vrai si la portée donne accès à des données sensibles et exige un consentement renforcé. |

**Clés étrangères**

- `api_scopes_permission_code_fkey` : (permission_code) → permissions(code), suppression : NO ACTION

**Contraintes de validité**

- `api_scopes_code_check` : `CHECK ((code ~ '^(read\|write)_[a-z_]+$'::text))`

#### api_rate_limit_policies

Politiques de limitation de débit (seau à jetons). Valeurs de départ à ajuster après mesure.

| Colonne                | Type          | Null | Défaut | Clés | Sensibilité | Description                                                       |
| ---------------------- | ------------- | ---- | ------ | ---- | ----------- | ----------------------------------------------------------------- |
| `code`                 | text          | non  |        | PK   | Technique   | Code court stable, utilisé dans les échanges et la configuration. |
| `bucket_capacity`      | integer       | non  |        |      | Technique   | Capacité du seau : nombre de requêtes admises en rafale.          |
| `leak_rate_per_second` | numeric(10,2) | non  |        |      | Technique   | Requêtes restituées par seconde.                                  |
| `description`          | text          | non  |        |      | Technique   | Texte descriptif.                                                 |

**Contraintes de validité**

- `api_rate_limit_policies_bucket_capacity_check` : `CHECK ((bucket_capacity > 0))`
- `api_rate_limit_policies_code_check` : `CHECK ((code ~ '^[a-z0-9_]+$'::text))`
- `api_rate_limit_policies_leak_rate_per_second_check` : `CHECK ((leak_rate_per_second > (0)::numeric))`

#### app_listings

Annuaire des applications : connecteurs, extensions et applications personnalisées. Équivalent d'un magasin d'applications avec revue avant publication.

| Colonne                   | Type        | Null | Défaut              | Clés                          | Sensibilité | Description                                                                                                                            |
| ------------------------- | ----------- | ---- | ------------------- | ----------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                      | uuid        | non  | `gen_random_uuid()` | PK                            | Technique   | Identifiant unique de la ligne.                                                                                                        |
| `code`                    | text        | non  |                     | UNIQUE                        | Technique   | Code court stable, utilisé dans les échanges et la configuration.                                                                      |
| `name`                    | text        | non  |                     |                               | Technique   | Nom ou libellé.                                                                                                                        |
| `developer_name`          | text        | non  |                     |                               | Technique   | Éditeur de l'application.                                                                                                              |
| `summary`                 | text        | non  |                     |                               | Technique   | Résumé court affiché dans l'annuaire.                                                                                                  |
| `description`             | text        | oui  |                     |                               | Technique   | Texte descriptif.                                                                                                                      |
| `logo_url`                | text        | oui  |                     |                               | Technique   | URL HTTPS du logo.                                                                                                                     |
| `cover_url`               | text        | oui  |                     |                               | Technique   | URL HTTPS de l'image de couverture (optionnel).                                                                                        |
| `kind`                    | text        | non  |                     |                               | Technique   | Catégorie de l'objet. Valeurs : connector, extension, custom.                                                                          |
| `visibility`              | text        | non  |                     |                               | Technique   | Publique, privée à une organisation ou personnalisée pour une organisation. Valeurs : public, private, custom.                         |
| `status`                  | text        | non  | `'draft'::text`     |                               | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : draft, in_review, published, suspended, retired. |
| `owner_organization_id`   | uuid        | oui  |                     | FK → organizations.id         | Technique   | Organisation propriétaire d'une application privée ou personnalisée.                                                                   |
| `integration_provider_id` | uuid        | oui  |                     | FK → integration_providers.id | Technique   | Système externe de l'annuaire que ce connecteur représente.                                                                            |
| `homepage_url`            | text        | oui  |                     |                               | Technique   | Adresse de la page d'accueil de l'application.                                                                                         |
| `privacy_policy_url`      | text        | oui  |                     |                               | Technique   | Adresse de la politique de confidentialité de l'application. Obligatoire pour une application publique soumise à revue.                |
| `support_url`             | text        | oui  |                     |                               | Technique   | Adresse du support de l'application.                                                                                                   |
| `reviewed_by`             | uuid        | oui  |                     | FK → users.id                 | Technique   | Réviseur de la plateforme.                                                                                                             |
| `reviewed_at`             | timestamptz | oui  |                     |                               | Technique   | Date de la revue.                                                                                                                      |
| `created_by`              | uuid        | non  |                     | FK → users.id                 | Technique   | Utilisateur qui a créé la ligne.                                                                                                       |
| `created_at`              | timestamptz | non  | `now()`             |                               | Technique   | Date et heure de création.                                                                                                             |
| `updated_at`              | timestamptz | non  | `now()`             |                               | Technique   | Date et heure de la dernière modification.                                                                                             |

**Clés étrangères**

- `app_listings_created_by_fkey` : (created_by) → users(id), suppression : NO ACTION
- `app_listings_integration_provider_id_fkey` : (integration_provider_id) → integration_providers(id), suppression : NO ACTION
- `app_listings_owner_organization_id_fkey` : (owner_organization_id) → organizations(id), suppression : NO ACTION
- `app_listings_reviewed_by_fkey` : (reviewed_by) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `app_listings_code_check` : `CHECK ((code ~ '^[a-z0-9_-]{3,60}$'::text))`
- `app_listings_connector_has_provider` : `CHECK (((kind = 'connector'::text) = (integration_provider_id IS NOT NULL)))`
- `app_listings_cover_url_check` : `CHECK (((cover_url IS NULL) OR (cover_url ~ '^https://'::text)))`
- `app_listings_homepage_url_check` : `CHECK (((homepage_url IS NULL) OR (homepage_url ~ '^https://'::text)))`
- `app_listings_kind_check` : `CHECK ((kind = ANY (ARRAY['connector'::text, 'extension'::text, 'custom'::text])))`
- `app_listings_logo_url_check` : `CHECK (((logo_url IS NULL) OR (logo_url ~ '^https://'::text)))`
- `app_listings_name_check` : `CHECK (((char_length(btrim(name)) >= 2) AND (char_length(btrim(name)) <= 120)))`
- `app_listings_privacy_policy_url_check` : `CHECK (((privacy_policy_url IS NULL) OR (privacy_policy_url ~ '^https://'::text)))`
- `app_listings_private_needs_owner` : `CHECK (((visibility = 'public'::text) OR (owner_organization_id IS NOT NULL)))`
- `app_listings_public_needs_privacy_policy` : `CHECK (((visibility <> 'public'::text) OR (status <> ALL (ARRAY['in_review'::text, 'published'::text])) OR (privacy_policy_url IS NOT NULL)))`
- `app_listings_published_reviewed` : `CHECK (((status <> ALL (ARRAY['published'::text, 'suspended'::text, 'retired'::text])) OR (visibility = 'custom'::text) OR ((reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL))))`
- `app_listings_status_check` : `CHECK ((status = ANY (ARRAY['draft'::text, 'in_review'::text, 'published'::text, 'suspended'::text, 'retired'::text])))`
- `app_listings_summary_check` : `CHECK ((char_length(summary) <= 300))`
- `app_listings_support_url_check` : `CHECK (((support_url IS NULL) OR (support_url ~ '^https://'::text)))`
- `app_listings_visibility_check` : `CHECK ((visibility = ANY (ARRAY['public'::text, 'private'::text, 'custom'::text])))`

**Index**

- `app_listings_catalog_idx` : `CREATE INDEX app_listings_catalog_idx ON public.app_listings USING btree (kind) WHERE ((status = 'published'::text) AND (visibility = 'public'::text))`
- `app_listings_owner_idx` : `CREATE INDEX app_listings_owner_idx ON public.app_listings USING btree (owner_organization_id) WHERE (owner_organization_id IS NOT NULL)`

**Triggers**

- `app_listings_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.
- `app_listings_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### app_versions

Versions d'une application avec portées demandées, sujets de webhook et adresses de redirection. Immuables une fois publiées.

| Colonne            | Type        | Null | Défaut              | Clés                                                                  | Sensibilité | Description                                                                                                         |
| ------------------ | ----------- | ---- | ------------------- | --------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `id`               | uuid        | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, app_id)                                              | Technique   | Identifiant unique de la ligne.                                                                                     |
| `app_id`           | uuid        | non  |                     | FK → app_listings.id<br>UNIQUE(app_id, version)<br>UNIQUE(id, app_id) | Technique   | Application concernée.                                                                                              |
| `version`          | text        | non  |                     | UNIQUE(app_id, version)                                               | Technique   | Numéro de version.                                                                                                  |
| `status`           | text        | non  | `'draft'::text`     |                                                                       | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : draft, published, deprecated. |
| `requested_scopes` | text[]      | non  | `'{}'::text[]`      |                                                                       | Technique   | Portées d'accès demandées par la version de l'application.                                                          |
| `webhook_topics`   | text[]      | non  | `'{}'::text[]`      |                                                                       | Technique   | Sujets d'événement auxquels la version de l'application souhaite s'abonner.                                         |
| `redirect_urls`    | text[]      | non  | `'{}'::text[]`      |                                                                       | Technique   | Adresses de redirection OAuth autorisées. HTTPS obligatoire, sans identifiants.                                     |
| `embedded_url`     | text        | oui  |                     |                                                                       | Technique   | Adresse HTTPS de l'interface intégrée de l'application.                                                             |
| `created_at`       | timestamptz | non  | `now()`             |                                                                       | Technique   | Date et heure de création.                                                                                          |
| `published_at`     | timestamptz | oui  |                     |                                                                       | Technique   | Date de publication.                                                                                                |

**Clés étrangères**

- `app_versions_app_id_fkey` : (app_id) → app_listings(id), suppression : NO ACTION

**Unicité composite**

- `app_versions_app_id_version_key` : (app_id, version)
- `app_versions_id_app_id_key` : (id, app_id)

**Contraintes de validité**

- `app_versions_embedded_url_check` : `CHECK (((embedded_url IS NULL) OR (embedded_url ~ '^https://'::text)))`
- `app_versions_published_date` : `CHECK ((((status = 'draft'::text) = (published_at IS NULL)) OR (status = 'deprecated'::text)))`
- `app_versions_status_check` : `CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'deprecated'::text])))`
- `app_versions_version_check` : `CHECK ((version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'::text))`

**Triggers**

- `app_versions_guard` : BEFORE INSERT OR UPDATE → `app_version_guard()` — Une version d'application ne demande que des portées et sujets connus, avec des adresses HTTPS ; immuable une fois publiée.

#### app_credentials

Identifiants OAuth d'une application. Seule l'empreinte du secret est conservée.

| Colonne              | Type        | Null | Défaut              | Clés                 | Sensibilité | Description                                |
| -------------------- | ----------- | ---- | ------------------- | -------------------- | ----------- | ------------------------------------------ |
| `id`                 | uuid        | non  | `gen_random_uuid()` | PK                   | Technique   | Identifiant unique de la ligne.            |
| `app_id`             | uuid        | non  |                     | FK → app_listings.id | Technique   | Application concernée.                     |
| `client_id`          | text        | non  |                     | UNIQUE               | Technique   | Identifiant public OAuth de l'application. |
| `client_secret_hash` | text        | non  |                     |                      | Technique   | Empreinte du secret OAuth. Secret.         |
| `created_at`         | timestamptz | non  | `now()`             |                      | Technique   | Date et heure de création.                 |
| `rotated_at`         | timestamptz | oui  |                     |                      | Technique   | Date de la dernière rotation du secret.    |
| `revoked_at`         | timestamptz | oui  |                     |                      | Technique   | Date de révocation.                        |

**Clés étrangères**

- `app_credentials_app_id_fkey` : (app_id) → app_listings(id), suppression : NO ACTION

**Contraintes de validité**

- `app_credentials_client_id_check` : `CHECK ((client_id ~ '^[A-Za-z0-9_-]{16,64}$'::text))`

**Index**

- `app_credentials_app_idx` : `CREATE INDEX app_credentials_app_idx ON public.app_credentials USING btree (app_id) WHERE (revoked_at IS NULL)`

#### app_installations

Installation d'une application dans une organisation, avec les portées accordées par l'organisation.

| Colonne             | Type        | Null | Défaut              | Clés                                                 | Sensibilité | Description                                                                                                                    |
| ------------------- | ----------- | ---- | ------------------- | ---------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `id`                | uuid        | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                    | Technique   | Identifiant unique de la ligne.                                                                                                |
| `organization_id`   | uuid        | non  |                     | FK → organizations.id<br>UNIQUE(id, organization_id) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                 |
| `app_id`            | uuid        | non  |                     | FK → app_versions.app_id                             | Technique   | Application concernée.                                                                                                         |
| `app_version_id`    | uuid        | non  |                     | FK → app_versions.id                                 | Technique   | Version de l'application installée.                                                                                            |
| `status`            | text        | non  | `'pending'::text`   |                                                      | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : pending, active, suspended, uninstalled. |
| `granted_scopes`    | text[]      | non  | `'{}'::text[]`      |                                                      | Technique   | Portées accordées par l'organisation à l'installation. Sous-ensemble des portées demandées par la version.                     |
| `rate_limit_policy` | text        | oui  |                     | FK → api_rate_limit_policies.code                    | Technique   | Politique de débit appliquée à l'installation.                                                                                 |
| `installed_by`      | uuid        | non  |                     | FK → users.id                                        | Technique   | Utilisateur qui a installé l'application.                                                                                      |
| `installed_at`      | timestamptz | non  | `now()`             |                                                      | Technique   | Date d'installation.                                                                                                           |
| `activated_at`      | timestamptz | oui  |                     |                                                      | Technique   | Date d'activation.                                                                                                             |
| `uninstalled_at`    | timestamptz | oui  |                     |                                                      | Technique   | Date de désinstallation.                                                                                                       |
| `uninstalled_by`    | uuid        | oui  |                     | FK → users.id                                        | Technique   | Utilisateur qui a désinstallé.                                                                                                 |
| `suspended_reason`  | text        | oui  |                     |                                                      | Technique   | Motif de suspension.                                                                                                           |

**Clés étrangères**

- `app_installations_app_version_id_app_id_fkey` : (app_version_id, app_id) → app_versions(id, app_id), suppression : NO ACTION
- `app_installations_installed_by_fkey` : (installed_by) → users(id), suppression : NO ACTION
- `app_installations_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `app_installations_rate_limit_policy_fkey` : (rate_limit_policy) → api_rate_limit_policies(code), suppression : NO ACTION
- `app_installations_uninstalled_by_fkey` : (uninstalled_by) → users(id), suppression : NO ACTION

**Unicité composite**

- `app_installations_id_organization_id_key` : (id, organization_id)

**Contraintes de validité**

- `app_installations_activation` : `CHECK (((status = 'pending'::text) OR (activated_at IS NOT NULL) OR (status = 'uninstalled'::text)))`
- `app_installations_status_check` : `CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text, 'uninstalled'::text])))`
- `app_installations_suspension_reason` : `CHECK (((status <> 'suspended'::text) OR (suspended_reason IS NOT NULL)))`
- `app_installations_uninstall_trace` : `CHECK (((status = 'uninstalled'::text) = ((uninstalled_at IS NOT NULL) AND (uninstalled_by IS NOT NULL))))`

**Index**

- `app_installations_app_idx` : `CREATE INDEX app_installations_app_idx ON public.app_installations USING btree (app_id) WHERE (status <> 'uninstalled'::text)`
- `app_installations_live_key` : `CREATE UNIQUE INDEX app_installations_live_key ON public.app_installations USING btree (organization_id, app_id) WHERE (status <> 'uninstalled'::text)`

**Triggers**

- `app_installations_cleanup` : AFTER UPDATE OF status → `app_installation_cleanup()` — À la désinstallation : révoque les jetons, désactive les webhooks et publie app/uninstalled.
- `app_installations_guard` : BEFORE INSERT OR UPDATE → `app_installation_guard()` — Installation : application publiée, portées demandées, installateur autorisé, réservation aux propriétaires.
- `app_installations_history` : AFTER INSERT OR UPDATE → `app_installation_history()` — Historise l'installation, les changements de statut et de portées.
- `app_installations_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### app_installation_events

Journal des événements d'une installation : installation, changement de portées, suspension, désinstallation. Ajout seul.

| Colonne           | Type        | Null | Défaut        | Clés                                   | Sensibilité | Description                                                                                                                                        |
| ----------------- | ----------- | ---- | ------------- | -------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | bigint      | non  |               | PK                                     | Technique   | Identifiant unique de la ligne.                                                                                                                    |
| `installation_id` | uuid        | non  |               | FK → app_installations.id              | Technique   | Installation concernée.                                                                                                                            |
| `organization_id` | uuid        | non  |               | FK → app_installations.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                                     |
| `event_type`      | text        | non  |               |                                        | Technique   | Type d'événement. Valeurs : installed, scopes_updated, activated, suspended, resumed, uninstalled, token_created, token_revoked, webhook_disabled. |
| `actor_user_id`   | uuid        | oui  |               | FK → users.id                          | Technique   | Utilisateur à l'origine de l'action.                                                                                                               |
| `details`         | jsonb       | non  | `'{}'::jsonb` |                                        | Technique   | Détails structurés minimisés.                                                                                                                      |
| `occurred_at`     | timestamptz | non  | `now()`       |                                        | Technique   | Date et heure de l'événement.                                                                                                                      |

**Clés étrangères**

- `app_installation_events_actor_user_id_fkey` : (actor_user_id) → users(id), suppression : NO ACTION
- `app_installation_events_installation_id_organization_id_fkey` : (installation_id, organization_id) → app_installations(id, organization_id), suppression : NO ACTION

**Contraintes de validité**

- `app_installation_events_details_check` : `CHECK (((jsonb_typeof(details) = 'object'::text) AND (pg_column_size(details) <= 8192)))`
- `app_installation_events_event_type_check` : `CHECK ((event_type = ANY (ARRAY['installed'::text, 'scopes_updated'::text, 'activated'::text, 'suspended'::text, 'resumed'::text, 'uninstalled'::text, 'token_created'::text, 'token_revoked'::text, 'webhook_disabled'::text])))`

**Index**

- `app_installation_events_idx` : `CREATE INDEX app_installation_events_idx ON public.app_installation_events USING btree (installation_id, occurred_at)`

**Triggers**

- `app_installation_events_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.

#### app_access_tokens

Jetons d'accès d'une installation, limités aux portées accordées. Seule l'empreinte est conservée.

| Colonne           | Type        | Null | Défaut              | Clés                                   | Sensibilité | Description                                                                      |
| ----------------- | ----------- | ---- | ------------------- | -------------------------------------- | ----------- | -------------------------------------------------------------------------------- |
| `id`              | uuid        | non  | `gen_random_uuid()` | PK                                     | Technique   | Identifiant unique de la ligne.                                                  |
| `installation_id` | uuid        | non  |                     | FK → app_installations.id              | Technique   | Installation concernée.                                                          |
| `organization_id` | uuid        | non  |                     | FK → app_installations.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.   |
| `kind`            | text        | non  |                     |                                        | Technique   | Catégorie de l'objet. Valeurs : offline, online, custom_app.                     |
| `token_hash`      | text        | non  |                     | UNIQUE                                 | Secret      | Empreinte du jeton. Secret.                                                      |
| `token_prefix`    | text        | non  |                     |                                        | Technique   | Début du jeton, affiché pour l'identifier. Ne permet pas de le reconstituer.     |
| `scopes`          | text[]      | non  |                     |                                        | Technique   | Portées d'accès accordées, sous-ensemble des portées accordées à l'installation. |
| `user_id`         | uuid        | oui  |                     | FK → users.id                          | Technique   | Utilisateur concerné.                                                            |
| `expires_at`      | timestamptz | oui  |                     |                                        | Technique   | Date d'expiration.                                                               |
| `last_used_at`    | timestamptz | oui  |                     |                                        | Technique   | Dernière utilisation.                                                            |
| `created_at`      | timestamptz | non  | `now()`             |                                        | Technique   | Date et heure de création.                                                       |
| `revoked_at`      | timestamptz | oui  |                     |                                        | Technique   | Date de révocation.                                                              |

**Clés étrangères**

- `app_access_tokens_installation_id_organization_id_fkey` : (installation_id, organization_id) → app_installations(id, organization_id), suppression : NO ACTION
- `app_access_tokens_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `app_access_tokens_kind_check` : `CHECK ((kind = ANY (ARRAY['offline'::text, 'online'::text, 'custom_app'::text])))`
- `app_access_tokens_online_shape` : `CHECK (((kind = 'online'::text) = ((user_id IS NOT NULL) AND (expires_at IS NOT NULL))))`
- `app_access_tokens_token_prefix_check` : `CHECK (((char_length(token_prefix) >= 6) AND (char_length(token_prefix) <= 12)))`

**Index**

- `app_access_tokens_installation_idx` : `CREATE INDEX app_access_tokens_installation_idx ON public.app_access_tokens USING btree (installation_id) WHERE (revoked_at IS NULL)`

**Triggers**

- `app_access_tokens_guard` : BEFORE INSERT OR UPDATE → `app_access_token_guard()` — Un jeton n'est émis que pour une installation active, dans la limite des portées accordées ; immuable.

#### oauth_authorization_codes

Codes d'autorisation OAuth de dix minutes au plus, avec PKCE obligatoire.

| Colonne                 | Type        | Null | Défaut              | Clés                  | Sensibilité | Description                                                                      |
| ----------------------- | ----------- | ---- | ------------------- | --------------------- | ----------- | -------------------------------------------------------------------------------- |
| `id`                    | uuid        | non  | `gen_random_uuid()` | PK                    | Technique   | Identifiant unique de la ligne.                                                  |
| `app_id`                | uuid        | non  |                     | FK → app_listings.id  | Technique   | Application concernée.                                                           |
| `organization_id`       | uuid        | non  |                     | FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.   |
| `user_id`               | uuid        | non  |                     | FK → users.id         | Technique   | Utilisateur concerné.                                                            |
| `code_hash`             | text        | non  |                     | UNIQUE                | Secret      | Empreinte du code. Secret.                                                       |
| `redirect_uri`          | text        | non  |                     |                       | Technique   | Adresse de redirection de cette demande, HTTPS.                                  |
| `scopes`                | text[]      | non  |                     |                       | Technique   | Portées d'accès accordées, sous-ensemble des portées accordées à l'installation. |
| `code_challenge`        | text        | non  |                     |                       | Technique   | Défi PKCE dérivé du secret du client.                                            |
| `code_challenge_method` | text        | non  | `'S256'::text`      |                       | Technique   | Méthode PKCE. Seule S256 est acceptée.                                           |
| `created_at`            | timestamptz | non  | `now()`             |                       | Technique   | Date et heure de création.                                                       |
| `expires_at`            | timestamptz | non  |                     |                       | Technique   | Date d'expiration.                                                               |
| `consumed_at`           | timestamptz | oui  |                     |                       | Technique   | Date d'utilisation du code, qui le rend inutilisable.                            |

**Clés étrangères**

- `oauth_authorization_codes_app_id_fkey` : (app_id) → app_listings(id), suppression : NO ACTION
- `oauth_authorization_codes_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `oauth_authorization_codes_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `oauth_authorization_codes_code_challenge_check` : `CHECK (((char_length(code_challenge) >= 43) AND (char_length(code_challenge) <= 128)))`
- `oauth_authorization_codes_code_challenge_method_check` : `CHECK ((code_challenge_method = 'S256'::text))`
- `oauth_authorization_codes_redirect_uri_check` : `CHECK ((redirect_uri ~ '^https://[^@/]+(/\|$)'::text))`
- `oauth_authorization_codes_short_lived` : `CHECK (((expires_at > created_at) AND (expires_at <= (created_at + '00:10:00'::interval))))`

**Index**

- `oauth_authorization_codes_expiry_idx` : `CREATE INDEX oauth_authorization_codes_expiry_idx ON public.oauth_authorization_codes USING btree (expires_at) WHERE (consumed_at IS NULL)`

#### webhook_topics

Sujets d'événement auxquels une application peut s'abonner, avec la portée requise.

| Colonne           | Type | Null | Défaut            | Clés                 | Sensibilité | Description                                                       |
| ----------------- | ---- | ---- | ----------------- | -------------------- | ----------- | ----------------------------------------------------------------- |
| `code`            | text | non  |                   | PK                   | Technique   | Code court stable, utilisé dans les échanges et la configuration. |
| `description`     | text | non  |                   |                      | Technique   | Texte descriptif.                                                 |
| `required_scope`  | text | oui  |                   | FK → api_scopes.code | Technique   | Portée nécessaire pour s'abonner à ce sujet.                      |
| `payload_version` | text | non  | `'2026-10'::text` |                      | Technique   | Version du format de la charge utile.                             |

**Clés étrangères**

- `webhook_topics_required_scope_fkey` : (required_scope) → api_scopes(code), suppression : NO ACTION

**Contraintes de validité**

- `webhook_topics_code_check` : `CHECK ((code ~ '^[a-z_]+/[a-z_]+$'::text))`

#### webhook_subscriptions

Abonnements d'une organisation ou d'une installation à un sujet d'événement, vers une adresse HTTPS publique. Désactivés après des échecs répétés.

| Colonne                | Type        | Null | Défaut              | Clés                                                                                                                                           | Sensibilité | Description                                                                                      |
| ---------------------- | ----------- | ---- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| `id`                   | uuid        | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, organization_id)                                                                                                              | Technique   | Identifiant unique de la ligne.                                                                  |
| `organization_id`      | uuid        | non  |                     | FK → app_installations.organization_id<br>FK → organizations.id<br>UNIQUE(id, organization_id)<br>UNIQUE(organization_id, topic, endpoint_url) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                   |
| `installation_id`      | uuid        | oui  |                     | FK → app_installations.id                                                                                                                      | Technique   | Installation concernée.                                                                          |
| `topic`                | text        | non  |                     | FK → webhook_topics.code<br>UNIQUE(organization_id, topic, endpoint_url)                                                                       | Technique   | Sujet de l'événement, sous la forme ressource/action.                                            |
| `endpoint_url`         | text        | non  |                     | UNIQUE(organization_id, topic, endpoint_url)                                                                                                   | Technique   | Adresse HTTPS publique qui reçoit les livraisons. Les adresses locales ou privées sont refusées. |
| `secret_reference`     | text        | non  |                     |                                                                                                                                                | Secret      | Nom du secret dans le gestionnaire de secrets. Jamais la valeur.                                 |
| `api_version`          | text        | non  | `'2026-10'::text`   |                                                                                                                                                | Technique   | Version de l'API ciblée par l'abonnement.                                                        |
| `is_active`            | boolean     | non  | `true`              |                                                                                                                                                | Technique   | Vrai si l'élément est utilisable.                                                                |
| `failure_threshold`    | smallint    | non  | `8`                 |                                                                                                                                                | Technique   | Nombre d'échecs consécutifs qui désactive l'abonnement.                                          |
| `consecutive_failures` | integer     | non  | `0`                 |                                                                                                                                                | Technique   | Échecs consécutifs depuis le dernier succès.                                                     |
| `disabled_at`          | timestamptz | oui  |                     |                                                                                                                                                | Technique   | Date de désactivation.                                                                           |
| `disabled_reason`      | text        | oui  |                     |                                                                                                                                                | Technique   | Motif de désactivation.                                                                          |
| `created_at`           | timestamptz | non  | `now()`             |                                                                                                                                                | Technique   | Date et heure de création.                                                                       |

**Clés étrangères**

- `webhook_subscriptions_installation_id_organization_id_fkey` : (installation_id, organization_id) → app_installations(id, organization_id), suppression : NO ACTION
- `webhook_subscriptions_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `webhook_subscriptions_topic_fkey` : (topic) → webhook_topics(code), suppression : NO ACTION

**Unicité composite**

- `webhook_subscriptions_id_organization_id_key` : (id, organization_id)
- `webhook_subscriptions_organization_id_topic_endpoint_url_key` : (organization_id, topic, endpoint_url)

**Contraintes de validité**

- `webhook_subscriptions_consecutive_failures_check` : `CHECK ((consecutive_failures >= 0))`
- `webhook_subscriptions_disabled_trace` : `CHECK ((is_active = (disabled_at IS NULL)))`
- `webhook_subscriptions_endpoint_url_check` : `CHECK (((endpoint_url ~ '^https://[^@/[:space:]]+(/[^[:space:]]*)?$'::text) AND (endpoint_url !~* '^https://(localhost\|127\.\|10\.\|0\.\|169\.254\.\|192\.168\.\|172\.(1[6-9]\|2[0-9]\|3[01])\.\|\[)'::text)))`
- `webhook_subscriptions_failure_threshold_check` : `CHECK ((failure_threshold >= 1))`

**Index**

- `webhook_subscriptions_installation_idx` : `CREATE INDEX webhook_subscriptions_installation_idx ON public.webhook_subscriptions USING btree (installation_id) WHERE (installation_id IS NOT NULL)`
- `webhook_subscriptions_topic_idx` : `CREATE INDEX webhook_subscriptions_topic_idx ON public.webhook_subscriptions USING btree (organization_id, topic) WHERE is_active`

**Triggers**

- `webhook_subscriptions_guard` : BEFORE INSERT OR UPDATE OF topic, installation_id → `webhook_subscription_guard()` — Un abonnement exige la portée du sujet et une installation active.

#### webhook_deliveries

Livraisons de webhook avec reprises et attente exponentielle. Le contenu est immuable.

| Colonne            | Type        | Null | Défaut            | Clés                                                               | Sensibilité | Description                                                                                                                  |
| ------------------ | ----------- | ---- | ----------------- | ------------------------------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `id`               | bigint      | non  |                   | PK                                                                 | Technique   | Identifiant unique de la ligne.                                                                                              |
| `subscription_id`  | uuid        | non  |                   | FK → webhook_subscriptions.id<br>UNIQUE(subscription_id, event_id) | Technique   | Abonnement concerné.                                                                                                         |
| `organization_id`  | uuid        | non  |                   | FK → webhook_subscriptions.organization_id                         | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                               |
| `topic`            | text        | non  |                   | FK → webhook_topics.code                                           | Technique   | Sujet de l'événement, sous la forme ressource/action.                                                                        |
| `event_id`         | uuid        | non  |                   | UNIQUE(subscription_id, event_id)                                  | Technique   | Identifiant de l'événement métier, commun à toutes les livraisons de cet événement.                                          |
| `payload`          | jsonb       | non  |                   |                                                                    | Technique   | Contenu minimisé de l'événement, de taille bornée.                                                                           |
| `status`           | text        | non  | `'pending'::text` |                                                                    | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : pending, delivered, failed, abandoned. |
| `attempts`         | smallint    | non  | `0`               |                                                                    | Technique   | Nombre de tentatives déjà effectuées.                                                                                        |
| `next_attempt_at`  | timestamptz | non  | `now()`           |                                                                    | Technique   | Date de la prochaine tentative d'envoi.                                                                                      |
| `last_http_status` | integer     | oui  |                   |                                                                    | Technique   | Dernier code HTTP reçu.                                                                                                      |
| `last_error`       | text        | oui  |                   |                                                                    | Technique   | Dernier message d'erreur, tronqué.                                                                                           |
| `delivered_at`     | timestamptz | oui  |                   |                                                                    | Technique   | Date de livraison réussie.                                                                                                   |
| `created_at`       | timestamptz | non  | `now()`           |                                                                    | Technique   | Date et heure de création.                                                                                                   |

**Clés étrangères**

- `webhook_deliveries_subscription_id_organization_id_fkey` : (subscription_id, organization_id) → webhook_subscriptions(id, organization_id), suppression : NO ACTION
- `webhook_deliveries_topic_fkey` : (topic) → webhook_topics(code), suppression : NO ACTION

**Unicité composite**

- `webhook_deliveries_subscription_id_event_id_key` : (subscription_id, event_id)

**Contraintes de validité**

- `webhook_deliveries_attempts_check` : `CHECK ((attempts >= 0))`
- `webhook_deliveries_delivered_date` : `CHECK (((status = 'delivered'::text) = (delivered_at IS NOT NULL)))`
- `webhook_deliveries_last_http_status_check` : `CHECK (((last_http_status IS NULL) OR ((last_http_status >= 100) AND (last_http_status <= 599))))`
- `webhook_deliveries_payload_check` : `CHECK (((jsonb_typeof(payload) = 'object'::text) AND (pg_column_size(payload) <= 65536)))`
- `webhook_deliveries_status_check` : `CHECK ((status = ANY (ARRAY['pending'::text, 'delivered'::text, 'failed'::text, 'abandoned'::text])))`

**Index**

- `webhook_deliveries_queue_idx` : `CREATE INDEX webhook_deliveries_queue_idx ON public.webhook_deliveries USING btree (next_attempt_at) WHERE (status = ANY (ARRAY['pending'::text, 'failed'::text]))`
- `webhook_deliveries_subscription_idx` : `CREATE INDEX webhook_deliveries_subscription_idx ON public.webhook_deliveries USING btree (subscription_id, created_at DESC)`

**Triggers**

- `webhook_deliveries_guard` : BEFORE DELETE OR UPDATE → `webhook_delivery_guard()` — Contenu d'une livraison immuable, suppression refusée.

#### metafield_definitions

Définitions de champs personnalisés par type de ressource, avec type de valeur et niveau d'accès.

| Colonne           | Type        | Null | Défaut                   | Clés                                                                         | Sensibilité | Description                                                                                                                                                                                       |
| ----------------- | ----------- | ---- | ------------------------ | ---------------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`              | uuid        | non  | `gen_random_uuid()`      | PK                                                                           | Technique   | Identifiant unique de la ligne.                                                                                                                                                                   |
| `organization_id` | uuid        | oui  |                          | FK → organizations.id<br>UNIQUE(organization_id, owner_type, namespace, key) | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                                                                                    |
| `app_id`          | uuid        | oui  |                          | FK → app_listings.id                                                         | Technique   | Application concernée.                                                                                                                                                                            |
| `owner_type`      | text        | non  |                          | UNIQUE(organization_id, owner_type, namespace, key)                          | Technique   | Type de ressource qui porte la valeur. Valeurs : organization, accounting_entry, invoice, business_party, declaration_case, catalog_item, employee.                                               |
| `namespace`       | text        | non  |                          | UNIQUE(organization_id, owner_type, namespace, key)                          | Technique   | Espace de noms du champ, propre à son éditeur.                                                                                                                                                    |
| `key`             | text        | non  |                          | UNIQUE(organization_id, owner_type, namespace, key)                          | Technique   | Clé du champ dans son espace de noms.                                                                                                                                                             |
| `name`            | text        | non  |                          |                                                                              | Technique   | Nom ou libellé.                                                                                                                                                                                   |
| `description`     | text        | oui  |                          |                                                                              | Technique   | Texte descriptif.                                                                                                                                                                                 |
| `value_type`      | text        | non  |                          |                                                                              | Technique   | Type de valeur du métachamp : single_line_text, number_integer, number_decimal, boolean, date, url ou json. Valeurs : single_line_text, number_integer, number_decimal, boolean, date, url, json. |
| `validations`     | jsonb       | non  | `'{}'::jsonb`            |                                                                              | Technique   | Règles de validation propres au type, structurées.                                                                                                                                                |
| `access`          | text        | non  | `'merchant_write'::text` |                                                                              | Technique   | Niveau d'accès : privé, application propriétaire, lecture ou écriture par l'organisation. Valeurs : private, owner_app, merchant_read, merchant_write.                                            |
| `created_at`      | timestamptz | non  | `now()`                  |                                                                              | Technique   | Date et heure de création.                                                                                                                                                                        |

**Clés étrangères**

- `metafield_definitions_app_id_fkey` : (app_id) → app_listings(id), suppression : NO ACTION
- `metafield_definitions_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `metafield_definitions_organization_id_owner_type_namespace__key` : (organization_id, owner_type, namespace, key)

**Contraintes de validité**

- `metafield_definitions_access_check` : `CHECK ((access = ANY (ARRAY['private'::text, 'owner_app'::text, 'merchant_read'::text, 'merchant_write'::text])))`
- `metafield_definitions_key_check` : `CHECK ((key ~ '^[a-z][a-z0-9_]{1,40}$'::text))`
- `metafield_definitions_namespace_check` : `CHECK ((namespace ~ '^[a-z][a-z0-9_]{1,40}$'::text))`
- `metafield_definitions_owner_type_check` : `CHECK ((owner_type = ANY (ARRAY['organization'::text, 'accounting_entry'::text, 'invoice'::text, 'business_party'::text, 'declaration_case'::text, 'catalog_item'::text, 'employee'::text])))`
- `metafield_definitions_validations_check` : `CHECK ((jsonb_typeof(validations) = 'object'::text))`
- `metafield_definitions_value_type_check` : `CHECK ((value_type = ANY (ARRAY['single_line_text'::text, 'number_integer'::text, 'number_decimal'::text, 'boolean'::text, 'date'::text, 'url'::text, 'json'::text])))`

**Index**

- `metafield_definitions_org_idx` : `CREATE INDEX metafield_definitions_org_idx ON public.metafield_definitions USING btree (organization_id, owner_type)`

#### metafield_values

Valeurs des champs personnalisés pour une ressource d'une organisation. Type et existence de la ressource vérifiés à l'écriture.

| Colonne           | Type        | Null | Défaut              | Clés                                                             | Sensibilité | Description                                                                    |
| ----------------- | ----------- | ---- | ------------------- | ---------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------ |
| `id`              | uuid        | non  | `gen_random_uuid()` | PK                                                               | Technique   | Identifiant unique de la ligne.                                                |
| `organization_id` | uuid        | non  |                     | FK → organizations.id                                            | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations. |
| `definition_id`   | uuid        | non  |                     | FK → metafield_definitions.id<br>UNIQUE(definition_id, owner_id) | Technique   | Définition du champ.                                                           |
| `owner_id`        | uuid        | non  |                     | UNIQUE(definition_id, owner_id)                                  | Technique   | Identifiant de la ressource qui porte la valeur.                               |
| `value`           | jsonb       | non  |                     |                                                                  | Technique   | Valeur du métachamp, conforme au type déclaré dans metafield_definitions.      |
| `created_at`      | timestamptz | non  | `now()`             |                                                                  | Technique   | Date et heure de création.                                                     |
| `updated_at`      | timestamptz | non  | `now()`             |                                                                  | Technique   | Date et heure de la dernière modification.                                     |

**Clés étrangères**

- `metafield_values_definition_id_fkey` : (definition_id) → metafield_definitions(id), suppression : NO ACTION
- `metafield_values_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Unicité composite**

- `metafield_values_definition_id_owner_id_key` : (definition_id, owner_id)

**Contraintes de validité**

- `metafield_values_value_check` : `CHECK ((pg_column_size(value) <= 16384))`

**Index**

- `metafield_values_owner_idx` : `CREATE INDEX metafield_values_owner_idx ON public.metafield_values USING btree (organization_id, owner_id)`

**Triggers**

- `metafield_values_guard` : BEFORE INSERT OR UPDATE OF value, owner_id, definition_id → `metafield_value_guard()` — Vérifie le type de la valeur, l'existence de la ressource et la cohérence d'organisation.
- `metafield_values_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.

#### extension_points

Emplacements de l'interface où une application peut ajouter un élément.

| Colonne       | Type | Null | Défaut | Clés | Sensibilité | Description                                                       |
| ------------- | ---- | ---- | ------ | ---- | ----------- | ----------------------------------------------------------------- |
| `code`        | text | non  |        | PK   | Technique   | Code court stable, utilisé dans les échanges et la configuration. |
| `surface`     | text | non  |        |      | Technique   | Zone de l'interface concernée.                                    |
| `description` | text | non  |        |      | Technique   | Texte descriptif.                                                 |

**Contraintes de validité**

- `extension_points_code_check` : `CHECK ((code ~ '^[a-z_]+(\.[a-z_]+)+$'::text))`

#### app_extensions

Éléments d'interface fournis par une version d'application à un emplacement donné.

| Colonne           | Type    | Null | Défaut              | Clés                                                   | Sensibilité | Description                                                      |
| ----------------- | ------- | ---- | ------------------- | ------------------------------------------------------ | ----------- | ---------------------------------------------------------------- |
| `id`              | uuid    | non  | `gen_random_uuid()` | PK                                                     | Technique   | Identifiant unique de la ligne.                                  |
| `app_version_id`  | uuid    | non  |                     | FK → app_versions.id<br>UNIQUE(app_version_id, handle) | Technique   | Version de l'application installée.                              |
| `extension_point` | text    | non  |                     | FK → extension_points.code                             | Technique   | Emplacement d'interface visé.                                    |
| `handle`          | text    | non  |                     | UNIQUE(app_version_id, handle)                         | Technique   | Identifiant court de l'élément dans la version de l'application. |
| `title`           | text    | non  |                     |                                                        | Technique   | Titre affiché.                                                   |
| `target_url`      | text    | non  |                     |                                                        | Technique   | Adresse HTTPS chargée dans l'emplacement d'interface.            |
| `config`          | jsonb   | non  | `'{}'::jsonb`       |                                                        | Technique   | Configuration structurée de l'élément, de taille bornée.         |
| `is_active`       | boolean | non  | `true`              |                                                        | Technique   | Vrai si l'élément est utilisable.                                |

**Clés étrangères**

- `app_extensions_app_version_id_fkey` : (app_version_id) → app_versions(id), suppression : NO ACTION
- `app_extensions_extension_point_fkey` : (extension_point) → extension_points(code), suppression : NO ACTION

**Unicité composite**

- `app_extensions_app_version_id_handle_key` : (app_version_id, handle)

**Contraintes de validité**

- `app_extensions_config_check` : `CHECK (((jsonb_typeof(config) = 'object'::text) AND (pg_column_size(config) <= 8192)))`
- `app_extensions_handle_check` : `CHECK ((handle ~ '^[a-z0-9-]{2,60}$'::text))`
- `app_extensions_target_url_check` : `CHECK ((target_url ~ '^https://[^@/]+(/\|$)'::text))`
- `app_extensions_title_check` : `CHECK ((char_length(title) <= 80))`

**Index**

- `app_extensions_point_idx` : `CREATE INDEX app_extensions_point_idx ON public.app_extensions USING btree (extension_point) WHERE is_active`

#### app_plans

Offres tarifaires d'une application payante.

| Colonne            | Type          | Null | Défaut              | Clés                                                               | Sensibilité | Description                                                         |
| ------------------ | ------------- | ---- | ------------------- | ------------------------------------------------------------------ | ----------- | ------------------------------------------------------------------- |
| `id`               | uuid          | non  | `gen_random_uuid()` | PK<br>UNIQUE(id, app_id)                                           | Technique   | Identifiant unique de la ligne.                                     |
| `app_id`           | uuid          | non  |                     | FK → app_listings.id<br>UNIQUE(app_id, code)<br>UNIQUE(id, app_id) | Technique   | Application concernée.                                              |
| `code`             | text          | non  |                     | UNIQUE(app_id, code)                                               | Technique   | Code court stable, utilisé dans les échanges et la configuration.   |
| `name`             | text          | non  |                     |                                                                    | Technique   | Nom ou libellé.                                                     |
| `amount`           | numeric(18,2) | non  |                     |                                                                    | Financière  | Montant en devise de la ligne, NUMERIC(18,2).                       |
| `currency`         | char(3)       | non  |                     | FK → currencies.code                                               | Technique   | Devise du montant (code ISO 4217).                                  |
| `billing_interval` | text          | non  |                     |                                                                    | Technique   | Périodicité de la facturation. Valeurs : one_time, monthly, annual. |
| `trial_days`       | smallint      | non  | `0`                 |                                                                    | Technique   | Jours d'essai gratuit.                                              |
| `is_active`        | boolean       | non  | `true`              |                                                                    | Technique   | Vrai si l'élément est utilisable.                                   |

**Clés étrangères**

- `app_plans_app_id_fkey` : (app_id) → app_listings(id), suppression : NO ACTION
- `app_plans_currency_fkey` : (currency) → currencies(code), suppression : NO ACTION

**Unicité composite**

- `app_plans_app_id_code_key` : (app_id, code)
- `app_plans_id_app_id_key` : (id, app_id)

**Contraintes de validité**

- `app_plans_amount_check` : `CHECK ((amount >= (0)::numeric))`
- `app_plans_billing_interval_check` : `CHECK ((billing_interval = ANY (ARRAY['one_time'::text, 'monthly'::text, 'annual'::text])))`
- `app_plans_code_check` : `CHECK ((code ~ '^[a-z0-9_-]{2,40}$'::text))`
- `app_plans_trial_days_check` : `CHECK (((trial_days >= 0) AND (trial_days <= 365)))`

#### app_subscriptions

Abonnement d'une installation à une offre. Un seul abonnement en cours par installation.

| Colonne              | Type        | Null | Défaut              | Clés                                   | Sensibilité | Description                                                                                                                |
| -------------------- | ----------- | ---- | ------------------- | -------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | uuid        | non  | `gen_random_uuid()` | PK                                     | Technique   | Identifiant unique de la ligne.                                                                                            |
| `installation_id`    | uuid        | non  |                     | FK → app_installations.id              | Technique   | Installation concernée.                                                                                                    |
| `organization_id`    | uuid        | non  |                     | FK → app_installations.organization_id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                             |
| `app_id`             | uuid        | non  |                     | FK → app_plans.app_id                  | Technique   | Application concernée.                                                                                                     |
| `plan_id`            | uuid        | non  |                     | FK → app_plans.id                      | Technique   | Plan comptable.                                                                                                            |
| `status`             | text        | non  | `'pending'::text`   |                                        | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : pending, active, cancelled, expired. |
| `started_at`         | timestamptz | oui  |                     |                                        | Technique   | Date de début.                                                                                                             |
| `trial_ends_at`      | timestamptz | oui  |                     |                                        | Technique   | Fin de l'essai gratuit.                                                                                                    |
| `current_period_end` | timestamptz | oui  |                     |                                        | Technique   | Fin de la période en cours.                                                                                                |
| `cancelled_at`       | timestamptz | oui  |                     |                                        | Technique   | Date d'annulation.                                                                                                         |
| `billing_reference`  | text        | oui  |                     |                                        | Technique   | Référence de facturation chez l'émetteur.                                                                                  |
| `created_at`         | timestamptz | non  | `now()`             |                                        | Technique   | Date et heure de création.                                                                                                 |

**Clés étrangères**

- `app_subscriptions_installation_id_organization_id_fkey` : (installation_id, organization_id) → app_installations(id, organization_id), suppression : NO ACTION
- `app_subscriptions_plan_id_app_id_fkey` : (plan_id, app_id) → app_plans(id, app_id), suppression : NO ACTION

**Contraintes de validité**

- `app_subscriptions_active_trace` : `CHECK (((status <> 'active'::text) OR ((started_at IS NOT NULL) AND (current_period_end IS NOT NULL))))`
- `app_subscriptions_cancel_trace` : `CHECK (((status = 'cancelled'::text) = (cancelled_at IS NOT NULL)))`
- `app_subscriptions_status_check` : `CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'cancelled'::text, 'expired'::text])))`

**Index**

- `app_subscriptions_live_key` : `CREATE UNIQUE INDEX app_subscriptions_live_key ON public.app_subscriptions USING btree (installation_id) WHERE (status = ANY (ARRAY['pending'::text, 'active'::text]))`

**Triggers**

- `app_subscriptions_guard` : BEFORE INSERT OR UPDATE OF installation_id, app_id → `app_subscription_guard()` — L'offre appartient à l'application installée.

### Fonctions

| Nom                          | Arguments                                                | Retour    | Appelable (backend) | Utilisée par (triggers)       | Description                                                                                                                 |
| ---------------------------- | -------------------------------------------------------- | --------- | ------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `app_access_token_guard`     | `—`                                                      | `trigger` | Non (trigger)       | `app_access_tokens_guard`     | Un jeton n'est émis que pour une installation active, dans la limite des portées accordées ; immuable.                      |
| `app_installation_cleanup`   | `—`                                                      | `trigger` | Non (trigger)       | `app_installations_cleanup`   | À la désinstallation : révoque les jetons, désactive les webhooks et publie app/uninstalled.                                |
| `app_installation_guard`     | `—`                                                      | `trigger` | Non (trigger)       | `app_installations_guard`     | Installation : application publiée, portées demandées, installateur autorisé, réservation aux propriétaires.                |
| `app_installation_history`   | `—`                                                      | `trigger` | Non (trigger)       | `app_installations_history`   | Historise l'installation, les changements de statut et de portées.                                                          |
| `app_subscription_guard`     | `—`                                                      | `trigger` | Non (trigger)       | `app_subscriptions_guard`     | L'offre appartient à l'application installée.                                                                               |
| `app_version_guard`          | `—`                                                      | `trigger` | Non (trigger)       | `app_versions_guard`          | Une version d'application ne demande que des portées et sujets connus, avec des adresses HTTPS ; immuable une fois publiée. |
| `metafield_owner_exists`     | `p_type text, p_organization uuid, p_owner uuid`         | `boolean` | Oui                 | —                             | Vérifie qu'une ressource existe dans l'organisation, depuis une liste fermée de tables.                                     |
| `metafield_value_guard`      | `—`                                                      | `trigger` | Non (trigger)       | `metafield_values_guard`      | Vérifie le type de la valeur, l'existence de la ressource et la cohérence d'organisation.                                   |
| `record_webhook_result`      | `p_delivery bigint, p_http_status integer, p_error text` | `text`    | Oui                 | —                             | Enregistre le résultat d'une livraison : succès, nouvel essai exponentiel, abandon, désactivation de l'abonnement.          |
| `webhook_delivery_guard`     | `—`                                                      | `trigger` | Non (trigger)       | `webhook_deliveries_guard`    | Contenu d'une livraison immuable, suppression refusée.                                                                      |
| `webhook_subscription_guard` | `—`                                                      | `trigger` | Non (trigger)       | `webhook_subscriptions_guard` | Un abonnement exige la portée du sujet et une installation active.                                                          |

## Audit, support, notifications, conformité et exploitation

### Tables

#### audit_events

Journal d'audit chaîné par empreintes et append-only. La vérification passe par verify_audit_chain().

| Colonne               | Type          | Null | Défaut        | Clés                      | Sensibilité | Description                                                                                                                                |
| --------------------- | ------------- | ---- | ------------- | ------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `id`                  | bigint        | non  |               | PK                        | Technique   | Identifiant unique de la ligne.                                                                                                            |
| `occurred_at`         | timestamptz   | non  | `now()`       |                           | Technique   | Date et heure de l'événement.                                                                                                              |
| `actor_type`          | actor_type    | non  |               |                           | Technique   | Nature de l'acteur : utilisateur, système, support, système externe ou application. Valeurs : user, system, support, external_system, app. |
| `actor_user_id`       | uuid          | oui  |               | FK → users.id             | Technique   | Utilisateur à l'origine de l'action.                                                                                                       |
| `organization_id`     | uuid          | oui  |               | FK → organizations.id     | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                                             |
| `action`              | text          | non  |               |                           | Technique   | Action tracée, au format domaine.verbe (par exemple accounting.entry_validated).                                                           |
| `object_type`         | text          | oui  |               |                           | Technique   | Type de l'objet concerné par l'action.                                                                                                     |
| `object_id`           | text          | oui  |               |                           | Technique   | Identifiant de l'objet concerné par l'action.                                                                                              |
| `outcome`             | audit_outcome | non  |               |                           | Technique   | Résultat de l'action : succès, refus ou échec. Valeurs : success, denied, failure.                                                         |
| `reason`              | text          | oui  |               |                           | Technique   | Motif.                                                                                                                                     |
| `correlation_id`      | uuid          | oui  |               |                           | Technique   | Identifiant de requête qui relie les traces d'un même traitement.                                                                          |
| `ip_address`          | inet          | oui  |               |                           | Personnelle | Adresse IP de l'acteur. Donnée personnelle.                                                                                                |
| `metadata`            | jsonb         | non  | `'{}'::jsonb` |                           | Minimisée   | Métadonnées minimisées, sans secret ni donnée sensible inutile.                                                                            |
| `prev_hash`           | bytea         | oui  |               |                           | Technique   | Empreinte : prev. Secret.                                                                                                                  |
| `row_hash`            | bytea         | oui  |               |                           | Technique   | Empreinte : row. Secret.                                                                                                                   |
| `app_installation_id` | uuid          | oui  |               | FK → app_installations.id | Technique   | Installation d'application à l'origine de l'action, pour l'attribution dans le journal d'audit.                                            |

**Clés étrangères**

- `audit_events_actor_user_id_fkey` : (actor_user_id) → users(id), suppression : NO ACTION
- `audit_events_app_installation_id_fkey` : (app_installation_id) → app_installations(id), suppression : NO ACTION
- `audit_events_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION

**Contraintes de validité**

- `audit_events_action_check` : `CHECK ((action ~ '^[a-z0-9_.]+$'::text))`
- `audit_events_app_actor` : `CHECK (((actor_type = 'app'::actor_type) = (app_installation_id IS NOT NULL)))`
- `audit_events_metadata_check` : `CHECK (((jsonb_typeof(metadata) = 'object'::text) AND (pg_column_size(metadata) <= 16384)))`
- `audit_events_object_pair` : `CHECK (((object_type IS NULL) = (object_id IS NULL)))`
- `audit_events_user_actor` : `CHECK (((actor_type <> ALL (ARRAY['user'::actor_type, 'support'::actor_type])) OR (actor_user_id IS NOT NULL)))`

**Index**

- `audit_events_actor_idx` : `CREATE INDEX audit_events_actor_idx ON public.audit_events USING btree (actor_user_id, occurred_at DESC) WHERE (actor_user_id IS NOT NULL)`
- `audit_events_app_idx` : `CREATE INDEX audit_events_app_idx ON public.audit_events USING btree (app_installation_id, occurred_at DESC) WHERE (app_installation_id IS NOT NULL)`
- `audit_events_correlation_idx` : `CREATE INDEX audit_events_correlation_idx ON public.audit_events USING btree (correlation_id) WHERE (correlation_id IS NOT NULL)`
- `audit_events_object_idx` : `CREATE INDEX audit_events_object_idx ON public.audit_events USING btree (object_type, object_id) WHERE (object_type IS NOT NULL)`
- `audit_events_org_idx` : `CREATE INDEX audit_events_org_idx ON public.audit_events USING btree (organization_id, occurred_at DESC) WHERE (organization_id IS NOT NULL)`
- `audit_events_time_brin_idx` : `CREATE INDEX audit_events_time_brin_idx ON public.audit_events USING brin (occurred_at)`

**Triggers**

- `audit_events_chain_insert` : BEFORE INSERT → `audit_events_chain()` — Chaîne chaque nouvelle ligne d'audit à la précédente sous verrou.
- `audit_events_no_truncate` : BEFORE TRUNCATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.
- `audit_events_no_update` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.

#### support_tickets

Demandes d'assistance. Les agents travaillent via v_support_tickets_masked, sans montants ni documents.

| Colonne             | Type            | Null | Défaut                                                        | Clés                  | Sensibilité | Description                                                                                                         |
| ------------------- | --------------- | ---- | ------------------------------------------------------------- | --------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------- |
| `id`                | uuid            | non  | `gen_random_uuid()`                                           | PK                    | Technique   | Identifiant unique de la ligne.                                                                                     |
| `ticket_number`     | text            | non  | `('SUP-'::text \|\| nextval('support_ticket_seq'::regclass))` | UNIQUE                | Technique   | Numéro lisible du ticket, par exemple SUP-1042.                                                                     |
| `requester_user_id` | uuid            | non  |                                                               | FK → users.id         | Technique   | Référence vers users(id).                                                                                           |
| `organization_id`   | uuid            | oui  |                                                               | FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.                                      |
| `category`          | text            | non  |                                                               |                       | Technique   | Catégorie.                                                                                                          |
| `subject`           | text            | non  |                                                               |                       | Technique   | Identifiant immuable du compte chez le provider OAuth (champ sub).                                                  |
| `priority`          | ticket_priority | non  | `'normal'::ticket_priority`                                   |                       | Technique   | Ordre d'essai ou d'importance. Les petites valeurs passent d'abord pour un routage. Valeurs : low, normal, high.    |
| `status`            | ticket_status   | non  | `'open'::ticket_status`                                       |                       | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : open, waiting_user, resolved. |
| `assigned_to`       | uuid            | oui  |                                                               | FK → users.id         | Technique   | Référence vers users(id).                                                                                           |
| `created_at`        | timestamptz     | non  | `now()`                                                       |                       | Technique   | Date et heure de création.                                                                                          |
| `updated_at`        | timestamptz     | non  | `now()`                                                       |                       | Technique   | Date et heure de la dernière modification.                                                                          |
| `resolved_at`       | timestamptz     | oui  |                                                               |                       | Technique   | Date de résolution.                                                                                                 |

**Clés étrangères**

- `support_tickets_assigned_to_fkey` : (assigned_to) → users(id), suppression : NO ACTION
- `support_tickets_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `support_tickets_requester_user_id_fkey` : (requester_user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `support_tickets_resolution` : `CHECK (((status = 'resolved'::ticket_status) = (resolved_at IS NOT NULL)))`
- `support_tickets_subject_check` : `CHECK (((char_length(btrim(subject)) >= 3) AND (char_length(btrim(subject)) <= 250)))`

**Index**

- `support_tickets_assignee_idx` : `CREATE INDEX support_tickets_assignee_idx ON public.support_tickets USING btree (assigned_to) WHERE (assigned_to IS NOT NULL)`
- `support_tickets_queue_idx` : `CREATE INDEX support_tickets_queue_idx ON public.support_tickets USING btree (status, priority, created_at)`
- `support_tickets_requester_idx` : `CREATE INDEX support_tickets_requester_idx ON public.support_tickets USING btree (requester_user_id)`

**Triggers**

- `support_tickets_set_updated_at` : BEFORE UPDATE → `set_updated_at()` — Met à jour updated_at à chaque modification.
- `support_tickets_transition` : BEFORE UPDATE → `enforce_state_transition()` — Refuse un changement d'état absent de la table state_transitions.

#### support_ticket_messages

Échanges d'un ticket, notes internes comprises. Append-only.

| Colonne          | Type        | Null | Défaut              | Clés                    | Sensibilité | Description                                        |
| ---------------- | ----------- | ---- | ------------------- | ----------------------- | ----------- | -------------------------------------------------- |
| `id`             | uuid        | non  | `gen_random_uuid()` | PK                      | Technique   | Identifiant unique de la ligne.                    |
| `ticket_id`      | uuid        | non  |                     | FK → support_tickets.id | Technique   | Référence vers support_tickets(id).                |
| `author_user_id` | uuid        | non  |                     | FK → users.id           | Technique   | Référence vers users(id).                          |
| `body`           | text        | non  |                     |                         | Technique   | Contenu du message.                                |
| `is_internal`    | boolean     | non  | `false`             |                         | Technique   | Vrai pour une note visible du personnel seulement. |
| `created_at`     | timestamptz | non  | `now()`             |                         | Technique   | Date et heure de création.                         |

**Clés étrangères**

- `support_ticket_messages_author_user_id_fkey` : (author_user_id) → users(id), suppression : NO ACTION
- `support_ticket_messages_ticket_id_fkey` : (ticket_id) → support_tickets(id), suppression : NO ACTION

**Contraintes de validité**

- `support_ticket_messages_body_check` : `CHECK (((char_length(btrim(body)) >= 1) AND (char_length(btrim(body)) <= 5000)))`

**Index**

- `support_ticket_messages_ticket_idx` : `CREATE INDEX support_ticket_messages_ticket_idx ON public.support_ticket_messages USING btree (ticket_id, created_at)`

**Triggers**

- `support_ticket_messages_append_only` : BEFORE DELETE OR UPDATE → `reject_mutation()` — Refuse toute modification ou suppression : sert aux tables en ajout seul.

#### notifications

Notification destinée à un utilisateur. Stocke un type et des paramètres, pas le texte, pour la traduction.

| Colonne               | Type        | Null | Défaut              | Clés                  | Sensibilité | Description                                                                                |
| --------------------- | ----------- | ---- | ------------------- | --------------------- | ----------- | ------------------------------------------------------------------------------------------ |
| `id`                  | uuid        | non  | `gen_random_uuid()` | PK                    | Technique   | Identifiant unique de la ligne.                                                            |
| `user_id`             | uuid        | non  |                     | FK → users.id         | Technique   | Utilisateur concerné.                                                                      |
| `organization_id`     | uuid        | oui  |                     | FK → organizations.id | Technique   | Organisation propriétaire de la ligne. Sert à l'isolation entre organisations.             |
| `type`                | text        | non  |                     |                       | Technique   | Type de la notification, au format domaine.événement. Sert à choisir le modèle de message. |
| `params`              | jsonb       | non  | `'{}'::jsonb`       |                       | Technique   | Paramètres de substitution du message, à traduire côté interface.                          |
| `related_object_type` | text        | oui  |                     |                       | Technique   | Type de la ressource liée.                                                                 |
| `related_object_id`   | uuid        | oui  |                     |                       | Technique   | Identifiant de la ressource liée.                                                          |
| `created_at`          | timestamptz | non  | `now()`             |                       | Technique   | Date et heure de création.                                                                 |
| `read_at`             | timestamptz | oui  |                     |                       | Technique   | Date et heure : read.                                                                      |

**Clés étrangères**

- `notifications_organization_id_fkey` : (organization_id) → organizations(id), suppression : NO ACTION
- `notifications_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `notifications_params_check` : `CHECK ((jsonb_typeof(params) = 'object'::text))`
- `notifications_related_pair` : `CHECK (((related_object_type IS NULL) = (related_object_id IS NULL)))`
- `notifications_type_check` : `CHECK ((type ~ '^[a-z0-9_.]+$'::text))`

**Index**

- `notifications_unread_idx` : `CREATE INDEX notifications_unread_idx ON public.notifications USING btree (user_id, created_at DESC) WHERE (read_at IS NULL)`
- `notifications_user_idx` : `CREATE INDEX notifications_user_idx ON public.notifications USING btree (user_id, created_at DESC)`

#### notification_deliveries

Envois par canal avec reprise. Le destinataire est résolu à l'envoi, aucune coordonnée n'est dupliquée.

| Colonne               | Type                 | Null | Défaut                      | Clés                                                      | Sensibilité | Description                                                                                                            |
| --------------------- | -------------------- | ---- | --------------------------- | --------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------- |
| `id`                  | uuid                 | non  | `gen_random_uuid()`         | PK                                                        | Technique   | Identifiant unique de la ligne.                                                                                        |
| `notification_id`     | uuid                 | non  |                             | FK → notifications.id<br>UNIQUE(notification_id, channel) | Technique   | Référence vers notifications(id).                                                                                      |
| `channel`             | notification_channel | non  |                             | UNIQUE(notification_id, channel)                          | Technique   | Canal de diffusion. Valeurs : in_app, email, sms, push.                                                                |
| `status`              | delivery_status      | non  | `'queued'::delivery_status` |                                                           | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : queued, sent, failed, cancelled. |
| `attempts`            | integer              | non  | `0`                         |                                                           | Technique   | Nombre de tentatives déjà effectuées.                                                                                  |
| `next_attempt_at`     | timestamptz          | non  | `now()`                     |                                                           | Technique   | Date de la prochaine tentative d'envoi.                                                                                |
| `last_error`          | text                 | oui  |                             |                                                           | Technique   | Dernier message d'erreur, tronqué.                                                                                     |
| `provider_message_id` | text                 | oui  |                             |                                                           | Technique   | Identifiant du message chez le fournisseur d'envoi.                                                                    |
| `created_at`          | timestamptz          | non  | `now()`                     |                                                           | Technique   | Date et heure de création.                                                                                             |
| `sent_at`             | timestamptz          | oui  |                             |                                                           | Technique   | Date d'envoi.                                                                                                          |

**Clés étrangères**

- `notification_deliveries_notification_id_fkey` : (notification_id) → notifications(id), suppression : NO ACTION

**Unicité composite**

- `notification_deliveries_notification_id_channel_key` : (notification_id, channel)

**Contraintes de validité**

- `notification_deliveries_attempts_check` : `CHECK ((attempts >= 0))`
- `notification_deliveries_sent_date` : `CHECK (((status = 'sent'::delivery_status) = (sent_at IS NOT NULL)))`

**Index**

- `notification_deliveries_queue_idx` : `CREATE INDEX notification_deliveries_queue_idx ON public.notification_deliveries USING btree (next_attempt_at) WHERE (status = 'queued'::delivery_status)`

#### notification_preferences

Choix de l'utilisateur par type d'événement et par canal.

| Colonne      | Type                 | Null | Défaut  | Clés                | Sensibilité | Description                                             |
| ------------ | -------------------- | ---- | ------- | ------------------- | ----------- | ------------------------------------------------------- |
| `user_id`    | uuid                 | non  |         | FK → users.id<br>PK | Technique   | Utilisateur concerné.                                   |
| `event_type` | text                 | non  |         | PK                  | Technique   | Type d'événement.                                       |
| `channel`    | notification_channel | non  |         | PK                  | Technique   | Canal de diffusion. Valeurs : in_app, email, sms, push. |
| `is_enabled` | boolean              | non  | `true`  |                     | Technique   | Vrai si l'élément est activé.                           |
| `updated_at` | timestamptz          | non  | `now()` |                     | Technique   | Date et heure de la dernière modification.              |

**Clés étrangères**

- `notification_preferences_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `notification_preferences_event_type_check` : `CHECK ((event_type ~ '^[a-z0-9_.]+$'::text))`

#### message_templates

Modèles de message versionnés et traduits par canal et par langue.

| Colonne      | Type                 | Null | Défaut              | Clés                                                        | Sensibilité | Description                                                        |
| ------------ | -------------------- | ---- | ------------------- | ----------------------------------------------------------- | ----------- | ------------------------------------------------------------------ |
| `id`         | uuid                 | non  | `gen_random_uuid()` | PK                                                          | Technique   | Identifiant unique de la ligne.                                    |
| `code`       | text                 | non  |                     | UNIQUE(code, channel, locale, version)                      | Technique   | Code court stable, utilisé dans les échanges et la configuration.  |
| `channel`    | notification_channel | non  |                     | UNIQUE(code, channel, locale, version)                      | Technique   | Canal de diffusion. Valeurs : in_app, email, sms, push.            |
| `locale`     | text                 | non  |                     | FK → locales.code<br>UNIQUE(code, channel, locale, version) | Technique   | Langue (code ISO 639).                                             |
| `version`    | integer              | non  | `1`                 | UNIQUE(code, channel, locale, version)                      | Technique   | Numéro de version.                                                 |
| `subject`    | text                 | oui  |                     |                                                             | Technique   | Identifiant immuable du compte chez le provider OAuth (champ sub). |
| `body`       | text                 | non  |                     |                                                             | Technique   | Contenu du message.                                                |
| `is_active`  | boolean              | non  | `false`             |                                                             | Technique   | Vrai si l'élément est utilisable.                                  |
| `created_at` | timestamptz          | non  | `now()`             |                                                             | Technique   | Date et heure de création.                                         |

**Clés étrangères**

- `message_templates_locale_fkey` : (locale) → locales(code), suppression : NO ACTION

**Unicité composite**

- `message_templates_code_channel_locale_version_key` : (code, channel, locale, version)

**Contraintes de validité**

- `message_templates_body_check` : `CHECK ((char_length(btrim(body)) > 0))`
- `message_templates_code_check` : `CHECK ((code ~ '^[a-z0-9_.]+$'::text))`
- `message_templates_version_check` : `CHECK ((version > 0))`

**Index**

- `message_templates_active_key` : `CREATE UNIQUE INDEX message_templates_active_key ON public.message_templates USING btree (code, channel, locale) WHERE is_active`

#### outbox_events

File transactionnelle d'événements à publier (notifications, transmissions). dedupe_key évite les doublons.

| Colonne          | Type        | Null | Défaut  | Clés   | Sensibilité | Description                                                                  |
| ---------------- | ----------- | ---- | ------- | ------ | ----------- | ---------------------------------------------------------------------------- |
| `id`             | bigint      | non  |         | PK     | Technique   | Identifiant unique de la ligne.                                              |
| `aggregate_type` | text        | non  |         |        | Technique   | Type de la ressource concernée par l'événement.                              |
| `aggregate_id`   | text        | non  |         |        | Technique   | Identifiant de la ressource concernée par l'événement.                       |
| `event_type`     | text        | non  |         |        | Technique   | Type d'événement.                                                            |
| `dedupe_key`     | text        | oui  |         | UNIQUE | Technique   | Clé qui empêche de publier deux fois le même événement dans une transaction. |
| `payload`        | jsonb       | non  |         |        | Technique   | Contenu minimisé de l'événement, de taille bornée.                           |
| `created_at`     | timestamptz | non  | `now()` |        | Technique   | Date et heure de création.                                                   |
| `available_at`   | timestamptz | non  | `now()` |        | Technique   | Date et heure : available.                                                   |
| `published_at`   | timestamptz | oui  |         |        | Technique   | Date de publication.                                                         |
| `attempts`       | integer     | non  | `0`     |        | Technique   | Nombre de tentatives déjà effectuées.                                        |
| `last_error`     | text        | oui  |         |        | Technique   | Dernier message d'erreur, tronqué.                                           |

**Contraintes de validité**

- `outbox_events_attempts_check` : `CHECK ((attempts >= 0))`
- `outbox_events_event_type_check` : `CHECK ((event_type ~ '^[a-z0-9_.]+$'::text))`
- `outbox_events_payload_check` : `CHECK ((jsonb_typeof(payload) = 'object'::text))`

**Index**

- `outbox_events_pending_idx` : `CREATE INDEX outbox_events_pending_idx ON public.outbox_events USING btree (available_at) WHERE (published_at IS NULL)`

#### api_idempotency_keys

Clés d'idempotence des requêtes d'écriture de l'API, avec réponse mémorisée jusqu'à expiration.

| Colonne               | Type        | Null | Défaut  | Clés                | Sensibilité | Description                                                                                 |
| --------------------- | ----------- | ---- | ------- | ------------------- | ----------- | ------------------------------------------------------------------------------------------- |
| `user_id`             | uuid        | non  |         | FK → users.id<br>PK | Technique   | Utilisateur concerné.                                                                       |
| `idempotency_key`     | text        | non  |         | PK                  | Technique   | Clé d'idempotence : la même clé ne produit son effet qu'une fois.                           |
| `request_fingerprint` | text        | non  |         |                     | Technique   | Empreinte de la requête, pour refuser la réutilisation d'une clé avec un contenu différent. |
| `response_status`     | integer     | oui  |         |                     | Technique   | Code HTTP de la réponse mémorisée.                                                          |
| `response_body`       | jsonb       | oui  |         |                     | Technique   | Réponse mémorisée à rejouer pour une requête répétée.                                       |
| `created_at`          | timestamptz | non  | `now()` |                     | Technique   | Date et heure de création.                                                                  |
| `expires_at`          | timestamptz | non  |         |                     | Technique   | Date d'expiration.                                                                          |

**Clés étrangères**

- `api_idempotency_keys_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `api_idempotency_keys_expiry` : `CHECK ((expires_at > created_at))`
- `api_idempotency_keys_idempotency_key_check` : `CHECK (((char_length(idempotency_key) >= 8) AND (char_length(idempotency_key) <= 120)))`

**Index**

- `api_idempotency_keys_expiry_idx` : `CREATE INDEX api_idempotency_keys_expiry_idx ON public.api_idempotency_keys USING btree (expires_at)`

#### data_requests

Demandes d'exercice de droits sur les données personnelles avec échéance de traitement.

| Colonne        | Type        | Null | Défaut              | Clés          | Sensibilité | Description                                                                                                |
| -------------- | ----------- | ---- | ------------------- | ------------- | ----------- | ---------------------------------------------------------------------------------------------------------- |
| `id`           | uuid        | non  | `gen_random_uuid()` | PK            | Technique   | Identifiant unique de la ligne.                                                                            |
| `user_id`      | uuid        | non  |                     | FK → users.id | Technique   | Utilisateur concerné.                                                                                      |
| `kind`         | text        | non  |                     |               | Technique   | Catégorie de l'objet. Valeurs : access, export, rectification, erasure, objection.                         |
| `status`       | text        | non  | `'received'::text`  |               | Technique   | Statut de la ligne. Les transitions autorisées sont contrôlées par la base. Valeurs : completed, rejected. |
| `received_at`  | timestamptz | non  | `now()`             |               | Technique   | Date de réception.                                                                                         |
| `due_at`       | timestamptz | non  |                     |               | Technique   | Échéance de traitement.                                                                                    |
| `completed_at` | timestamptz | oui  |                     |               | Technique   | Date et heure : completed.                                                                                 |
| `handled_by`   | uuid        | oui  |                     | FK → users.id | Technique   | Agent qui traite la demande.                                                                               |
| `outcome_note` | text        | oui  |                     |               | Technique   | Note de clôture.                                                                                           |

**Clés étrangères**

- `data_requests_handled_by_fkey` : (handled_by) → users(id), suppression : NO ACTION
- `data_requests_user_id_fkey` : (user_id) → users(id), suppression : NO ACTION

**Contraintes de validité**

- `data_requests_completion` : `CHECK (((status = ANY (ARRAY['completed'::text, 'rejected'::text])) = (completed_at IS NOT NULL)))`
- `data_requests_due_after_receipt` : `CHECK ((due_at >= received_at))`
- `data_requests_kind_check` : `CHECK ((kind = ANY (ARRAY['access'::text, 'export'::text, 'rectification'::text, 'erasure'::text, 'objection'::text])))`
- `data_requests_status_check` : `CHECK ((status = ANY (ARRAY['received'::text, 'in_progress'::text, 'completed'::text, 'rejected'::text])))`

**Index**

- `data_requests_open_idx` : `CREATE INDEX data_requests_open_idx ON public.data_requests USING btree (due_at) WHERE (status = ANY (ARRAY['received'::text, 'in_progress'::text]))`
- `data_requests_user_idx` : `CREATE INDEX data_requests_user_idx ON public.data_requests USING btree (user_id)`

#### retention_policies

Durées de conservation par classe de données. Aucune durée n'est inventée : une politique n'est applicable qu'une fois confirmée.

| Colonne            | Type        | Null | Défaut              | Clés                                                    | Sensibilité | Description                              |
| ------------------ | ----------- | ---- | ------------------- | ------------------------------------------------------- | ----------- | ---------------------------------------- |
| `id`               | uuid        | non  | `gen_random_uuid()` | PK                                                      | Technique   | Identifiant unique de la ligne.          |
| `data_class`       | text        | non  |                     | UNIQUE(data_class, country_code)                        | Technique   | Classe de données concernée.             |
| `country_code`     | char(2)     | oui  |                     | FK → countries.code<br>UNIQUE(data_class, country_code) | Technique   | Code pays ISO 3166-1 alpha-2.            |
| `retention_period` | interval    | oui  |                     |                                                         | Technique   | Durée de conservation.                   |
| `legal_basis`      | text        | oui  |                     |                                                         | Technique   | Base légale de la durée retenue.         |
| `confirmed_by`     | uuid        | oui  |                     | FK → users.id                                           | Technique   | Responsable qui a confirmé la politique. |
| `confirmed_at`     | timestamptz | oui  |                     |                                                         | Technique   | Date de confirmation.                    |

**Clés étrangères**

- `retention_policies_confirmed_by_fkey` : (confirmed_by) → users(id), suppression : NO ACTION
- `retention_policies_country_code_fkey` : (country_code) → countries(code), suppression : NO ACTION

**Unicité composite**

- `retention_policies_data_class_country_code_key` : (data_class, country_code)

**Contraintes de validité**

- `retention_policies_confirmation` : `CHECK (((confirmed_at IS NULL) = (confirmed_by IS NULL)))`
- `retention_policies_confirmed_complete` : `CHECK (((confirmed_at IS NULL) OR ((retention_period IS NOT NULL) AND (legal_basis IS NOT NULL))))`
- `retention_policies_data_class_check` : `CHECK ((data_class ~ '^[a-z0-9_.]+$'::text))`

#### state_transitions

Transitions d'état autorisées par entité. Source unique des machines à états appliquées par trigger.

| Colonne      | Type | Null | Défaut | Clés | Sensibilité | Description                                                         |
| ------------ | ---- | ---- | ------ | ---- | ----------- | ------------------------------------------------------------------- |
| `entity`     | text | non  |        | PK   | Technique   | Entité dont l'état change, par exemple invoice ou declaration_case. |
| `from_state` | text | non  |        | PK   | Technique   | État de départ de la transition autorisée.                          |
| `to_state`   | text | non  |        | PK   | Technique   | État d'arrivée de la transition autorisée.                          |

### Types (énumérations)

| Type                   | Valeurs                                               | Description                                                           |
| ---------------------- | ----------------------------------------------------- | --------------------------------------------------------------------- |
| `actor_type`           | `user`, `system`, `support`, `external_system`, `app` | Énumération actor type : user, system, support, external_system, app. |
| `audit_outcome`        | `success`, `denied`, `failure`                        | Énumération audit outcome : success, denied, failure.                 |
| `delivery_status`      | `queued`, `sent`, `failed`, `cancelled`               | Énumération delivery status : queued, sent, failed, cancelled.        |
| `notification_channel` | `in_app`, `email`, `sms`, `push`                      | Énumération notification channel : in_app, email, sms, push.          |
| `ticket_priority`      | `low`, `normal`, `high`                               | Énumération ticket priority : low, normal, high.                      |
| `ticket_status`        | `open`, `waiting_user`, `resolved`                    | Énumération ticket status : open, waiting_user, resolved.             |

## Fonctions transverses et utilitaires de base de données

### Fonctions

| Nom                        | Arguments                                                                                     | Retour    | Appelable (backend) | Utilisée par (triggers)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Description                                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------- | --------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `app_organization_ids`     | `—`                                                                                           | `uuid[]`  | Oui                 | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Organisations accessibles dans le contexte applicatif (paramètre app.organization_ids), base de la sécurité par ligne. |
| `app_user_id`              | `—`                                                                                           | `uuid`    | Oui                 | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Identifiant de l'utilisateur du contexte applicatif (paramètre app.user_id).                                           |
| `audit_digest`             | `p audit_events, p_prev bytea`                                                                | `bytea`   | Oui                 | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Calcule l'empreinte d'une ligne d'audit à partir de la précédente.                                                     |
| `audit_events_chain`       | `—`                                                                                           | `trigger` | Non (trigger)       | `audit_events_chain_insert`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Chaîne chaque nouvelle ligne d'audit à la précédente sous verrou.                                                      |
| `bump_row_version`         | `—`                                                                                           | `trigger` | Non (trigger)       | `accounting_entries_row_version`, `business_parties_row_version`, `declaration_cases_row_version`, `invoices_row_version`, `organizations_row_version`                                                                                                                                                                                                                                                                                                                                                       | Incrémente la version de ligne à chaque modification pour la détection de conflit hors connexion.                      |
| `enforce_state_transition` | `—`                                                                                           | `trigger` | Non (trigger)       | `account_plans_transition`, `accounting_entries_transition`, `app_installations_transition`, `app_listings_transition`, `declaration_cases_transition`, `import_batches_transition`, `invoice_payments_transition`, `invoices_transition`, `journal_entries_transition`, `organizations_verification_transition`, `payment_attempts_transition`, `payroll_runs_transition`, `support_tickets_transition`, `tax_rule_sets_transition`                                                                         | Refuse un changement d'état absent de la table state_transitions.                                                      |
| `next_sequence_value`      | `p_organization uuid, p_key text, p_year integer`                                             | `bigint`  | Oui                 | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Retourne le prochain numéro d'une séquence par organisation, clé et année, sans doublon en cas d'appels simultanés.    |
| `publish_domain_event`     | `p_organization uuid, p_topic text, p_aggregate_type text, p_aggregate_id uuid, p_data jsonb` | `uuid`    | Oui                 | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Publie un événement métier dans la file transactionnelle et prépare une livraison par abonnement actif.                |
| `reject_mutation`          | `—`                                                                                           | `trigger` | Non (trigger)       | `advance_applications_append_only`, `app_installation_events_append_only`, `audit_events_no_truncate`, `audit_events_no_update`, `credit_note_applications_append_only`, `declaration_events_append_only`, `exchange_rates_append_only`, `integration_exchanges_append_only`, `organization_verifications_append_only`, `payment_receipts_append_only`, `support_ticket_messages_append_only`, `tax_calculation_entries_append_only`, `tax_calculations_append_only`, `user_consents_append_only`            | Refuse toute modification ou suppression : sert aux tables en ajout seul.                                              |
| `set_updated_at`           | `—`                                                                                           | `trigger` | Non (trigger)       | `accounting_entries_set_updated_at`, `app_listings_set_updated_at`, `business_parties_set_updated_at`, `catalog_items_set_updated_at`, `declaration_cases_set_updated_at`, `integration_connections_set_updated_at`, `integration_subscriptions_set_updated_at`, `invoices_set_updated_at`, `metafield_values_set_updated_at`, `organizations_set_updated_at`, `product_attribute_definitions_set_updated_at`, `product_categories_set_updated_at`, `support_tickets_set_updated_at`, `users_set_updated_at` | Met à jour updated_at à chaque modification.                                                                           |
| `verify_audit_chain`       | `—`                                                                                           | `bigint`  | Oui                 | —                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Parcourt le journal d'audit et retourne l'identifiant de la première ligne altérée, ou NULL.                           |

## Vues

### v_accounting_entries_overview

Écritures avec indicateur de justificatif manquant.

### v_financial_account_balances

Solde courant des comptes de trésorerie et nombre de mouvements à rapprocher.

### v_installed_apps

Applications installées par organisation avec portées, webhooks actifs et jetons en cours.

### v_invoice_balances

Solde et statut affiché des factures. Les règlements en attente ne réduisent pas le solde.

### v_monthly_cashflow

Recettes et dépenses validées par mois. Les écritures corrigées sont exclues, leurs corrections incluses.

### v_obligations_overview

Obligations avec dossier lié, jours avant échéance et indicateur de retard. Les libellés comme échéance proche relèvent de l'interface.

### v_public_catalog_items

Projection publique des articles actifs des organisations publiées sur la marketplace, avec images et attributs agrégés.

### v_public_organizations

Projection restreinte des organisations publiées sur la marketplace publique. Masque les colonnes sensibles (address, NIU, legal_name pour kind=individual).

### v_support_tickets_masked

Vue de travail des agents de support : nom abrégé et téléphone masqué.

### v_trial_balance

Balance : total des débits, des crédits et solde par compte pour les écritures comptabilisées ou extournées.

### v_user_effective_permissions

Permissions effectives d'un utilisateur par organisation et période, hors accès expirés ou révoqués.
