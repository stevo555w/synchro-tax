/**
 * Rôle : tests de contrat directs du contrôleur plateforme des scénarios.
 * Le service mocké permet de vérifier le contexte et les identifiants relayés.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RunRuleTestCaseUseCase } from '../use-cases/run-rule-test-case.use-case';
import { PreviewRuleTestCaseUseCase } from '../use-cases/preview-rule-test-case.use-case';
import { PlatformRuleTestCasesController } from './platform.controller';
import { RuleTestCasesService } from './rule-test-cases.service';

const ctx = {
  userId: '00000000-0000-4000-8000-000000000001',
  organizationIds: [],
  organizationId: null,
  permissions: new Set(['platform.validate_rules']),
  user: null,
  sessionId: '00000000-0000-4000-8000-000000000002',
  membershipId: null,
  correlationId: '00000000-0000-4000-8000-000000000003',
  rateLimitPolicy: null,
} satisfies RequestContext;

describe('PlatformRuleTestCasesController', () => {
  const service = {
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const runTestCase = { execute: vi.fn() };
  const previewTestCase = { execute: vi.fn() };
  const controller = new PlatformRuleTestCasesController(
    service as unknown as RuleTestCasesService,
    runTestCase as unknown as RunRuleTestCaseUseCase,
    previewTestCase as unknown as PreviewRuleTestCaseUseCase,
  );

  beforeEach(() => vi.resetAllMocks());

  it('delegates execution of a saved scenario to the test use-case', async () => {
    const testCaseId = '00000000-0000-4000-8000-000000000010';
    const result = { testCaseId, passed: true };
    runTestCase.execute.mockResolvedValue(result);

    await expect(controller.runTest(ctx, testCaseId)).resolves.toBe(result);
    expect(runTestCase.execute).toHaveBeenCalledWith(ctx, testCaseId);
  });

  it('delegates preview calculation with the authenticated context', async () => {
    const input = {
      ruleId: '00000000-0000-4000-8000-000000000010',
      inputs: { country_code: 'CM', gross_salary: '500000' },
    };
    const result = { ruleId: input.ruleId, expected: { amount: '81000.00' } };
    previewTestCase.execute.mockResolvedValue(result);

    await expect(controller.preview(ctx, input)).resolves.toBe(result);
    expect(previewTestCase.execute).toHaveBeenCalledWith(ctx, input);
  });

  it('passes validated test case filters and operator context to the service', async () => {
    const query = { ruleId: '00000000-0000-4000-8000-000000000010', limit: 10 };
    service.list.mockResolvedValue({ items: [], nextCursor: null });

    await controller.list(ctx, query);

    expect(service.list).toHaveBeenCalledWith(ctx, query);
  });

  it('delegates test case creation without accepting a tenant identifier', async () => {
    const input = {
      ruleId: '00000000-0000-4000-8000-000000000010',
      name: 'montant positif',
      inputs: { income: '100.00' },
      expected: { amount: '2.00' },
    };
    service.create.mockResolvedValue({});

    await controller.create(ctx, input);

    expect(service.create).toHaveBeenCalledWith(ctx, input);
  });
});
