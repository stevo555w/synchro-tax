-- Promote product categories to a platform-managed reference and let
-- organizations select the categories they may assign to catalog items.
SET LOCAL search_path = public, extensions;

CREATE TABLE organization_product_categories (
  organization_id uuid NOT NULL REFERENCES organizations (id),
  category_id uuid NOT NULL REFERENCES product_categories (id),
  selected_by uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_product_categories_pkey
    PRIMARY KEY (organization_id, category_id)
);

INSERT INTO organization_product_categories (
  organization_id, category_id, created_at
)
SELECT organization_id, id, created_at
  FROM product_categories;

ALTER TABLE catalog_items
  DROP CONSTRAINT catalog_items_category_fk,
  ADD CONSTRAINT catalog_items_category_fk
    FOREIGN KEY (organization_id, category_id)
    REFERENCES organization_product_categories (organization_id, category_id);

ALTER TABLE product_categories
  DROP CONSTRAINT product_categories_organization_id_fkey,
  DROP CONSTRAINT product_categories_organization_id_code_key,
  DROP CONSTRAINT product_categories_parent_id_organization_id_fkey,
  DROP CONSTRAINT product_categories_id_organization_id_key,
  ADD CONSTRAINT product_categories_parent_id_fkey
    FOREIGN KEY (parent_id) REFERENCES product_categories (id);

DROP INDEX product_categories_org_idx;
CREATE INDEX product_categories_active_sort_idx
  ON product_categories (sort_order, name, id)
  WHERE is_active;

ALTER TABLE product_categories
  DROP COLUMN organization_id;

CREATE INDEX organization_product_categories_category_idx
  ON organization_product_categories (category_id, organization_id);

DROP POLICY tenant_isolation ON product_categories;

CREATE POLICY product_categories_system_read
  ON product_categories
  FOR SELECT
  TO guc_app
  USING (true);

CREATE POLICY product_categories_platform_manage
  ON product_categories
  FOR ALL
  TO guc_app
  USING (app_has_platform_permission('platform.manage_references'))
  WITH CHECK (app_has_platform_permission('platform.manage_references'));

ALTER TABLE organization_product_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY organization_product_categories_read
  ON organization_product_categories
  FOR SELECT
  TO guc_app
  USING (organization_id = ANY (app_organization_ids()));

CREATE POLICY organization_product_categories_write
  ON organization_product_categories
  FOR ALL
  TO guc_app
  USING (
    organization_id = ANY (app_organization_ids())
    AND app_has_organization_permission('marketplace.write', organization_id)
  )
  WITH CHECK (
    organization_id = ANY (app_organization_ids())
    AND app_has_organization_permission('marketplace.write', organization_id)
  );

CREATE FUNCTION organization_product_category_selection_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_parent_id uuid;
  v_code text;
  v_is_active boolean;
BEGIN
  SELECT parent_id, code, is_active
    INTO v_parent_id, v_code, v_is_active
    FROM public.product_categories
   WHERE id = NEW.category_id;

  IF NOT FOUND OR NOT v_is_active THEN
    RAISE EXCEPTION 'category % is not active and available for organization selection',
      NEW.category_id
      USING ERRCODE = '23514';
  END IF;

  IF v_parent_id IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
         FROM public.organization_product_categories selected_parent
        WHERE selected_parent.organization_id = NEW.organization_id
          AND selected_parent.category_id = v_parent_id
     ) THEN
    RAISE EXCEPTION 'parent category % must be selected first', v_parent_id
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.organization_product_categories selected
      JOIN public.product_categories existing
        ON existing.id = selected.category_id
     WHERE selected.organization_id = NEW.organization_id
       AND existing.code = v_code
       AND selected.category_id <> NEW.category_id
  ) THEN
    RAISE EXCEPTION 'category code % is already selected by organization %',
      v_code, NEW.organization_id
      USING ERRCODE = '23505';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION organization_product_category_selection_guard()
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION organization_product_category_selection_guard()
  TO guc_app;

CREATE TRIGGER organization_product_categories_selection_guard
  BEFORE INSERT OR UPDATE OF organization_id, category_id
  ON organization_product_categories
  FOR EACH ROW
  EXECUTE FUNCTION organization_product_category_selection_guard();

