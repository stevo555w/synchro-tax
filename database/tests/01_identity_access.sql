\set ON_ERROR_STOP on
BEGIN;
\o /dev/null
\ir _helpers.sql
\ir _fixtures.sql

SELECT pg_temp.expect_error('user needs a contact', $q$INSERT INTO users (full_name) VALUES ('No Contact')$q$, '23514');
SELECT pg_temp.expect_error('active user needs verified contact', $q$INSERT INTO users (full_name, email, status) VALUES ('Unverified', 'u@x.test', 'active')$q$, '23514');
SELECT pg_temp.expect_error('email must be lowercase', $q$INSERT INTO users (full_name, email) VALUES ('Upper', 'Upper@X.test')$q$, '23514');
SELECT pg_temp.expect_error('duplicate email', $q$INSERT INTO users (full_name, email) VALUES ('Dup', 'owner@a.test')$q$, '23505');
SELECT pg_temp.expect_error('invalid phone', $q$INSERT INTO users (full_name, phone_e164) VALUES ('Bad Phone', '699012214')$q$, '23514');
SELECT pg_temp.expect_ok('valid phone user', $q$INSERT INTO users (full_name, phone_e164) VALUES ('Phone User', '+237699012214')$q$);
SELECT pg_temp.expect_error('duplicate phone', $q$INSERT INTO users (full_name, phone_e164) VALUES ('Phone Dup', '+237699012214')$q$, '23505');
SELECT pg_temp.expect_error('anonymized user must be cleared', $q$UPDATE users SET status = 'anonymized' WHERE email = 'owner@b.test'$q$, '23514');

SELECT pg_temp.expect_ok('record consent', $q$INSERT INTO user_consents (user_id, consent, document_version) VALUES ('00000000-0000-0000-0000-0000000000a1', 'terms_of_use', 'v1')$q$);
SELECT pg_temp.expect_error('consent is unique per version', $q$INSERT INTO user_consents (user_id, consent, document_version) VALUES ('00000000-0000-0000-0000-0000000000a1', 'terms_of_use', 'v1')$q$, '23505');
SELECT pg_temp.expect_error('consent is append-only', $q$UPDATE user_consents SET document_version = 'v2'$q$, '55000');
SELECT pg_temp.expect_error('consent cannot be deleted', $q$DELETE FROM user_consents$q$, '55000');

SELECT pg_temp.expect_error('challenge attempts bounded', $q$INSERT INTO verification_challenges (user_id, channel, target, purpose, code_hash, attempts, max_attempts, expires_at) VALUES ('00000000-0000-0000-0000-0000000000a1', 'email', 'owner@a.test', 'signup', 'h', 6, 5, now() + interval '10 minutes')$q$, '23514');
SELECT pg_temp.expect_error('challenge must expire after creation', $q$INSERT INTO verification_challenges (user_id, channel, target, purpose, code_hash, expires_at) VALUES ('00000000-0000-0000-0000-0000000000a1', 'email', 'owner@a.test', 'signup', 'h', now() - interval '1 minute')$q$, '23514');
SELECT pg_temp.expect_error('session revocation needs reason', $q$INSERT INTO user_sessions (user_id, token_hash, expires_at, revoked_at) VALUES ('00000000-0000-0000-0000-0000000000a1', 't1', now() + interval '1 day', now())$q$, '23514');

INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value, is_primary)
SELECT id, 'cm_niu', 'M051812839210B', true
  FROM organization_authorities
 WHERE organization_id = '00000000-0000-0000-0000-00000000000a' AND is_primary;
SELECT pg_temp.expect_error('an identifier belongs to one active organization', $q$
  INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value)
  SELECT id, 'cm_niu', 'M051812839210B' FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000b' AND is_primary
$q$, '23505');
SELECT pg_temp.expect_error('identifier must be uppercase', $q$
  INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value)
  SELECT id, 'cm_niu', 'abc12345' FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000b' AND is_primary
$q$, '23514');
SELECT pg_temp.expect_error('one scheme per authority', $q$
  INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value)
  SELECT id, 'cm_niu', 'M0000000000000' FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a' AND is_primary
$q$, '23505');
SELECT pg_temp.expect_error('only one primary identifier per authority', $q$
  INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value, is_primary)
  SELECT id, 'ohada_rccm', 'RC/DLA/2020/B/1234', true FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a' AND is_primary
