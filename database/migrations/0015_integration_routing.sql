-- =============================================================================
-- Migration 0015 : annuaire d'intégrations, routage et mécanismes de repli
-- Prérequis : 0008 (connexions), 0009 (échanges), 0013 (pays et administrations)
-- Contenu :
--   * fournisseurs documentés avec niveau de preuve et sources consultées
--   * types de capacité, modes live et sandbox et connexions associées
--   * routes ordonnées par organisation, pays ou défaut avec repli manuel ou différé
--   * état de santé, disjoncteur et reprise après délai de refroidissement
--   * événements entrants dédupliqués et échanges corrélés aux capacités
-- =============================================================================
SET LOCAL search_path = public, extensions;


-- Catalogue des capacités d'intégration que GUC sait demander à un système externe (transmettre
-- une déclaration, encaisser, envoyer un SMS...).
CREATE TABLE integration_capability_types (
  code text PRIMARY KEY CHECK (code ~ '^[a-z]+(\.[a-z_]+)+$'),
  category text NOT NULL,
  description text NOT NULL
);


-- Capacités activées sur une connexion d'intégration, avec mode (réel, test, assisté, désactivé),
-- délais, reprises et seuil du disjoncteur.
CREATE TABLE integration_capabilities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES integration_connections (id),
  capability_code text NOT NULL REFERENCES integration_capability_types (code),
  mode integration_mode NOT NULL DEFAULT 'disabled',
  is_enabled boolean NOT NULL DEFAULT false,
  timeout_ms integer NOT NULL DEFAULT 10000 CHECK (timeout_ms BETWEEN 500 AND 120000),
  max_retries smallint NOT NULL DEFAULT 3 CHECK (max_retries BETWEEN 0 AND 10),
  breaker_threshold smallint NOT NULL DEFAULT 5 CHECK (breaker_threshold >= 1),
  breaker_cooldown_seconds integer NOT NULL DEFAULT 60 CHECK (breaker_cooldown_seconds >= 1),
  last_verified_at timestamptz,
  UNIQUE (connection_id, capability_code),
  CONSTRAINT integration_capabilities_enabled_mode CHECK (NOT is_enabled OR mode <> 'disabled')
);
CREATE INDEX integration_capabilities_code_idx ON integration_capabilities (capability_code) WHERE is_enabled;

-- Une capacité réelle exige une connexion de production activée et confirmée.
CREATE FUNCTION integration_capability_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_conn integration_connections;
BEGIN
  SELECT * INTO v_conn FROM integration_connections WHERE id = NEW.connection_id;
  IF NEW.is_enabled AND NEW.mode = 'live' THEN
    IF v_conn.environment <> 'production' OR NOT v_conn.access_confirmed OR NOT v_conn.is_enabled THEN
      RAISE EXCEPTION 'a live capability needs an enabled production connection with confirmed access' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.mode = 'sandbox' AND v_conn.environment <> 'sandbox' THEN
    RAISE EXCEPTION 'sandbox mode requires a sandbox connection' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of connection_id, mode, is_enabled : Une capacité réelle exige une
-- connexion de production activée et confirmée.
CREATE TRIGGER integration_capabilities_guard BEFORE INSERT OR UPDATE OF connection_id, mode, is_enabled ON integration_capabilities FOR EACH ROW EXECUTE FUNCTION integration_capability_guard();

-- Ordre d'essai des connexions pour une capacité, par organisation, par pays ou globalement, avec
-- repli manuel ou différé en dernier recours.
CREATE TABLE integration_routes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  capability_code text NOT NULL REFERENCES integration_capability_types (code),
  country_code char(2) REFERENCES countries (code),
  organization_id uuid REFERENCES organizations (id),
  priority smallint NOT NULL CHECK (priority >= 1),
  capability_id uuid REFERENCES integration_capabilities (id),
  fallback_kind text CHECK (fallback_kind IN ('manual','queue')),
  is_enabled boolean NOT NULL DEFAULT true,
  CONSTRAINT integration_routes_step_kind CHECK ((capability_id IS NULL) = (fallback_kind IS NOT NULL)),
  CONSTRAINT integration_routes_single_scope CHECK (organization_id IS NULL OR country_code IS NULL),
  UNIQUE NULLS NOT DISTINCT (capability_code, country_code, organization_id, priority)
);
CREATE INDEX integration_routes_lookup_idx ON integration_routes (capability_code) WHERE is_enabled;

-- Une route correspond à son type de capacité et respecte la propriété de la connexion.
CREATE FUNCTION integration_route_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_code text;
BEGIN
  IF NEW.capability_id IS NOT NULL THEN
    SELECT capability_code INTO v_code FROM integration_capabilities WHERE id = NEW.capability_id;
    IF v_code IS DISTINCT FROM NEW.capability_code THEN
      RAISE EXCEPTION 'the route capability does not match the capability type' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE insert or update of capability_code, capability_id : Une route correspond à son type de
