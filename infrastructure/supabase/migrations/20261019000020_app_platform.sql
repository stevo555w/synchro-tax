-- =============================================================================
-- Migration 0020 : plateforme d'applications et d'intégrations de GUC
-- Prérequis : 0009 (outbox_events), 0015 (intégrations), 0019 (acteur app et canaux)
-- Contenu :
--   * connexions d'intégration et identifiants propres à chaque organisation
--   * catalogue d'applications, revue, versions immuables et portées OAuth
--   * installations, jetons limités aux portées accordées et OAuth avec PKCE S256
--   * webhooks HTTPS, livraisons avec reprises et événements dans la file outbox
--   * métachamps typés, extensions d'interface et abonnements payants
--   * attribution des actions d'audit aux installations d'applications
-- =============================================================================
SET LOCAL search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Connexions d'intégration par organisation
-- Le jeton d'accès à une API fiscale est propre à chaque contribuable : une connexion
-- peut donc appartenir à une organisation (organization_id) ou à la plateforme (NULL).
-- ---------------------------------------------------------------------------
ALTER TABLE integration_connections ADD COLUMN organization_id uuid REFERENCES organizations (id);
CREATE INDEX integration_connections_org_idx ON integration_connections (organization_id) WHERE organization_id IS NOT NULL;

-- Une route correspond à son type de capacité et respecte la propriété de la connexion.
CREATE OR REPLACE FUNCTION integration_route_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_code text;
  v_conn_org uuid;
BEGIN
  IF NEW.capability_id IS NOT NULL THEN
    SELECT cap.capability_code, c.organization_id INTO v_code, v_conn_org
    FROM integration_capabilities cap JOIN integration_connections c ON c.id = cap.connection_id
    WHERE cap.id = NEW.capability_id;
    IF v_code IS DISTINCT FROM NEW.capability_code THEN
      RAISE EXCEPTION 'the route capability does not match the capability type' USING ERRCODE = '23514';
    END IF;
    IF v_conn_org IS NOT NULL AND NEW.organization_id IS DISTINCT FROM v_conn_org THEN
      RAISE EXCEPTION 'a connection owned by an organization is routable only for that organization' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- Catalogue des portées d'accès (équivalent des access scopes de Shopify)
-- ---------------------------------------------------------------------------
CREATE TABLE api_scopes (
  code text PRIMARY KEY CHECK (code ~ '^(read|write)_[a-z_]+$'),
  description text NOT NULL,
  permission_code text REFERENCES permissions (code),
  is_sensitive boolean NOT NULL DEFAULT false
);

-- Politiques de limitation de débit (seau à jetons). L'application du débit se fait
-- dans l'API ou dans Redis ; la base porte uniquement la configuration.
CREATE TABLE api_rate_limit_policies (
  code text PRIMARY KEY CHECK (code ~ '^[a-z0-9_]+$'),
  bucket_capacity integer NOT NULL CHECK (bucket_capacity > 0),
  leak_rate_per_second numeric(10,2) NOT NULL CHECK (leak_rate_per_second > 0),
  description text NOT NULL
);



