-- =============================================================================
-- Migration 0019 : canaux (web, mobile, USSD), sécurité des comptes, conformité
-- Prérequis : 0002 (users, user_sessions), 0006 (invoices), 0009 (notifications)
-- Contenu :
--   * liaison facultative des comptes à un fournisseur d'identité externe (OIDC, Supabase Auth)
--   * appareils, facteurs MFA, codes de secours et sessions USSD protégées
--   * préférences et modèles de notification multilingues
--   * livraisons de factures par courriel, WhatsApp, lien ou téléchargement
--   * demandes d'exercice de droits et politiques de conservation des données
--   * version de ligne pour la synchronisation hors connexion
-- =============================================================================
SET LOCAL search_path = public, extensions;

-- Nouvelle valeur d'acteur pour les applications tierces. Elle ne peut pas être
-- utilisée dans cette transaction : la migration 0020 s'en sert.
ALTER TYPE actor_type ADD VALUE IF NOT EXISTS 'app';

-- Lien avec un fournisseur d'identité externe : prépare la décision D-017 dans
-- les deux sens (authentification locale ou déléguée) sans rien imposer.
ALTER TABLE users
  ADD COLUMN identity_provider text CHECK (identity_provider IS NULL OR identity_provider ~ '^[a-z0-9_-]{2,40}$'),
  ADD COLUMN identity_subject text CHECK (identity_subject IS NULL OR char_length(identity_subject) BETWEEN 1 AND 255),
  ADD CONSTRAINT users_identity_pair CHECK ((identity_provider IS NULL) = (identity_subject IS NULL));
CREATE UNIQUE INDEX users_identity_key ON users (identity_provider, identity_subject) WHERE identity_provider IS NOT NULL;

-- Appareils connus d'un utilisateur : sert à la révocation ciblée et aux notifications push.
CREATE TABLE devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id),
  platform text NOT NULL CHECK (platform IN ('web','android','ios','desktop')),
  label text CHECK (label IS NULL OR char_length(label) <= 120),
  push_token_reference text,
  app_version text CHECK (app_version IS NULL OR char_length(app_version) <= 40),
  client_device_id uuid,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE INDEX devices_user_idx ON devices (user_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX devices_user_client_device_idx
  ON devices (user_id, client_device_id)
  WHERE client_device_id IS NOT NULL;
COMMENT ON COLUMN devices.client_device_id IS
  'Identifiant opaque du navigateur, distinct de la clé primaire et unique par utilisateur.';

ALTER TABLE user_sessions ADD COLUMN device_id uuid REFERENCES devices (id);
CREATE INDEX user_sessions_device_idx ON user_sessions (device_id) WHERE device_id IS NOT NULL;

-- Facteurs d'authentification renforcée (D-017, D-033). Aucun secret n'est stocké ici :
-- seule une référence vers le coffre de secrets, ou l'identifiant public d'une clé WebAuthn.
CREATE TABLE mfa_factors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL CHECK (kind IN ('totp','sms','email','webauthn')),
  label text CHECK (label IS NULL OR char_length(label) <= 120),
  secret_reference text,
  credential_id text,
  confirmed_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT mfa_factors_totp_needs_secret CHECK (kind <> 'totp' OR secret_reference IS NOT NULL),
  CONSTRAINT mfa_factors_webauthn_needs_credential CHECK (kind <> 'webauthn' OR credential_id IS NOT NULL)
);
CREATE UNIQUE INDEX mfa_factors_one_totp_key ON mfa_factors (user_id) WHERE kind = 'totp' AND revoked_at IS NULL;
CREATE UNIQUE INDEX mfa_factors_credential_key ON mfa_factors (credential_id) WHERE credential_id IS NOT NULL;
CREATE INDEX mfa_factors_user_idx ON mfa_factors (user_id) WHERE revoked_at IS NULL;

-- Codes de secours à usage unique, stockés sous forme d'empreinte.
CREATE TABLE mfa_recovery_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id),
  code_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);
CREATE INDEX mfa_recovery_codes_user_idx ON mfa_recovery_codes (user_id) WHERE used_at IS NULL;

-- Sessions USSD : le numéro de l'abonné n'est conservé que sous forme d'empreinte.
CREATE TABLE ussd_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code char(2) NOT NULL REFERENCES countries (code),
  shortcode text NOT NULL CHECK (shortcode ~ '^[*#0-9]{2,20}$'),
  operator_session_id text NOT NULL CHECK (char_length(operator_session_id) BETWEEN 1 AND 120),
  msisdn_hash text NOT NULL,
  user_id uuid REFERENCES users (id),
  state text NOT NULL DEFAULT 'start' CHECK (char_length(state) <= 60),
  context jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(context) = 'object' AND pg_column_size(context) <= 4096),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  closed_at timestamptz,
  UNIQUE (shortcode, operator_session_id),
  CONSTRAINT ussd_sessions_expiry CHECK (expires_at > created_at)
);
CREATE INDEX ussd_sessions_msisdn_idx ON ussd_sessions (msisdn_hash, created_at DESC);
CREATE INDEX ussd_sessions_expiry_idx ON ussd_sessions (expires_at) WHERE closed_at IS NULL;

-- Préférences de notification par type d'événement et par canal.
CREATE TABLE notification_preferences (
  user_id uuid NOT NULL REFERENCES users (id),
  event_type text NOT NULL CHECK (event_type ~ '^[a-z0-9_.]+$'),
  channel notification_channel NOT NULL,
  is_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, event_type, channel)
);

