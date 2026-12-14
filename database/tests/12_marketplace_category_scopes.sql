\set ON_ERROR_STOP on
BEGIN;
\o /dev/null
\ir _helpers.sql
\ir _fixtures.sql

INSERT INTO platform_role_assignments (user_id, role_id, reason, granted_by)
SELECT '00000000-0000-0000-0000-0000000000c1', id, 'Marketplace category test', '00000000-0000-0000-0000-0000000000c2'
  FROM roles
 WHERE code = 'platform_admin'
   AND organization_id IS NULL;

INSERT INTO product_categories (
  id, parent_id, code, name, is_active
) VALUES
  ('00000000-0000-0000-0000-000000000f01', NULL, 'test_root', 'Test root', true),
  ('00000000-0000-0000-0000-000000000f02', '00000000-0000-0000-0000-000000000f01', 'test_child', 'Test child', true),
  ('00000000-0000-0000-0000-000000000f03', NULL, 'test_other', 'Test other', true),
  ('00000000-0000-0000-0000-000000000f04', NULL, 'test_inactive', 'Test inactive', false),
  ('00000000-0000-0000-0000-000000000f05', NULL, 'test_root', 'Duplicate code', true);

SET LOCAL ROLE guc_app;
SELECT set_config('app.user_id', '00000000-0000-0000-0000-0000000000a1', true);
SELECT set_config('app.organization_ids', '00000000-0000-0000-0000-00000000000a', true);

SELECT pg_temp.expect_true(
  'organizations can read global categories',
  (SELECT count(*) FROM product_categories) = 5
);
SELECT pg_temp.expect_error('organization users cannot create global categories', $q$
  INSERT INTO product_categories (code, name)
  VALUES ('unauthorized', 'Unauthorized')
$q$, '42501');
SELECT pg_temp.expect_ok('an organization can select a root category', $q$
  INSERT INTO organization_product_categories (organization_id, category_id)
  VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f01')
$q$);
SELECT pg_temp.expect_error('a child cannot be selected before its parent', $q$
  INSERT INTO organization_product_categories (organization_id, category_id)
  VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f02')
$q$, '23514');
SELECT pg_temp.expect_ok('a child can be selected after its parent', $q$
  INSERT INTO organization_product_categories (organization_id, category_id)
  VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f02')
$q$);
SELECT pg_temp.expect_error('inactive categories cannot be selected', $q$
  INSERT INTO organization_product_categories (organization_id, category_id)
  VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f04')
$q$, '23514');
SELECT pg_temp.expect_error('an organization cannot select duplicate category codes', $q$
  INSERT INTO organization_product_categories (organization_id, category_id)
  VALUES ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000f05')
$q$, '23505');
SELECT pg_temp.expect_error('an organization cannot create another organization selection', $q$
  INSERT INTO organization_product_categories (organization_id, category_id)
  VALUES ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000f03')
$q$, '42501');
SELECT pg_temp.expect_true(
  'organizations only see their own category selections',
  (SELECT count(*) FROM organization_product_categories) = 2
);

SELECT pg_temp.expect_ok('an article can use a selected category', $q$
  INSERT INTO catalog_items (id, organization_id, kind, name, unit_price, currency, category_id)
  VALUES (
    '00000000-0000-0000-0000-000000000f11',
    '00000000-0000-0000-0000-00000000000a',
    'service',
    'Selected category item',
    1,
    'XAF',
    '00000000-0000-0000-0000-000000000f01'
  )
$q$);
SELECT pg_temp.expect_error('an article cannot use a category not selected by its organization', $q$
  INSERT INTO catalog_items (organization_id, kind, name, unit_price, currency, category_id)
  VALUES (
    '00000000-0000-0000-0000-00000000000a',
    'service',
    'Unselected category item',
    1,
    'XAF',
    '00000000-0000-0000-0000-000000000f03'
  )
$q$, '23503');
SELECT pg_temp.expect_error('a selected parent cannot be removed while a child remains selected', $q$
  DELETE FROM organization_product_categories
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a'
     AND category_id = '00000000-0000-0000-0000-000000000f01'
$q$, '23514');
DELETE FROM organization_product_categories
 WHERE organization_id = '00000000-0000-0000-0000-00000000000a'
   AND category_id = '00000000-0000-0000-0000-000000000f02';
SELECT pg_temp.expect_error('a category used by an article cannot be deselected', $q$
  DELETE FROM organization_product_categories
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a'
     AND category_id = '00000000-0000-0000-0000-000000000f01'
$q$, '23503');

SELECT set_config('app.user_id', '00000000-0000-0000-0000-0000000000b1', true);
SELECT set_config('app.organization_ids', '00000000-0000-0000-0000-00000000000b', true);
SELECT pg_temp.expect_ok('another organization can select a different category', $q$
  INSERT INTO organization_product_categories (organization_id, category_id)
  VALUES ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000f03')
$q$);
SELECT pg_temp.expect_true(
  'an organization cannot see another organization selections',
  (SELECT count(*) FROM organization_product_categories) = 1
);

SELECT set_config('app.user_id', '00000000-0000-0000-0000-0000000000c1', true);
SELECT set_config('app.organization_ids', '', true);
SELECT pg_temp.expect_ok('platform administrators can update global category details', $q$
  UPDATE product_categories SET name = 'Updated root'
   WHERE id = '00000000-0000-0000-0000-000000000f01'
$q$);
SELECT pg_temp.expect_error('a selected child cannot point to an unselected parent', $q$
  UPDATE product_categories
     SET parent_id = '00000000-0000-0000-0000-000000000f03'
   WHERE id = '00000000-0000-0000-0000-000000000f02'
$q$, '23514');
SELECT pg_temp.expect_error('global category codes remain immutable', $q$
  UPDATE product_categories SET code = 'changed_code'
   WHERE id = '00000000-0000-0000-0000-000000000f01'
$q$, '23514');
SELECT pg_temp.expect_true(
  'platform category updates preserve the immutable code',
  (SELECT code FROM product_categories WHERE id = '00000000-0000-0000-0000-000000000f01') = 'test_root'
);

ROLLBACK;