CREATE FUNCTION product_category_shared_identity_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET row_security = off
AS $$
BEGIN
  IF NEW.code IS DISTINCT FROM OLD.code THEN
    RAISE EXCEPTION 'platform category code is immutable'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.parent_id IS DISTINCT FROM OLD.parent_id
     AND EXISTS (
       SELECT 1
         FROM public.organization_product_categories selected
        WHERE selected.category_id = OLD.id
          AND NEW.parent_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1
              FROM public.organization_product_categories selected_parent
             WHERE selected_parent.organization_id = selected.organization_id
               AND selected_parent.category_id = NEW.parent_id
          )
     ) THEN
    RAISE EXCEPTION 'new parent category must be selected by every organization using this category'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION product_category_shared_identity_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION product_category_shared_identity_guard() TO guc_app;

CREATE TRIGGER product_categories_shared_identity_guard
  BEFORE UPDATE OF code, parent_id
  ON product_categories
  FOR EACH ROW
  EXECUTE FUNCTION product_category_shared_identity_guard();

CREATE FUNCTION organization_product_category_parent_selection_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET row_security = off
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.product_categories child
      JOIN public.organization_product_categories selected_child
        ON selected_child.category_id = child.id
     WHERE child.parent_id = OLD.category_id
       AND selected_child.organization_id = OLD.organization_id
  ) THEN
    RAISE EXCEPTION 'a selected parent category cannot be removed while its children remain selected'
      USING ERRCODE = '23514';
  END IF;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION organization_product_category_parent_selection_guard()
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION organization_product_category_parent_selection_guard()
  TO guc_app;

CREATE TRIGGER organization_product_categories_parent_selection_guard
  BEFORE DELETE ON organization_product_categories
  FOR EACH ROW
  EXECUTE FUNCTION organization_product_category_parent_selection_guard();

COMMENT ON TABLE product_categories IS
  'Référentiel global de catégories de produits géré par la plateforme.';
COMMENT ON CONSTRAINT product_categories_parent_id_fkey ON product_categories IS
  'La catégorie parente appartient au référentiel global.';
COMMENT ON INDEX product_categories_active_sort_idx IS
  'Ordre de consultation du référentiel des catégories actives.';
COMMENT ON TABLE organization_product_categories IS
  'Catégories globales sélectionnées par chaque organisation pour son catalogue.';
COMMENT ON COLUMN organization_product_categories.organization_id IS
  'Organisation qui autorise la catégorie dans son catalogue.';
COMMENT ON COLUMN organization_product_categories.category_id IS
  'Catégorie globale sélectionnée.';
COMMENT ON COLUMN organization_product_categories.selected_by IS
  'Utilisateur ayant effectué la sélection, si connu.';
COMMENT ON COLUMN organization_product_categories.created_at IS
  'Date de sélection de la catégorie par l’organisation.';
COMMENT ON CONSTRAINT organization_product_categories_pkey
  ON organization_product_categories IS
  'Une catégorie globale ne peut être sélectionnée qu’une fois par organisation.';
COMMENT ON CONSTRAINT organization_product_categories_organization_id_fkey
  ON organization_product_categories IS
  'L’organisation sélectionnante doit exister.';
COMMENT ON CONSTRAINT organization_product_categories_category_id_fkey
  ON organization_product_categories IS
  'La catégorie sélectionnée doit exister dans le référentiel global.';
COMMENT ON CONSTRAINT catalog_items_category_fk ON catalog_items IS
  'Un article ne peut utiliser qu’une catégorie sélectionnée par son organisation.';
COMMENT ON INDEX organization_product_categories_category_idx IS
  'Recherche des organisations ayant sélectionné une catégorie.';
COMMENT ON FUNCTION organization_product_category_selection_guard() IS
  'Refuse les sélections inactives, les enfants sans parent sélectionné et les codes dupliqués par organisation.';
COMMENT ON TRIGGER organization_product_categories_selection_guard
  ON organization_product_categories IS
  'Valide la disponibilité et les invariants de sélection d’une catégorie.';
COMMENT ON FUNCTION product_category_shared_identity_guard() IS
  'Protège l’immuabilité du code et vérifie les parents utilisés par les organisations.';
COMMENT ON TRIGGER product_categories_shared_identity_guard
  ON product_categories IS
  'Empêche le changement de code et les parents incompatibles avec les sélections existantes.';
COMMENT ON FUNCTION organization_product_category_parent_selection_guard() IS
  'Empêche le retrait d’un parent tant que des enfants restent sélectionnés.';
COMMENT ON TRIGGER organization_product_categories_parent_selection_guard
  ON organization_product_categories IS
  'Protège la cohérence hiérarchique lors du retrait d’une sélection.';
