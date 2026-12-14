import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RuleSetsRepository } from '../rule-sets/rule-sets.repository';
import { RulesRepository } from '../rules/rules.repository';
import { TaxEngineClient } from '../tax-engine.client';
import { PreviewRuleTestCaseUseCase } from './preview-rule-test-case.use-case';

const ctx = {
  correlationId: '00000000-0000-4000-8000-000000000003',
} as RequestContext;

const rule = {
  id: '00000000-0000-4000-8000-000000000010',
  ruleSetId: '00000000-0000-4000-8000-000000000020',
  formula: { type: 'percentage', base: 'gross_salary', total_rate: '0.1' },
};

const ruleSet = { id: rule.ruleSetId, version: 4, status: 'draft' };

describe('PreviewRuleTestCaseUseCase', () => {
  const dependencies = {
    rules: { findById: vi.fn() },
    ruleSets: { findById: vi.fn() },
    taxEngine: { calculate: vi.fn() },
  };
  let useCase: PreviewRuleTestCaseUseCase;

  beforeEach(() => {
    vi.clearAllMocks();
    useCase = new PreviewRuleTestCaseUseCase(
      dependencies.rules as unknown as RulesRepository,
      dependencies.ruleSets as unknown as RuleSetsRepository,
      dependencies.taxEngine as unknown as TaxEngineClient,
    );
    dependencies.rules.findById.mockResolvedValue(rule);
    dependencies.ruleSets.findById.mockResolvedValue(ruleSet);
    dependencies.taxEngine.calculate.mockResolvedValue({
      amount: '100.00',
      outputs: {
        amount: '100.00',
        total_amount: '100.00',
        tax_amount: '100.00',
        effective_rate: '0.1',
      },
      explanation: [{ step: 'result', value: '100.00' }],
      ruleVersion: ruleSet.version,
    });
  });

  it('loads the canonical draft formula and returns only supported calculated outputs', async () => {
    const input = {
      ruleId: rule.id,
      inputs: { country_code: 'CM', gross_salary: '1000' },
    };

    await expect(useCase.execute(ctx, input)).resolves.toEqual({
      ruleId: rule.id,
      ruleVersion: ruleSet.version,
      expected: { total_amount: '100.00' },
      explanation: [{ step: 'result', value: '100.00' }],
    });
    expect(dependencies.rules.findById).toHaveBeenCalledWith(ctx, rule.id);
    expect(dependencies.ruleSets.findById).toHaveBeenCalledWith(
      ctx,
      rule.ruleSetId,
    );
    expect(dependencies.taxEngine.calculate).toHaveBeenCalledWith(
      {
        ruleVersion: ruleSet.version,
        formula: rule.formula,
        inputs: input.inputs,
      },
      ctx.correlationId,
    );
  });

  it('rejects a locked rule set without calling the engine', async () => {
    dependencies.ruleSets.findById.mockResolvedValue({
      ...ruleSet,
      status: 'validated',
    });

    await expect(
      useCase.execute(ctx, {
        ruleId: rule.id,
        inputs: { gross_salary: '1000' },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(dependencies.taxEngine.calculate).not.toHaveBeenCalled();
  });

  it('returns only ordered, formula-specific acompte outputs for turnover rules', async () => {
    dependencies.rules.findById.mockResolvedValue({
      ...rule,
      formula: {
        type: 'rate_on_base',
        base: 'monthly_turnover',
        rate_percent: '2',
      },
    });
    dependencies.taxEngine.calculate.mockResolvedValue({
      amount: '200000.00',
      outputs: {
        amount: '200000.00',
        acompte: '200000.00',
        rate: '0.02',
        tax_amount: '200000.00',
      },
      explanation: [],
      ruleVersion: ruleSet.version,
    });

    const result = await useCase.execute(ctx, {
      ruleId: rule.id,
      inputs: { monthly_turnover: '10000000' },
    });

    expect(result.expected).toEqual({ acompte: '200000.00', rate: '0.02' });
    expect(Object.keys(result.expected)).toEqual(['acompte', 'rate']);
  });

  it('returns tax, inclusive total, and rate in order for VAT formulas', async () => {
    dependencies.rules.findById.mockResolvedValue({
      ...rule,
      formula: {
        type: 'rate_on_base',
        base: 'amount_ht',
        rate_percent: '19.25',
      },
    });
    dependencies.taxEngine.calculate.mockResolvedValue({
      amount: '19250.00',
      outputs: {
        tax_amount: '19250.00',
        total_ttc: '119250.00',
        rate: '0.1925',
      },
      explanation: [],
      ruleVersion: ruleSet.version,
    });

    const result = await useCase.execute(ctx, {
      ruleId: rule.id,
      inputs: { amount_ht: '100000' },
    });

    expect(result.expected).toEqual({
      tax_amount: '19250.00',
      total_ttc: '119250.00',
      rate: '0.1925',
    });
    expect(Object.keys(result.expected)).toEqual([
      'tax_amount',
      'total_ttc',
      'rate',
    ]);
  });

  it('reports a missing rule instead of calculating with client-supplied data', async () => {
    dependencies.rules.findById.mockResolvedValue(null);

    await expect(
      useCase.execute(ctx, {
        ruleId: rule.id,
        inputs: { gross_salary: '1000' },
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(dependencies.taxEngine.calculate).not.toHaveBeenCalled();
  });
});