-- Annuaire des applications : connecteurs, extensions et applications personnalisées. Équivalent
-- d'un magasin d'applications avec revue avant publication.
CREATE TABLE app_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9_-]{3,60}$'),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 120),
  developer_name text NOT NULL,
  summary text NOT NULL CHECK (char_length(summary) <= 300),
  description text,
  logo_url  text CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  cover_url text CHECK (cover_url IS NULL OR cover_url ~ '^https://'),
  kind text NOT NULL CHECK (kind IN ('connector','extension','custom')),
  visibility text NOT NULL CHECK (visibility IN ('public','private','custom')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','published','suspended','retired')),
  owner_organization_id uuid REFERENCES organizations (id),
  integration_provider_id uuid REFERENCES integration_providers (id),
  homepage_url text CHECK (homepage_url IS NULL OR homepage_url ~ '^https://'),
  privacy_policy_url text CHECK (privacy_policy_url IS NULL OR privacy_policy_url ~ '^https://'),
  support_url text CHECK (support_url IS NULL OR support_url ~ '^https://'),
  reviewed_by uuid REFERENCES users (id),
  reviewed_at timestamptz,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_listings_private_needs_owner CHECK (visibility = 'public' OR owner_organization_id IS NOT NULL),
  CONSTRAINT app_listings_connector_has_provider CHECK ((kind = 'connector') = (integration_provider_id IS NOT NULL)),
  CONSTRAINT app_listings_published_reviewed CHECK (status NOT IN ('published','suspended','retired') OR visibility = 'custom' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
  CONSTRAINT app_listings_public_needs_privacy_policy CHECK (visibility <> 'public' OR status NOT IN ('in_review','published') OR privacy_policy_url IS NOT NULL)
);
CREATE INDEX app_listings_catalog_idx ON app_listings (kind) WHERE status = 'published' AND visibility = 'public';
CREATE INDEX app_listings_owner_idx ON app_listings (owner_organization_id) WHERE owner_organization_id IS NOT NULL;
-- BEFORE update : Met à jour updated_at à chaque modification.
CREATE TRIGGER app_listings_set_updated_at BEFORE UPDATE ON app_listings FOR EACH ROW EXECUTE FUNCTION set_updated_at();
-- BEFORE update : Contrôle des transitions d'état de l'entité app_listing selon state_transitions.
CREATE TRIGGER app_listings_transition BEFORE UPDATE ON app_listings FOR EACH ROW EXECUTE FUNCTION enforce_state_transition('app_listing', 'status');

COMMENT ON COLUMN app_listings.logo_url IS
  'URL HTTPS du logo de l''application, affiché dans l''annuaire et les installations.';
COMMENT ON COLUMN app_listings.cover_url IS
  'URL HTTPS de l''image de couverture (bannière de la fiche application).';


  
-- Catalogue des sujets de webhook (déclaré avant app_versions qui y fait référence).
CREATE TABLE webhook_topics (
  code text PRIMARY KEY CHECK (code ~ '^[a-z_]+/[a-z_]+$'),
  description text NOT NULL,
  required_scope text REFERENCES api_scopes (code),
  payload_version text NOT NULL DEFAULT '2026-10'
);

-- Versions d'une application avec portées demandées, sujets de webhook et adresses de redirection.
-- Immuables une fois publiées.
CREATE TABLE app_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES app_listings (id),
  version text NOT NULL CHECK (version ~ '^[0-9]+\.[0-9]+\.[0-9]+$'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','deprecated')),
  requested_scopes text[] NOT NULL DEFAULT '{}',
  webhook_topics text[] NOT NULL DEFAULT '{}',
  redirect_urls text[] NOT NULL DEFAULT '{}',
  embedded_url text CHECK (embedded_url IS NULL OR embedded_url ~ '^https://'),
  created_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  UNIQUE (app_id, version),
  UNIQUE (id, app_id),
  CONSTRAINT app_versions_published_date CHECK ((status = 'draft') = (published_at IS NULL) OR status = 'deprecated')
);

-- Une version d'application ne demande que des portées et sujets connus, avec des adresses HTTPS ;
-- immuable une fois publiée.
CREATE FUNCTION app_version_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_unknown text;
  v_url text;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status <> 'draft' AND (to_jsonb(NEW) - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'status') THEN
    RAISE EXCEPTION 'a published app version is immutable: publish a new version' USING ERRCODE = '55000';
  END IF;
  SELECT s INTO v_unknown FROM unnest(NEW.requested_scopes) s WHERE s NOT IN (SELECT code FROM api_scopes) LIMIT 1;
  IF v_unknown IS NOT NULL THEN
    RAISE EXCEPTION 'unknown scope %', v_unknown USING ERRCODE = '23514';
  END IF;
  SELECT t INTO v_unknown FROM unnest(NEW.webhook_topics) t WHERE t NOT IN (SELECT code FROM webhook_topics) LIMIT 1;
  IF v_unknown IS NOT NULL THEN
    RAISE EXCEPTION 'unknown webhook topic %', v_unknown USING ERRCODE = '23514';
  END IF;
  FOREACH v_url IN ARRAY NEW.redirect_urls LOOP
    IF v_url !~ '^https://[^@/]+(/|$)' THEN
      RAISE EXCEPTION 'redirect URLs must use https and carry no credentials: %', v_url USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update : Une version d'application ne demande que des portées et sujets connus,
-- avec des adresses HTTPS ; immuable une fois publiée.
CREATE TRIGGER app_versions_guard BEFORE INSERT OR UPDATE ON app_versions FOR EACH ROW EXECUTE FUNCTION app_version_guard();

-- Identifiants OAuth d'une application. Seule l'empreinte du secret est stockée.
CREATE TABLE app_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES app_listings (id),
  client_id text NOT NULL UNIQUE CHECK (client_id ~ '^[A-Za-z0-9_-]{16,64}$'),
  client_secret_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rotated_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX app_credentials_app_idx ON app_credentials (app_id) WHERE revoked_at IS NULL;

-- ---------------------------------------------------------------------------
-- Installation d'une application par une organisation
-- ---------------------------------------------------------------------------
CREATE TABLE app_installations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  app_id uuid NOT NULL,
  app_version_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended','uninstalled')),
  granted_scopes text[] NOT NULL DEFAULT '{}',
  rate_limit_policy text REFERENCES api_rate_limit_policies (code),
  installed_by uuid NOT NULL REFERENCES users (id),
  installed_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,
  uninstalled_at timestamptz,
  uninstalled_by uuid REFERENCES users (id),
  suspended_reason text,
  UNIQUE (id, organization_id),
  FOREIGN KEY (app_version_id, app_id) REFERENCES app_versions (id, app_id),
  CONSTRAINT app_installations_activation CHECK (status = 'pending' OR activated_at IS NOT NULL OR status = 'uninstalled'),
  CONSTRAINT app_installations_uninstall_trace CHECK ((status = 'uninstalled') = (uninstalled_at IS NOT NULL AND uninstalled_by IS NOT NULL)),
  CONSTRAINT app_installations_suspension_reason CHECK (status <> 'suspended' OR suspended_reason IS NOT NULL)
);
CREATE UNIQUE INDEX app_installations_live_key ON app_installations (organization_id, app_id) WHERE status <> 'uninstalled';
CREATE INDEX app_installations_app_idx ON app_installations (app_id) WHERE status <> 'uninstalled';
-- BEFORE update : Contrôle des transitions d'état de l'entité app_installation selon
-- state_transitions.
CREATE TRIGGER app_installations_transition BEFORE UPDATE ON app_installations FOR EACH ROW EXECUTE FUNCTION enforce_state_transition('app_installation', 'status');

