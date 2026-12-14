DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    DELETE FROM storage.buckets WHERE id = 'guc-identifier-scheme-assets';
  END IF;
END
$$;
