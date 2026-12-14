/**
 * Rôle : tests de contrat directs du contrôleur plateforme des jeux de règles.
 * Les services sont simulés pour isoler le mapping de contexte et de route.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PlatformRuleSetsController } from './platform.controller';
import { RuleSetsService } from './rule-sets.service';
import { PublishRuleSetUseCase } from '../use-cases/publish-rule-set.use-case';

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

describe('PlatformRuleSetsController', () => {
  const service = {
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    submitForValidation: vi.fn(),
    returnToDraft: vi.fn(),
    retire: vi.fn(),
  };
  const publishUseCase = { execute: vi.fn() };
  const controller = new PlatformRuleSetsController(
    service as unknown as RuleSetsService,
    publishUseCase as unknown as PublishRuleSetUseCase,
  );

  beforeEach(() => vi.resetAllMocks());

  it('derives the creator context by passing the authenticated context to create', async () => {
    const input = {
      code: 'vat',
      version: 1,
      name: 'TVA',
      countryCode: 'CM',
      isDemonstration: false,
    };
    service.create.mockResolvedValue({});

    await controller.create(ctx, input);

    expect(service.create).toHaveBeenCalledWith(ctx, input);
  });

  it('passes the client idempotency key to the publication workflow', async () => {
    publishUseCase.execute.mockResolvedValue({});

    await controller.publish(
      ctx,
      '00000000-0000-4000-8000-000000000010',
      'stable-publish-key',
    );

    expect(publishUseCase.execute).toHaveBeenCalledWith(ctx, {
      ruleSetId: '00000000-0000-4000-8000-000000000010',
      idempotencyKey: 'stable-publish-key',
    });
  });
});