-- Installation : application publiée, portées demandées, installateur autorisé, réservation aux
-- propriétaires.
CREATE FUNCTION app_installation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_app app_listings;
  v_version app_versions;
  v_extra text;
BEGIN
  IF TG_OP = 'UPDATE' AND ROW(NEW.organization_id, NEW.app_id, NEW.installed_by) IS DISTINCT FROM ROW(OLD.organization_id, OLD.app_id, OLD.installed_by) THEN
    RAISE EXCEPTION 'the organization, app and installer of an installation are immutable' USING ERRCODE = '55000';
  END IF;
  SELECT * INTO v_app FROM app_listings WHERE id = NEW.app_id;
  SELECT * INTO v_version FROM app_versions WHERE id = NEW.app_version_id;
  SELECT s INTO v_extra FROM unnest(NEW.granted_scopes) s WHERE NOT (s = ANY (v_version.requested_scopes)) LIMIT 1;
  IF v_extra IS NOT NULL THEN
    RAISE EXCEPTION 'scope % was not requested by the app version', v_extra USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF v_app.status <> 'published' OR v_version.status <> 'published' THEN
      RAISE EXCEPTION 'only a published app version can be installed' USING ERRCODE = '23514';
    END IF;
    IF v_app.visibility <> 'public' AND v_app.owner_organization_id IS DISTINCT FROM NEW.organization_id THEN
      RAISE EXCEPTION 'this app is reserved to its owner organization' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM v_user_effective_permissions p WHERE p.user_id = NEW.installed_by AND p.organization_id = NEW.organization_id AND p.permission_code = 'integrations.manage') THEN
      RAISE EXCEPTION 'the installer lacks the integrations.manage permission' USING ERRCODE = '42501';
    END IF;
  ELSIF NEW.status = 'active' AND OLD.status = 'suspended' AND v_app.status <> 'published' THEN
    RAISE EXCEPTION 'an installation of an unpublished app cannot be resumed' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update : Installation : application publiée, portées demandées, installateur
-- autorisé, réservation aux propriétaires.
CREATE TRIGGER app_installations_guard BEFORE INSERT OR UPDATE ON app_installations FOR EACH ROW EXECUTE FUNCTION app_installation_guard();

-- Journal des événements d'une installation (consentement, changement de portées, désinstallation).
CREATE TABLE app_installation_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  installation_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN ('installed','scopes_updated','activated','suspended','resumed','uninstalled','token_created','token_revoked','webhook_disabled')),
  actor_user_id uuid REFERENCES users (id),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object' AND pg_column_size(details) <= 8192),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (installation_id, organization_id) REFERENCES app_installations (id, organization_id)
);
CREATE INDEX app_installation_events_idx ON app_installation_events (installation_id, occurred_at);
-- BEFORE delete or update : Refuse toute modification ou suppression : sert aux tables en ajout
-- seul.
CREATE TRIGGER app_installation_events_append_only BEFORE UPDATE OR DELETE ON app_installation_events FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- Historise l'installation, les changements de statut et de portées.
CREATE FUNCTION app_installation_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_actor uuid := NULLIF(current_setting('app.user_id', true), '')::uuid;
  v_type text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_type := 'installed';
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    v_type := CASE NEW.status WHEN 'active' THEN CASE WHEN OLD.status = 'suspended' THEN 'resumed' ELSE 'activated' END WHEN 'suspended' THEN 'suspended' WHEN 'uninstalled' THEN 'uninstalled' END;
  ELSIF NEW.granted_scopes IS DISTINCT FROM OLD.granted_scopes THEN
    v_type := 'scopes_updated';
  END IF;
  IF v_type IS NOT NULL THEN
    INSERT INTO app_installation_events (installation_id, organization_id, event_type, actor_user_id, details)
    VALUES (NEW.id, NEW.organization_id, v_type, COALESCE(v_actor, NEW.installed_by), jsonb_build_object('granted_scopes', to_jsonb(NEW.granted_scopes), 'status', NEW.status));
  END IF;
  RETURN NULL;
END;
$$;
-- AFTER insert or update : Historise l'installation, les changements de statut et de portées.
CREATE TRIGGER app_installations_history AFTER INSERT OR UPDATE ON app_installations FOR EACH ROW EXECUTE FUNCTION app_installation_history();

-- Jetons d'accès. Offline : jeton d'installation sans utilisateur. Online : lié à un
-- utilisateur et expirant. Custom : jeton d'une application personnalisée de l'organisation.
CREATE TABLE app_access_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('offline','online','custom_app')),
  token_hash text NOT NULL UNIQUE,
  token_prefix text NOT NULL CHECK (char_length(token_prefix) BETWEEN 6 AND 12),
  scopes text[] NOT NULL,
  user_id uuid REFERENCES users (id),
  expires_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  FOREIGN KEY (installation_id, organization_id) REFERENCES app_installations (id, organization_id),
  CONSTRAINT app_access_tokens_online_shape CHECK ((kind = 'online') = (user_id IS NOT NULL AND expires_at IS NOT NULL))
);
CREATE INDEX app_access_tokens_installation_idx ON app_access_tokens (installation_id) WHERE revoked_at IS NULL;

