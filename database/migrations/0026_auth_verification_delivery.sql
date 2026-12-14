-- Durable, encrypted delivery queue for authentication verification codes.
-- Provider calls happen after the originating HTTP response.
-- Prerequisites: migrations 0002 (users/challenges) and 0011 (guc_app RLS).
-- Invariants:
--   * one outbox row per verification challenge;
--   * at most five provider attempts before terminal failure;
--   * OTP material is encrypted at rest and erased in terminal states;
--   * end-user sessions may select/insert only their own rows; worker updates
--     run under the system role.
CREATE TABLE auth_verification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  challenge_id uuid NOT NULL UNIQUE REFERENCES verification_challenges (id) ON DELETE CASCADE,
  encrypted_code text,
  encryption_iv text,
  encryption_auth_tag text,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  claim_token uuid,
  expires_at timestamptz NOT NULL,
  completed_at timestamptz,
  failed_at timestamptz,
  last_error_code text,
  next_action text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_verification_delivery_ciphertext_complete CHECK (
    (encrypted_code IS NULL AND encryption_iv IS NULL AND encryption_auth_tag IS NULL)
    OR
    (encrypted_code IS NOT NULL AND encryption_iv IS NOT NULL AND encryption_auth_tag IS NOT NULL)
  ),
  CONSTRAINT auth_verification_delivery_terminal_state CHECK (
    completed_at IS NULL OR failed_at IS NULL
  ),
  CONSTRAINT auth_verification_delivery_next_action_check
  CHECK (next_action IS NULL OR next_action = 'password-reset'),
  CONSTRAINT auth_verification_delivery_payload_state CHECK (
    (
      encrypted_code IS NOT NULL
      AND encryption_iv IS NOT NULL
      AND encryption_auth_tag IS NOT NULL
      AND completed_at IS NULL
      AND failed_at IS NULL
    )
    OR
    (
      encrypted_code IS NULL
      AND encryption_iv IS NULL
      AND encryption_auth_tag IS NULL
      AND (completed_at IS NOT NULL OR failed_at IS NOT NULL)
    )
  )
);


CREATE INDEX auth_verification_deliveries_ready_idx
  ON auth_verification_deliveries (available_at, created_at)
  WHERE completed_at IS NULL AND failed_at IS NULL;

ALTER TABLE auth_verification_deliveries ENABLE ROW LEVEL SECURITY;

CREATE POLICY auth_verification_deliveries_select_self
  ON auth_verification_deliveries
  FOR SELECT
  TO guc_app
  USING (user_id = app_user_id());

CREATE POLICY auth_verification_deliveries_insert_self
  ON auth_verification_deliveries
  FOR INSERT
  TO guc_app
  WITH CHECK (user_id = app_user_id());

COMMENT ON POLICY auth_verification_deliveries_select_self
  ON auth_verification_deliveries IS
  'Allows a user to inspect only their own verification delivery state.';
COMMENT ON POLICY auth_verification_deliveries_insert_self
  ON auth_verification_deliveries IS
  'Allows a user-scoped request to enqueue only a delivery for that same user.';

GRANT SELECT, INSERT ON auth_verification_deliveries TO guc_app;
REVOKE UPDATE, DELETE ON auth_verification_deliveries FROM guc_app;

COMMENT ON TABLE auth_verification_deliveries IS
  'Durable delivery queue for authentication OTPs; codes are AES-256-GCM encrypted and cleared after terminal delivery state.';

COMMENT ON COLUMN auth_verification_deliveries.id IS
  'Identifiant unique de la demande de livraison.';
COMMENT ON COLUMN auth_verification_deliveries.user_id IS
  'Compte destinataire du code de vérification.';
COMMENT ON COLUMN auth_verification_deliveries.challenge_id IS
  'Challenge de vérification associé; une seule livraison est créée par challenge.';
COMMENT ON COLUMN auth_verification_deliveries.encrypted_code IS
  'Code OTP chiffré avec AES-256-GCM jusqu’à la fin de la livraison.';
COMMENT ON COLUMN auth_verification_deliveries.encryption_iv IS
  'Vecteur d’initialisation nécessaire au déchiffrement du code OTP.';
COMMENT ON COLUMN auth_verification_deliveries.encryption_auth_tag IS
  'Tag d’authentification AES-GCM vérifiant l’intégrité du code OTP.';
COMMENT ON COLUMN auth_verification_deliveries.attempts IS
  'Nombre de tentatives de livraison déjà réclamées par un worker.';
COMMENT ON COLUMN auth_verification_deliveries.available_at IS
  'Date à partir de laquelle la demande peut être réclamée ou retentée.';
COMMENT ON COLUMN auth_verification_deliveries.locked_until IS
  'Expiration temporaire du verrou de traitement détenu par un worker.';
COMMENT ON COLUMN auth_verification_deliveries.claim_token IS
  'Jeton empêchant un worker ayant perdu son verrou de modifier la demande.';
COMMENT ON COLUMN auth_verification_deliveries.expires_at IS
  'Expiration alignée sur celle du challenge de vérification associé.';
COMMENT ON COLUMN auth_verification_deliveries.completed_at IS
  'Date d’acceptation du message par le fournisseur de livraison.';
COMMENT ON COLUMN auth_verification_deliveries.failed_at IS
  'Date d’échec définitif après épuisement des tentatives.';
COMMENT ON COLUMN auth_verification_deliveries.last_error_code IS
  'Code technique stable du dernier échec de livraison.';
COMMENT ON COLUMN auth_verification_deliveries.created_at IS
  'Date de création de la demande de livraison.';

COMMENT ON CONSTRAINT auth_verification_deliveries_challenge_id_key
  ON auth_verification_deliveries IS
  'Garantit une seule demande de livraison par challenge.';
COMMENT ON CONSTRAINT auth_verification_deliveries_user_id_fkey
  ON auth_verification_deliveries IS
  'Supprime les demandes lorsque le compte destinataire est supprimé.';
COMMENT ON CONSTRAINT auth_verification_deliveries_challenge_id_fkey
  ON auth_verification_deliveries IS
  'Supprime les demandes lorsque le challenge associé est supprimé.';
COMMENT ON CONSTRAINT auth_verification_deliveries_attempts_check
  ON auth_verification_deliveries IS
  'Limite le nombre de tentatives au maximum autorisé.';
COMMENT ON CONSTRAINT auth_verification_delivery_ciphertext_complete
  ON auth_verification_deliveries IS
  'Exige que le code chiffré et ses paramètres cryptographiques soient présents ensemble.';
COMMENT ON CONSTRAINT auth_verification_delivery_terminal_state
  ON auth_verification_deliveries IS
  'Empêche une demande d’être à la fois terminée et en échec.';
COMMENT ON CONSTRAINT auth_verification_delivery_payload_state
  ON auth_verification_deliveries IS
  'Efface le code chiffré dès qu’une demande atteint un état terminal.';
COMMENT ON INDEX auth_verification_deliveries_ready_idx IS
  'Accélère la sélection des demandes en attente de livraison.';
COMMENT ON COLUMN auth_verification_deliveries.next_action IS
  'Optional continuation route encoded in the verification link; currently password-reset only.';
  