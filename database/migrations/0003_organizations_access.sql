-- =============================================================================
-- Migration 0003 : organisations, rôles et contrôle des accès
-- Prérequis : 0001 (types métier), 0002 (utilisateurs)
-- Contenu :
--   * organisations, devises et dossiers de vérification
--   * rôles et permissions globaux ou propres à une organisation
--   * appartenances, habilitations accordées et affectations de rôles plateforme
--   * invitations avec expiration et suivi de leur acceptation
-- =============================================================================
SET LOCAL search_path = public, extensions;

-- Rôle applicatif (NOLOGIN) — utilisé par les migrations 0011/0021 et par
-- les GRANT de cette migration. Créé idempotemment ici pour que les GRANT
-- de 0003 fonctionnent AVANT la migration 0011 (où il est aussi déclaré).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'guc_app') THEN
    CREATE ROLE guc_app NOLOGIN;
  END IF;
END
$$;

-- Devises autorisées. Seule XAF est chargée (D-019 : FCFA uniquement au lancement).
CREATE TABLE currencies (
  code char(3) PRIMARY KEY CHECK (code ~ '^[A-Z]{3}$'),
  name text NOT NULL,
  minor_unit smallint NOT NULL CHECK (minor_unit BETWEEN 0 AND 4),
  is_enabled boolean NOT NULL DEFAULT true
);

-- Auto-crée une devise désactivée (is_enabled = false) si absente. Utilisée exclusivement par
-- SyncExchangeRatesUseCase. SECURITY DEFINER pour contourner le REVOKE de la migration 0011.
CREATE OR REPLACE FUNCTION sync_ensure_currency(
  p_code        char(3),
  p_name        text,
  p_minor_unit  smallint
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_code !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'invalid currency code: %', p_code
      USING ERRCODE = '23514';
  END IF;
  IF p_minor_unit < 0 OR p_minor_unit > 4 THEN
    RAISE EXCEPTION 'invalid minor_unit for %: %', p_code, p_minor_unit
      USING ERRCODE = '23514';
  END IF;
  IF p_name IS NULL OR char_length(btrim(p_name)) = 0 THEN
    RAISE EXCEPTION 'currency name is required for %', p_code
      USING ERRCODE = '23514';
  END IF;

  INSERT INTO currencies (code, name, minor_unit, is_enabled)
  VALUES (p_code, btrim(p_name), p_minor_unit, false)
  ON CONFLICT (code) DO NOTHING;
END;
$$;

-- Le worker cron (rôle guc_app) peut appeler la fonction ; aucun utilisateur
-- ne peut l'appeler directement (elle n'est pas exposée en HTTP, mais on
-- restreint le GRANT pour limiter la surface).
REVOKE ALL ON FUNCTION sync_ensure_currency(char(3), text, smallint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sync_ensure_currency(char(3), text, smallint)
  TO guc_app;

COMMENT ON FUNCTION sync_ensure_currency(char(3), text, smallint) IS
  'Auto-crée une devise désactivée (is_enabled = false) si absente. '
  'Utilisée exclusivement par SyncExchangeRatesUseCase. '
  'SECURITY DEFINER pour contourner le REVOKE de la migration 0011.';

  

-- Espace de travail d'un contribuable : personne physique (individual) ou entité (legal_entity).
-- Hypothèse H-01 pour D-004 : un seul concept porte profil fiscal et organisation.
CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind organization_kind NOT NULL,
  legal_name text NOT NULL CHECK (char_length(btrim(legal_name)) BETWEEN 2 AND 250),
  trade_name text CHECK (trade_name IS NULL OR char_length(btrim(trade_name)) BETWEEN 1 AND 250),
  sector text,
  country_code char(2) NOT NULL DEFAULT 'CM' CHECK (country_code ~ '^[A-Z]{2}$'),
  region text,
  city text,
  address text,
  niu text CHECK (niu IS NULL OR (niu = upper(niu) AND niu ~ '^[A-Z0-9]{5,30}$')),
  base_currency char(3) NOT NULL DEFAULT 'XAF' REFERENCES currencies (code),
  verification_status verification_status NOT NULL DEFAULT 'to_complete',
  verified_at timestamptz,
  require_declaration_review boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  closed_by uuid REFERENCES users (id) ON DELETE NO ACTION,
  closed_reason text,
  CONSTRAINT organizations_verified_has_date CHECK (verification_status <> 'verified' OR verified_at IS NOT NULL),
  CONSTRAINT organizations_closure_consistency CHECK ((closed_at IS NULL) = (closed_by IS NULL)),
  CONSTRAINT organizations_closed_reason_check CHECK (closed_reason IS NULL OR (char_length(btrim(closed_reason)) >= 3 AND char_length(closed_reason) <= 500))
);

