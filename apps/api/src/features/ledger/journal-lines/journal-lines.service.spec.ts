/**
 * Spécification unitaire de `JournalLinesService`.
 *
 * Objectifs détaillés :
 *   - extraire l'organisation exclusivement depuis `RequestContext`;
 *   - vérifier les paramètres complets transmis aux listes du repository;
 *   - conserver sans transformation les lignes, l'ordre et le curseur du dépôt;
 *   - vérifier l'existence tenant-scoped de l'écriture avant sa liste imbriquée;
 *   - distinguer le parent absent/hors organisation par une erreur 404;
 *   - faire échouer explicitement un contexte incomplet avant toute requête;
 *   - propager les erreurs de pagination SQL ou de curseur sans résultat vide
 *     artificiel.
 *
 * Dépendances :
 *   - `JournalLinesRepository`, remplacé par des `vi.fn()`;
 *   - contexte `RequestContext` synthétique;
 *   - DTO de lecture du module, sans connexion au pipeline HTTP.
 *
 * Non couvert ici : parsing Zod, métadonnées Swagger/permission, guards,
 * encodage SQL du curseur et isolation PostgreSQL; ces éléments ont des tests
 * dédiés au contrôleur et au repository.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Migration liée au modèle : `0017_treasury_ledger`.
 */
import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { JournalLinesRow } from './journal-lines.repository';
import type { JournalLinesRepository } from './journal-lines.repository';
import { JournalLinesService } from './journal-lines.service';

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const journalEntryId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ctx = {
  organizationId,
  organizationIds: [organizationId],
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
} as RequestContext;

const row: JournalLinesRow = {
  id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  organizationId,
  journalEntryId,
  lineNo: 1,
  ledgerAccountId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  accountNumber: '411',
  accountLabel: 'Clients',
  debit: '12.30',
  credit: '0.00',
  description: null,
  partyId: null,
  originalCurrency: null,
  originalAmount: null,
  exchangeRate: null,
};

function createService() {
  const repo = {
    listForOrganization: vi.fn<JournalLinesRepository['listForOrganization']>(),
    entryExists: vi.fn<JournalLinesRepository['entryExists']>(),
    listForEntry: vi.fn<JournalLinesRepository['listForEntry']>(),
  };
  return {
    service: new JournalLinesService(repo as unknown as JournalLinesRepository),
    repo,
  };
}

describe('JournalLinesService', () => {
  it('transmet la portée organisationnelle et les filtres à la liste globale', async () => {
    const { service, repo } = createService();
    const query = { limit: 20, journalEntryId };
    const repositoryPage = { rows: [row], nextCursor: 'next' };
    vi.mocked(repo.listForOrganization).mockResolvedValue(repositoryPage);

    await expect(service.listForOrganization(ctx, query)).resolves.toEqual({
      items: [row],
      nextCursor: 'next',
    });
    expect(repo.listForOrganization).toHaveBeenCalledWith(
      ctx,
      organizationId,
      20,
      journalEntryId,
      undefined,
    );
  });

  it('refuse la liste globale sans organisation avant toute requête', async () => {
    const { service, repo } = createService();

    await expect(
      service.listForOrganization(
        { ...ctx, organizationId: null },
        { limit: 20 },
      ),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repo.listForOrganization).not.toHaveBeenCalled();
  });

  it('vérifie l’existence du parent avant de charger ses lignes', async () => {
    const { service, repo } = createService();
    const repositoryPage = { rows: [row], nextCursor: null };
    vi.mocked(repo.entryExists).mockResolvedValue(true);
    vi.mocked(repo.listForEntry).mockResolvedValue(repositoryPage);

    await expect(
      service.listForEntry(ctx, journalEntryId, 50, 'cursor'),
    ).resolves.toEqual({ items: [row], nextCursor: null });
    expect(repo.entryExists).toHaveBeenCalledWith(
      ctx,
      organizationId,
      journalEntryId,
    );
    expect(repo.listForEntry).toHaveBeenCalledWith(
      ctx,
      organizationId,
      journalEntryId,
      50,
      'cursor',
    );
  });

  it('retourne 404 et ne charge pas les lignes si le parent est absent du tenant', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.entryExists).mockResolvedValue(false);

    await expect(
      service.listForEntry(ctx, journalEntryId, 50),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repo.listForEntry).not.toHaveBeenCalled();
  });

  it('refuse un contexte imbriqué incomplet avant la vérification du parent', async () => {
    const { service, repo } = createService();

    await expect(
      service.listForEntry(
        { ...ctx, organizationId: null },
        journalEntryId,
        50,
      ),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repo.entryExists).not.toHaveBeenCalled();
  });

  it('propage les erreurs du dépôt sans les convertir en page vide', async () => {
    const { service, repo } = createService();
    const failure = new Error('curseur SQL invalide');
    vi.mocked(repo.listForOrganization).mockRejectedValue(failure);

    await expect(service.listForOrganization(ctx, { limit: 50 })).rejects.toBe(
      failure,
    );
  });
});
