-- =============================================================================
-- Migration 0023 : boutique d'add-ons d'intégration (providers, plans, abonnements)
-- Prérequis : 0001 à 0022 (providers, connections, capabilities, payment_providers,
--             policies RLS, commentaires)
-- Contenu :
--   * enrichissement de `integration_providers` (fiche produit : logo, description,
--     contacts, visibilité, ordre d'affichage)
--   * nettoyage de `integration_connections` (devient infra plateforme :
--     suppression de `organization_id` et `owner_contact`, renommage `name` → `label`,
--     ajout de `is_primary` et `sort_order`)
--   * nouvelle table `integration_plans` (offres tarifaires : free, standard, enterprise)
--   * nouvelle table `integration_subscriptions` (l'add-on : une org souscrit à un
--     provider et à un plan)
--   * refactor de `payment_providers` (FK vers `integration_providers` au lieu de
--     `integration_connections`)
--   * `route_scope` explicite sur `integration_routes` (platform / organization / country)
--   * policies RLS et commentaires pour les nouvelles tables
-- =============================================================================
SET LOCAL search_path = public, extensions;

-- ═══════════════════════════════════════════════════════════════════════════
-- 1. ENRICHIR integration_providers (fiche produit)
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE integration_providers
  ADD COLUMN short_summary  text CHECK (short_summary IS NULL OR char_length(short_summary) <= 140),
  ADD COLUMN description    text,
  ADD COLUMN logo_url       text CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  ADD COLUMN cover_url      text CHECK (cover_url IS NULL OR cover_url ~ '^https://'),
  ADD COLUMN contact_email  text CHECK (contact_email IS NULL OR contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  ADD COLUMN contact_url    text CHECK (contact_url IS NULL OR contact_url ~ '^https://'),
  ADD COLUMN is_public      boolean NOT NULL DEFAULT false,
  ADD COLUMN is_featured    boolean NOT NULL DEFAULT false,
  ADD COLUMN sort_order     smallint NOT NULL DEFAULT 0;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2. NETTOYER integration_connections (infra plateforme uniquement)
-- ═══════════════════════════════════════════════════════════════════════════
-- Migrer owner_contact → provider.contact_email si le provider n'en a pas encore
UPDATE integration_providers p
   SET contact_email = c.owner_contact
  FROM integration_connections c
 WHERE c.provider_id = p.id
   AND p.contact_email IS NULL
   AND c.owner_contact IS NOT NULL;

ALTER TABLE integration_connections
  DROP COLUMN IF EXISTS organization_id CASCADE,
  DROP COLUMN IF EXISTS owner_contact;

ALTER TABLE integration_connections
  RENAME COLUMN name TO label;



-- L'ancienne version du guard (0015) référence `integration_connections.organization_id`,
-- supprimé ci-dessus. Le check « connexion org-owned » n'a plus de sens : toutes les
-- connexions sont désormais plateforme. Recréer la fonction sans cette référence.
CREATE OR REPLACE FUNCTION integration_route_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_capability_code text;
BEGIN
  IF NEW.capability_id IS NOT NULL THEN
    SELECT capability_code INTO v_capability_code
      FROM integration_capabilities
     WHERE id = NEW.capability_id;

    IF v_capability_code IS DISTINCT FROM NEW.capability_code THEN
      RAISE EXCEPTION 'route capability % does not match capability %',
        NEW.capability_code, v_capability_code
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


ALTER TABLE integration_connections
  ADD COLUMN is_primary  boolean NOT NULL DEFAULT false,
  ADD COLUMN sort_order  smallint NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS integration_connections_primary_key
  ON integration_connections (provider_id, environment)
  WHERE is_primary AND is_enabled;

-- ═══════════════════════════════════════════════════════════════════════════
-- 3. CRÉER integration_plans
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE integration_plans (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id           uuid NOT NULL REFERENCES integration_providers (id),
  code                  text NOT NULL CHECK (code ~ '^[a-z0-9_-]{2,40}$'),
  name                  text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 80),
  description           text,
  price_amount          numeric(18,2) NOT NULL DEFAULT 0 CHECK (price_amount >= 0),
  price_currency        char(3) NOT NULL REFERENCES currencies (code),
  billing_interval      text NOT NULL CHECK (billing_interval IN ('one_time','monthly','annual','usage')),
  trial_days            smallint NOT NULL DEFAULT 0 CHECK (trial_days BETWEEN 0 AND 365),
  included_capabilities text[] NOT NULL DEFAULT '{}',
  is_active             boolean NOT NULL DEFAULT true,
  sort_order            smallint NOT NULL DEFAULT 0,
  created_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, code)
);

