-- A user may have a platform role or organization role grants, never both.
SET LOCAL search_path = public, extensions;

DO $$
DECLARE
  v_conflicting_users bigint;
BEGIN
  SELECT count(*)
    INTO v_conflicting_users
    FROM public.users u
   WHERE EXISTS (
     SELECT 1
       FROM public.platform_role_assignments p
      WHERE p.user_id = u.id
        AND p.revoked_at IS NULL
   )
     AND EXISTS (
       SELECT 1
         FROM public.organization_memberships m
         JOIN public.access_grants g ON g.membership_id = m.id
         JOIN public.roles r ON r.id = g.role_id
        WHERE m.user_id = u.id
          AND m.status = 'active'
          AND g.status = 'active'
          AND (g.valid_until IS NULL OR g.valid_until > now())
          AND r.scope_kind = 'organization'
     );

  IF v_conflicting_users > 0 THEN
    RAISE EXCEPTION
      'Cannot enforce exclusive role scopes: % user(s) already have active platform and organization roles.',
      v_conflicting_users
      USING ERRCODE = '23514',
            CONSTRAINT = 'user_role_scope_exclusive',
            HINT = 'Resolve the conflicting role assignments before retrying this migration.';
  END IF;

END;
$$;

CREATE OR REPLACE FUNCTION enforce_exclusive_user_role_scope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_user_id uuid;
  v_has_organization_grant boolean;
  v_has_platform_assignment boolean;
BEGIN
  IF TG_TABLE_NAME = 'platform_role_assignments' THEN
    IF NEW.revoked_at IS NOT NULL THEN
      RETURN NEW;
    END IF;

    v_user_id := NEW.user_id;
  ELSIF TG_TABLE_NAME = 'access_grants' THEN
    IF NEW.status <> 'active'
       OR (NEW.valid_until IS NOT NULL AND NEW.valid_until <= now()) THEN
      RETURN NEW;
    END IF;

    SELECT user_id
      INTO v_user_id
      FROM public.organization_memberships
     WHERE id = NEW.membership_id
       AND status = 'active';
    IF v_user_id IS NULL THEN
      RETURN NEW;
    END IF;
  ELSE
    IF NEW.status <> 'active' THEN
      RETURN NEW;
    END IF;

    v_user_id := NEW.user_id;
  END IF;

  -- Serialize role grants for one account, including writes from different
  -- organization and platform transactions.
  PERFORM 1
    FROM public.users
   WHERE id = v_user_id
   FOR UPDATE;

  IF TG_TABLE_NAME = 'platform_role_assignments' THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.organization_memberships m
        JOIN public.access_grants g ON g.membership_id = m.id
        JOIN public.roles r ON r.id = g.role_id
       WHERE m.user_id = v_user_id
         AND m.status = 'active'
         AND g.status = 'active'
         AND (g.valid_until IS NULL OR g.valid_until > now())
         AND r.scope_kind = 'organization'
    )
      INTO v_has_organization_grant;

    IF v_has_organization_grant THEN
      RAISE EXCEPTION 'user cannot have platform and organization role assignments'
        USING ERRCODE = '23514',
              CONSTRAINT = 'user_role_scope_exclusive';
    END IF;
  ELSIF TG_TABLE_NAME = 'access_grants' THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.platform_role_assignments p
       WHERE p.user_id = v_user_id
         AND p.revoked_at IS NULL
    )
      INTO v_has_platform_assignment;

    IF v_has_platform_assignment THEN
      RAISE EXCEPTION 'user cannot have platform and organization role assignments'
        USING ERRCODE = '23514',
              CONSTRAINT = 'user_role_scope_exclusive';
    END IF;
  ELSE
    SELECT EXISTS (
      SELECT 1
        FROM public.access_grants g
        JOIN public.roles r ON r.id = g.role_id
       WHERE g.membership_id = NEW.id
         AND g.status = 'active'
         AND (g.valid_until IS NULL OR g.valid_until > now())
         AND r.scope_kind = 'organization'
    )
      INTO v_has_organization_grant;

    IF v_has_organization_grant THEN
      SELECT EXISTS (
        SELECT 1
          FROM public.platform_role_assignments p
         WHERE p.user_id = v_user_id
           AND p.revoked_at IS NULL
      )
        INTO v_has_platform_assignment;

      IF v_has_platform_assignment THEN
        RAISE EXCEPTION 'user cannot have platform and organization role assignments'
          USING ERRCODE = '23514',
                CONSTRAINT = 'user_role_scope_exclusive';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER platform_role_assignments_exclusive_scope
  BEFORE INSERT OR UPDATE OF user_id, role_id, revoked_at
  ON platform_role_assignments
  FOR EACH ROW
  EXECUTE FUNCTION enforce_exclusive_user_role_scope();

CREATE TRIGGER access_grants_exclusive_scope
  BEFORE INSERT OR UPDATE OF membership_id, role_id, status, valid_until
  ON access_grants
  FOR EACH ROW
  EXECUTE FUNCTION enforce_exclusive_user_role_scope();

CREATE TRIGGER organization_memberships_exclusive_role_scope
  BEFORE INSERT OR UPDATE OF user_id, status
  ON organization_memberships
  FOR EACH ROW
  EXECUTE FUNCTION enforce_exclusive_user_role_scope();

-- Platform administrators may create platform roles only. Organization
-- custom roles remain writable solely through organization-scoped policies.
DROP POLICY IF EXISTS roles_platform_insert ON roles;
CREATE POLICY roles_platform_insert
  ON roles
  FOR INSERT
  TO guc_app
  WITH CHECK (
    is_system
    AND organization_id IS NULL
    AND scope_kind = 'platform'
    AND app_has_platform_permission('platform.manage_users')
  );
