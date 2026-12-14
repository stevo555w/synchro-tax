-- Refuse rollback while category cover images would be deleted.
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
        WHERE bucket_id = 'guc-product-category-assets'
      )
    $query$ INTO has_assets;

    IF has_assets THEN
      RAISE EXCEPTION
        'Cannot remove the product category asset bucket while it contains uploaded images.';
    END IF;
  END IF;

  IF to_regclass('storage.buckets') IS NOT NULL THEN
    DELETE FROM storage.buckets
    WHERE id = 'guc-product-category-assets';
  END IF;
END
$$;
