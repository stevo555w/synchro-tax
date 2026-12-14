-- Align the seeded fiscal formulas and scenarios with the tax-engine contract.
-- This is intentionally update-only: it neither inserts duplicate rule rows
-- nor bypasses the rule-set immutability trigger.
BEGIN;
SET LOCAL search_path = public, extensions;

DO $$
DECLARE
  changed_rows integer;
BEGIN
  WITH formula_fixes(country_code, set_code, obligation_code, base_key, rate) AS (
    VALUES
      ('CM', 'tva_cm_2025', 'cm_tva_mensuelle', 'amount_ht', 0.1925::numeric),
      ('CG', 'tva_cg_2025', 'cg_tva_mensuelle', 'amount_ht', 0.189::numeric),
      ('GA', 'tva_ga_2025', 'ga_tva_mensuelle', 'amount_ht', 0.18::numeric),
      ('TD', 'tva_td_2025', 'td_tva_mensuelle', 'amount_ht', 0.18::numeric),
      ('CF', 'tva_cf_2025', 'cf_tva_mensuelle', 'amount_ht', 0.19::numeric),
      ('GQ', 'tva_gq_2025', 'gq_iva_mensuelle', 'amount_ht', 0.15::numeric),
      ('CM', 'tva_cm_2025', 'cm_acompte_is_mensuel', 'monthly_turnover', 0.02::numeric),
      ('CG', 'tva_cg_2025', 'cg_acompte_is_mensuel', 'monthly_turnover', 0.30::numeric),
      ('GA', 'tva_ga_2025', 'ga_acompte_is_mensuel', 'monthly_turnover', 0.30::numeric),
      ('TD', 'tva_td_2025', 'td_acompte_is_mensuel', 'monthly_turnover', 0.35::numeric),
      ('CF', 'tva_cf_2025', 'cf_acompte_is_mensuel', 'monthly_turnover', 0.30::numeric),
      ('GQ', 'tva_gq_2025', 'gq_acompte_is_mensuel', 'monthly_turnover', 0.25::numeric),
      ('CM', 'tva_cm_2025', 'cm_solde_is_annuel', 'taxable_profit', 0.33::numeric),
      ('CG', 'tva_cg_2025', 'cg_solde_is_annuel', 'taxable_profit', 0.30::numeric),
      ('GA', 'tva_ga_2025', 'ga_solde_is_annuel', 'taxable_profit', 0.30::numeric),
      ('TD', 'tva_td_2025', 'td_solde_is_annuel', 'taxable_profit', 0.35::numeric),
      ('CF', 'tva_cf_2025', 'cf_solde_is_annuel', 'taxable_profit', 0.30::numeric),
      ('GQ', 'tva_gq_2025', 'gq_solde_is_annuel', 'taxable_profit', 0.25::numeric)
  )
  UPDATE public.tax_rules AS rule
  SET formula = jsonb_build_object(
    'type', 'percentage',
    'base', fix.base_key,
    'total_rate', fix.rate
  )
  FROM formula_fixes AS fix
  JOIN public.tax_rule_sets AS rule_set
    ON rule_set.code = fix.set_code
   AND rule_set.country_code = fix.country_code
   AND rule_set.version = 1
   AND rule_set.status = 'draft'
  JOIN public.tax_obligation_types AS obligation
    ON obligation.code = fix.obligation_code
  WHERE rule.rule_set_id = rule_set.id
    AND rule.obligation_type_id = obligation.id;

  GET DIAGNOSTICS changed_rows = ROW_COUNT;
  IF changed_rows <> 18 THEN
    RAISE EXCEPTION
      'Expected to update 18 draft percentage rules, updated %; transaction aborted',
      changed_rows;
  END IF;

  WITH progressive_fixes(country_code, set_code, obligation_code) AS (
    VALUES
      ('CM', 'irpp_cm_2025', 'cm_retenue_salaire_mensuelle'),
      ('CG', 'its_cg_2025', 'cg_its_mensuel'),
      ('GA', 'irpp_ga_2025', 'ga_irpp_mensuel'),
      ('TD', 'irpp_td_2025', 'td_irpp_mensuel'),
      ('CF', 'irpp_cf_2025', 'cf_irpp_mensuel'),
      ('GQ', 'retencion_gq_2025', 'gq_retencion_salario_mensuelle')
  )
  UPDATE public.tax_rules AS rule
  SET formula = jsonb_set(
    rule.formula,
    '{base}',
    '"taxable_income"'::jsonb,
    true
  )
  FROM progressive_fixes AS fix
  JOIN public.tax_rule_sets AS rule_set
    ON rule_set.code = fix.set_code
   AND rule_set.country_code = fix.country_code
   AND rule_set.version = 1
   AND rule_set.status = 'draft'
  JOIN public.tax_obligation_types AS obligation
    ON obligation.code = fix.obligation_code
  WHERE rule.rule_set_id = rule_set.id
    AND rule.obligation_type_id = obligation.id
    AND rule.formula->>'type' = 'progressive';

  GET DIAGNOSTICS changed_rows = ROW_COUNT;
  IF changed_rows <> 6 THEN
    RAISE EXCEPTION
      'Expected to update 6 draft progressive rules, updated %; transaction aborted',
      changed_rows;
  END IF;

  UPDATE public.tax_rule_test_cases AS test_case
  SET inputs = test_case.inputs - 'transaction_type'
  FROM public.tax_rules AS rule
  JOIN public.tax_rule_sets AS rule_set ON rule_set.id = rule.rule_set_id
  JOIN public.tax_obligation_types AS obligation
    ON obligation.id = rule.obligation_type_id
  WHERE test_case.rule_id = rule.id
    AND rule_set.status = 'draft'
    AND rule_set.version = 1
    AND rule_set.code IN (
      'tva_cm_2025',
      'tva_cg_2025',
      'tva_ga_2025',
      'tva_td_2025',
      'tva_cf_2025',
      'tva_gq_2025'
    )
    AND obligation.code IN (
      'cm_tva_mensuelle',
      'cg_tva_mensuelle',
      'ga_tva_mensuelle',
      'td_tva_mensuelle',
      'cf_tva_mensuelle',
      'gq_iva_mensuelle'
    );

  GET DIAGNOSTICS changed_rows = ROW_COUNT;
  IF changed_rows <> 6 THEN
    RAISE EXCEPTION
      'Expected to remove transaction_type from 6 VAT scenarios, updated %; transaction aborted',
      changed_rows;
  END IF;

  UPDATE public.tax_rule_test_cases AS test_case
  SET inputs = test_case.inputs - 'period',
      expected = jsonb_set(
        jsonb_set(
          test_case.expected,
          '{tax_amount}',
          to_jsonb(fix.tax_amount),
          true
        ),
        '{effective_rate}',
        to_jsonb(fix.effective_rate),
        true
      )
  FROM (
    VALUES
      ('CM', 'irpp_cm_2025', 'cm_retenue_salaire_mensuelle', 1320000::numeric, 0.22::numeric),
      ('CG', 'its_cg_2025', 'cg_its_mensuel', 989700::numeric, 0.16495::numeric),
      ('GA', 'irpp_ga_2025', 'ga_irpp_mensuel', 600000::numeric, 0.10::numeric),
      ('TD', 'irpp_td_2025', 'td_irpp_mensuel', 970000::numeric, 0.161667::numeric),
      ('CF', 'irpp_cf_2025', 'cf_irpp_mensuel', 1210560::numeric, 0.20176::numeric),
      ('GQ', 'retencion_gq_2025', 'gq_retencion_salario_mensuelle', 510000::numeric, 0.085::numeric)
  ) AS fix(country_code, set_code, obligation_code, tax_amount, effective_rate)
  JOIN public.tax_rule_sets AS rule_set
    ON rule_set.code = fix.set_code
   AND rule_set.country_code = fix.country_code
   AND rule_set.version = 1
   AND rule_set.status = 'draft'
  JOIN public.tax_obligation_types AS obligation
    ON obligation.code = fix.obligation_code
  JOIN public.tax_rules AS rule
    ON rule.rule_set_id = rule_set.id
   AND rule.obligation_type_id = obligation.id
  WHERE test_case.rule_id = rule.id;

  GET DIAGNOSTICS changed_rows = ROW_COUNT;
  IF changed_rows <> 6 THEN
    RAISE EXCEPTION
      'Expected to update 6 progressive test scenarios, updated %; transaction aborted',
      changed_rows;
  END IF;
END;
$$;

COMMIT;
