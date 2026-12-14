-- Enable platform-managed CRUD for the global product type directory.
-- This is a forward migration: 20261130000041 is already applied in some environments.
SET LOCAL search_path = public, extensions;

DROP TRIGGER IF EXISTS trg_sync_product_type_attributes
  ON public.product_types;
DROP FUNCTION IF EXISTS public.sync_product_type_attributes();

DROP TRIGGER IF EXISTS trg_cleanup_product_type_attributes_on_scope_change
  ON public.product_types;

CREATE OR REPLACE FUNCTION public.cleanup_product_type_attributes_on_scope_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.scope IS DISTINCT FROM OLD.scope THEN
    DELETE FROM public.product_type_attribute_definitions
    WHERE product_type_code = NEW.code
      AND product_type_scope = OLD.scope;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_cleanup_product_type_attributes_on_scope_change
BEFORE UPDATE OF scope ON public.product_types
FOR EACH ROW
EXECUTE FUNCTION public.cleanup_product_type_attributes_on_scope_change();

ALTER TABLE public.product_types
  DROP COLUMN IF EXISTS attribute_hints;

ALTER TABLE public.product_types ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS app_full_access ON public.product_types;
DROP POLICY IF EXISTS product_types_public_read ON public.product_types;
DROP POLICY IF EXISTS product_types_platform_manage ON public.product_types;

CREATE POLICY product_types_public_read
  ON public.product_types
  FOR SELECT
  TO guc_app
  USING (true);

CREATE POLICY product_types_platform_manage
  ON public.product_types
  FOR ALL
  TO guc_app
  USING (app_has_platform_permission('platform.manage_marketplace'))
  WITH CHECK (app_has_platform_permission('platform.manage_marketplace'));

GRANT SELECT, INSERT, UPDATE
  ON TABLE public.product_types
  TO guc_app;

COMMENT ON TABLE public.product_types IS
  'Référentiel global des types de produits. Lecture publique via l’API; mutations réservées aux administrateurs plateforme.';
COMMENT ON COLUMN public.product_types.code IS
  'Code snake_case immuable référencé par catalog_items.product_type_code.';
COMMENT ON COLUMN public.product_types.scope IS
  'Domaine métier du type. Un changement de scope retire les associations d’attributs de l’ancien scope.';
COMMENT ON COLUMN public.product_types.is_active IS
  'Désactivation logique; les références historiques depuis les articles sont conservées.';
