-- Restore HTTPS-only image constraints and keep the bucket rollback safe.
ALTER TABLE organizations
  DROP CONSTRAINT organizations_logo_url_check,
  DROP CONSTRAINT organizations_cover_url_check,
  DROP CONSTRAINT organizations_login_background_url_check;

ALTER TABLE organizations
  ADD CONSTRAINT organizations_logo_url_check
    CHECK (logo_url IS NULL OR logo_url ~ '^https://'),
  ADD CONSTRAINT organizations_cover_url_check
    CHECK (cover_url IS NULL OR cover_url ~ '^https://'),
  ADD CONSTRAINT organizations_login_background_url_check
    CHECK (login_background_url IS NULL OR login_background_url ~ '^https://');

DO $$
DECLARE
  has_assets boolean;
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    IF to_regclass('storage.objects') IS NOT NULL THEN
      EXECUTE $query$
        SELECT EXISTS (
          SELECT 1
          FROM storage.objects
          WHERE bucket_id = 'guc-organization-assets'
        )
      $query$ INTO has_assets;

      IF has_assets THEN
        RAISE EXCEPTION
          'Cannot remove guc-organization-assets while it contains uploaded images.';
      END IF;
    END IF;

    DELETE FROM storage.buckets
    WHERE id = 'guc-organization-assets';
  END IF;
END
$$;
