-- Migration 0030 : lecture self-service des adhésions et réparation des
-- organisations actives créées avant le bootstrap propriétaire.
--
-- /v1/me/organizations doit découvrir les IDs d'organisation depuis les
-- adhésions alors que le contexte tenant courant ne contient encore aucun ID.
-- La policy tenant_isolation seule rendait cette découverte impossible.
SET LOCAL search_path = public, extensions;

CREATE POLICY organization_memberships_self_read
  ON organization_memberships
  FOR SELECT
  USING (user_id = app_user_id());

-- Rattache une fois les créateurs d'organisations actives créées avant le
-- bootstrap membership/grant du use-case.
INSERT INTO organization_memberships (organization_id, user_id, status)
SELECT o.id, o.created_by, 'active'::membership_status
  FROM organizations o
 WHERE o.closed_at IS NULL
   AND o.created_by IS NOT NULL
   AND NOT EXISTS (
     SELECT 1
       FROM organization_memberships m
      WHERE m.organization_id = o.id
        AND m.user_id = o.created_by
   )
ON CONFLICT (organization_id, user_id) DO NOTHING;

-- Attribue le rôle standard du propriétaire uniquement si le créateur a
-- une adhésion active et ne possède pas déjà un grant actif org_owner.
INSERT INTO access_grants (
  membership_id,
  role_id,
  period_from,
  period_to,
  valid_until,
  granted_by
)
SELECT m.id, r.id, NULL, NULL, NULL, m.user_id
  FROM organization_memberships m
  JOIN organizations o
    ON o.id = m.organization_id
   AND o.created_by = m.user_id
  JOIN roles r
    ON r.code = 'org_owner'
   AND r.scope_kind = 'organization'
   AND r.organization_id IS NULL
   AND r.is_system = TRUE
 WHERE o.closed_at IS NULL
   AND m.status = 'active'
   AND NOT EXISTS (
     SELECT 1
       FROM access_grants g
      WHERE g.membership_id = m.id
        AND g.role_id = r.id
        AND g.status = 'active'
   )
ON CONFLICT DO NOTHING;
