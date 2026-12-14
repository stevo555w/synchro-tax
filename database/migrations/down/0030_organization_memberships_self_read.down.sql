SET LOCAL search_path = public, extensions;

DROP POLICY IF EXISTS organization_memberships_self_read
  ON organization_memberships;

-- Keep the repaired memberships and grants: they are valid organization
-- ownership records, not disposable migration scaffolding.
