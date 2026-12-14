-- Resource-specific public buckets for platform reference logos.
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
      VALUES
        ('guc-country-assets', 'guc-country-assets', true, 5242880,
          ARRAY['image/jpeg', 'image/png', 'image/webp']),
        ('guc-locale-assets', 'guc-locale-assets', true, 5242880,
          ARRAY['image/jpeg', 'image/png', 'image/webp']),
        ('guc-tax-authority-assets', 'guc-tax-authority-assets', true, 5242880,
          ARRAY['image/jpeg', 'image/png', 'image/webp'])
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name,
        public = EXCLUDED.public,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types
    $bucket$;
  END IF;
END
$$;
