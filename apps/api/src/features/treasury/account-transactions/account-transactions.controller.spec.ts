/**
 * Tests du contrat HTTP de `account-transactions`.
 *
 * Vérifie le préfixe de route, la délégation des filtres validés, l'enveloppe
 * de réponse DTO et le refus d'une requête sans organisation active. Les
 * services applicatifs et le moteur externe sont simulés.
 */
import { ForbiddenException } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AccountTransactionsService } from './account-transactions.service';
import type { MatchTransactionsUseCase } from '../use-cases/match-transactions.use-case';
import { AccountTransactionsController } from './account-transactions.controller';

/**
 * Contexte de requête simulant une session autorisée dans une organisation.
 */
const ctx: RequestContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
  permissions: new Set(['accounting.read']),
  user: null,
  sessionId: 'session-id',
  membershipId: 'membership-id',
  correlationId: 'correlation-id',
  rateLimitPolicy: null,
};

describe('AccountTransactionsController', () => {
  it('expose les mouvements sous le préfixe du module, sans organisation dans le chemin', () => {
    expect(
      Reflect.getMetadata(PATH_METADATA, AccountTransactionsController),
    ).toBe('treasury/account-transactions');
  });

  it('retourne une page de mouvements et transmet les filtres validés', async () => {
    const page = { items: [{ id: 'transaction-id' }], nextCursor: 'next' };
    const service = { list: vi.fn().mockResolvedValue(page) };
    const match = {};
    const controller = new AccountTransactionsController(
      service as unknown as AccountTransactionsService,
      match as unknown as MatchTransactionsUseCase,
    );
    const query = { limit: 25, matchStatus: 'unmatched' as const };

    await expect(controller.list(ctx, query)).resolves.toEqual(page);
    expect(service.list).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'organization-id' }),
      query,
    );
  });

  it('refuse la requête si le contexte ne contient pas d’organisation active', async () => {
    const service = { list: vi.fn() };
    const controller = new AccountTransactionsController(
      service as unknown as AccountTransactionsService,
      {} as MatchTransactionsUseCase,
    );

    await expect(
      controller.list(
        { ...ctx, organizationId: null, membershipId: null },
        { limit: 25 },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(service.list).not.toHaveBeenCalled();
  });
});
