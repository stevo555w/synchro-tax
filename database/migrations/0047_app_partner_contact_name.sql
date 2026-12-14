SET LOCAL search_path = public, extensions;

ALTER TABLE app_partners
  ADD COLUMN contact_name text;

UPDATE app_partners
   SET contact_name = company_name
 WHERE contact_name IS NULL;

ALTER TABLE app_partners
  ALTER COLUMN contact_name SET NOT NULL,
  ADD CONSTRAINT app_partners_contact_name_check
    CHECK (char_length(btrim(contact_name)) BETWEEN 2 AND 160);