COMMENT ON COLUMN organizations.closed_by IS
  'Utilisateur ayant fermé (soft-delete) l''organisation. NULL si active.';
COMMENT ON COLUMN organizations.closed_reason IS
  'Motif de la fermeture (3–500 chars). NULL si active ou motif non renseigné.';


CREATE UNIQUE INDEX organizations_niu_active_key ON organizations (niu) WHERE niu IS NOT NULL AND closed_at IS NULL;
CREATE INDEX organizations_created_by_idx ON organizations (created_by);
CREATE INDEX organizations_closed_at_idx ON organizations (closed_at) WHERE closed_at IS NOT NULL;

-- BEFORE update : Met à jour updated_at à chaque modification.
CREATE TRIGGER organizations_set_updated_at BEFORE UPDATE ON organizations FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE document_sequences ADD CONSTRAINT document_sequences_organization_fk FOREIGN KEY (organization_id) REFERENCES organizations (id);

-- Historique des vérifications d'identité, de NIU et d'activité avec leur résultat et leur source
-- (UC-02). Append-only.
CREATE TABLE organization_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  check_type text NOT NULL CHECK (check_type IN ('niu','identity','activity')),
  result verification_result NOT NULL,
  source verification_source NOT NULL,
  external_reference text,
  checked_by uuid REFERENCES users (id),
  checked_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  CONSTRAINT organization_verifications_actor CHECK (source = 'integration' OR checked_by IS NOT NULL)
);
CREATE INDEX organization_verifications_org_idx ON organization_verifications (organization_id, checked_at DESC);
-- BEFORE delete or update : Refuse toute modification ou suppression : sert aux tables en ajout
-- seul.
CREATE TRIGGER organization_verifications_append_only BEFORE UPDATE OR DELETE ON organization_verifications FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- Rôles d'organisation ou de plateforme. Les rôles système (organization_id nul) sont fixes (H-04,
-- D-011).
CREATE TABLE roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL CHECK (code ~ '^[a-z_]+$'),
  label text NOT NULL,
  scope_kind role_scope_kind NOT NULL,
  organization_id uuid REFERENCES organizations (id),
  is_system boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT roles_platform_has_no_organization CHECK (scope_kind = 'organization' OR organization_id IS NULL),
  CONSTRAINT roles_custom_needs_organization CHECK (is_system OR organization_id IS NOT NULL)
);
CREATE UNIQUE INDEX roles_code_key ON roles (code, COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- Catalogue des permissions atomiques vérifiées côté serveur.
CREATE TABLE permissions (
  code text PRIMARY KEY CHECK (code ~ '^[a-z_]+\.[a-z_]+$'),
  scope_kind role_scope_kind NOT NULL,
  description text NOT NULL
);

-- Association rôle - permission.
CREATE TABLE role_permissions (
  role_id uuid NOT NULL REFERENCES roles (id) ON DELETE CASCADE,
  permission_code text NOT NULL REFERENCES permissions (code),
  PRIMARY KEY (role_id, permission_code)
);
CREATE INDEX role_permissions_permission_idx ON role_permissions (permission_code);

-- Appartenance d'un utilisateur à une organisation (UC-08). Une seule ligne par couple,
-- l'historique de statut passe par l'audit.
CREATE TABLE organization_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  user_id uuid NOT NULL REFERENCES users (id),
  status membership_status NOT NULL DEFAULT 'active',
  joined_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id),
  UNIQUE (id, organization_id),
  CONSTRAINT organization_memberships_revocation CHECK ((status = 'revoked') = (revoked_at IS NOT NULL))
);
CREATE INDEX organization_memberships_user_idx ON organization_memberships (user_id) WHERE status = 'active';

-- Rôle attribué à un membre, avec périmètre de période (comptable limité à une période) et durée
-- de validité (UC-08).
CREATE TABLE access_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  membership_id uuid NOT NULL REFERENCES organization_memberships (id),
  role_id uuid NOT NULL REFERENCES roles (id),
  status grant_status NOT NULL DEFAULT 'active',
  period_from date,
  period_to date,
  valid_until timestamptz,
  granted_by uuid NOT NULL REFERENCES users (id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users (id),
  CONSTRAINT access_grants_period CHECK (period_from IS NULL OR period_to IS NULL OR period_to >= period_from),
  CONSTRAINT access_grants_revocation CHECK ((status = 'revoked') = (revoked_at IS NOT NULL))
);
CREATE UNIQUE INDEX access_grants_active_key ON access_grants (membership_id, role_id, COALESCE(period_from, '-infinity'::date), COALESCE(period_to, 'infinity'::date)) WHERE status = 'active';
CREATE INDEX access_grants_role_idx ON access_grants (role_id);