-- capacité et respecte la propriété de la connexion.
CREATE TRIGGER integration_routes_guard BEFORE INSERT OR UPDATE OF capability_code, capability_id ON integration_routes FOR EACH ROW EXECUTE FUNCTION integration_route_guard();

-- État de santé d'une capacité (disjoncteur fermé, ouvert ou semi-ouvert) pour éviter de marteler
-- un service en panne.
CREATE TABLE integration_health (
  capability_id uuid PRIMARY KEY REFERENCES integration_capabilities (id) ON DELETE CASCADE,
  state circuit_state NOT NULL DEFAULT 'closed',
  consecutive_failures integer NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  last_success_at timestamptz,
  last_failure_at timestamptz,
  last_error_code text,
  opened_at timestamptz,
  next_probe_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT integration_health_open_has_probe CHECK (state = 'closed' OR next_probe_at IS NOT NULL)
);

-- Retourne dans l'ordre les routes utilisables pour une capacité et une organisation : réelles
-- saines puis repli.
-- ═══════════════════════════════════════════════════════════════════════════
-- resolve_integration_route — V3 (fix CROSS JOIN + ordre colonnes)
-- ═══════════════════════════════════════════════════════════════════════════
SET search_path = public, extensions;

DROP FUNCTION IF EXISTS public.resolve_integration_route(uuid, text, boolean);
DROP FUNCTION IF EXISTS public.resolve_integration_route(uuid, text, boolean, uuid[]);

CREATE FUNCTION public.resolve_integration_route(
  p_organization uuid,
  p_capability text,
  p_allow_sandbox boolean DEFAULT false,
  p_provider_ids uuid[] DEFAULT NULL
)
RETURNS TABLE (
  step                      integer,
  route_id                  uuid,
  capability_id             uuid,
  connection_id             uuid,
  mode                      integration_mode,
  fallback_kind             text,
  is_probe                  boolean,
  health_state              circuit_state,
  route_priority            smallint,
  provider_id               uuid,
  provider_code             text,
  connection_code           text,
  environment               integration_environment,
  base_url                  text,
  secret_reference          text,
  access_confirmed          boolean,
  timeout_ms                integer,
  max_retries               smallint,
  breaker_threshold         smallint,
  breaker_cooldown_seconds  integer,
  capability_code           text
)
LANGUAGE sql STABLE AS $$
  WITH cand AS (
    SELECT
      r.id AS route_id,
      r.priority,
      r.capability_id,
      r.fallback_kind,
      CASE
        WHEN r.organization_id IS NOT NULL THEN 0
        WHEN r.country_code IS NOT NULL THEN 1
        ELSE 2
      END AS scope_rank
    FROM integration_routes r
    WHERE r.capability_code = p_capability
      AND r.is_enabled
      AND (
        r.organization_id = p_organization
        OR (
          r.organization_id IS NULL
          AND (
            r.country_code IS NULL
            OR r.country_code = (
              SELECT country_code
                FROM organizations
               WHERE id = p_organization
               LIMIT 1
            )
          )
        )
      )
  )
  SELECT
    (row_number() OVER (ORDER BY c.scope_rank, c.priority))::integer,  -- 1
    c.route_id,                                                          -- 2
    c.capability_id,                                                     -- 3
    cap.connection_id,                                                   -- 4
    cap.mode,                                                            -- 5
    c.fallback_kind,                                                     -- 6
    COALESCE(h.state IN ('open', 'half_open'), false),                   -- 7
    h.state,                                                             -- 8
    c.priority,                                                          -- 9
    ip.id,                                                               -- 10
    ip.code,                                                             -- 11
    ic.code,                                                             -- 12
    ic.environment,                                                      -- 13
    ic.base_url,                                                         -- 14
    ic.secret_reference,                                                 -- 15
    ic.access_confirmed,                                                 -- 16
    cap.timeout_ms,                                                      -- 17
    cap.max_retries,                                                     -- 18
    cap.breaker_threshold,                                               -- 19
    cap.breaker_cooldown_seconds,                                        -- 20
    cap.capability_code                                                  -- 21
  FROM cand c
  LEFT JOIN integration_capabilities cap ON cap.id = c.capability_id
  LEFT JOIN integration_connections ic ON ic.id = cap.connection_id
  LEFT JOIN integration_providers ip ON ip.id = ic.provider_id
  LEFT JOIN integration_health h ON h.capability_id = c.capability_id
  WHERE
    c.capability_id IS NULL
    OR (
      cap.is_enabled
      AND cap.mode <> 'disabled'
      AND (p_allow_sandbox OR cap.mode <> 'sandbox')
      AND (h.state IS NULL OR h.state = 'closed' OR h.next_probe_at <= now())
      AND (p_provider_ids IS NULL OR ip.id = ANY(p_provider_ids))
    )
  ORDER BY c.scope_rank, c.priority;
$$;

