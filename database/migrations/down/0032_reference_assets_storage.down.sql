-- Refuse rollback while reference images would be deleted.
DO $$
DECLARE
  has_assets boolean;
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL
     AND to_regclass('storage.objects') IS NOT NULL THEN
    EXECUTE $query$
      SELECT EXISTS (
        SELECT 1
        FROM storage.objects
        WHERE bucket_id IN (
          'guc-country-assets',
          'guc-locale-assets',
          'guc-tax-authority-assets'
        )
      )
    $query$ INTO has_assets;

    IF has_assets THEN
      RAISE EXCEPTION
        'Cannot remove reference asset buckets while they contain uploaded images.';
    END IF;
  END IF;

  IF to_regclass('storage.buckets') IS NOT NULL THEN
    DELETE FROM storage.buckets
    WHERE id IN (
      'guc-country-assets',
      'guc-locale-assets',
      'guc-tax-authority-assets'
    );
  END IF;
END
$$;