-- Modèles de message versionnés et traduits : le texte vit ici, pas dans les notifications.
CREATE TABLE message_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (code ~ '^[a-z0-9_.]+$'),
  channel notification_channel NOT NULL,
  locale text NOT NULL REFERENCES locales (code),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  subject text,
  body text NOT NULL CHECK (char_length(btrim(body)) > 0),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (code, channel, locale, version)
);
CREATE UNIQUE INDEX message_templates_active_key ON message_templates (code, channel, locale) WHERE is_active;

-- Envois d'une facture au client. Le destinataire est résolu depuis la fiche du tiers
-- au moment de l'envoi : aucune coordonnée n'est dupliquée ici.
CREATE TABLE invoice_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  invoice_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('email','whatsapp','sms','link','download')),
  status delivery_status NOT NULL DEFAULT 'queued',
  share_token_hash text UNIQUE,
  expires_at timestamptz,
  provider_message_id text,
  sent_at timestamptz,
  opened_at timestamptz,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (invoice_id, organization_id) REFERENCES invoices (id, organization_id),
  CONSTRAINT invoice_deliveries_link_needs_token CHECK ((channel = 'link') = (share_token_hash IS NOT NULL)),
  CONSTRAINT invoice_deliveries_sent_date CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);
CREATE INDEX invoice_deliveries_invoice_idx ON invoice_deliveries (invoice_id, created_at DESC);

-- Demandes d'exercice de droits sur les données personnelles (accès, export, effacement...).
CREATE TABLE data_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL CHECK (kind IN ('access','export','rectification','erasure','objection')),
  status text NOT NULL DEFAULT 'received' CHECK (status IN ('received','in_progress','completed','rejected')),
  received_at timestamptz NOT NULL DEFAULT now(),
  due_at timestamptz NOT NULL,
  completed_at timestamptz,
  handled_by uuid REFERENCES users (id),
  outcome_note text,
  CONSTRAINT data_requests_due_after_receipt CHECK (due_at >= received_at),
  CONSTRAINT data_requests_completion CHECK ((status IN ('completed','rejected')) = (completed_at IS NOT NULL))
);
CREATE INDEX data_requests_open_idx ON data_requests (due_at) WHERE status IN ('received','in_progress');
CREATE INDEX data_requests_user_idx ON data_requests (user_id);

-- Politiques de conservation par classe de données. Aucune durée n'est inventée :
-- une politique n'est applicable qu'une fois confirmée par un responsable (D-014).
CREATE TABLE retention_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  data_class text NOT NULL CHECK (data_class ~ '^[a-z0-9_.]+$'),
  country_code char(2) REFERENCES countries (code),
  retention_period interval,
  legal_basis text,
  confirmed_by uuid REFERENCES users (id),
  confirmed_at timestamptz,
  UNIQUE NULLS NOT DISTINCT (data_class, country_code),
  CONSTRAINT retention_policies_confirmation CHECK ((confirmed_at IS NULL) = (confirmed_by IS NULL)),
  CONSTRAINT retention_policies_confirmed_complete CHECK (confirmed_at IS NULL OR (retention_period IS NOT NULL AND legal_basis IS NOT NULL))
);

-- Versionnement optimiste : chaque modification d'une ligne incrémente row_version.
-- Un client hors connexion rejoue ses changements avec « WHERE row_version = <vue> »
-- et détecte ainsi un conflit sans écraser le travail d'un autre.
CREATE FUNCTION bump_row_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.*) IS DISTINCT FROM ROW(OLD.*) THEN
    NEW.row_version := OLD.row_version + 1;
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE organizations ADD COLUMN row_version integer NOT NULL DEFAULT 1;
ALTER TABLE business_parties ADD COLUMN row_version integer NOT NULL DEFAULT 1;
ALTER TABLE accounting_entries ADD COLUMN row_version integer NOT NULL DEFAULT 1;
ALTER TABLE invoices ADD COLUMN row_version integer NOT NULL DEFAULT 1;
ALTER TABLE declaration_cases ADD COLUMN row_version integer NOT NULL DEFAULT 1;
-- BEFORE update : Incrémente la version de ligne à chaque modification pour la détection de
-- conflit hors connexion.
CREATE TRIGGER organizations_row_version BEFORE UPDATE ON organizations FOR EACH ROW EXECUTE FUNCTION bump_row_version();
-- BEFORE update : Incrémente la version de ligne à chaque modification pour la détection de
-- conflit hors connexion.
CREATE TRIGGER business_parties_row_version BEFORE UPDATE ON business_parties FOR EACH ROW EXECUTE FUNCTION bump_row_version();
-- BEFORE update : Incrémente la version de ligne à chaque modification pour la détection de
-- conflit hors connexion.
CREATE TRIGGER accounting_entries_row_version BEFORE UPDATE ON accounting_entries FOR EACH ROW EXECUTE FUNCTION bump_row_version();
-- BEFORE update : Incrémente la version de ligne à chaque modification pour la détection de
-- conflit hors connexion.
CREATE TRIGGER invoices_row_version BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION bump_row_version();
-- BEFORE update : Incrémente la version de ligne à chaque modification pour la détection de
-- conflit hors connexion.
CREATE TRIGGER declaration_cases_row_version BEFORE UPDATE ON declaration_cases FOR EACH ROW EXECUTE FUNCTION bump_row_version();