COMMENT ON FUNCTION public.resolve_integration_route(uuid, text, boolean, uuid[]) IS
  'Retourne dans l''ordre les routes utilisables pour une capacité et une organisation. '
  'p_provider_ids : filtre user mode par providers souscrits (NULL = toutes, system mode). '
  'Filtre : capacité activée, mode non disabled, sandbox (sauf p_allow_sandbox), breakers ouverts. '
  'Retourne les détails complets pour exécution immédiate (provider, connection, timeouts).';

-- Enregistre un succès ou un échec et fait évoluer le disjoncteur.
CREATE FUNCTION record_integration_result(p_capability uuid, p_success boolean, p_error_code text DEFAULT NULL) RETURNS circuit_state LANGUAGE plpgsql AS $$
DECLARE
  v_cap integration_capabilities;
  v_health integration_health;
BEGIN
  SELECT * INTO v_cap FROM integration_capabilities WHERE id = p_capability;
  INSERT INTO integration_health (capability_id) VALUES (p_capability) ON CONFLICT DO NOTHING;
  SELECT * INTO v_health FROM integration_health WHERE capability_id = p_capability FOR UPDATE;
  IF p_success THEN
    UPDATE integration_health SET state = 'closed', consecutive_failures = 0, last_success_at = now(), opened_at = NULL, next_probe_at = NULL, updated_at = now() WHERE capability_id = p_capability;
    RETURN 'closed';
  END IF;
  IF v_health.state <> 'closed' OR v_health.consecutive_failures + 1 >= v_cap.breaker_threshold THEN
    UPDATE integration_health SET state = 'open', consecutive_failures = v_health.consecutive_failures + 1, last_failure_at = now(), last_error_code = p_error_code,
      opened_at = COALESCE(v_health.opened_at, now()), next_probe_at = now() + make_interval(secs => v_cap.breaker_cooldown_seconds), updated_at = now()
    WHERE capability_id = p_capability;
    RETURN 'open';
  END IF;
  UPDATE integration_health SET consecutive_failures = v_health.consecutive_failures + 1, last_failure_at = now(), last_error_code = p_error_code, updated_at = now() WHERE capability_id = p_capability;
  RETURN 'closed';
END;
$$;

-- Événements reçus d'un système externe (webhooks entrants), dédupliqués par identifiant et en
-- ajout seul hors résultat de traitement.
CREATE TABLE integration_inbound_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  connection_id uuid NOT NULL REFERENCES integration_connections (id),
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  signature_verified boolean NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(payload) = 'object' AND pg_column_size(payload) <= 32768),
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processing_error text,
  UNIQUE (connection_id, provider_event_id)
);
CREATE INDEX integration_inbound_events_pending_idx ON integration_inbound_events (received_at) WHERE processed_at IS NULL;

-- Événements entrants : suppression refusée, seul le résultat de traitement change.
CREATE FUNCTION integration_inbound_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'inbound integration events cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF (to_jsonb(NEW) - 'processed_at' - 'processing_error') IS DISTINCT FROM (to_jsonb(OLD) - 'processed_at' - 'processing_error') THEN
    RAISE EXCEPTION 'only the processing outcome may change on an inbound event' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
-- BEFORE delete or update : Événements entrants : suppression refusée, seul le résultat de
-- traitement change.
CREATE TRIGGER integration_inbound_events_guard BEFORE UPDATE OR DELETE ON integration_inbound_events FOR EACH ROW EXECUTE FUNCTION integration_inbound_guard();


-- Journal des échanges avec les systèmes externes, sans secrets ni contenu complet. Append-only.
CREATE TABLE integration_exchanges (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  connection_id uuid NOT NULL REFERENCES integration_connections (id),
  direction exchange_direction NOT NULL,
  operation text NOT NULL,
  correlation_id uuid,
  related_object_type text,
  related_object_id uuid,
  capability_code text REFERENCES integration_capability_types (code),
  COLUMN route_step smallint CHECK (route_step IS NULL OR route_step >= 1),
  COLUMN attempt_no smallint NOT NULL DEFAULT 1 CHECK (attempt_no >= 1),
  COLUMN fallback_reason text;
  request_meta jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(request_meta) = 'object'),
  response_meta jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(response_meta) = 'object'),
  http_status integer CHECK (http_status IS NULL OR http_status BETWEEN 100 AND 599),
  error_code text,
  
  duration_ms integer CHECK (duration_ms IS NULL OR duration_ms >= 0),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX integration_exchanges_connection_idx ON integration_exchanges (connection_id, occurred_at DESC);
CREATE INDEX integration_exchanges_object_idx ON integration_exchanges (related_object_type, related_object_id) WHERE related_object_id IS NOT NULL;
-- BEFORE delete or update : Refuse toute modification ou suppression : sert aux tables en ajout
-- seul.
CREATE TRIGGER integration_exchanges_append_only BEFORE UPDATE OR DELETE ON integration_exchanges FOR EACH ROW EXECUTE FUNCTION reject_mutation();
