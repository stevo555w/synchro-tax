SET LOCAL search_path = public, extensions;

ALTER TABLE app_partners
  DROP CONSTRAINT IF EXISTS app_partners_contact_name_check,
  DROP COLUMN IF EXISTS contact_name;
