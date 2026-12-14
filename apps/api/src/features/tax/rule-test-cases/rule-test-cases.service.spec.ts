/**
 * Rôle : tests des règles applicatives des scénarios de validation.
 * Les adaptateurs SQL sont des mocks; les tests n'ouvrent pas de connexion.
 */
import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RuleSetsRepository } from '../rule-sets/rule-sets.repository';
import { RulesRepository } from '../rules/rules.repository';
import {
  RuleTestCasesRepository,
  type RuleTestCaseRow,
} from './rule-test-cases.repository';
import { RuleTestCasesService } from './rule-test-cases.service';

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

const testCase: RuleTestCaseRow = {
  id: '00000000-0000-4000-8000-000000000010',
  ruleId: '00000000-0000-4000-8000-000000000011',
  ruleSetId: '00000000-0000-4000-8000-000000000012',
  name: 'montant positif',
  inputs: { income: '100.00' },
  expected: { amount: '2.00' },
  createdAt: new Date('2025-01-01T00:00:00.000Z'),
};

describe('RuleTestCasesService', () => {
  const repository = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const rules = { findById: vi.fn() };
  const ruleSets = { findById: vi.fn() };
  const service = new RuleTestCasesService(
    repository as unknown as RuleTestCasesRepository,
    rules as unknown as RulesRepository,
    ruleSets as unknown as RuleSetsRepository,
  );

  beforeEach(() => vi.resetAllMocks());

  it('maps a stored scenario to the API response', async () => {
    repository.findById.mockResolvedValue(testCase);

    await expect(service.findById(ctx, testCase.id)).resolves.toEqual({
      ...testCase,
      createdAt: testCase.createdAt.toISOString(),
    });
  });

  it('returns not found for an unknown scenario', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(service.findById(ctx, testCase.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuses to create a case in a submitted parent', async () => {
    rules.findById.mockResolvedValue({
      id: testCase.ruleId,
      ruleSetId: testCase.ruleSetId,
    });
    ruleSets.findById.mockResolvedValue({
      id: testCase.ruleSetId,
      status: 'in_validation',
    });

    await expect(
      service.create(ctx, {
        ruleId: testCase.ruleId,
        name: testCase.name,
        inputs: testCase.inputs,
        expected: testCase.expected,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(repository.create).not.toHaveBeenCalled();
  });
});
