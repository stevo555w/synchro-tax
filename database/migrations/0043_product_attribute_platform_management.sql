-- Global product attribute definitions are shared by product_type_scope.
-- Attribute values remain organization-scoped.
SET LOCAL search_path = public, extensions;

-- Each organization-level definition is expanded to every product type whose
-- hint declares the same code and value type. Conflicting definitions cannot
-- be represented by the new global model, so stop rather than lose data.
CREATE TEMP TABLE _attribute_definition_expansion ON COMMIT DROP AS
SELECT
  pad.id AS old_id,
  pt.scope AS product_type_scope,
  pad.code,
  pad.name,
  pad.value_type,
  pad.possible_values,
  pad.is_required,
  pad.sort_order,
  pad.is_active
FROM product_attribute_definitions pad
JOIN product_types pt
  ON pt.attribute_hints ? pad.code
 AND pt.attribute_hints ->> pad.code = pad.value_type::text;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM product_attribute_definitions pad
    WHERE NOT EXISTS (
      SELECT 1
      FROM _attribute_definition_expansion expansion
      WHERE expansion.old_id = pad.id
    )
  ) THEN
    RAISE EXCEPTION
      'Cannot globalize product attribute definitions: at least one definition does not match a product type attribute hint';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM _attribute_definition_expansion
    GROUP BY product_type_scope, code
    HAVING COUNT(DISTINCT (
      name, value_type, possible_values, is_required, sort_order, is_active
    )) > 1
  ) THEN
    RAISE EXCEPTION
      'Cannot globalize product attribute definitions: organizations have conflicting definitions for the same product type and attribute code';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM catalog_item_attribute_values cia
    JOIN catalog_items ci ON ci.id = cia.catalog_item_id
    JOIN product_attribute_definitions old_pad
      ON old_pad.id = cia.attribute_definition_id
    WHERE NOT EXISTS (
      SELECT 1
      FROM _attribute_definition_expansion expansion
      WHERE expansion.old_id = old_pad.id
        AND expansion.product_type_scope = (
          SELECT pt.scope
          FROM product_types pt
          WHERE pt.code = ci.product_type_code
        )
    )
  ) THEN
    RAISE EXCEPTION
      'Cannot globalize product attribute values: an existing value has no matching definition for its catalog item product type';
  END IF;
END;
$$;

CREATE TEMP TABLE _global_attribute_definitions ON COMMIT DROP AS
SELECT DISTINCT ON (product_type_scope, code)
  gen_random_uuid() AS id,
  product_type_scope,
  code,
  name,
  value_type,
  possible_values,
  is_required,
  sort_order,
  is_active
FROM _attribute_definition_expansion
ORDER BY product_type_scope, code, old_id;

CREATE TEMP TABLE _attribute_definition_id_map ON COMMIT DROP AS
SELECT
  expansion.old_id,
  expansion.product_type_scope,
  global_definition.id AS new_id
FROM _attribute_definition_expansion expansion
JOIN _global_attribute_definitions global_definition
  USING (product_type_scope, code);

ALTER TABLE catalog_item_attribute_values
  DROP CONSTRAINT catalog_item_attribute_values_attribute_definition_id_orga_fkey;

UPDATE catalog_item_attribute_values cia
SET attribute_definition_id = mapping.new_id
FROM catalog_items ci,
     _attribute_definition_id_map mapping
WHERE ci.id = cia.catalog_item_id
  AND mapping.old_id = cia.attribute_definition_id
  AND mapping.product_type_scope = (
    SELECT pt.scope
    FROM product_types pt
    WHERE pt.code = ci.product_type_code
  );

-- Remove the prior org-scoped policy explicitly (the policy is normally
-- named tenant_isolation, but this also handles an already-applied 0043).
DROP POLICY IF EXISTS tenant_isolation
  ON product_attribute_definitions;
DROP POLICY IF EXISTS product_attribute_definitions_platform_manage
  ON product_attribute_definitions;

DELETE FROM product_attribute_definitions;

DROP INDEX IF EXISTS product_attribute_definitions_org_idx;
ALTER TABLE product_attribute_definitions
  DROP CONSTRAINT product_attribute_definitions_organization_id_fkey,
  DROP CONSTRAINT product_attribute_definitions_id_organization_id_key,
  DROP CONSTRAINT product_attribute_definitions_organization_id_code_key,
  DROP COLUMN organization_id,
  ADD COLUMN product_type_scope product_type_scope NOT NULL;

INSERT INTO product_attribute_definitions (
  id,
  product_type_scope,
  code,
  name,
  value_type,
  possible_values,
  is_required,
  sort_order,
  is_active
)
SELECT
  id,
  product_type_scope,
  code,
  name,
  value_type,
  possible_values,
  is_required,
  sort_order,
  is_active
FROM _global_attribute_definitions;

ALTER TABLE product_attribute_definitions
  ADD CONSTRAINT product_attribute_definitions_scope_code_key
    UNIQUE (product_type_scope, code);

CREATE INDEX product_attribute_definitions_type_active_idx
  ON product_attribute_definitions (product_type_scope, sort_order, name, id)
  WHERE is_active;

ALTER TABLE catalog_item_attribute_values
  ADD CONSTRAINT catalog_item_attribute_values_attribute_definition_id_fkey
    FOREIGN KEY (attribute_definition_id)
    REFERENCES product_attribute_definitions (id);

ALTER TABLE product_attribute_definitions ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_attribute_definitions_public_read
  ON product_attribute_definitions
  FOR SELECT
  TO guc_app
  USING (true);

CREATE POLICY product_attribute_definitions_platform_manage
  ON product_attribute_definitions
  FOR ALL
  TO guc_app
  USING (app_has_platform_permission('platform.manage_marketplace'))
  WITH CHECK (app_has_platform_permission('platform.manage_marketplace'));

COMMENT ON TABLE product_attribute_definitions IS
  'Catalogue global d''attributs par domaine de type de produit. Les définitions sont réutilisées par tous les types du même scope; les valeurs restent portées par les articles.';
COMMENT ON COLUMN product_attribute_definitions.product_type_scope IS
  'Domaine de types de produits partageant cette définition d''attribut.';
COMMENT ON COLUMN catalog_item_attribute_values.organization_id IS
  'Organisation propriétaire de l''article. Sert à l''isolation RLS et à la clé étrangère composite vers catalog_items.';
COMMENT ON CONSTRAINT catalog_item_attribute_values_attribute_definition_id_fkey
  ON catalog_item_attribute_values IS
  'Référence vers une définition globale d''attribut compatible avec le type de produit de l''article.';
