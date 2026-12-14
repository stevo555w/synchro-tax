/**
 * Tests transactionnels du repository `import-batches`.
 *
 * Vérifie l'application atomique des propositions acceptées, la création de
 * mouvements et l'arrêt sans mutation lorsqu'une ligne demandée n'appartient
 * pas au lot sélectionné. Les requêtes SQL sont simulées via le runner tenant.
 */
import { BadRequestException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
  TenantQuery,
} from '../../../database/tenant-context';
import { ImportBatchesRepository } from './import-batches.repository';

/**
 * Contexte tenant minimal utilisé par les méthodes de repository testées.
 */
const ctx = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
};

/**
 * Construit un repository utilisant le mock SQL fourni par le test.
 *
 * @param query Mock de `TenantQuery.query`, configuré pour répondre aux
 *   opérations SQL séquentielles de chaque scénario.
 * @returns Le repository et le runner tenant pour vérifier leur usage.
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
    repository: new ImportBatchesRepository(
      runner as unknown as TenantContextRunner,
    ),
    runner,
  };
}

describe('ImportBatchesRepository.applyStatement', () => {
  it('valide, crée les mouvements et applique le lot dans une transaction', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'batch-id',
            status: 'uploaded',
            kind: 'bank_statement',
            financial_account_id: 'account-id',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ closed_at: null }] })
      .mockResolvedValueOnce({ rows: [{ id: '21' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ accepted: 1, rejected: 0, duplicate: 0 }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ accepted: 1, rejected: 0, duplicate: 0 }],
      })
      .mockResolvedValueOnce({
        rows: [{ id: 'batch-id', status: 'applied', acceptedRows: 1 }],
      });
    const { repository, runner } = repositoryWithQuery(query);

    const result = await repository.applyStatement(
      ctx,
      'batch-id',
      { acceptedRowIds: ['21'] },
      'user-id',
    );

    expect(runner.run).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(9);
    expect(query.mock.calls[5]?.[0]).toContain("SET status = 'validated'");
    expect(query.mock.calls[6]?.[0]).toContain(
      'INSERT INTO account_transactions',
    );
    expect(query.mock.calls[8]?.[0]).toContain("SET status = 'applied'");
    expect(result).toMatchObject({
      batch: { id: 'batch-id', status: 'applied' },
      createdTransactions: 1,
    });
  });

  it('n’effectue aucune mutation si une ligne demandée n’appartient pas aux propositions acceptées', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'batch-id',
            status: 'uploaded',
            kind: 'bank_statement',
            financial_account_id: 'account-id',
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ closed_at: null }] })
      .mockResolvedValueOnce({ rows: [] });
    const { repository } = repositoryWithQuery(query);

    await expect(
      repository.applyStatement(
        ctx,
        'batch-id',
        { acceptedRowIds: ['99'] },
        'user-id',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(query).toHaveBeenCalledTimes(3);
  });
});
