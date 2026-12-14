/**
 * Rôle : tests du workflow qui vérifie le contenu complet hors transaction,
 * appelle tax-engine, puis demande une publication conditionnelle au dépôt.
 * Tous les adaptateurs sont mockés; aucune base ou API réseau n'est utilisée.
 */
import {
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import {
  RuleSetsRepository,
  type RuleSetRow,
} from '../rule-sets/rule-sets.repository';
import { RulesRepository, type RuleRow } from '../rules/rules.repository';
import {
  RuleTestCasesRepository,
  type RuleTestCaseRow,
} from '../rule-test-cases/rule-test-cases.repository';
import { TaxEngineClient } from '../tax-engine.client';
import { PublishRuleSetUseCase } from './publish-rule-set.use-case';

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

const ruleSet: RuleSetRow = {
  id: '00000000-0000-4000-8000-000000000010',
  code: 'vat',
  version: 3,
  name: 'TVA Cameroun',
  status: 'in_validation',
  countryCode: 'CM',
  authorityId: null,
  isDemonstration: false,
  sourceReference: 'Loi de finances 2025, article 10',
  sourceUrl: null,
  publishedOn: '2025-01-01',
  validDuring: { from: '2025-01-01', to: null },
  createdBy: '00000000-0000-4000-8000-000000000004',
  createdByName: 'Creator Example',
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
  validatedBy: null,
  validatedAt: null,
  retiredAt: null,
};

const rule: RuleRow = {
  id: '00000000-0000-4000-8000-000000000011',
  ruleSetId: ruleSet.id,
  obligationTypeId: '00000000-0000-4000-8000-000000000012',
  obligationCode: 'vat_monthly',
  obligationLabel: 'TVA mensuelle',
  applicability: {},
  formula: { type: 'rate_on_base', base: 'income', rate_percent: '2' },
  dueDateRule: { type: 'day_of_next_month', day: 15 },
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
};

const testCase: RuleTestCaseRow = {
  id: '00000000-0000-4000-8000-000000000013',
  ruleId: rule.id,
  ruleSetId: ruleSet.id,
  name: 'revenu taxable positif',
  inputs: { income: '100.00' },
  expected: { amount: '2.00' },
  createdAt: new Date('2025-01-02T00:00:00.000Z'),
};

const published: RuleSetRow = {
  ...ruleSet,
  status: 'validated',
  validatedBy: ctx.userId,
  validatedAt: new Date('2025-02-01T00:00:00.000Z'),
};

describe('PublishRuleSetUseCase', () => {
  const ruleSets = {
    findById: vi.fn(),
    publishIfUnchanged: vi.fn(),
  };
  const rules = { listForRuleSet: vi.fn() };
  const testCases = { listForRuleSet: vi.fn() };
  const taxEngine = { runTestCases: vi.fn() };
  const useCase = new PublishRuleSetUseCase(
    ruleSets as unknown as RuleSetsRepository,
    rules as unknown as RulesRepository,
    testCases as unknown as RuleTestCasesRepository,
    taxEngine as unknown as TaxEngineClient,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    ruleSets.findById.mockResolvedValue(ruleSet);
    rules.listForRuleSet.mockResolvedValue([rule]);
    testCases.listForRuleSet.mockResolvedValue([testCase]);
    taxEngine.runTestCases.mockResolvedValue({
      ruleVersion: ruleSet.version,
      total: 1,
      passed: 1,
      results: [
        {
          name: testCase.name,
          passed: true,
          expectedAmount: '2.00',
          actualAmount: '2.00',
          actualOutputs: { tax_amount: '2.00' },
          explanation: [],
        },
      ],
    });
    ruleSets.publishIfUnchanged.mockResolvedValue({
      kind: 'published',
      row: published,
    });
  });

  it('tests persisted cases and only then requests an atomic publication', async () => {
    const result = await useCase.execute(ctx, {
      ruleSetId: ruleSet.id,
      idempotencyKey: 'publish-request-123',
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
              amount: '2.00',
              _primaryAmountKey: 'amount',
            },
          },
        ],
      },
      ctx.correlationId,
      createHash('sha256')
        .update(`publish-request-123.${rule.id}.0`)
        .digest('hex'),
    );
    expect(ruleSets.publishIfUnchanged).toHaveBeenCalledOnce();
    expect(result.ruleSet.status).toBe('validated');
    expect(result.ruleSet.createdByName).toBe('Creator Example');
    expect(result.validation).toMatchObject({
      total: 1,
      passed: 1,
      failed: 0,
    });
  });

  it('does not call tax-engine for a demonstration version', async () => {
    ruleSets.findById.mockResolvedValue({
      ...ruleSet,
      isDemonstration: true,
    });

    await expect(
      useCase.execute(ctx, { ruleSetId: ruleSet.id }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(taxEngine.runTestCases).not.toHaveBeenCalled();
    expect(ruleSets.publishIfUnchanged).not.toHaveBeenCalled();
  });

  it('does not publish when any persisted case fails', async () => {
    taxEngine.runTestCases.mockResolvedValue({
      ruleVersion: ruleSet.version,
      total: 1,
      passed: 0,
      results: [
        {
          name: testCase.name,
          passed: false,
          expectedAmount: '2.00',
          actualAmount: '3.00',
          actualOutputs: { tax_amount: '3.00' },
          explanation: [],
        },
      ],
    });

    await expect(
      useCase.execute(ctx, { ruleSetId: ruleSet.id }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(ruleSets.publishIfUnchanged).not.toHaveBeenCalled();
  });

  it('enforces separation of duties before running any scenario', async () => {
    ruleSets.findById.mockResolvedValue({
      ...ruleSet,
      createdBy: ctx.userId,
    });

    await expect(
      useCase.execute(ctx, { ruleSetId: ruleSet.id }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(taxEngine.runTestCases).not.toHaveBeenCalled();
  });
});