-- Un jeton n'est émis que pour une installation active, dans la limite des portées accordées ;
-- immuable.
CREATE FUNCTION app_access_token_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_inst app_installations;
  v_extra text;
BEGIN
  IF TG_OP = 'UPDATE' AND ROW(NEW.token_hash, NEW.scopes, NEW.installation_id, NEW.kind) IS DISTINCT FROM ROW(OLD.token_hash, OLD.scopes, OLD.installation_id, OLD.kind) THEN
    RAISE EXCEPTION 'a token cannot change its secret, scopes or kind: issue a new token' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO v_inst FROM app_installations WHERE id = NEW.installation_id AND organization_id = NEW.organization_id;
    IF v_inst.status <> 'active' THEN
      RAISE EXCEPTION 'tokens are issued only for an active installation' USING ERRCODE = '23514';
    END IF;
    SELECT s INTO v_extra FROM unnest(NEW.scopes) s WHERE NOT (s = ANY (v_inst.granted_scopes)) LIMIT 1;
    IF v_extra IS NOT NULL OR cardinality(NEW.scopes) = 0 THEN
      RAISE EXCEPTION 'token scopes must be a non-empty subset of the granted scopes' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update : Un jeton n'est émis que pour une installation active, dans la limite
-- des portées accordées ; immuable.
CREATE TRIGGER app_access_tokens_guard BEFORE INSERT OR UPDATE ON app_access_tokens FOR EACH ROW EXECUTE FUNCTION app_access_token_guard();

-- Codes d'autorisation OAuth à courte durée, avec PKCE obligatoire (méthode S256).
CREATE TABLE oauth_authorization_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES app_listings (id),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  user_id uuid NOT NULL REFERENCES users (id),
  code_hash text NOT NULL UNIQUE,
  redirect_uri text NOT NULL CHECK (redirect_uri ~ '^https://[^@/]+(/|$)'),
  scopes text[] NOT NULL,
  code_challenge text NOT NULL CHECK (char_length(code_challenge) BETWEEN 43 AND 128),
  code_challenge_method text NOT NULL DEFAULT 'S256' CHECK (code_challenge_method = 'S256'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  CONSTRAINT oauth_authorization_codes_short_lived CHECK (expires_at > created_at AND expires_at <= created_at + interval '10 minutes')
);
CREATE INDEX oauth_authorization_codes_expiry_idx ON oauth_authorization_codes (expires_at) WHERE consumed_at IS NULL;

-- ---------------------------------------------------------------------------
-- Webhooks : abonnements, livraisons, reprises
-- ---------------------------------------------------------------------------
CREATE TABLE webhook_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  installation_id uuid,
  topic text NOT NULL REFERENCES webhook_topics (code),
  endpoint_url text NOT NULL CHECK (
    endpoint_url ~ '^https://[^@/[:space:]]+(/[^[:space:]]*)?$'
    AND endpoint_url !~* '^https://(localhost|127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|\[)'
  ),
  secret_reference text NOT NULL,
  api_version text NOT NULL DEFAULT '2026-10',
  is_active boolean NOT NULL DEFAULT true,
  failure_threshold smallint NOT NULL DEFAULT 8 CHECK (failure_threshold >= 1),
  consecutive_failures integer NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  disabled_at timestamptz,
  disabled_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  UNIQUE (organization_id, topic, endpoint_url),
  FOREIGN KEY (installation_id, organization_id) REFERENCES app_installations (id, organization_id),
  CONSTRAINT webhook_subscriptions_disabled_trace CHECK (is_active = (disabled_at IS NULL))
);
CREATE INDEX webhook_subscriptions_topic_idx ON webhook_subscriptions (organization_id, topic) WHERE is_active;
CREATE INDEX webhook_subscriptions_installation_idx ON webhook_subscriptions (installation_id) WHERE installation_id IS NOT NULL;

-- Un abonnement exige la portée du sujet et une installation active.
CREATE FUNCTION webhook_subscription_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_scope text;
  v_inst app_installations;
BEGIN
  SELECT required_scope INTO v_scope FROM webhook_topics WHERE code = NEW.topic;
  IF NEW.installation_id IS NOT NULL THEN
    SELECT * INTO v_inst FROM app_installations WHERE id = NEW.installation_id AND organization_id = NEW.organization_id;
    IF v_inst.status NOT IN ('active') AND TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'webhooks can only be created for an active installation' USING ERRCODE = '23514';
    END IF;
    IF v_scope IS NOT NULL AND NOT (v_scope = ANY (v_inst.granted_scopes)) THEN
      RAISE EXCEPTION 'topic % requires the % scope', NEW.topic, v_scope USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of topic, installation_id : Un abonnement exige la portée du sujet et
-- une installation active.
CREATE TRIGGER webhook_subscriptions_guard BEFORE INSERT OR UPDATE OF topic, installation_id ON webhook_subscriptions FOR EACH ROW EXECUTE FUNCTION webhook_subscription_guard();

