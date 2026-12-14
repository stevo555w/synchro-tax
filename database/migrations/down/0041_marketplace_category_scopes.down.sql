SET LOCAL search_path = public, extensions;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM product_categories category
      LEFT JOIN organization_product_categories selected
        ON selected.category_id = category.id
     GROUP BY category.id
    HAVING count(selected.organization_id) <> 1
  ) THEN
    RAISE EXCEPTION
      'cannot roll back marketplace category scopes: every global category must be selected by exactly one organization';
  END IF;
END;
$$;

DROP TRIGGER organization_product_categories_parent_selection_guard
  ON organization_product_categories;
DROP TRIGGER product_categories_shared_identity_guard ON product_categories;
DROP TRIGGER organization_product_categories_selection_guard
  ON organization_product_categories;
DROP FUNCTION organization_product_category_parent_selection_guard();
DROP FUNCTION product_category_shared_identity_guard();
DROP FUNCTION organization_product_category_selection_guard();

DROP POLICY organization_product_categories_write
  ON organization_product_categories;
DROP POLICY organization_product_categories_read
  ON organization_product_categories;
DROP POLICY product_categories_platform_manage ON product_categories;
DROP POLICY product_categories_system_read ON product_categories;

ALTER TABLE catalog_items
  DROP CONSTRAINT catalog_items_category_fk;

ALTER TABLE product_categories
  ADD COLUMN organization_id uuid REFERENCES organizations (id);

UPDATE product_categories category
   SET organization_id = selected.organization_id
  FROM organization_product_categories selected
 WHERE selected.category_id = category.id;

ALTER TABLE product_categories
  ALTER COLUMN organization_id SET NOT NULL,
  ADD CONSTRAINT product_categories_id_organization_id_key
    UNIQUE (id, organization_id),
  ADD CONSTRAINT product_categories_organization_id_code_key
    UNIQUE (organization_id, code),
  ADD CONSTRAINT product_categories_parent_id_organization_id_fkey
    FOREIGN KEY (parent_id, organization_id)
    REFERENCES product_categories (id, organization_id);

ALTER TABLE product_categories
  DROP CONSTRAINT product_categories_parent_id_fkey;

ALTER TABLE catalog_items
  ADD CONSTRAINT catalog_items_category_fk
    FOREIGN KEY (category_id, organization_id)
    REFERENCES product_categories (id, organization_id);

DROP INDEX organization_product_categories_category_idx;
DROP TABLE organization_product_categories;
DROP INDEX product_categories_active_sort_idx;

CREATE INDEX product_categories_org_idx
  ON product_categories (organization_id)
  WHERE is_active;

CREATE POLICY tenant_isolation
  ON product_categories
  USING (organization_id = ANY (app_organization_ids()))
  WITH CHECK (organization_id = ANY (app_organization_ids()));

COMMENT ON TABLE product_categories IS
  'Catégories de produits d''une organisation, hiérarchiques, avec image et icône de couverture pour la marketplace.';
COMMENT ON CONSTRAINT catalog_items_category_fk ON catalog_items IS
  'Référence la catégorie du catalogue de la même organisation.';
