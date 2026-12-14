/**
 * Rôle : vérifier l'orchestration d'un test isolé sans ouvrir de connexion
 * SQL ni appeler tax-engine.
 */
import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RuleSetsRepository } from '../rule-sets/rule-sets.repository';
import { RulesRepository } from '../rules/rules.repository';
import { RuleTestCasesRepository } from '../rule-test-cases/rule-test-cases.repository';
import { TaxEngineClient } from '../tax-engine.client';
import { RunRuleTestCaseUseCase } from './run-rule-test-case.use-case';

const ctx: RequestContext = {
  userId: '00000000-0000-4000-8000-000000000001',
  organizationIds: [],
  organizationId: null,
  permissions: new Set(['platform.validate_rules']),
  user: null,
  sessionId: '00000000-0000-4000-8000-000000000002',
  membershipId: null,
  correlationId: '00000000-0000-4000-8000-000000000003',
  rateLimitPolicy: null,
};

const testCase = {
  id: '00000000-0000-4000-8000-000000000010',
  ruleId: '00000000-0000-4000-8000-000000000011',
  ruleSetId: '00000000-0000-4000-8000-000000000012',
  name: 'calcul standard',
  inputs: { base: '1000.00' },
  expected: { amount: '20' },
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
};
const rule = {
  id: testCase.ruleId,
  ruleSetId: testCase.ruleSetId,
  formula: { type: 'rate_on_base', base: 'base', rate_percent: '2' },
};
const ruleSet = { id: testCase.ruleSetId, version: 3 };

describe('RunRuleTestCaseUseCase', () => {
  const testCases = { findById: vi.fn() };
  const rules = { findById: vi.fn() };
  const ruleSets = { findById: vi.fn() };
  const taxEngine = { runTestCases: vi.fn() };
  const useCase = new RunRuleTestCaseUseCase(
    testCases as unknown as RuleTestCasesRepository,
    rules as unknown as RulesRepository,
    ruleSets as unknown as RuleSetsRepository,
    taxEngine as unknown as TaxEngineClient,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    testCases.findById.mockResolvedValue(testCase);
    rules.findById.mockResolvedValue(rule);
    ruleSets.findById.mockResolvedValue(ruleSet);
    taxEngine.runTestCases.mockResolvedValue({
      ruleVersion: 3,
      total: 1,
      passed: 0,
      results: [
        {
          name: testCase.name,
          passed: false,
          expectedAmount: '20.00',
          actualAmount: '19.99',
          actualOutputs: { total_amount: '19.99' },
          explanation: [{ step: 'percentage', result: '19.99' }],
        },
      ],
    });
  });

  it('runs only the selected case and returns the exact comparison and explanation', async () => {
    await expect(useCase.execute(ctx, testCase.id)).resolves.toEqual({
      testCaseId: testCase.id,
      ruleId: rule.id,
      ruleSetId: ruleSet.id,
      ruleVersion: ruleSet.version,
      name: testCase.name,
      passed: false,
      expectedAmount: '20.00',
      actualAmount: '19.99',
      actualOutputs: { total_amount: '19.99' },
      explanation: [{ step: 'percentage', result: '19.99' }],
    });
    expect(taxEngine.runTestCases).toHaveBeenCalledWith(
      {
        ruleVersion: ruleSet.version,
        formula: rule.formula,
        testCases: [
          {
            name: testCase.name,
            inputs: testCase.inputs,
            expected: {
              ...testCase.expected,
              amount: '20.00',
              _primaryAmountKey: 'amount',
            },
          },
        ],
      },
      ctx.correlationId,
    );
  });

  it('uses numeric total_amount while preserving expected contribution parts', async () => {
    const expected = {
      total_amount: 81000,
      employee_amount: 21000,
      employer_amount: 60000,
    };
    testCases.findById.mockResolvedValue({ ...testCase, expected });

    await useCase.execute(ctx, testCase.id);

    expect(taxEngine.runTestCases).toHaveBeenCalledWith(
      {
        ruleVersion: ruleSet.version,
        formula: rule.formula,
        testCases: [
          {
            name: testCase.name,
            inputs: testCase.inputs,
            expected: {
              ...expected,
              amount: '81000.00',
              _primaryAmountKey: 'total_amount',
            },
          },
        ],
      },
      ctx.correlationId,
    );
  });

  it('does not call the engine when the saved case does not exist', async () => {
    testCases.findById.mockResolvedValue(null);

    await expect(useCase.execute(ctx, testCase.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(taxEngine.runTestCases).not.toHaveBeenCalled();
  });

  it('rejects a malformed persisted expected amount before calling the engine', async () => {
    testCases.findById.mockResolvedValue({
      ...testCase,
      expected: { amount: 'twenty' },
    });

    await expect(useCase.execute(ctx, testCase.id)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    expect(taxEngine.runTestCases).not.toHaveBeenCalled();
  });
});