$q$, '23505');
SELECT pg_temp.expect_ok('primary identifiers are scoped per authority', $q$
  WITH secondary_authority AS (
    INSERT INTO tax_authorities (country_code, code, name, kind)
    VALUES ('CM', 'cm_test_secondary', 'Secondary test authority', 'social_security')
    RETURNING id
  ), organization_authority AS (
    INSERT INTO organization_authorities (organization_id, authority_id, is_primary)
    SELECT '00000000-0000-0000-0000-00000000000a', id, false
      FROM secondary_authority
    RETURNING id
  )
  INSERT INTO organization_identifiers
    (organization_authority_id, scheme_code, value, is_primary)
  SELECT id, 'ohada_rccm', 'RC/DLA/2021/B/5678', true
    FROM organization_authority
$q$);
SELECT pg_temp.expect_ok('replaced identifiers remain as inactive history', $q$
  UPDATE organization_identifiers
     SET active = false, is_primary = false
   WHERE scheme_code = 'cm_niu'
     AND organization_authority_id = (
       SELECT id FROM organization_authorities
        WHERE organization_id = '00000000-0000-0000-0000-00000000000a'
          AND is_primary
     );
  INSERT INTO organization_identifiers
    (organization_authority_id, scheme_code, value, is_primary)
  SELECT id, 'cm_niu', 'M051812839210C', true
    FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000a'
     AND is_primary;
$q$);
SELECT pg_temp.expect_error('a verified identifier needs date and source', $q$
  INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value, verification_result)
  SELECT id, 'cm_niu', 'P000000000001Z', 'verified' FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000b' AND is_primary
$q$, '23514');
SELECT pg_temp.expect_error('a national scheme refuses another country', $q$
  INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value)
  SELECT id, 'cm_niu', 'P000000000001Z' FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000c' AND is_primary
$q$, '23514');
SELECT pg_temp.expect_ok('an OHADA-wide scheme works in any country', $q$
  INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value)
  SELECT id, 'ohada_rccm', 'RC/LBV/2021/B/0042' FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000c' AND is_primary
$q$);
SELECT pg_temp.expect_error('an unknown country is refused', $q$UPDATE organizations SET country_code = 'ZZ' WHERE id = '00000000-0000-0000-0000-00000000000c'$q$, '23514');
SELECT pg_temp.expect_ok('closing an organization releases its identifiers', $q$
  UPDATE organizations SET closed_at = now(), closed_by = '00000000-0000-0000-0000-0000000000a1' WHERE id = '00000000-0000-0000-0000-00000000000a';
  INSERT INTO organization_identifiers (organization_authority_id, scheme_code, value)
  SELECT id, 'cm_niu', 'M051812839210B' FROM organization_authorities
   WHERE organization_id = '00000000-0000-0000-0000-00000000000b' AND is_primary;
$q$);
UPDATE organizations SET closed_at = NULL, closed_by = NULL WHERE id = '00000000-0000-0000-0000-00000000000a';
SELECT pg_temp.expect_error('verified needs a date', $q$UPDATE organizations SET verification_status = 'verified' WHERE id = '00000000-0000-0000-0000-00000000000b'$q$, '23514');
SELECT pg_temp.expect_error('verification skips a step', $q$UPDATE organizations SET verification_status = 'verified', verified_at = now() WHERE id = '00000000-0000-0000-0000-00000000000b'$q$, '23514');
SELECT pg_temp.expect_ok('verification follows the machine', $q$
  UPDATE organizations SET verification_status = 'in_verification' WHERE id = '00000000-0000-0000-0000-00000000000b';
  UPDATE organizations SET verification_status = 'verified', verified_at = now() WHERE id = '00000000-0000-0000-0000-00000000000b';
$q$);
SELECT pg_temp.expect_error('verification history is append-only', $q$
  INSERT INTO organization_verifications (organization_id, check_type, result, source, checked_by) VALUES ('00000000-0000-0000-0000-00000000000a', 'niu', 'verified', 'manual_review', '00000000-0000-0000-0000-0000000000a1');
  UPDATE organization_verifications SET result = 'failed';
$q$, '55000');
SELECT pg_temp.expect_error('manual verification needs a reviewer', $q$INSERT INTO organization_verifications (organization_id, check_type, result, source) VALUES ('00000000-0000-0000-0000-00000000000a', 'niu', 'verified', 'manual_review')$q$, '23514');

