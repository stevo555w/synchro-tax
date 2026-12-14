SET LOCAL search_path = public, extensions;

DROP POLICY IF EXISTS declaration_events_country_scope ON public.declaration_events;
DROP POLICY IF EXISTS declaration_cases_country_scope ON public.declaration_cases;
DROP POLICY IF EXISTS tax_calculation_entries_country_scope ON public.tax_calculation_entries;
DROP POLICY IF EXISTS tax_calculations_country_scope ON public.tax_calculations;
DROP POLICY IF EXISTS organization_obligations_country_scope ON public.organization_obligations;
DROP POLICY IF EXISTS organization_regime_assignments_country_scope ON public.organization_regime_assignments;
DROP POLICY IF EXISTS tax_centres_country_scope ON public.tax_centres;
DROP POLICY IF EXISTS tax_authorities_country_scope ON public.tax_authorities;
DROP POLICY IF EXISTS tax_rule_test_cases_country_scope ON public.tax_rule_test_cases;
DROP POLICY IF EXISTS tax_rules_country_scope ON public.tax_rules;
DROP POLICY IF EXISTS tax_rule_sets_country_scope ON public.tax_rule_sets;
DROP POLICY IF EXISTS tax_obligation_types_country_scope ON public.tax_obligation_types;
DROP POLICY IF EXISTS tax_regimes_country_scope ON public.tax_regimes;

DROP TRIGGER IF EXISTS platform_role_assignments_sync_tax_scope
  ON public.platform_role_assignments;
DROP TRIGGER IF EXISTS user_sessions_tax_scope_guard ON public.user_sessions;
DROP TRIGGER IF EXISTS platform_role_assignments_tax_scope_guard
  ON public.platform_role_assignments;

DROP FUNCTION IF EXISTS public.sync_user_sessions_platform_tax_scope();
DROP FUNCTION IF EXISTS public.enforce_user_session_tax_scope();
DROP FUNCTION IF EXISTS public.validate_platform_tax_scope_assignment();
DROP FUNCTION IF EXISTS public.app_tax_scope_organization_matches(uuid);
DROP FUNCTION IF EXISTS public.app_tax_country_code();

ALTER TABLE public.user_sessions
  DROP COLUMN IF EXISTS tax_country_code;
ALTER TABLE public.platform_role_assignments
  DROP COLUMN IF EXISTS tax_scope_country_code;
