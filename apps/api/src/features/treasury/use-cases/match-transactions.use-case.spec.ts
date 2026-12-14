import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { ReconciliationClient } from '../reconciliation.client';
import type { AccountTransactionsRepository } from '../account-transactions/account-transactions.repository';
import { MatchTransactionsUseCase } from './match-transactions.use-case';

const context: RequestContext = {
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

describe('MatchTransactionsUseCase', () => {
  it('envoie au service de rapprochement le mouvement et les seules écritures candidates', async () => {
    const transactions = {
      findMatchCandidates: vi.fn().mockResolvedValue({
        transaction: {
          id: 'transaction-id',
          financialAccountId: 'account-id',
          occurredOn: '2026-03-10',
          amount: '-1250.00',
          currency: 'XAF',
          description: 'Achat fournitures',
        },
        candidates: [
          {
            id: 'entry-id',
            entryNumber: 'ACH-001',
            entryDate: '2026-03-10',
            amount: '1250.00',
            currency: 'XAF',
            kind: 'expense',
            description: 'Achat fournitures',
            partyId: null,
            status: 'validated',
          },
        ],
      }),
    };
    const reconciliation = {
      suggestMatches: vi.fn().mockResolvedValue({ candidates: [] }),
    };
    const useCase = new MatchTransactionsUseCase(
      transactions as unknown as AccountTransactionsRepository,
      reconciliation as unknown as ReconciliationClient,
    );

    await useCase.suggest(
      context,
      'transaction-id',
      'match-suggestions-001',
      7,
    );

    expect(reconciliation.suggestMatches).toHaveBeenCalledWith(
      expect.objectContaining({
        maxResults: 7,
        transaction: expect.objectContaining({
          amount: '-1250.00',
          matchStatus: 'unmatched',
        }),
        candidates: [expect.objectContaining({ status: 'validated' })],
      }),
      'correlation-id',
      'match-suggestions-001',
    );
  });

  it('confirme le rapprochement via le repository tenant', async () => {
    const transactions = {
      match: vi.fn().mockResolvedValue({ id: 'transaction-id' }),
    };
    const reconciliation = { suggestMatches: vi.fn() };
    const useCase = new MatchTransactionsUseCase(
      transactions as unknown as AccountTransactionsRepository,
      reconciliation as unknown as ReconciliationClient,
    );

    await useCase.match(context, 'transaction-id', {
      accountingEntryId: 'entry-id',
    });
    expect(transactions.match).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'organization-id' }),
      'transaction-id',
      'entry-id',
    );
  });
});
