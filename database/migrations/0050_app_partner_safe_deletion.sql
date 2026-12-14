SET LOCAL search_path = public, extensions;

ALTER TABLE app_partners
  ADD COLUMN account_created_by_invitation boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN app_partners.account_created_by_invitation IS
  'True only when the linked login account was created by this partner invitation.';

CREATE FUNCTION delete_pending_app_partner(p_partner_id uuid)
RETURNS TABLE(outcome text, account_deleted boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  partner_row app_partners%ROWTYPE;
  user_row users%ROWTYPE;
  deleted_user_count integer;
BEGIN
  IF NOT app_has_platform_permission('platform.manage_users') THEN
    RAISE EXCEPTION 'platform.manage_users permission required'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO partner_row
    FROM app_partners
   WHERE id = p_partner_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, false;
    RETURN;
  END IF;

  IF partner_row.status <> 'pending' THEN
    RETURN QUERY SELECT 'not_pending'::text, false;
    RETURN;
  END IF;

  IF EXISTS (SELECT 1 FROM app_listings WHERE partner_id = p_partner_id) THEN
    RETURN QUERY SELECT 'has_apps'::text, false;
    RETURN;
  END IF;

  IF partner_row.account_user_id IS NOT NULL THEN
    SELECT * INTO user_row
      FROM users
     WHERE id = partner_row.account_user_id
     FOR UPDATE;
  END IF;

  DELETE FROM app_partners WHERE id = p_partner_id;

  IF partner_row.account_created_by_invitation
     AND user_row.id IS NOT NULL
     AND user_row.status = 'pending_verification'
     AND user_row.email_verified_at IS NULL
     AND user_row.password_hash IS NULL THEN
    BEGIN
      DELETE FROM verification_challenges WHERE user_id = user_row.id;
      DELETE FROM users WHERE id = user_row.id;
      GET DIAGNOSTICS deleted_user_count = ROW_COUNT;
    EXCEPTION WHEN foreign_key_violation THEN
      deleted_user_count := 0;
    END;
  ELSE
    deleted_user_count := 0;
  END IF;

  RETURN QUERY SELECT 'deleted'::text, deleted_user_count = 1;
END;
$$;

REVOKE ALL ON FUNCTION delete_pending_app_partner(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION delete_pending_app_partner(uuid) TO guc_app;