-- Rôles de plateforme (administrateur, validateur de règles, support). Motif obligatoire. Aucun
-- droit métier n'en découle.
CREATE TABLE platform_role_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id),
  role_id uuid NOT NULL REFERENCES roles (id),
  reason text NOT NULL CHECK (char_length(btrim(reason)) >= 5),
  granted_by uuid NOT NULL REFERENCES users (id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES users (id)
);
CREATE UNIQUE INDEX platform_role_assignments_active_key ON platform_role_assignments (user_id, role_id) WHERE revoked_at IS NULL;

-- Invitation d'un collaborateur ou comptable (UC-08). Le jeton n'est stocké que sous forme
-- d'empreinte.
CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations (id),
  invitee_email text CHECK (invitee_email IS NULL OR invitee_email = lower(invitee_email)),
  invitee_phone text CHECK (invitee_phone IS NULL OR invitee_phone ~ '^\+[1-9][0-9]{7,14}$'),
  role_id uuid NOT NULL REFERENCES roles (id),
  period_from date,
  period_to date,
  token_hash text NOT NULL UNIQUE,
  invited_by uuid NOT NULL REFERENCES users (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  accepted_by uuid REFERENCES users (id),
  revoked_at timestamptz,
  CONSTRAINT invitations_target CHECK (invitee_email IS NOT NULL OR invitee_phone IS NOT NULL),
  CONSTRAINT invitations_expiry CHECK (expires_at > created_at),
  CONSTRAINT invitations_period CHECK (period_from IS NULL OR period_to IS NULL OR period_to >= period_from),
  CONSTRAINT invitations_single_outcome CHECK (accepted_at IS NULL OR revoked_at IS NULL),
  CONSTRAINT invitations_accepted_has_user CHECK ((accepted_at IS NULL) = (accepted_by IS NULL))
);
CREATE INDEX invitations_pending_idx ON invitations (organization_id) WHERE accepted_at IS NULL AND revoked_at IS NULL;

-- 5. Cascade : révoquer les invitations pending à la clôture
CREATE OR REPLACE FUNCTION organization_close_pending_invitations()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.closed_at IS NOT NULL AND OLD.closed_at IS NULL THEN
    UPDATE invitations
       SET revoked_at = NEW.closed_at
     WHERE organization_id = NEW.id
       AND revoked_at IS NULL
       AND accepted_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- AFTER update of closed_at : Révoque les invitations en attente à la clôture de l'organisation.
CREATE TRIGGER organizations_close_pending_invitations
  AFTER UPDATE OF closed_at ON organizations
  FOR EACH ROW
  WHEN (NEW.closed_at IS NOT NULL AND OLD.closed_at IS NULL)
  EXECUTE FUNCTION organization_close_pending_invitations();

-- Contexte org de session (login via <slug>.guc.cm) — informatif, aucun droit.
ALTER TABLE user_sessions
  ADD CONSTRAINT user_sessions_organization_id_fkey
  FOREIGN KEY (organization_id) REFERENCES organizations (id) ON DELETE SET NULL;

CREATE INDEX user_sessions_context_org_idx ON user_sessions (organization_id)
  WHERE organization_id IS NOT NULL;

COMMENT ON COLUMN users.avatar_url IS
  'URL HTTPS de l''avatar de l''utilisateur (Supabase Storage). Affiché dans le profil, l''en-tête, le sélecteur d''organisation et les cartes de membre.';

COMMENT ON COLUMN user_sessions.organization_id IS
  'Organisation d''origine de la session (login via <slug>.guc.cm). INFORMATIF — ne scope PAS la session, ne donne AUCUN droit. La RLS filtre par user_id.';
  
COMMENT ON INDEX user_sessions_context_org_idx IS
  $c$Index de user_sessions USING btree (organization_id) WHERE (organization_id IS NOT NULL)$c$;

COMMENT ON CONSTRAINT user_sessions_organization_id_fkey ON user_sessions IS
  $c$Clé étrangère « context organization id fkey » : FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE SET NULL$c$;