-- Livraisons de webhook avec reprises et attente exponentielle. Le contenu est immuable.
CREATE TABLE webhook_deliveries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  subscription_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  topic text NOT NULL REFERENCES webhook_topics (code),
  event_id uuid NOT NULL,
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object' AND pg_column_size(payload) <= 65536),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','delivered','failed','abandoned')),
  attempts smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_http_status integer CHECK (last_http_status IS NULL OR last_http_status BETWEEN 100 AND 599),
  last_error text,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subscription_id, event_id),
  FOREIGN KEY (subscription_id, organization_id) REFERENCES webhook_subscriptions (id, organization_id),
  CONSTRAINT webhook_deliveries_delivered_date CHECK ((status = 'delivered') = (delivered_at IS NOT NULL))
);
CREATE INDEX webhook_deliveries_queue_idx ON webhook_deliveries (next_attempt_at) WHERE status IN ('pending','failed');
CREATE INDEX webhook_deliveries_subscription_idx ON webhook_deliveries (subscription_id, created_at DESC);

-- Contenu d'une livraison immuable, suppression refusée.
CREATE FUNCTION webhook_delivery_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'webhook deliveries are kept as a record' USING ERRCODE = '55000';
  END IF;
  IF (to_jsonb(NEW) - 'status' - 'attempts' - 'next_attempt_at' - 'last_http_status' - 'last_error' - 'delivered_at')
     IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'attempts' - 'next_attempt_at' - 'last_http_status' - 'last_error' - 'delivered_at') THEN
    RAISE EXCEPTION 'the content of a webhook delivery is immutable' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE delete or update : Contenu d'une livraison immuable, suppression refusée.
CREATE TRIGGER webhook_deliveries_guard BEFORE UPDATE OR DELETE ON webhook_deliveries FOR EACH ROW EXECUTE FUNCTION webhook_delivery_guard();