-- ═══════════════════════════════════════════════════════════════════════════
-- 4. CRÉER integration_subscriptions (l'add-on)
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE integration_subscriptions (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     uuid NOT NULL REFERENCES organizations (id),
  provider_id         uuid NOT NULL REFERENCES integration_providers (id),
  plan_id             uuid NOT NULL REFERENCES integration_plans (id),
  status              text NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending','trialing','active','suspended','cancelled','expired')),
  subscribed_at       timestamptz NOT NULL DEFAULT now(),
  activated_at        timestamptz,
  trial_ends_at       timestamptz,
  current_period_end  timestamptz,
  cancelled_at        timestamptz,
  billing_reference   text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT integration_subscriptions_active_trace CHECK (
    (status <> 'active') OR (activated_at IS NOT NULL AND current_period_end IS NOT NULL)
  ),
  CONSTRAINT integration_subscriptions_cancelled_trace CHECK (
    (status = 'cancelled') = (cancelled_at IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS integration_subscriptions_live_key
  ON integration_subscriptions (organization_id, provider_id)
  WHERE status IN ('pending','trialing','active');

CREATE INDEX IF NOT EXISTS integration_subscriptions_org_idx
  ON integration_subscriptions (organization_id, status);

-- Trigger updated_at (cohérent avec les autres tables)
CREATE TRIGGER integration_subscriptions_set_updated_at
  BEFORE UPDATE ON integration_subscriptions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ═══════════════════════════════════════════════════════════════════════════
-- 5. REFACTOR payment_providers
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE payment_providers
  DROP CONSTRAINT IF EXISTS payment_providers_enabled_needs_connection;

ALTER TABLE payment_providers
  ADD COLUMN integration_provider_id uuid REFERENCES integration_providers (id);

UPDATE payment_providers pp
   SET integration_provider_id = c.provider_id
  FROM integration_connections c
 WHERE c.id = pp.integration_connection_id
   AND c.provider_id IS NOT NULL;

ALTER TABLE payment_providers
  DROP COLUMN integration_connection_id CASCADE;

ALTER TABLE payment_providers
  ADD CONSTRAINT payment_providers_enabled_needs_provider CHECK (
    NOT is_enabled OR kind = 'sandbox' OR integration_provider_id IS NOT NULL
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 6. Route scope explicite sur integration_routes
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE integration_routes
  ADD COLUMN route_scope text NOT NULL DEFAULT 'platform'
  CHECK (route_scope IN ('platform','organization','country'));

UPDATE integration_routes SET route_scope = 'organization' WHERE organization_id IS NOT NULL;
UPDATE integration_routes SET route_scope = 'country'
  WHERE organization_id IS NULL AND country_code IS NOT NULL;

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. Politiques RLS pour les nouvelles tables
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE integration_subscriptions ENABLE ROW LEVEL SECURITY;
CREATE POLICY integration_subscriptions_org_isolation ON integration_subscriptions
  FOR ALL TO guc_app
  USING (organization_id = ANY (app_organization_ids()))
  WITH CHECK (organization_id = ANY (app_organization_ids()));

ALTER TABLE integration_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY integration_plans_read ON integration_plans
  FOR SELECT TO guc_app
  USING (is_active);

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. Commentaires (préservés par generate_comments.py --check)
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── Tables ────────────────────────────────────────────────────────────────
COMMENT ON TABLE integration_plans IS
  'Offres tarifaires par provider d''intégration (free, standard, enterprise). Le prix du catalogue est MIN(price_amount) des plans actifs.';
COMMENT ON TABLE integration_subscriptions IS
  'Add-on : abonnement d''une organisation à un provider d''intégration. Une ligne active donne accès à toutes les capacités des connexions du provider, filtrées par le plan.';

-- ─── Colonnes ajoutées aux tables existantes ───────────────────────────────
COMMENT ON COLUMN integration_connections.label IS
  'Libellé affiché de la connexion (ex. « NotchPay Production »).';
COMMENT ON COLUMN integration_connections.is_primary IS
  'Connexion primaire pour ce (provider, environment). Une seule par couple. Utilisée par RouteExecutor par défaut.';
COMMENT ON COLUMN integration_connections.sort_order IS
  'Ordre d''affichage au sein d''une liste (petites valeurs d''abord).';

COMMENT ON COLUMN integration_providers.short_summary IS
  'Accroche d''une ligne (max 140 caractères) pour la carte du catalogue.';
COMMENT ON COLUMN integration_providers.description IS
  'Description longue du provider (markdown), affichée dans la fiche produit.';
COMMENT ON COLUMN integration_providers.logo_url IS
  'URL HTTPS du logo du provider (Supabase Storage), affiché dans la boutique d''add-ons.';
COMMENT ON COLUMN integration_providers.cover_url IS
  'URL HTTPS de l''image de couverture du provider (optionnel).';
COMMENT ON COLUMN integration_providers.contact_email IS
  'Contact vendor (propriétaire du provider), remplace l''ancien `connection.owner_contact`.';
COMMENT ON COLUMN integration_providers.contact_url IS
  'URL du support vendor (page d''aide ou contact).';
COMMENT ON COLUMN integration_providers.is_public IS
  'Vrai si le provider est visible dans le catalogue public d''add-ons.';
COMMENT ON COLUMN integration_providers.is_featured IS
  'Vrai si le provider est mis en avant dans la boutique.';
COMMENT ON COLUMN integration_providers.sort_order IS
  'Ordre d''affichage au sein d''une liste (petites valeurs d''abord).';

COMMENT ON COLUMN payment_providers.integration_provider_id IS
  'Système externe de l''annuaire que ce connecteur représente (remplace `integration_connection_id`).';

COMMENT ON COLUMN integration_routes.route_scope IS
  'Portée de la route : platform (défaut), organization ou country.';

-- ─── Colonnes integration_plans ────────────────────────────────────────────
COMMENT ON COLUMN integration_plans.id IS
  'Identifiant unique de la ligne.';
COMMENT ON COLUMN integration_plans.provider_id IS
  'Prestataire ou système externe concerné.';
COMMENT ON COLUMN integration_plans.code IS
  'Code court stable, utilisé dans les échanges et la configuration.';
COMMENT ON COLUMN integration_plans.name IS
  'Nom ou libellé.';
COMMENT ON COLUMN integration_plans.description IS
  'Texte descriptif.';
COMMENT ON COLUMN integration_plans.price_amount IS
  'Prix du plan, NUMERIC(18,2), dans la devise `price_currency`.';
COMMENT ON COLUMN integration_plans.price_currency IS
  'Devise du prix du plan (code ISO 4217).';
COMMENT ON COLUMN integration_plans.billing_interval IS
  'Périodicité de la facturation. Valeurs : one_time, monthly, annual, usage.';
COMMENT ON COLUMN integration_plans.trial_days IS
  'Jours d''essai gratuit.';
COMMENT ON COLUMN integration_plans.included_capabilities IS
  'Codes de capacités inclus dans ce plan tarifaire.';
COMMENT ON COLUMN integration_plans.is_active IS
  'Vrai si l''élément est utilisable.';
COMMENT ON COLUMN integration_plans.sort_order IS
  'Ordre d''affichage au sein d''une liste (petites valeurs d''abord).';
COMMENT ON COLUMN integration_plans.created_at IS
  'Date et heure de création.';

-- ─── Colonnes integration_subscriptions ────────────────────────────────────
COMMENT ON COLUMN integration_subscriptions.id IS
  'Identifiant unique de la ligne.';
COMMENT ON COLUMN integration_subscriptions.organization_id IS
  'Organisation propriétaire de la ligne. Sert à l''isolation entre organisations.';
COMMENT ON COLUMN integration_subscriptions.provider_id IS
  'Prestataire ou système externe concerné.';
COMMENT ON COLUMN integration_subscriptions.plan_id IS
  'Plan tarifaire souscrit.';
COMMENT ON COLUMN integration_subscriptions.status IS
  'Cycle de vie de l''add-on : pending, trialing, active, suspended, cancelled, expired.';
COMMENT ON COLUMN integration_subscriptions.subscribed_at IS
  'Date de souscription à l''add-on (peut précéder l''activation).';
COMMENT ON COLUMN integration_subscriptions.activated_at IS
  'Date d''activation.';
COMMENT ON COLUMN integration_subscriptions.trial_ends_at IS
  'Fin de l''essai gratuit.';
COMMENT ON COLUMN integration_subscriptions.current_period_end IS
  'Fin de la période facturée en cours. Requis pour status=active (contrainte active_trace).';
COMMENT ON COLUMN integration_subscriptions.cancelled_at IS
  'Date d''annulation.';
COMMENT ON COLUMN integration_subscriptions.billing_reference IS
  'Référence de facturation chez l''émetteur.';
COMMENT ON COLUMN integration_subscriptions.created_at IS
  'Date et heure de création.';
COMMENT ON COLUMN integration_subscriptions.updated_at IS
  'Date et heure de la dernière modification.';

-- ─── Contraintes ajoutées aux tables existantes ────────────────────────────
COMMENT ON CONSTRAINT payment_providers_enabled_needs_provider ON payment_providers IS
  $c$Règle de validité « enabled needs provider » : CHECK (((NOT is_enabled) OR (kind = 'sandbox'::provider_kind) OR (integration_provider_id IS NOT NULL)))$c$;
COMMENT ON CONSTRAINT payment_providers_integration_provider_id_fkey ON payment_providers IS
  $c$Clé étrangère « integration provider id fkey » : FOREIGN KEY (integration_provider_id) REFERENCES integration_providers(id)$c$;

COMMENT ON CONSTRAINT integration_providers_short_summary_check ON integration_providers IS
  $c$Règle de validité « short summary check » : CHECK (((short_summary IS NULL) OR (char_length(short_summary) <= 140)))$c$;
COMMENT ON CONSTRAINT integration_providers_logo_url_check ON integration_providers IS
  $c$Règle de validité « logo url check » : CHECK (((logo_url IS NULL) OR (logo_url ~ '^https://'::text)))$c$;
COMMENT ON CONSTRAINT integration_providers_cover_url_check ON integration_providers IS
  $c$Règle de validité « cover url check » : CHECK (((cover_url IS NULL) OR (cover_url ~ '^https://'::text)))$c$;
COMMENT ON CONSTRAINT integration_providers_contact_email_check ON integration_providers IS
  $c$Règle de validité « contact email check » : CHECK (((contact_email IS NULL) OR (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'::text)))$c$;
COMMENT ON CONSTRAINT integration_providers_contact_url_check ON integration_providers IS
  $c$Règle de validité « contact url check » : CHECK (((contact_url IS NULL) OR (contact_url ~ '^https://'::text)))$c$;

COMMENT ON CONSTRAINT integration_routes_route_scope_check ON integration_routes IS
  $c$Règle de validité « route scope check » : CHECK ((route_scope = ANY (ARRAY['platform'::text, 'organization'::text, 'country'::text])))$c$;

-- ─── Contraintes integration_plans ─────────────────────────────────────────
COMMENT ON CONSTRAINT integration_plans_provider_id_fkey ON integration_plans IS
  $c$Clé étrangère « provider id fkey » : FOREIGN KEY (provider_id) REFERENCES integration_providers(id)$c$;
COMMENT ON CONSTRAINT integration_plans_price_currency_fkey ON integration_plans IS
  $c$Clé étrangère « price currency fkey » : FOREIGN KEY (price_currency) REFERENCES currencies(code)$c$;
COMMENT ON CONSTRAINT integration_plans_code_check ON integration_plans IS
  $c$Règle de validité « code check » : CHECK ((code ~ '^[a-z0-9_-]{2,40}$'::text))$c$;
COMMENT ON CONSTRAINT integration_plans_name_check ON integration_plans IS
  $c$Règle de validité « name check » : CHECK (((char_length(btrim(name)) >= 2) AND (char_length(btrim(name)) <= 80)))$c$;
COMMENT ON CONSTRAINT integration_plans_price_amount_check ON integration_plans IS
  $c$Règle de validité « price amount check » : CHECK ((price_amount >= (0)::numeric))$c$;
COMMENT ON CONSTRAINT integration_plans_billing_interval_check ON integration_plans IS
  $c$Règle de validité « billing interval check » : CHECK ((billing_interval = ANY (ARRAY['one_time'::text, 'monthly'::text, 'annual'::text, 'usage'::text])))$c$;
COMMENT ON CONSTRAINT integration_plans_trial_days_check ON integration_plans IS
  $c$Règle de validité « trial days check » : CHECK (((trial_days >= 0) AND (trial_days <= 365)))$c$;
COMMENT ON CONSTRAINT integration_plans_provider_id_code_key ON integration_plans IS
  $c$Unicité « provider id code key » : UNIQUE (provider_id, code)$c$;

-- ─── Contraintes integration_subscriptions ─────────────────────────────────
COMMENT ON CONSTRAINT integration_subscriptions_organization_id_fkey ON integration_subscriptions IS
  $c$Clé étrangère « organization id fkey » : FOREIGN KEY (organization_id) REFERENCES organizations(id)$c$;
COMMENT ON CONSTRAINT integration_subscriptions_provider_id_fkey ON integration_subscriptions IS
  $c$Clé étrangère « provider id fkey » : FOREIGN KEY (provider_id) REFERENCES integration_providers(id)$c$;
COMMENT ON CONSTRAINT integration_subscriptions_plan_id_fkey ON integration_subscriptions IS
  $c$Clé étrangère « plan id fkey » : FOREIGN KEY (plan_id) REFERENCES integration_plans(id)$c$;
COMMENT ON CONSTRAINT integration_subscriptions_status_check ON integration_subscriptions IS
  $c$Règle de validité « status check » : CHECK ((status = ANY (ARRAY['pending'::text, 'trialing'::text, 'active'::text, 'suspended'::text, 'cancelled'::text, 'expired'::text])))$c$;
COMMENT ON CONSTRAINT integration_subscriptions_active_trace ON integration_subscriptions IS
  $c$Règle de validité « active trace » : CHECK (((status <> 'active'::text) OR ((activated_at IS NOT NULL) AND (current_period_end IS NOT NULL))))$c$;
COMMENT ON CONSTRAINT integration_subscriptions_cancelled_trace ON integration_subscriptions IS
  $c$Règle de validité « cancelled trace » : CHECK (((status = 'cancelled'::text) = (cancelled_at IS NOT NULL)))$c$;

-- ─── Index ─────────────────────────────────────────────────────────────────
COMMENT ON INDEX integration_connections_primary_key IS
  $c$Index unique de integration_connections USING btree (provider_id, environment) WHERE (is_primary AND is_enabled)$c$;

COMMENT ON INDEX integration_subscriptions_live_key IS
  $c$Index unique de integration_subscriptions USING btree (organization_id, provider_id) WHERE (status = ANY (ARRAY['pending'::text, 'trialing'::text, 'active'::text]))$c$;
COMMENT ON INDEX integration_subscriptions_org_idx IS
  $c$Index de integration_subscriptions USING btree (organization_id, status)$c$;

-- ─── Trigger ───────────────────────────────────────────────────────────────
COMMENT ON TRIGGER integration_subscriptions_set_updated_at ON integration_subscriptions IS
  $c$BEFORE update : Met à jour updated_at à chaque modification.$c$;