-- Country-scoped tax validation. A NULL assignment scope denotes a
-- supranational validator; its selected country is stored per session.
SET LOCAL search_path = public, extensions;

ALTER TABLE public.platform_role_assignments
  ADD COLUMN tax_scope_country_code char(2)
    REFERENCES public.countries (code);

ALTER TABLE public.user_sessions
  ADD COLUMN tax_country_code char(2)
    REFERENCES public.countries (code);

COMMENT ON COLUMN public.platform_role_assignments.tax_scope_country_code IS
  'Pays fiscal fixe du validateur plateforme; NULL signifie périmètre supranational.';
COMMENT ON COLUMN public.user_sessions.tax_country_code IS
  'Pays fiscal actif de cette session; NULL signifie vue supranationale.';

CREATE OR REPLACE FUNCTION public.app_tax_country_code()
RETURNS char(2)
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT NULLIF(current_setting('app.tax_country_code', true), '')::char(2);
$$;

REVOKE ALL ON FUNCTION public.app_tax_country_code() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_tax_country_code() TO guc_app;

CREATE OR REPLACE FUNCTION public.app_tax_scope_organization_matches(
  p_organization_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.app_tax_country_code() IS NULL
      OR EXISTS (
        SELECT 1
          FROM public.organizations organization
         WHERE organization.id = p_organization_id
           AND organization.country_code = public.app_tax_country_code()
      );
$$;

REVOKE ALL ON FUNCTION public.app_tax_scope_organization_matches(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_tax_scope_organization_matches(uuid) TO guc_app;

CREATE FUNCTION public.validate_platform_tax_scope_assignment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_can_validate_tax boolean;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.tax_scope_country_code IS DISTINCT FROM OLD.tax_scope_country_code THEN
    RAISE EXCEPTION 'platform tax scope is immutable'
      USING ERRCODE = '23514';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM public.role_permissions rp
      JOIN public.permissions permission
        ON permission.code = rp.permission_code
     WHERE rp.role_id = NEW.role_id
       AND rp.permission_code = 'platform.validate_rules'
       AND permission.scope_kind = 'platform'
  )
    INTO v_can_validate_tax;

  IF NEW.tax_scope_country_code IS NOT NULL AND NOT v_can_validate_tax THEN
    RAISE EXCEPTION 'country scope requires platform.validate_rules'
      USING ERRCODE = '23514';
  END IF;
  IF NEW.tax_scope_country_code IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
         FROM public.countries country
        WHERE country.code = NEW.tax_scope_country_code
          AND country.is_enabled = true
     ) THEN
    RAISE EXCEPTION 'tax scope country is not enabled'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER platform_role_assignments_tax_scope_guard
  BEFORE INSERT OR UPDATE OF tax_scope_country_code
  ON public.platform_role_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_platform_tax_scope_assignment();

CREATE FUNCTION public.enforce_user_session_tax_scope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_assignment_scope char(2);
  v_can_validate_tax boolean;
BEGIN
  SELECT pra.tax_scope_country_code,
         EXISTS (
           SELECT 1
             FROM public.role_permissions rp
             JOIN public.permissions permission
               ON permission.code = rp.permission_code
            WHERE rp.role_id = pra.role_id
              AND rp.permission_code = 'platform.validate_rules'
              AND permission.scope_kind = 'platform'
         )
    INTO v_assignment_scope, v_can_validate_tax
    FROM public.platform_role_assignments pra
   WHERE pra.user_id = NEW.user_id
     AND pra.revoked_at IS NULL
   LIMIT 1;

  IF NOT FOUND OR NOT v_can_validate_tax THEN
    NEW.tax_country_code := NULL;
  ELSIF v_assignment_scope IS NOT NULL THEN
    NEW.tax_country_code := v_assignment_scope;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER user_sessions_tax_scope_guard
  BEFORE INSERT OR UPDATE OF tax_country_code
  ON public.user_sessions
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_user_session_tax_scope();

CREATE FUNCTION public.sync_user_sessions_platform_tax_scope()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.user_sessions
     SET tax_country_code = NULL
   WHERE user_id = NEW.user_id
     AND revoked_at IS NULL;

  RETURN NEW;
END;
$$;

CREATE TRIGGER platform_role_assignments_sync_tax_scope
  AFTER INSERT OR UPDATE OF revoked_at
  ON public.platform_role_assignments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_user_sessions_platform_tax_scope();

UPDATE public.user_sessions session
   SET tax_country_code = assignment.tax_scope_country_code
  FROM public.platform_role_assignments assignment
 WHERE assignment.user_id = session.user_id
   AND assignment.revoked_at IS NULL
   AND assignment.tax_scope_country_code IS NOT NULL
   AND session.revoked_at IS NULL
   AND session.expires_at > now()
   AND session.tax_country_code IS DISTINCT FROM assignment.tax_scope_country_code;