SELECT pg_temp.expect_error('a platform role cannot be granted inside an organization', $q$
  INSERT INTO access_grants (membership_id, role_id, granted_by)
  SELECT '00000000-0000-0000-0000-0000000000e2', id, '00000000-0000-0000-0000-0000000000a1' FROM roles WHERE code = 'platform_admin'
$q$, '23514');
SELECT pg_temp.expect_error('an organization role cannot be a platform assignment', $q$
  INSERT INTO platform_role_assignments (user_id, role_id, reason, granted_by)
  SELECT '00000000-0000-0000-0000-0000000000a2', id, 'tentative invalide', '00000000-0000-0000-0000-0000000000a1' FROM roles WHERE code = 'org_owner'
$q$, '23514');
SELECT pg_temp.expect_ok('platform assignment', $q$
  INSERT INTO platform_role_assignments (user_id, role_id, reason, granted_by)
  SELECT '00000000-0000-0000-0000-0000000000c1', id, 'validation des règles fiscales', '00000000-0000-0000-0000-0000000000a1' FROM roles WHERE code = 'rules_validator'
$q$);
SELECT pg_temp.expect_error('one active platform role per user', $q$
  INSERT INTO platform_role_assignments (user_id, role_id, reason, granted_by)
  SELECT '00000000-0000-0000-0000-0000000000c1', id, 'administration plateforme', '00000000-0000-0000-0000-0000000000a1' FROM roles WHERE code = 'platform_admin'
$q$, '23505');
SELECT pg_temp.expect_error('organization role holder cannot receive a platform role', $q$
  INSERT INTO platform_role_assignments (user_id, role_id, reason, granted_by)
  SELECT '00000000-0000-0000-0000-0000000000a2', id, 'administration plateforme', '00000000-0000-0000-0000-0000000000a1' FROM roles WHERE code = 'rules_validator'
$q$, '23514');
SELECT pg_temp.expect_error('duplicate active grant', $q$
  INSERT INTO access_grants (membership_id, role_id, granted_by)
  SELECT '00000000-0000-0000-0000-0000000000e2', id, '00000000-0000-0000-0000-0000000000a1' FROM roles WHERE code = 'accountant'
$q$, '23505');
SELECT pg_temp.expect_error('grant period must be ordered', $q$
  INSERT INTO access_grants (membership_id, role_id, granted_by, period_from, period_to)
  SELECT '00000000-0000-0000-0000-0000000000e3', id, '00000000-0000-0000-0000-0000000000a1', '2026-10-01', '2026-01-01' FROM roles WHERE code = 'viewer'
$q$, '23514');

SELECT pg_temp.expect_true('effective permissions of accountant', (SELECT count(*) FROM v_user_effective_permissions WHERE user_id = '00000000-0000-0000-0000-0000000000a2' AND permission_code = 'accounting.validate') = 1);
SELECT pg_temp.expect_true('preparer cannot approve', (SELECT count(*) FROM v_user_effective_permissions WHERE user_id = '00000000-0000-0000-0000-0000000000a3' AND permission_code = 'declarations.approve') = 0);
SELECT pg_temp.expect_true('platform admin has no business permission', NOT EXISTS (
  SELECT 1 FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.code = rp.permission_code WHERE r.code = 'platform_admin' AND p.scope_kind = 'organization'));
SELECT pg_temp.expect_true('support agent only handles support', (
  SELECT array_agg(rp.permission_code) FROM role_permissions rp JOIN roles r ON r.id = rp.role_id WHERE r.code = 'support_agent') = ARRAY['platform.handle_support']);

SELECT pg_temp.expect_ok('revoking a membership revokes its grants', $q$
  UPDATE organization_memberships SET status = 'revoked', revoked_at = now(), revoked_by = '00000000-0000-0000-0000-0000000000a1' WHERE id = '00000000-0000-0000-0000-0000000000e3'
$q$);
SELECT pg_temp.expect_true('grants of revoked membership are revoked', (SELECT count(*) FROM access_grants WHERE membership_id = '00000000-0000-0000-0000-0000000000e3' AND status = 'active') = 0);

SET CONSTRAINTS ALL IMMEDIATE;
SELECT pg_temp.expect_error('the last owner cannot be removed', $q$
  UPDATE access_grants SET status = 'revoked', revoked_at = now(), revoked_by = '00000000-0000-0000-0000-0000000000a1'
  WHERE membership_id = '00000000-0000-0000-0000-0000000000e4'
$q$, '23514');
SELECT pg_temp.expect_error('the last owner membership cannot be revoked', $q$
  UPDATE organization_memberships SET status = 'revoked', revoked_at = now(), revoked_by = '00000000-0000-0000-0000-0000000000a1' WHERE id = '00000000-0000-0000-0000-0000000000e4'
$q$, '23514');

SELECT pg_temp.expect_error('invitation needs a target', $q$
  INSERT INTO invitations (organization_id, role_id, token_hash, invited_by, expires_at)
  SELECT '00000000-0000-0000-0000-00000000000a', id, 'tok1', '00000000-0000-0000-0000-0000000000a1', now() + interval '2 days' FROM roles WHERE code = 'viewer'
$q$, '23514');
SELECT pg_temp.expect_ok('invitation', $q$
  INSERT INTO invitations (organization_id, invitee_email, role_id, token_hash, invited_by, expires_at)
  SELECT '00000000-0000-0000-0000-00000000000a', 'new@a.test', id, 'tok2', '00000000-0000-0000-0000-0000000000a1', now() + interval '2 days' FROM roles WHERE code = 'viewer'
$q$);
SELECT pg_temp.expect_error('invitation token is unique', $q$
  INSERT INTO invitations (organization_id, invitee_email, role_id, token_hash, invited_by, expires_at)
  SELECT '00000000-0000-0000-0000-00000000000a', 'other@a.test', id, 'tok2', '00000000-0000-0000-0000-0000000000a1', now() + interval '2 days' FROM roles WHERE code = 'viewer'
$q$, '23505');

ROLLBACK;
