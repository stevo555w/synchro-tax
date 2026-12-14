-- =============================================================================
-- Migration 0009 : services de plateforme, audit et traitements asynchrones
-- Prérequis : 0001 à 0008 (utilisateurs, organisations, facturation et paiements)
-- Contenu :
--   * notifications et livraisons par canal
--   * audit des actions, demandes de support et messages associés
--   * file transactionnelle outbox pour les événements métier
--   * échanges d'intégration et clés d'idempotence de l'API
-- =============================================================================
SET LOCAL search_path = public, extensions;

-- Notification destinée à un utilisateur. Stocke un type et des paramètres, pas le texte, pour la
-- traduction.
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id),
  organization_id uuid REFERENCES organizations (id),
  type text NOT NULL CHECK (type ~ '^[a-z0-9_.]+$'),
  params jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(params) = 'object'),
  related_object_type text,
  related_object_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  CONSTRAINT notifications_related_pair CHECK ((related_object_type IS NULL) = (related_object_id IS NULL))
);
CREATE INDEX notifications_unread_idx ON notifications (user_id, created_at DESC) WHERE read_at IS NULL;
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);

-- Envois par canal avec reprise. Le destinataire est résolu à l'envoi, aucune coordonnée n'est
-- dupliquée.
CREATE TABLE notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_id uuid NOT NULL REFERENCES notifications (id),
  channel notification_channel NOT NULL,
  status delivery_status NOT NULL DEFAULT 'queued',
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  provider_message_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (notification_id, channel),
  CONSTRAINT notification_deliveries_sent_date CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);
CREATE INDEX notification_deliveries_queue_idx ON notification_deliveries (next_attempt_at) WHERE status = 'queued';

-- Journal d'audit chaîné par empreintes et append-only. La vérification passe par
-- verify_audit_chain().
CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_type actor_type NOT NULL,
  actor_user_id uuid REFERENCES users (id),
  organization_id uuid REFERENCES organizations (id),
  action text NOT NULL CHECK (action ~ '^[a-z0-9_.]+$'),
  object_type text,
  object_id text,
  outcome audit_outcome NOT NULL,
  reason text,
  correlation_id uuid,
  ip_address inet,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metadata) = 'object' AND pg_column_size(metadata) <= 16384),
  prev_hash bytea,
  row_hash bytea,
  CONSTRAINT audit_events_user_actor CHECK (actor_type NOT IN ('user','support') OR actor_user_id IS NOT NULL),
  CONSTRAINT audit_events_object_pair CHECK ((object_type IS NULL) = (object_id IS NULL))
);
CREATE INDEX audit_events_org_idx ON audit_events (organization_id, occurred_at DESC) WHERE organization_id IS NOT NULL;
CREATE INDEX audit_events_actor_idx ON audit_events (actor_user_id, occurred_at DESC) WHERE actor_user_id IS NOT NULL;
CREATE INDEX audit_events_object_idx ON audit_events (object_type, object_id) WHERE object_type IS NOT NULL;
CREATE INDEX audit_events_correlation_idx ON audit_events (correlation_id) WHERE correlation_id IS NOT NULL;
CREATE INDEX audit_events_time_brin_idx ON audit_events USING brin (occurred_at);

-- Demandes d'assistance. Les agents travaillent via v_support_tickets_masked, sans montants ni
-- documents.
CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE DEFAULT ('SUP-' || nextval('support_ticket_seq')),
  requester_user_id uuid NOT NULL REFERENCES users (id),
  organization_id uuid REFERENCES organizations (id),
  category text NOT NULL,
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 3 AND 250),
  priority ticket_priority NOT NULL DEFAULT 'normal',
  status ticket_status NOT NULL DEFAULT 'open',
  assigned_to uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT support_tickets_resolution CHECK ((status = 'resolved') = (resolved_at IS NOT NULL))
);
CREATE INDEX support_tickets_queue_idx ON support_tickets (status, priority, created_at);
CREATE INDEX support_tickets_requester_idx ON support_tickets (requester_user_id);
CREATE INDEX support_tickets_assignee_idx ON support_tickets (assigned_to) WHERE assigned_to IS NOT NULL;
-- BEFORE update : Met à jour updated_at à chaque modification.
CREATE TRIGGER support_tickets_set_updated_at BEFORE UPDATE ON support_tickets FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Échanges d'un ticket, notes internes comprises. Append-only.
CREATE TABLE support_ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets (id),
  author_user_id uuid NOT NULL REFERENCES users (id),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_ticket_messages_ticket_idx ON support_ticket_messages (ticket_id, created_at);
-- BEFORE delete or update : Refuse toute modification ou suppression : sert aux tables en ajout
-- seul.
CREATE TRIGGER support_ticket_messages_append_only BEFORE UPDATE OR DELETE ON support_ticket_messages FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- File transactionnelle d'événements à publier (notifications, transmissions). dedupe_key évite
-- les doublons.
CREATE TABLE outbox_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  aggregate_type text NOT NULL,
  aggregate_id text NOT NULL,
  event_type text NOT NULL CHECK (event_type ~ '^[a-z0-9_.]+$'),
  dedupe_key text UNIQUE,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error text
);
CREATE INDEX outbox_events_pending_idx ON outbox_events (available_at) WHERE published_at IS NULL;

-- Clés d'idempotence des requêtes d'écriture de l'API, avec réponse mémorisée jusqu'à expiration.
CREATE TABLE api_idempotency_keys (
  user_id uuid NOT NULL REFERENCES users (id),
  idempotency_key text NOT NULL CHECK (char_length(idempotency_key) BETWEEN 8 AND 120),
  request_fingerprint text NOT NULL,
  response_status integer,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, idempotency_key),
  CONSTRAINT api_idempotency_keys_expiry CHECK (expires_at > created_at)
);
CREATE INDEX api_idempotency_keys_expiry_idx ON api_idempotency_keys (expires_at);
