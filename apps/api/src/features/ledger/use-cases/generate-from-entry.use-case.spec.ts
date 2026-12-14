/**
 * Spécification du pont d'application entre Accounting et le grand livre.
 *
 * Vérifie la délégation tenant-scoped du posting, l'appel d'audit avec les
 * identifiants retournés par le dépôt, le garde-fou de contexte et l'arrêt du
 * flux lorsqu'une erreur de comptabilisation survient. Le repository est
 * mocké : les tests d'intégration de `JournalEntriesRepository` couvrent
 * l'écriture en partie double et les transactions PostgreSQL.
 *
 * Dépendances :
 *   - `GenerateFromEntryUseCase`;
 *   - `JournalEntriesRepository` remplacé par deux fonctions espionnées;
 *   - `RequestContext` synthétique.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 */
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { GenerateFromEntryUseCase } from './generate-from-entry.use-case';

const ctx = {
  userId: '22222222-2222-4222-8222-222222222222',
  organizationId: '11111111-1111-4111-8111-111111111111',
  organizationIds: ['11111111-1111-4111-8111-111111111111'],
  correlationId: 'corr-id',
} as RequestContext;

describe('GenerateFromEntryUseCase', () => {
  it('comptabilise la source puis audite les identifiants retournés', async () => {
    const result = {
      id: 'entry-id',
      journalEntryId: 'journal-entry-id',
    };
    const repository = {
      postAccountingEntryToLedger: vi.fn().mockResolvedValue(result),
      auditAccountingEntryPosted: vi.fn().mockResolvedValue(undefined),
    };
    const useCase = new GenerateFromEntryUseCase(repository as never);

    await expect(
      useCase.execute(ctx, { accountingEntryId: 'entry-id' }),
    ).resolves.toBe(result);
    expect(repository.postAccountingEntryToLedger).toHaveBeenCalledWith(
      ctx,
      ctx.organizationId,
      ctx.userId,
      'entry-id',
    );
    expect(repository.auditAccountingEntryPosted).toHaveBeenCalledWith(
      ctx,
      ctx.organizationId,
      ctx.userId,
      ctx.correlationId,
      'entry-id',
      'journal-entry-id',
    );
  });

  it('exige un utilisateur et un tenant avant tout appel au repository', async () => {
    const repository = {
      postAccountingEntryToLedger: vi.fn(),
      auditAccountingEntryPosted: vi.fn(),
    };
    const useCase = new GenerateFromEntryUseCase(repository as never);

    await expect(
      useCase.execute(
        { ...ctx, organizationId: null } as unknown as RequestContext,
        { accountingEntryId: 'entry-id' },
      ),
    ).rejects.toMatchObject({ status: 500 });
    await expect(
      useCase.execute({ ...ctx, userId: null } as unknown as RequestContext, {
        accountingEntryId: 'entry-id',
      }),
    ).rejects.toMatchObject({ status: 500 });
    expect(repository.postAccountingEntryToLedger).not.toHaveBeenCalled();
  });

  it('ne lance pas l’audit si la comptabilisation échoue', async () => {
    const failure = new Error('période comptable fermée');
    const repository = {
      postAccountingEntryToLedger: vi.fn().mockRejectedValue(failure),
      auditAccountingEntryPosted: vi.fn(),
    };
    const useCase = new GenerateFromEntryUseCase(repository as never);

    await expect(
      useCase.execute(ctx, { accountingEntryId: 'entry-id' }),
    ).rejects.toBe(failure);
    expect(repository.auditAccountingEntryPosted).not.toHaveBeenCalled();
  });
});
