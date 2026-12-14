-- The platform administrator receives the complete admin workspace through
-- explicit permissions; specialist roles remain available and unchanged.
SET LOCAL search_path = public, extensions;

INSERT INTO role_permissions (role_id, permission_code)
SELECT r.id, p.code
FROM roles r
JOIN permissions p ON p.code IN ('platform.validate_rules', 'platform.handle_support')
WHERE r.code = 'platform_admin'
  AND r.scope_kind = 'platform'
  AND r.organization_id IS NULL
  AND r.is_system = TRUE
ON CONFLICT DO NOTHING;
