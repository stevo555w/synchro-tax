/**
 * Spécification unitaire du cas d'usage d'extourne des écritures manuelles.
 *
 * Vérifie la délégation des paramètres de source et de motif, le résultat
 * nominal, chaque issue discriminée du repository et la validation du contexte
 * avant l'accès à la persistance. Les transactions, copies de lignes et audits
 * sont couverts par `JournalEntriesRepository`.
 *
 * Dépendances :
 *   - `ReverseJournalEntryUseCase`;
 *   - `JournalEntriesRepository`, remplacé par un spy typé;
 *   - `RequestContext` synthétique.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 */
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { JournalEntriesRepository } from '../journal-entries/journal-entries.repository';
import { ReverseJournalEntryUseCase } from './reverse-journal-entry.use-case';

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const ENTRY_ID = '33333333-3333-4333-8333-333333333333';
const REVERSAL_ID = '44444444-4444-4444-8444-444444444444';
const CORRELATION_ID = 'corr-reversal';

const ctx = {
  userId: USER_ID,
  organizationId: ORGANIZATION_ID,
  organizationIds: [ORGANIZATION_ID],
  correlationId: CORRELATION_ID,
} as RequestContext;

const input = {
  journalEntryId: ENTRY_ID,
  reversalDate: '2026-02-01',
  reason: 'Correction de saisie',
};

function makeUseCase() {
  const repository = {
    reverseManualEntry: vi.fn<JournalEntriesRepository['reverseManualEntry']>(),
  };
  return {
    useCase: new ReverseJournalEntryUseCase(
      repository as unknown as JournalEntriesRepository,
    ),
    repository,
  };
}

describe('ReverseJournalEntryUseCase', () => {
  it('délègue l’extourne et retourne les identifiants source/cible', async () => {
    const { useCase, repository } = makeUseCase();
    repository.reverseManualEntry.mockResolvedValue({
      kind: 'reversed',
      id: REVERSAL_ID,
      reversedEntryId: ENTRY_ID,
    });

    await expect(useCase.execute(ctx, input)).resolves.toEqual({
      id: REVERSAL_ID,
      reversedEntryId: ENTRY_ID,
    });
    expect(repository.reverseManualEntry).toHaveBeenCalledWith(
      ctx,
      ORGANIZATION_ID,
      ENTRY_ID,
      USER_ID,
      CORRELATION_ID,
      input,
    );
  });

  it.each([
    ['not-found', 404, 'journal_entries.not_found'],
    ['not-posted', 409, 'journal_entries.not_posted'],
    ['source-owned', 409, 'journal_entries.source_owned'],
    ['period-closed', 409, 'accounting_periods.no_open_period_for_date'],
    ['transition-conflict', 409, 'journal_entries.transition_conflict'],
  ] as const)(
    'traduit le résultat repository "%s" en erreur HTTP stable',
    async (kind, status, code) => {
      const { useCase, repository } = makeUseCase();
      repository.reverseManualEntry.mockResolvedValue({ kind });

      await expect(useCase.execute(ctx, input)).rejects.toMatchObject({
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
        useCase.execute(invalidContext, input),
      ).rejects.toMatchObject({ status: 500 });
      expect(repository.reverseManualEntry).not.toHaveBeenCalled();
    },
  );
});
