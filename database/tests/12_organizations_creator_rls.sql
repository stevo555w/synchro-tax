\set ON_ERROR_STOP on
BEGIN;
\o /dev/null
\ir _helpers.sql
\ir _fixtures.sql

SET LOCAL ROLE guc_app;
SELECT set_config('app.organization_ids', '', true);
SELECT set_config('app.user_id', '00000000-0000-0000-0000-0000000000a1', true);

SELECT pg_temp.expect_ok('creator can insert and return own organization', $q$
  INSERT INTO organizations (id, kind, legal_name, created_by)
  VALUES (
    '00000000-0000-0000-0000-00000000000c',
    'individual',
    'New organization',
    '00000000-0000-0000-0000-0000000000a1'
  )
  RETURNING id
$q$);
SELECT pg_temp.expect_true(
  'creator can read the newly created organization',
  (SELECT count(*) FROM organizations WHERE id = '00000000-0000-0000-0000-00000000000c') = 1
);
SELECT pg_temp.expect_true(
  'creator cannot read another user organization',
  (SELECT count(*) FROM organizations WHERE id = '00000000-0000-0000-0000-00000000000b') = 0
);

SELECT set_config('app.user_id', '00000000-0000-0000-0000-0000000000b1', true);
SELECT pg_temp.expect_true(
  'another user cannot read the created organization',
  (SELECT count(*) FROM organizations WHERE id = '00000000-0000-0000-0000-00000000000c') = 0
);
SELECT pg_temp.expect_error('another user cannot create an organization for the creator', $q$
  INSERT INTO organizations (kind, legal_name, created_by)
  VALUES ('individual', 'Sneaky organization', '00000000-0000-0000-0000-0000000000a1')
$q$, '42501');

ROLLBACK;
