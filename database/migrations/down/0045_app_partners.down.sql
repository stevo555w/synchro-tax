DROP INDEX IF EXISTS app_listings_partner_idx;
ALTER TABLE app_listings DROP CONSTRAINT IF EXISTS app_listings_partner_public_only;
ALTER TABLE app_listings DROP COLUMN IF EXISTS partner_id;

DROP TRIGGER IF EXISTS app_partners_guard ON app_partners;
DROP FUNCTION IF EXISTS app_partner_guard();
DROP TABLE IF EXISTS app_partners;
