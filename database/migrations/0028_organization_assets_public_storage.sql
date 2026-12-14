-- Provision the public organization-image bucket and constrain stored image URLs.
ALTER TABLE organizations
  DROP CONSTRAINT organizations_logo_url_check,
  DROP CONSTRAINT organizations_cover_url_check,
  DROP CONSTRAINT organizations_login_background_url_check;

ALTER TABLE organizations
  ADD CONSTRAINT organizations_logo_url_check CHECK (
    logo_url IS NULL OR logo_url ~ '^https://[^/]+/storage/v1/object/public/guc-organization-assets/'
    OR logo_url ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?/storage/v1/object/public/guc-organization-assets/'
  ),
  ADD CONSTRAINT organizations_cover_url_check CHECK (
    cover_url IS NULL OR cover_url ~ '^https://[^/]+/storage/v1/object/public/guc-organization-assets/'
    OR cover_url ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?/storage/v1/object/public/guc-organization-assets/'
  ),
  ADD CONSTRAINT organizations_login_background_url_check CHECK (
    login_background_url IS NULL OR login_background_url ~ '^https://[^/]+/storage/v1/object/public/guc-organization-assets/'
    OR login_background_url ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]+)?/storage/v1/object/public/guc-organization-assets/'
  );

DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    EXECUTE $bucket$
      INSERT INTO storage.buckets (
        id,
        name,
        public,
        file_size_limit,
        allowed_mime_types
      )
      VALUES (
        'guc-organization-assets',
        'guc-organization-assets',
        true,
        5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp']
      )
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        public = EXCLUDED.public,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types
    $bucket$;
  END IF;
END
$$;
