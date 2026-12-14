/**
 * Spécification unitaire de la transition de posting d'une écriture manuelle.
 *
 * Vérifie le contrat d'identité du contexte, les arguments complets délégués
 * au repository et la traduction exhaustive de son union de résultats en
 * réponses HTTP. Le dépôt étant mocké, aucun verrou, audit ni SQL transactionnel
 * n'est exécuté ici; ces propriétés sont vérifiées par sa propre suite.
 *
 * Dépendances :
 *   - `PostJournalEntryUseCase`;
 *   - `JournalEntriesRepository`, remplacé par un spy typé;
 *   - `RequestContext` synthétique.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 */
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { JournalEntriesRepository } from '../journal-entries/journal-entries.repository';
import { PostJournalEntryUseCase } from './post-journal-entry.use-case';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const ENTRY_ID = '33333333-3333-4333-8333-333333333333';
const CORRELATION_ID = 'corr-posting';

const ctx = {
  userId: USER_ID,
  organizationId: ORGANIZATION_ID,
  organizationIds: [ORGANIZATION_ID],
  correlationId: CORRELATION_ID,
} as RequestContext;

function makeUseCase() {
  const repository = {
    postDraft: vi.fn<JournalEntriesRepository['postDraft']>(),
  };
  return {
    useCase: new PostJournalEntryUseCase(
      repository as unknown as JournalEntriesRepository,
    ),
    repository,
  };
}

describe('PostJournalEntryUseCase', () => {
  it('délègue la transition avec tenant, utilisateur et corrélation', async () => {
    const { useCase, repository } = makeUseCase();
    repository.postDraft.mockResolvedValue({ kind: 'posted', id: ENTRY_ID });

    await expect(
      useCase.execute(ctx, { journalEntryId: ENTRY_ID }),
    ).resolves.toEqual({ id: ENTRY_ID });
    expect(repository.postDraft).toHaveBeenCalledWith(
      ctx,
      ORGANIZATION_ID,
      ENTRY_ID,
      USER_ID,
      CORRELATION_ID,
    );
  });

  it.each([
    ['not-found', 404, 'journal_entries.not_found'],
    ['period-closed', 409, 'accounting_periods.no_open_period_for_date'],
    ['not-draft', 409, 'journal_entries.not_draft'],
  ] as const)(
    'traduit le résultat repository "%s" en erreur HTTP stable',
    async (kind, status, code) => {
      const { useCase, repository } = makeUseCase();
      repository.postDraft.mockResolvedValue({ kind });

      await expect(
        useCase.execute(ctx, { journalEntryId: ENTRY_ID }),
      ).rejects.toMatchObject({
        status,
        response: { code },
      });
    },
  );

  it.each([
    ['utilisateur', { userId: null }],
    ['organisation', { organizationId: null }],
  ] as const)(
    'refuse le contexte sans %s avant tout appel SQL',
    async (_missing, override) => {
      const { useCase, repository } = makeUseCase();
      const invalidContext = {
        ...ctx,
        ...override,
      } as unknown as RequestContext;

      await expect(
        useCase.execute(invalidContext, { journalEntryId: ENTRY_ID }),
      ).rejects.toMatchObject({ status: 500 });
      expect(repository.postDraft).not.toHaveBeenCalled();
    },
  );

  it('propage les erreurs inattendues du repository sans les masquer', async () => {
    const { useCase, repository } = makeUseCase();
    const failure = new Error('transaction interrompue');
    repository.postDraft.mockRejectedValue(failure);

    await expect(
      useCase.execute(ctx, { journalEntryId: ENTRY_ID }),
    ).rejects.toBe(failure);
  });
});
