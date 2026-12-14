/**
 * Tests SQL unitaires du dépôt `account-transactions`.
 *
 * Vérifie les gardes des écritures, l'atomicité du rapprochement et les
 * transitions d'état. Le runner tenant est simulé afin qu'aucune base réelle
 * ne soit contactée.
 */
import { BadRequestException, ConflictException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
  TenantQuery,
} from '../../../database/tenant-context';
import { AccountTransactionsRepository } from './account-transactions.repository';

/**
 * Contexte tenant minimal utilisé par les méthodes de dépôt testées.
 */
const ctx = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
};

/**
 * Construit un dépôt dont le runner transmet une fonction SQL simulée.
 *
 * @param query Mock de `TenantQuery.query` configuré par le test.
 * @returns Le dépôt et le runner afin de vérifier les appels transactionnels.
 */
function repositoryWithQuery(query: ReturnType<typeof vi.fn>) {
  const tenantQuery = query as unknown as TenantQuery['query'];
  const runner = {
    run: vi.fn(
      async (
        _context: TenantContext,
        operation: (query: TenantQuery) => Promise<unknown>,
      ) => operation({ query: tenantQuery }),
    ),
  };
  return {
    repository: new AccountTransactionsRepository(
      runner as unknown as TenantContextRunner,
    ),
    runner,
  };
}

describe('AccountTransactionsRepository.match', () => {
  it('confirme atomiquement un mouvement avec une écriture validée correspondante', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          { amount: '-100.00', currency: 'XAF', match_status: 'unmatched' },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            amount: '100.00',
            currency: 'XAF',
            kind: 'expense',
            status: 'validated',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 'transaction-id', matchStatus: 'matched' }],
      });

    const { repository, runner } = repositoryWithQuery(query);

    await repository.match(ctx, 'transaction-id', 'entry-id');

    expect(runner.run).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[2]?.[0]).toContain(
      "SET accounting_entry_id = $3, match_status = 'matched'",
    );
  });

  it('n’écrit rien si l’écriture n’est pas validée ou ne correspond pas', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          { amount: '-100.00', currency: 'XAF', match_status: 'unmatched' },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            amount: '100.00',
            currency: 'XAF',
            kind: 'expense',
            status: 'draft',
          },
        ],
      });
    const { repository } = repositoryWithQuery(query);

    await expect(
      repository.match(ctx, 'transaction-id', 'entry-id'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe('AccountTransactionsRepository.create', () => {
  it('rejette un mouvement antérieur à l’ouverture du compte', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        {
          currency: 'XAF',
          closed_at: null,
          opening_date: '2026-12-01',
        },
      ],
    });
    const { repository } = repositoryWithQuery(query);

    await expect(
      repository.create(ctx, {
        financialAccountId: 'account-id',
        occurredOn: '2026-11-30',
        amount: '-100.00',
        currency: 'XAF',
        description: 'Achat',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('rejette un mouvement après clôture du compte', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [
        {
          currency: 'XAF',
          closed_at: '2026-12-01T00:00:00.000Z',
          opening_date: '2026-01-01',
        },
      ],
    });
    const { repository } = repositoryWithQuery(query);

    await expect(
      repository.create(ctx, {
        financialAccountId: 'account-id',
        occurredOn: '2026-12-02',
        amount: '100.00',
        currency: 'XAF',
        description: 'Encaissement',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(query).toHaveBeenCalledTimes(1);
  });
});

describe('AccountTransactionsRepository.reopen', () => {
  it('rouvre atomiquement un mouvement matched', async () => {
    const query = vi.fn().mockResolvedValueOnce({
      rows: [{ id: 'transaction-id', matchStatus: 'unmatched' }],
    });
    const { repository } = repositoryWithQuery(query);

    await repository.reopen(ctx, 'transaction-id');

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain(
      "SET match_status = 'unmatched'",
    );
    expect(query.mock.calls[0]?.[0]).toContain('accounting_entry_id = NULL');
  });

  it('refuse de rouvrir un mouvement déjà unmatched', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ id: 'transaction-id', matchStatus: 'unmatched' }],
      });
    const { repository } = repositoryWithQuery(query);

    await expect(
      repository.reopen(ctx, 'transaction-id'),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
