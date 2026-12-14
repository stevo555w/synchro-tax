/**
 * Rôle : tests de contrat directs du contrôleur plateforme des règles.
 * Le service est mocké; ces tests n'ouvrent ni base ni connexion réseau.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PlatformRulesController } from './platform.controller';
import { RulesService } from './rules.service';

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

describe('PlatformRulesController', () => {
  const service = {
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const controller = new PlatformRulesController(
    service as unknown as RulesService,
  );

  beforeEach(() => vi.resetAllMocks());

  it('passes validated query parameters and operator context to the service', async () => {
    const query = {
      limit: 25,
      ruleSetId: '00000000-0000-4000-8000-000000000010',
    };
    service.list.mockResolvedValue({ items: [], nextCursor: null });

    await controller.list(ctx, query);

    expect(service.list).toHaveBeenCalledWith(ctx, query);
  });

  it('delegates rule deletion and returns no payload', async () => {
    await controller.delete(ctx, '00000000-0000-4000-8000-000000000011');

    expect(service.delete).toHaveBeenCalledWith(
      ctx,
      '00000000-0000-4000-8000-000000000011',
    );
  });
});
