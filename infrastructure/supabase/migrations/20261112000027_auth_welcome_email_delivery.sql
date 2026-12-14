-- Durable queue for welcome emails after account verification or OAuth signup.
-- The worker resolves the current verified address and locale from users so
-- contact details and message content are not duplicated in the queue.
CREATE TABLE auth_welcome_email_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  available_at timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  claim_token uuid,
  completed_at timestamptz,
  failed_at timestamptz,
  last_error_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_welcome_email_delivery_terminal_state
    CHECK (completed_at IS NULL OR failed_at IS NULL)
);

CREATE INDEX auth_welcome_email_deliveries_ready_idx
  ON auth_welcome_email_deliveries (available_at, created_at)
  WHERE completed_at IS NULL AND failed_at IS NULL;

ALTER TABLE auth_welcome_email_deliveries ENABLE ROW LEVEL SECURITY;

CREATE POLICY auth_welcome_email_deliveries_insert_self
  ON auth_welcome_email_deliveries
  FOR INSERT
  TO guc_app
  WITH CHECK (user_id = app_user_id());

GRANT INSERT ON auth_welcome_email_deliveries TO guc_app;
REVOKE SELECT, UPDATE, DELETE ON auth_welcome_email_deliveries FROM guc_app;

COMMENT ON TABLE auth_welcome_email_deliveries IS
  'Durable, idempotent queue for account welcome emails; provider calls run in a worker after the originating request.';
COMMENT ON COLUMN auth_welcome_email_deliveries.user_id IS
  'Unique recipient account; the worker reads its current verified email, display name, and locale.';
COMMENT ON COLUMN auth_welcome_email_deliveries.attempts IS
  'Number of worker claims, bounded by the maximum retry policy.';
COMMENT ON COLUMN auth_welcome_email_deliveries.available_at IS
  'Earliest time at which a worker may claim or retry the email.';
COMMENT ON COLUMN auth_welcome_email_deliveries.locked_until IS
  'Lease expiration preventing concurrent workers from processing the same delivery.';
COMMENT ON COLUMN auth_welcome_email_deliveries.claim_token IS
  'Lease token required to complete or retry this delivery.';
COMMENT ON COLUMN auth_welcome_email_deliveries.completed_at IS
  'Time the email provider accepted the welcome message.';
COMMENT ON COLUMN auth_welcome_email_deliveries.failed_at IS
  'Time retries were exhausted or the recipient became unavailable.';
COMMENT ON COLUMN auth_welcome_email_deliveries.last_error_code IS
  'Stable internal code for the most recent or terminal delivery failure.';

COMMENT ON CONSTRAINT auth_welcome_email_deliveries_user_id_key
  ON auth_welcome_email_deliveries IS
  'Ensures that a user can receive at most one welcome-email delivery request.';
COMMENT ON CONSTRAINT auth_welcome_email_delivery_terminal_state
  ON auth_welcome_email_deliveries IS
  'Prevents a delivery from being both completed and failed.';
COMMENT ON CONSTRAINT auth_welcome_email_deliveries_attempts_check
  ON auth_welcome_email_deliveries IS
  'Bounds the number of delivery attempts to the worker retry policy.';
COMMENT ON INDEX auth_welcome_email_deliveries_ready_idx IS
  'Accelerates lookup of pending and retryable welcome-email deliveries.';
