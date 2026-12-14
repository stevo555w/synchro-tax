-- Admin users need a complete, read-only view of roles across tenants.
-- The API routes are guarded by platform.manage_users and RLS remains active.
SET LOCAL search_path = public, extensions;

CREATE POLICY organization_memberships_platform_user_read
  ON organization_memberships
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

CREATE POLICY access_grants_platform_user_read
  ON access_grants
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

CREATE POLICY organizations_platform_user_read
  ON organizations
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

CREATE POLICY roles_platform_user_read
  ON roles
  FOR SELECT
  TO guc_app
  USING (app_has_platform_permission('platform.manage_users'));

-- Older deployments allowed up to three active platform assignments. Keep
-- the most recently granted assignment and record each automatic revocation
-- before replacing the former per-role uniqueness rule with the user-level
-- invariant.
WITH ranked_assignments AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY user_id
           ORDER BY granted_at DESC, id DESC
         ) AS assignment_rank
    FROM platform_role_assignments
   WHERE revoked_at IS NULL
),
reconciled_assignments AS (
  UPDATE platform_role_assignments pra
     SET revoked_at = now(),
         revoked_by = NULL
    FROM ranked_assignments ranked
   WHERE ranked.id = pra.id
     AND ranked.assignment_rank > 1
  RETURNING pra.id, pra.user_id, pra.role_id
)
INSERT INTO audit_events (
  actor_type,
  actor_user_id,
  organization_id,
  action,
  object_type,
  object_id,
  outcome,
  reason,
  metadata
)
SELECT 'system',
       NULL,
       NULL,
       'platform_role.reconciled',
       'platform_role_assignment',
       reconciled.id::text,
       'success',
       'Migration 0035 retained the most recently granted active platform role.',
       jsonb_build_object(
         'userId', reconciled.user_id,
         'roleId', reconciled.role_id,
         'strategy', 'keep_most_recent_active_assignment'
       )
  FROM reconciled_assignments reconciled;

DROP INDEX platform_role_assignments_active_key;

CREATE UNIQUE INDEX platform_role_assignments_one_active_per_user_key
  ON platform_role_assignments (user_id)
  WHERE revoked_at IS NULL;

COMMENT ON INDEX platform_role_assignments_one_active_per_user_key IS
  'Un compte ne peut avoir qu’une seule attribution de rôle plateforme active.';
