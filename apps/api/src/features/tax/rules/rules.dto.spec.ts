import { describe, expect, it } from 'vitest';

import { CreateRuleSchema, TaxRuleApplicabilitySchema } from './rules.dto';

const ruleReferences = {
  ruleSetId: '00000000-0000-4000-8000-000000000001',
  obligationTypeId: '00000000-0000-4000-8000-000000000002',
};

describe('TaxRuleApplicabilitySchema', () => {
  it.each([
    { country_code: 'CG', transaction_type: 'sale' },
    { country_code: 'CF', tax_type: 'patente' },
    { country_code: 'GA', transaction_type: 'annual_result' },
    { country_code: 'CM', regimeCodes: ['small_business'] },
    { country_code: 'GQ', transaction_type: 'income' },
  ])(
    'accepts and preserves supported applicability criteria: %o',
    (applicability) => {
      expect(TaxRuleApplicabilitySchema.parse(applicability)).toEqual(
        applicability,
      );
    },
  );

  it('validates known fields instead of silently accepting malformed values', () => {
    expect(
      TaxRuleApplicabilitySchema.safeParse({ country_code: 'C' }).success,
    ).toBe(false);
    expect(
      TaxRuleApplicabilitySchema.safeParse({ regimeCodes: ['bad-code!'] })
        .success,
    ).toBe(false);
    expect(
      TaxRuleApplicabilitySchema.safeParse({ transaction_type: ' ' }).success,
    ).toBe(false);
    expect(
      TaxRuleApplicabilitySchema.safeParse({ countryCodes: ['CM'] }).success,
    ).toBe(false);
  });

  it('accepts the imported applicability shape in rule creation requests', () => {
    const request = {
      ...ruleReferences,
      applicability: { country_code: 'CG', transaction_type: 'sale' },
      formula: { type: 'percentage', rate: 0.189 },
      dueDateRule: { type: 'day_of_next_month', day: 15 },
    };

    expect(CreateRuleSchema.parse(request)).toEqual(request);
  });
});
