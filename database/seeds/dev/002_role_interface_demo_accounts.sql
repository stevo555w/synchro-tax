-- DEMO ONLY: repeatable login accounts for checking each application space.
-- This file never deletes or truncates existing accounts or business data.
-- Apply only to a development/test database after all migrations and the
-- reference role seed have been applied.
BEGIN;
SET LOCAL search_path = public, extensions;

-- All demo logins share this development-only Argon2id password.
-- Password: GucDemo-2026!Test
-- Hash parameters match apps/api/src/auth/password.service.ts.
WITH demo_users(id, full_name, email, password_hash) AS (
  VALUES
    ('10000000-0000-4000-8000-000000000001'::uuid, 'Démo Contribuable', 'taxpayer.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-000000000002'::uuid, 'Démo Propriétaire entreprise', 'business-owner.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-000000000003'::uuid, 'Démo Administrateur organisation', 'org-admin.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-000000000004'::uuid, 'Démo Comptable', 'accountant.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-000000000005'::uuid, 'Démo Préparateur', 'preparer.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-000000000006'::uuid, 'Démo Approbateur', 'approver.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-000000000007'::uuid, 'Démo Lecture seule', 'viewer.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-000000000008'::uuid, 'Démo Administrateur GUC', 'platform-admin.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-000000000009'::uuid, 'Démo Validateur fiscal', 'rules-validator.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-00000000000a'::uuid, 'Démo Agent support', 'support-agent.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo'),
    ('10000000-0000-4000-8000-00000000000b'::uuid, 'Démo Éditeur SaaS', 'publisher.demo@guc-demo.test', '$argon2id$v=19$m=19456,t=2,p=1$KnOwx3rVTMUJdLKYk0AFeQ$V4Qi74jXc0gTTePlmP40Jcu2yLW1+7HpjB5UToH44Vo')
)
INSERT INTO users (id, full_name, email, email_verified_at, password_hash, password_changed_at, locale, status)
SELECT id, full_name, email, now(), password_hash, now(), 'fr', 'active'
FROM demo_users
ON CONFLICT (id) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  email = EXCLUDED.email,
  email_verified_at = EXCLUDED.email_verified_at,
  password_hash = EXCLUDED.password_hash,
  password_changed_at = EXCLUDED.password_changed_at,
  locale = EXCLUDED.locale,
  status = 'active';

INSERT INTO organizations (id, kind, legal_name, trade_name, country_code, region, city, verification_status, verified_at, created_by)
VALUES
  ('20000000-0000-4000-8000-000000000001', 'individual', 'Démo Contribuable GUC', NULL, 'CM', 'Littoral', 'Douala', 'verified', now(), '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', 'legal_entity', 'Démo Entreprise GUC SARL', 'Démo Entreprise', 'CM', 'Littoral', 'Douala', 'verified', now(), '10000000-0000-4000-8000-000000000002')
ON CONFLICT (id) DO NOTHING;

INSERT INTO organization_memberships (id, organization_id, user_id, status)
VALUES
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'active'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'active'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000003', 'active'),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000004', 'active'),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000005', 'active'),
  ('30000000-0000-4000-8000-000000000006', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000006', 'active'),
  ('30000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000007', 'active')
ON CONFLICT (organization_id, user_id) DO UPDATE SET status = 'active', revoked_at = NULL;

INSERT INTO access_grants (membership_id, role_id, status, granted_by)
SELECT v.membership_id, r.id, 'active', v.granted_by
FROM (VALUES
  ('30000000-0000-4000-8000-000000000001'::uuid, 'org_owner', '10000000-0000-4000-8000-000000000001'::uuid),
  ('30000000-0000-4000-8000-000000000002'::uuid, 'org_owner', '10000000-0000-4000-8000-000000000002'::uuid),
  ('30000000-0000-4000-8000-000000000003'::uuid, 'org_admin', '10000000-0000-4000-8000-000000000002'::uuid),
  ('30000000-0000-4000-8000-000000000004'::uuid, 'accountant', '10000000-0000-4000-8000-000000000002'::uuid),
  ('30000000-0000-4000-8000-000000000005'::uuid, 'preparer', '10000000-0000-4000-8000-000000000002'::uuid),
  ('30000000-0000-4000-8000-000000000006'::uuid, 'approver', '10000000-0000-4000-8000-000000000002'::uuid),
  ('30000000-0000-4000-8000-000000000007'::uuid, 'viewer', '10000000-0000-4000-8000-000000000002'::uuid)
) AS v(membership_id, role_code, granted_by)
JOIN roles r ON r.code = v.role_code AND r.scope_kind = 'organization' AND r.organization_id IS NULL
WHERE NOT EXISTS (
  SELECT 1 FROM access_grants g
   WHERE g.membership_id = v.membership_id AND g.role_id = r.id AND g.status = 'active'
);

INSERT INTO platform_role_assignments (user_id, role_id, reason, granted_by)
SELECT v.user_id, r.id, 'Compte de démonstration pour tester les interfaces GUC', '10000000-0000-4000-8000-000000000008'
FROM (VALUES
  ('10000000-0000-4000-8000-000000000008'::uuid, 'platform_admin'),
  ('10000000-0000-4000-8000-000000000009'::uuid, 'rules_validator'),
  ('10000000-0000-4000-8000-00000000000a'::uuid, 'support_agent')
) AS v(user_id, role_code)
JOIN roles r ON r.code = v.role_code AND r.scope_kind = 'platform' AND r.organization_id IS NULL
ON CONFLICT DO NOTHING;

-- Publisher account and a deliberately marked demo SaaS listing.
INSERT INTO app_partners (id, company_name, contact_name, contact_email, website_url, account_user_id, status, created_by, activated_at)
VALUES ('40000000-0000-4000-8000-000000000001', 'Démo Éditeur GUC', 'Démo Éditeur', 'publisher.demo@guc-demo.test', 'https://publisher.guc-demo.test', '10000000-0000-4000-8000-00000000000b', 'active', '10000000-0000-4000-8000-000000000008', now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO app_listings (id, code, name, developer_name, summary, description, kind, visibility, status, homepage_url, privacy_policy_url, support_url, reviewed_by, reviewed_at, created_by, partner_id)
VALUES ('50000000-0000-4000-8000-000000000001', 'demo-tax-connect', 'Démo Tax Connect', 'Démo Éditeur GUC', 'Application fictive de démonstration pour tester la fiche partenaire et le catalogue GUC.', 'Cette fiche et ses intégrations sont fictives. Aucun service tiers réel n’est raccordé.', 'extension', 'public', 'published', 'https://publisher.guc-demo.test', 'https://publisher.guc-demo.test/privacy', 'https://publisher.guc-demo.test/support', '10000000-0000-4000-8000-000000000008', now(), '10000000-0000-4000-8000-000000000008', '40000000-0000-4000-8000-000000000001')
ON CONFLICT (id) DO NOTHING;

INSERT INTO app_versions (id, app_id, version, status, requested_scopes, webhook_topics, redirect_urls, published_at)
VALUES ('60000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '1.0.0', 'published', ARRAY[]::text[], ARRAY[]::text[], ARRAY[]::text[], now())
ON CONFLICT (id) DO NOTHING;

COMMIT;