-- Publie un événement métier : écrit dans la file transactionnelle (outbox_events) et
-- prépare une livraison par abonnement actif. La charge utile reste minimale (identifiants
-- et statut) : l'application tierce lit le détail par l'API avec ses propres portées.
CREATE FUNCTION publish_domain_event(p_organization uuid, p_topic text, p_aggregate_type text, p_aggregate_id uuid, p_data jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE
  v_event uuid := gen_random_uuid();
  v_payload jsonb;
BEGIN
  v_payload := jsonb_build_object('topic', p_topic, 'event_id', v_event, 'organization_id', p_organization, 'resource_type', p_aggregate_type, 'resource_id', p_aggregate_id, 'occurred_at', now(), 'data', p_data);
  INSERT INTO outbox_events (aggregate_type, aggregate_id, event_type, dedupe_key, payload)
  VALUES (p_aggregate_type, p_aggregate_id::text, replace(p_topic, '/', '.'), p_topic || ':' || p_aggregate_id::text || ':' || txid_current()::text, v_payload)
  ON CONFLICT (dedupe_key) DO NOTHING;
  INSERT INTO webhook_deliveries (subscription_id, organization_id, topic, event_id, payload)
  SELECT s.id, s.organization_id, p_topic, v_event, v_payload
  FROM webhook_subscriptions s
  WHERE s.organization_id = p_organization AND s.topic = p_topic AND s.is_active
  ON CONFLICT DO NOTHING;
  RETURN v_event;
END;
$$;

-- Enregistre le résultat d'une livraison : succès, nouvel essai avec attente exponentielle
-- (30 s doublées à chaque essai, plafonnées à 6 h), abandon après 12 essais, et désactivation
-- de l'abonnement après failure_threshold échecs consécutifs.
CREATE FUNCTION record_webhook_result(p_delivery bigint, p_http_status integer, p_error text DEFAULT NULL) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_delivery webhook_deliveries;
  v_sub webhook_subscriptions;
  v_ok boolean := p_http_status BETWEEN 200 AND 299;
  v_status text;
BEGIN
  SELECT * INTO v_delivery FROM webhook_deliveries WHERE id = p_delivery FOR UPDATE;
  SELECT * INTO v_sub FROM webhook_subscriptions WHERE id = v_delivery.subscription_id FOR UPDATE;
  IF v_ok THEN
    UPDATE webhook_deliveries SET status = 'delivered', attempts = attempts + 1, last_http_status = p_http_status, last_error = NULL, delivered_at = now() WHERE id = p_delivery;
    UPDATE webhook_subscriptions SET consecutive_failures = 0 WHERE id = v_sub.id;
    RETURN 'delivered';
  END IF;
  v_status := CASE WHEN v_delivery.attempts + 1 >= 12 THEN 'abandoned' ELSE 'failed' END;
  UPDATE webhook_deliveries SET status = v_status, attempts = attempts + 1, last_http_status = p_http_status, last_error = left(p_error, 500),
    next_attempt_at = now() + make_interval(secs => least(21600, 30 * power(2, v_delivery.attempts)::integer))
  WHERE id = p_delivery;
  UPDATE webhook_subscriptions SET consecutive_failures = consecutive_failures + 1 WHERE id = v_sub.id;
  IF v_sub.is_active AND v_sub.consecutive_failures + 1 >= v_sub.failure_threshold THEN
    UPDATE webhook_subscriptions SET is_active = false, disabled_at = now(), disabled_reason = 'too many consecutive delivery failures' WHERE id = v_sub.id;
    IF v_sub.installation_id IS NOT NULL THEN
      INSERT INTO app_installation_events (installation_id, organization_id, event_type, details)
      VALUES (v_sub.installation_id, v_sub.organization_id, 'webhook_disabled', jsonb_build_object('topic', v_sub.topic, 'subscription_id', v_sub.id));
    END IF;
  END IF;
  RETURN v_status;
END;
$$;

-- Désinstallation : révoque les jetons, désactive les webhooks de l'installation et publie
-- le sujet app/uninstalled vers les abonnements de l'application elle-même.
CREATE FUNCTION app_installation_cleanup() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE app_access_tokens SET revoked_at = now() WHERE installation_id = NEW.id AND revoked_at IS NULL;
  PERFORM publish_domain_event(NEW.organization_id, 'app/uninstalled', 'app_installation', NEW.id, jsonb_build_object('app_id', NEW.app_id));
  UPDATE webhook_subscriptions SET is_active = false, disabled_at = now(), disabled_reason = 'app uninstalled' WHERE installation_id = NEW.id AND is_active;
  RETURN NULL;
END;
$$;
-- AFTER update of status : À la désinstallation : révoque les jetons, désactive les webhooks et
-- publie app/uninstalled.
CREATE TRIGGER app_installations_cleanup AFTER UPDATE OF status ON app_installations FOR EACH ROW WHEN (NEW.status = 'uninstalled' AND OLD.status <> 'uninstalled') EXECUTE FUNCTION app_installation_cleanup();

-- Publication automatique des événements métier vers les webhooks.
CREATE FUNCTION publish_invoice_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM publish_domain_event(NEW.organization_id, 'invoices/' || NEW.status::text, 'invoice', NEW.id, jsonb_build_object('number', NEW.number, 'doc_type', NEW.doc_type));
  RETURN NULL;
END;
$$;
-- AFTER update of status : Publie les événements d'émission et d'annulation des documents
-- commerciaux.
CREATE TRIGGER invoices_publish_event AFTER UPDATE OF status ON invoices FOR EACH ROW WHEN (NEW.status IN ('issued','cancelled') AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION publish_invoice_event();

-- Publie les événements de validation et de correction des écritures.
CREATE FUNCTION publish_entry_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM publish_domain_event(NEW.organization_id, 'accounting_entries/' || NEW.status::text, 'accounting_entry', NEW.id, jsonb_build_object('entry_number', NEW.entry_number));
  RETURN NULL;
END;
$$;
-- AFTER update of status : Publie les événements de validation et de correction des écritures.
CREATE TRIGGER accounting_entries_publish_event AFTER UPDATE OF status ON accounting_entries FOR EACH ROW WHEN (NEW.status IN ('validated','corrected') AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION publish_entry_event();

-- Publie les changements de statut et l'acceptation d'une déclaration.
CREATE FUNCTION publish_declaration_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM publish_domain_event(NEW.organization_id, 'declarations/status_changed', 'declaration_case', NEW.id, jsonb_build_object('reference', NEW.reference, 'status', NEW.status, 'is_sandbox', NEW.is_sandbox));
  IF NEW.status = 'accepted' THEN
    PERFORM publish_domain_event(NEW.organization_id, 'declarations/accepted', 'declaration_case', NEW.id, jsonb_build_object('reference', NEW.reference));
  END IF;
  RETURN NULL;
END;
$$;
-- AFTER update of status : Publie les changements de statut et l'acceptation d'une déclaration.
CREATE TRIGGER declaration_cases_publish_event AFTER UPDATE OF status ON declaration_cases FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION publish_declaration_event();

-- Publie le succès ou l'échec d'un paiement.
CREATE FUNCTION publish_payment_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM publish_domain_event(NEW.organization_id, 'payments/' || NEW.status::text, 'payment_attempt', NEW.id, jsonb_build_object('internal_reference', NEW.internal_reference, 'purpose', NEW.purpose));
  RETURN NULL;
END;
$$;
-- AFTER update of status : Publie le succès ou l'échec d'un paiement.
CREATE TRIGGER payment_attempts_publish_event AFTER UPDATE OF status ON payment_attempts FOR EACH ROW WHEN (NEW.status IN ('succeeded','failed') AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION publish_payment_event();

-- Publie la comptabilisation d'une écriture de journal.
CREATE FUNCTION publish_journal_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM publish_domain_event(NEW.organization_id, 'journal_entries/posted', 'journal_entry', NEW.id, jsonb_build_object('reference', NEW.reference));
  RETURN NULL;
END;
$$;
-- AFTER update of status : Publie la comptabilisation d'une écriture de journal.
CREATE TRIGGER journal_entries_publish_event AFTER UPDATE OF status ON journal_entries FOR EACH ROW WHEN (NEW.status = 'posted' AND OLD.status = 'draft') EXECUTE FUNCTION publish_journal_event();

-- Publie la finalisation d'une paie.
CREATE FUNCTION publish_payroll_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM publish_domain_event(NEW.organization_id, 'payroll_runs/finalized', 'payroll_run', NEW.id, jsonb_build_object('period_start', NEW.period_start, 'period_end', NEW.period_end));
  RETURN NULL;
END;
$$;
-- AFTER update of status : Publie la finalisation d'une paie.
CREATE TRIGGER payroll_runs_publish_event AFTER UPDATE OF status ON payroll_runs FOR EACH ROW WHEN (NEW.status = 'finalized' AND OLD.status = 'draft') EXECUTE FUNCTION publish_payroll_event();

-- ---------------------------------------------------------------------------
-- Métachamps : données personnalisées rattachées à une ressource (comme chez Shopify)
-- ---------------------------------------------------------------------------
CREATE TABLE metafield_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid REFERENCES organizations (id),
  app_id uuid REFERENCES app_listings (id),
  owner_type text NOT NULL CHECK (owner_type IN ('organization','accounting_entry','invoice','business_party','declaration_case','catalog_item','employee')),
  namespace text NOT NULL CHECK (namespace ~ '^[a-z][a-z0-9_]{1,40}$'),
  key text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text NOT NULL,
  description text,
  value_type text NOT NULL CHECK (value_type IN ('single_line_text','number_integer','number_decimal','boolean','date','url','json')),
  validations jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(validations) = 'object'),
  access text NOT NULL DEFAULT 'merchant_write' CHECK (access IN ('private','owner_app','merchant_read','merchant_write')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (organization_id, owner_type, namespace, key)
);
CREATE INDEX metafield_definitions_org_idx ON metafield_definitions (organization_id, owner_type);

-- Valeurs des champs personnalisés pour une ressource d'une organisation. Type et existence de la
-- ressource vérifiés à l'écriture.
CREATE TABLE metafield_values (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  definition_id uuid NOT NULL REFERENCES metafield_definitions (id),
  owner_id uuid NOT NULL,
  value jsonb NOT NULL CHECK (pg_column_size(value) <= 16384),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (definition_id, owner_id)
);
CREATE INDEX metafield_values_owner_idx ON metafield_values (organization_id, owner_id);
-- BEFORE update : Met à jour updated_at à chaque modification.
CREATE TRIGGER metafield_values_set_updated_at BEFORE UPDATE ON metafield_values FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Vérifie qu'une ressource existe dans l'organisation. Les noms de table viennent d'une
-- liste fermée, jamais d'une saisie.
CREATE FUNCTION metafield_owner_exists(p_type text, p_organization uuid, p_owner uuid) RETURNS boolean LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_table text;
  v_found boolean;
BEGIN
  IF p_type = 'organization' THEN
    RETURN p_owner = p_organization AND EXISTS (SELECT 1 FROM organizations WHERE id = p_organization);
  END IF;
  v_table := CASE p_type
    WHEN 'accounting_entry' THEN 'accounting_entries'
    WHEN 'invoice' THEN 'invoices'
    WHEN 'business_party' THEN 'business_parties'
    WHEN 'declaration_case' THEN 'declaration_cases'
    WHEN 'catalog_item' THEN 'catalog_items'
    WHEN 'employee' THEN 'employees'
  END;
  IF v_table IS NULL THEN
    RETURN false;
  END IF;
  EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE id = $1 AND organization_id = $2)', v_table) INTO v_found USING p_owner, p_organization;
  RETURN v_found;
END;
$$;

-- Vérifie le type de la valeur, l'existence de la ressource et la cohérence d'organisation.
CREATE FUNCTION metafield_value_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_def metafield_definitions;
BEGIN
  SELECT * INTO v_def FROM metafield_definitions WHERE id = NEW.definition_id;
  IF v_def.organization_id IS NOT NULL AND v_def.organization_id <> NEW.organization_id THEN
    RAISE EXCEPTION 'the metafield definition belongs to another organization' USING ERRCODE = '23514';
  END IF;
  IF NOT metafield_owner_exists(v_def.owner_type, NEW.organization_id, NEW.owner_id) THEN
    RAISE EXCEPTION 'the % %  does not exist in this organization', v_def.owner_type, NEW.owner_id USING ERRCODE = '23503';
  END IF;
  IF NOT (
    CASE v_def.value_type
      WHEN 'single_line_text' THEN jsonb_typeof(NEW.value) = 'string' AND char_length(NEW.value #>> '{}') <= 255 AND position(E'\n' IN (NEW.value #>> '{}')) = 0
      WHEN 'number_integer' THEN jsonb_typeof(NEW.value) = 'number' AND (NEW.value #>> '{}') ~ '^-?[0-9]+$'
      WHEN 'number_decimal' THEN jsonb_typeof(NEW.value) = 'number'
      WHEN 'boolean' THEN jsonb_typeof(NEW.value) = 'boolean'
      WHEN 'date' THEN jsonb_typeof(NEW.value) = 'string' AND (NEW.value #>> '{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      WHEN 'url' THEN jsonb_typeof(NEW.value) = 'string' AND (NEW.value #>> '{}') ~ '^https://'
      WHEN 'json' THEN true
    END
  ) THEN
    RAISE EXCEPTION 'the value does not match the type % of the definition', v_def.value_type USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of value, owner_id, definition_id : Vérifie le type de la valeur,
-- l'existence de la ressource et la cohérence d'organisation.
CREATE TRIGGER metafield_values_guard BEFORE INSERT OR UPDATE OF value, owner_id, definition_id ON metafield_values FOR EACH ROW EXECUTE FUNCTION metafield_value_guard();

-- ---------------------------------------------------------------------------
-- Extensions d'interface proposées par les applications
-- ---------------------------------------------------------------------------
CREATE TABLE extension_points (
  code text PRIMARY KEY CHECK (code ~ '^[a-z_]+(\.[a-z_]+)+$'),
  surface text NOT NULL,
  description text NOT NULL
);

-- Éléments d'interface fournis par une version d'application à un emplacement donné.
CREATE TABLE app_extensions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_version_id uuid NOT NULL REFERENCES app_versions (id),
  extension_point text NOT NULL REFERENCES extension_points (code),
  handle text NOT NULL CHECK (handle ~ '^[a-z0-9-]{2,60}$'),
  title text NOT NULL CHECK (char_length(title) <= 80),
  target_url text NOT NULL CHECK (target_url ~ '^https://[^@/]+(/|$)'),
  config jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(config) = 'object' AND pg_column_size(config) <= 8192),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (app_version_id, handle)
);
CREATE INDEX app_extensions_point_idx ON app_extensions (extension_point) WHERE is_active;

-- ---------------------------------------------------------------------------
-- Facturation des applications payantes
-- ---------------------------------------------------------------------------
CREATE TABLE app_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_id uuid NOT NULL REFERENCES app_listings (id),
  code text NOT NULL CHECK (code ~ '^[a-z0-9_-]{2,40}$'),
  name text NOT NULL,
  amount numeric(18,2) NOT NULL CHECK (amount >= 0),
  currency char(3) NOT NULL REFERENCES currencies (code),
  billing_interval text NOT NULL CHECK (billing_interval IN ('one_time','monthly','annual')),
  trial_days smallint NOT NULL DEFAULT 0 CHECK (trial_days BETWEEN 0 AND 365),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (app_id, code),
  UNIQUE (id, app_id)
);

-- Abonnement d'une installation à une offre. Un seul abonnement en cours par installation.
CREATE TABLE app_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL,
  organization_id uuid NOT NULL,
  app_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','cancelled','expired')),
  started_at timestamptz,
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  cancelled_at timestamptz,
  billing_reference text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (installation_id, organization_id) REFERENCES app_installations (id, organization_id),
  FOREIGN KEY (plan_id, app_id) REFERENCES app_plans (id, app_id),
  CONSTRAINT app_subscriptions_active_trace CHECK (status <> 'active' OR (started_at IS NOT NULL AND current_period_end IS NOT NULL)),
  CONSTRAINT app_subscriptions_cancel_trace CHECK ((status = 'cancelled') = (cancelled_at IS NOT NULL))
);
CREATE UNIQUE INDEX app_subscriptions_live_key ON app_subscriptions (installation_id) WHERE status IN ('pending','active');

-- L'offre appartient à l'application installée.
CREATE FUNCTION app_subscription_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_app uuid;
BEGIN
  SELECT app_id INTO v_app FROM app_installations WHERE id = NEW.installation_id AND organization_id = NEW.organization_id;
  IF v_app IS DISTINCT FROM NEW.app_id THEN
    RAISE EXCEPTION 'the plan belongs to another app than the installation' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of installation_id, app_id : L'offre appartient à l'application
-- installée.
CREATE TRIGGER app_subscriptions_guard BEFORE INSERT OR UPDATE OF installation_id, app_id ON app_subscriptions FOR EACH ROW EXECUTE FUNCTION app_subscription_guard();

-- ---------------------------------------------------------------------------
-- Audit : les actions faites par une application sont attribuées à son installation.
-- ---------------------------------------------------------------------------
ALTER TABLE audit_events ADD COLUMN app_installation_id uuid REFERENCES app_installations (id);
ALTER TABLE audit_events ADD CONSTRAINT audit_events_app_actor CHECK ((actor_type = 'app') = (app_installation_id IS NOT NULL));
CREATE INDEX audit_events_app_idx ON audit_events (app_installation_id, occurred_at DESC) WHERE app_installation_id IS NOT NULL;

-- L'identifiant d'installation entre dans l'empreinte de la ligne pour que l'attribution à une
-- application soit protégée. Il est ajouté seulement s'il existe (concat_ws ignore NULL) afin que
-- les empreintes des lignes antérieures restent valides.
CREATE OR REPLACE FUNCTION audit_digest(p audit_events, p_prev bytea) RETURNS bytea LANGUAGE sql STABLE AS $$
  SELECT sha256(convert_to(concat_ws('|',
    COALESCE(encode(p_prev, 'hex'), ''),
    p.id::text,
    to_char(p.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
    p.actor_type::text,
    COALESCE(p.actor_user_id::text, ''),
    COALESCE(p.organization_id::text, ''),
    p.action,
    COALESCE(p.object_type, ''),
    COALESCE(p.object_id, ''),
    p.outcome::text,
    COALESCE(p.reason, ''),
    COALESCE(p.correlation_id::text, ''),
    COALESCE(host(p.ip_address), ''),
    p.metadata::text,
    p.app_installation_id::text), 'UTF8'));
$$;

-- Vue d'ensemble des applications installées par organisation.
CREATE VIEW v_installed_apps AS
SELECT i.organization_id, i.id AS installation_id, a.code AS app_code, a.name AS app_name, a.kind, v.version, i.status,
  i.granted_scopes, i.installed_at,
  (SELECT count(*) FROM webhook_subscriptions w WHERE w.installation_id = i.id AND w.is_active) AS active_webhooks,
  (SELECT count(*) FROM app_access_tokens t WHERE t.installation_id = i.id AND t.revoked_at IS NULL) AS live_tokens
FROM app_installations i
JOIN app_listings a ON a.id = i.app_id
JOIN app_versions v ON v.id = i.app_version_id
WHERE i.status <> 'uninstalled';
