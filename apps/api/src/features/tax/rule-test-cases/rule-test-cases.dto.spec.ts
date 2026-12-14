import { describe, expect, it } from 'vitest';

import {
  CreateRuleTestCaseSchema,
  PreviewRuleTestCaseSchema,
} from './rule-test-cases.dto';

describe('CreateRuleTestCaseSchema', () => {
  it('accepts decimal preview values with an ISO country code', () => {
    expect(
      PreviewRuleTestCaseSchema.safeParse({
        ruleId: '00000000-0000-4000-8000-000000000001',
        inputs: { country_code: 'CM', gross_salary: '500000' },
      }).success,
    ).toBe(true);
  });

  it('rejects non-decimal preview values', () => {
    expect(
      PreviewRuleTestCaseSchema.safeParse({
        ruleId: '00000000-0000-4000-8000-000000000001',
        inputs: { gross_salary: 'salary' },
      }).success,
    ).toBe(false);
  });

  const required = {
    ruleId: '00000000-0000-4000-8000-000000000001',
    name: 'CNPS Cameroun',
    inputs: { country_code: 'CM', gross_salary: 500000 },
  };

  it('accepts numeric output amounts and contribution components', () => {
    expect(
      CreateRuleTestCaseSchema.safeParse({
        ...required,
        expected: {
          total_amount: 81000,
          employee_amount: 21000,
          employer_amount: 60000,
        },
      }).success,
    ).toBe(true);
  });

  it('accepts acompte as a supported primary expected amount', () => {
    expect(
      CreateRuleTestCaseSchema.safeParse({
        ...required,
        expected: { acompte: '200000' },
      }).success,
    ).toBe(true);
  });

  it('requires at least one recognized decimal output amount', () => {
    expect(
      CreateRuleTestCaseSchema.safeParse({
        ...required,
        expected: { total_amount: 'not-an-amount' },
      }).success,
    ).toBe(false);
  });
});
