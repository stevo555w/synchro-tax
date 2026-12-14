DELETE FROM role_permissions rp
USING roles r
WHERE rp.role_id = r.id
  AND r.code = 'platform_admin'
  AND r.scope_kind = 'platform'
  AND r.organization_id IS NULL
  AND r.is_system = TRUE
  AND rp.permission_code IN ('platform.validate_rules', 'platform.handle_support');
