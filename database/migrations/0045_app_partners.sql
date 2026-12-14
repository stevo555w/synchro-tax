-- Partners are SaaS publishers on the GUC application platform. They are
-- accounts/business profiles, not taxpayer organizations.
SET LOCAL search_path = public, extensions;

CREATE TABLE app_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name text NOT NULL CHECK (char_length(btrim(company_name)) BETWEEN 2 AND 160),
  contact_email text NOT NULL CHECK (
    contact_email = lower(contact_email)
    AND contact_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  website_url text CHECK (website_url IS NULL OR website_url ~ '^https://'),
  account_user_id uuid UNIQUE REFERENCES users (id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
  created_by uuid NOT NULL REFERENCES users (id),
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT app_partners_email_unique UNIQUE (contact_email),
  CONSTRAINT app_partners_activation_trace CHECK ((status = 'pending') = (activated_at IS NULL)),
  CONSTRAINT app_partners_active_needs_account CHECK (status = 'pending' OR account_user_id IS NOT NULL)
);

CREATE INDEX app_partners_status_idx ON app_partners (status, created_at DESC);
CREATE INDEX app_partners_account_user_idx ON app_partners (account_user_id) WHERE account_user_id IS NOT NULL;
CREATE TRIGGER app_partners_set_updated_at
  BEFORE UPDATE ON app_partners
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Only platform administrators can create or activate partner accounts. A
-- linked publisher may read and edit its company profile once activated.
ALTER TABLE app_partners ENABLE ROW LEVEL SECURITY;
CREATE POLICY app_partners_read
  ON app_partners FOR SELECT TO guc_app
  USING (account_user_id = app_user_id() OR app_has_platform_permission('platform.manage_users'));
CREATE POLICY app_partners_create
  ON app_partners FOR INSERT TO guc_app
  WITH CHECK (created_by = app_user_id() AND app_has_platform_permission('platform.manage_users'));
CREATE POLICY app_partners_update
  ON app_partners FOR UPDATE TO guc_app
  USING (account_user_id = app_user_id() OR app_has_platform_permission('platform.manage_users'))
  WITH CHECK (account_user_id = app_user_id() OR app_has_platform_permission('platform.manage_users'));
REVOKE ALL ON app_partners FROM PUBLIC;
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON app_partners FROM %I', r);
    END IF;
  END LOOP;
END
$$;
GRANT SELECT, INSERT, UPDATE ON app_partners TO guc_app;

-- Account assignment and lifecycle are platform controlled; the linked
-- partner can only change descriptive company fields through its account.
CREATE FUNCTION app_partner_guard() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT app_has_platform_permission('platform.manage_users')
     AND (NEW.account_user_id IS DISTINCT FROM OLD.account_user_id
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.activated_at IS DISTINCT FROM OLD.activated_at
       OR NEW.created_by IS DISTINCT FROM OLD.created_by) THEN
    RAISE EXCEPTION 'only a platform administrator can assign or change partner status'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app_partner_guard() FROM PUBLIC;
CREATE TRIGGER app_partners_guard
  BEFORE UPDATE ON app_partners
  FOR EACH ROW EXECUTE FUNCTION app_partner_guard();

-- A publisher can own public marketplace listings without an organization.
-- Existing organization ownership remains available for private/custom apps.
ALTER TABLE app_listings ADD COLUMN partner_id uuid REFERENCES app_partners (id);
ALTER TABLE app_listings ADD CONSTRAINT app_listings_partner_public_only
  CHECK (partner_id IS NULL OR (visibility = 'public' AND owner_organization_id IS NULL));
CREATE INDEX app_listings_partner_idx ON app_listings (partner_id) WHERE partner_id IS NOT NULL;

COMMENT ON TABLE app_partners IS
  'SaaS publisher profile, separate from login users and taxpayer organizations.';
COMMENT ON COLUMN app_listings.partner_id IS
  'Publisher profile for public marketplace apps; does not imply a taxpayer organization.';
