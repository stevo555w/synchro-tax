SET LOCAL search_path = public, extensions;

DROP FUNCTION IF EXISTS delete_pending_app_partner(uuid);
ALTER TABLE app_partners DROP COLUMN IF EXISTS account_created_by_invitation;