-- A restrictive policy composes with the existing table-specific policies:
-- NULL keeps the historical global view, while a selected country limits
-- both reads and writes to that country and its shared reference rows.
CREATE POLICY tax_regimes_country_scope
  ON public.tax_regimes
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (
    public.app_tax_country_code() IS NULL
    OR country_code IS NULL
    OR country_code = public.app_tax_country_code()
  )
  WITH CHECK (
    public.app_tax_country_code() IS NULL
    OR country_code IS NULL
    OR country_code = public.app_tax_country_code()
  );

CREATE POLICY tax_obligation_types_country_scope
  ON public.tax_obligation_types
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (
    public.app_tax_country_code() IS NULL
    OR country_code IS NULL
    OR country_code = public.app_tax_country_code()
  )
  WITH CHECK (
    public.app_tax_country_code() IS NULL
    OR country_code IS NULL
    OR country_code = public.app_tax_country_code()
  );

CREATE POLICY tax_rule_sets_country_scope
  ON public.tax_rule_sets
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (
    public.app_tax_country_code() IS NULL
    OR country_code = public.app_tax_country_code()
  )
  WITH CHECK (
    public.app_tax_country_code() IS NULL
    OR country_code = public.app_tax_country_code()
  );

CREATE POLICY tax_rules_country_scope
  ON public.tax_rules
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (
    public.app_tax_country_code() IS NULL
    OR EXISTS (
      SELECT 1
        FROM public.tax_rule_sets rule_set
       WHERE rule_set.id = rule_set_id
         AND rule_set.country_code = public.app_tax_country_code()
    )
  )
  WITH CHECK (
    public.app_tax_country_code() IS NULL
    OR EXISTS (
      SELECT 1
        FROM public.tax_rule_sets rule_set
       WHERE rule_set.id = rule_set_id
         AND rule_set.country_code = public.app_tax_country_code()
    )
  );

CREATE POLICY tax_rule_test_cases_country_scope
  ON public.tax_rule_test_cases
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (
    public.app_tax_country_code() IS NULL
    OR EXISTS (
      SELECT 1
        FROM public.tax_rules rule
        JOIN public.tax_rule_sets rule_set ON rule_set.id = rule.rule_set_id
       WHERE rule.id = rule_id
         AND rule_set.country_code = public.app_tax_country_code()
    )
  )
  WITH CHECK (
    public.app_tax_country_code() IS NULL
    OR EXISTS (
      SELECT 1
        FROM public.tax_rules rule
        JOIN public.tax_rule_sets rule_set ON rule_set.id = rule.rule_set_id
       WHERE rule.id = rule_id
         AND rule_set.country_code = public.app_tax_country_code()
    )
  );

CREATE POLICY tax_authorities_country_scope
  ON public.tax_authorities
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (
    public.app_tax_country_code() IS NULL
    OR country_code = public.app_tax_country_code()
  )
  WITH CHECK (
    public.app_tax_country_code() IS NULL
    OR country_code = public.app_tax_country_code()
  );

CREATE POLICY tax_centres_country_scope
  ON public.tax_centres
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (
    public.app_tax_country_code() IS NULL
    OR EXISTS (
      SELECT 1
        FROM public.tax_authorities authority
       WHERE authority.id = authority_id
         AND authority.country_code = public.app_tax_country_code()
    )
  )
  WITH CHECK (
    public.app_tax_country_code() IS NULL
    OR EXISTS (
      SELECT 1
        FROM public.tax_authorities authority
       WHERE authority.id = authority_id
         AND authority.country_code = public.app_tax_country_code()
    )
  );

CREATE POLICY organization_regime_assignments_country_scope
  ON public.organization_regime_assignments
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (public.app_tax_scope_organization_matches(organization_id))
  WITH CHECK (public.app_tax_scope_organization_matches(organization_id));

CREATE POLICY organization_obligations_country_scope
  ON public.organization_obligations
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (public.app_tax_scope_organization_matches(organization_id))
  WITH CHECK (public.app_tax_scope_organization_matches(organization_id));

CREATE POLICY tax_calculations_country_scope
  ON public.tax_calculations
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (public.app_tax_scope_organization_matches(organization_id))
  WITH CHECK (public.app_tax_scope_organization_matches(organization_id));

CREATE POLICY tax_calculation_entries_country_scope
  ON public.tax_calculation_entries
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (public.app_tax_scope_organization_matches(organization_id))
  WITH CHECK (public.app_tax_scope_organization_matches(organization_id));

CREATE POLICY declaration_cases_country_scope
  ON public.declaration_cases
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (public.app_tax_scope_organization_matches(organization_id))
  WITH CHECK (public.app_tax_scope_organization_matches(organization_id));

CREATE POLICY declaration_events_country_scope
  ON public.declaration_events
  AS RESTRICTIVE
  FOR ALL
  TO guc_app
  USING (public.app_tax_scope_organization_matches(organization_id))
  WITH CHECK (public.app_tax_scope_organization_matches(organization_id));
