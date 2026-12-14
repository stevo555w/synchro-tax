-- Complete the persisted formula metadata used by rule cards and executable
-- test cases. Keep this update scoped to the version-1 draft seed rules.
BEGIN;
SET LOCAL search_path = public, extensions;

DO $$
DECLARE
  changed_rows integer;
BEGIN
  UPDATE public.tax_rules AS rule
  SET formula = jsonb_set(
    jsonb_set(
      jsonb_set(rule.formula, '{base}', to_jsonb(fix.base_key), true),
      '{period}',
      to_jsonb(obligation.frequency::text),
      true
    ),
    '{currency}',
    to_jsonb(country.default_currency::text),
    true
  )
  FROM (
    VALUES
      ('CM', 'tva_cm_2025', 'cm_tva_mensuelle', 'amount_ht'),
      ('CG', 'tva_cg_2025', 'cg_tva_mensuelle', 'amount_ht'),
      ('GA', 'tva_ga_2025', 'ga_tva_mensuelle', 'amount_ht'),
      ('TD', 'tva_td_2025', 'td_tva_mensuelle', 'amount_ht'),
      ('CF', 'tva_cf_2025', 'cf_tva_mensuelle', 'amount_ht'),
      ('GQ', 'tva_gq_2025', 'gq_iva_mensuelle', 'amount_ht'),
      ('CM', 'tva_cm_2025', 'cm_acompte_is_mensuel', 'monthly_turnover'),
      ('CG', 'tva_cg_2025', 'cg_acompte_is_mensuel', 'monthly_turnover'),
      ('GA', 'tva_ga_2025', 'ga_acompte_is_mensuel', 'monthly_turnover'),
      ('TD', 'tva_td_2025', 'td_acompte_is_mensuel', 'monthly_turnover'),
      ('CF', 'tva_cf_2025', 'cf_acompte_is_mensuel', 'monthly_turnover'),
      ('GQ', 'tva_gq_2025', 'gq_acompte_is_mensuel', 'monthly_turnover'),
      ('CM', 'tva_cm_2025', 'cm_solde_is_annuel', 'taxable_profit'),
      ('CG', 'tva_cg_2025', 'cg_solde_is_annuel', 'taxable_profit'),
      ('GA', 'tva_ga_2025', 'ga_solde_is_annuel', 'taxable_profit'),
      ('TD', 'tva_td_2025', 'td_solde_is_annuel', 'taxable_profit'),
      ('CF', 'tva_cf_2025', 'cf_solde_is_annuel', 'taxable_profit'),
      ('GQ', 'tva_gq_2025', 'gq_solde_is_annuel', 'taxable_profit'),
      ('CM', 'cnps_cm_2025', 'cm_cnps_mensuelle', 'gross_salary'),
      ('CG', 'cnss_cg_2025', 'cg_cnss_mensuelle', 'gross_salary'),
      ('GA', 'cnss_ga_2025', 'ga_cnss_mensuelle', 'gross_salary'),
      ('TD', 'cnps_td_2025', 'td_cnps_mensuelle', 'gross_salary'),
      ('CF', 'cnss_cf_2025', 'cf_cnss_mensuelle', 'gross_salary'),
      ('GQ', 'inseso_gq_2025', 'gq_seguridad_social_mensuelle', 'gross_salary')
  ) AS fix(country_code, set_code, obligation_code, base_key)
  JOIN public.tax_rule_sets AS rule_set
    ON rule_set.country_code = fix.country_code
   AND rule_set.code = fix.set_code
   AND rule_set.version = 1
   AND rule_set.status = 'draft'
  JOIN public.tax_obligation_types AS obligation
    ON obligation.code = fix.obligation_code
   AND obligation.country_code = fix.country_code
  JOIN public.countries AS country
    ON country.code = rule_set.country_code
  WHERE rule.rule_set_id = rule_set.id
    AND rule.obligation_type_id = obligation.id
    AND rule.formula->>'type' = 'percentage';

  GET DIAGNOSTICS changed_rows = ROW_COUNT;
  IF changed_rows <> 24 THEN
    RAISE EXCEPTION
      'Expected to complete 24 draft percentage formulas, updated %; transaction aborted',
      changed_rows;
  END IF;
END;
$$;

COMMIT;
