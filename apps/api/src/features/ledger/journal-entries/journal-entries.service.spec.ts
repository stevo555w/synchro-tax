/**
 * Spécification unitaire de `JournalEntriesService` et du schéma de ligne.
 *
 * Rôle et périmètre :
 *   - vérifier l'extraction de `organizationId`, `userId` et `correlationId`
 *     depuis `RequestContext`, avant tout appel de persistance;
 *   - vérifier les paramètres complets transmis au dépôt et aux use cases;
 *   - vérifier le groupement et le mapping des lignes SQL vers les réponses
 *     publiques, y compris les horodatages et valeurs nullable;
 *   - vérifier la traduction du résultat « absent » en 404, du plan manquant
 *     ou d'une ressource non supprimable en 409;
 *   - vérifier la délégation posting/extourne suivie de la relecture de
 *     l'écriture résultante;
 *   - vérifier le calcul des totaux monétaires en centimes `BigInt`, y compris
 *     les fractions décimales et les montants supérieurs à la précision sûre
 *     d'un nombre JavaScript;
 *   - conserver les tests de contrat de `JournalLineInputSchema` : montants
 *     textuels, valeurs zéro, ligne unilatérale et interdiction de débit et
 *     crédit simultanés.
 *
 * Collaborateurs :
 *   - `JournalEntriesRepository`, remplacé par des `vi.fn()`;
 *   - `PostJournalEntryUseCase` et `ReverseJournalEntryUseCase`, remplacés
 *     par des mocks;
 *   - le contexte de requête est synthétique et aucun guard n'est exécuté.
 *
 * Limites explicites :
 *   - aucune connexion DB, transaction ou assertion SQL;
 *   - aucune validation HTTP/pipeline Nest, couverte par la spécification du
 *     contrôleur et les tests des schémas;
 *   - la logique de périodes, comptes, verrouillage et audit appartient aux
 *     cas d'usage et au dépôt.
 *
 * Tests importants :
 *   - absence d'organisation/utilisateur : erreur interne explicite avant
 *     écriture;
 *   - pagination : toutes les lignes de la page sont chargées ensemble puis
 *     regroupées sous leur écriture;
 *   - suppression : distinction entre ressource absente et écriture existante
 *     mais postée/source métier;
 *   - balance : somme sans erreur flottante, normalisée avec deux décimales.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Migration liée aux types persistés : `0017_treasury_ledger`.
 */
import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { JournalLinesRow } from '../journal-lines/journal-lines.repository';
import type { PostJournalEntryUseCase } from '../use-cases/post-journal-entry.use-case';
import type { ReverseJournalEntryUseCase } from '../use-cases/reverse-journal-entry.use-case';
import { JournalLineInputSchema } from './journal-entries.dto';
import { JournalEntriesService } from './journal-entries.service';
import type {
  JournalEntriesRepository,
  JournalEntriesRow,
  TrialBalanceRows,
} from './journal-entries.repository';

const organizationId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const journalId = '33333333-3333-4333-8333-333333333333';
const entryId = '44444444-4444-4444-8444-444444444444';
const corrId = '55555555-5555-4555-8555-555555555555';
const ctx = {
  organizationId,
  organizationIds: [organizationId],
  userId,
  correlationId: corrId,
} as RequestContext;

function entryRow(
  overrides: Partial<JournalEntriesRow> = {},
): JournalEntriesRow {
  return {
    id: entryId,
    organizationId,
    journalId,
    entryDate: '2026-01-15',
    reference: null,
    description: 'Écriture de test',
    status: 'draft',
    journalKind: 'general',
    currency: 'XAF',
    createdBy: userId,
    createdAt: new Date('2026-01-15T10:00:00.000Z'),
    postedAt: null,
    postedBy: null,
    reversalEntryId: null,
    sourceType: 'manual',
    sourceId: null,
    ...overrides,
  };
}

function lineRow(overrides: Partial<JournalLinesRow> = {}): JournalLinesRow {
  return {
    id: '66666666-6666-4666-8666-666666666666',
    organizationId,
    journalEntryId: entryId,
    lineNo: 1,
    ledgerAccountId: '77777777-7777-4777-8777-777777777777',
    accountNumber: '411',
    accountLabel: 'Clients',
    debit: '25.00',
    credit: '0.00',
    description: null,
    partyId: null,
    originalCurrency: null,
    originalAmount: null,
    exchangeRate: null,
    ...overrides,
  };
}

function createService() {
  const repo = {
    list: vi.fn<JournalEntriesRepository['list']>(),
    linesForEntries: vi.fn<JournalEntriesRepository['linesForEntries']>(),
    trialBalance: vi.fn<JournalEntriesRepository['trialBalance']>(),
    findById: vi.fn<JournalEntriesRepository['findById']>(),
    createDraft: vi.fn<JournalEntriesRepository['createDraft']>(),
    deleteDraft: vi.fn<JournalEntriesRepository['deleteDraft']>(),
  };
  const postUseCase = {
    execute: vi.fn<PostJournalEntryUseCase['execute']>(),
  };
  const reverseUseCase = {
    execute: vi.fn<ReverseJournalEntryUseCase['execute']>(),
  };

  return {
    service: new JournalEntriesService(
      repo as unknown as JournalEntriesRepository,
      postUseCase as unknown as PostJournalEntryUseCase,
      reverseUseCase as unknown as ReverseJournalEntryUseCase,
    ),
    repo,
    postUseCase,
    reverseUseCase,
  };
}

describe('JournalLineInputSchema', () => {
  const validLine = {
    ledgerAccountId: '11111111-1111-4111-8111-111111111111',
    debit: '0',
    credit: '12.50',
  };

  it.each(['0', '0.0', '0.00'])(
    'traite %s comme zéro pour vérifier le côté débit/crédit',
    (zero) => {
      expect(
        JournalLineInputSchema.safeParse({
          ...validLine,
          debit: zero,
          credit: '0.0',
        }).success,
      ).toBe(false);
    },
  );

  it('accepte une ligne avec un seul côté non nul', () => {
    expect(JournalLineInputSchema.safeParse(validLine).success).toBe(true);
  });

  it('refuse une ligne qui débite et crédite simultanément', () => {
    expect(
      JournalLineInputSchema.safeParse({
        ...validLine,
        debit: '12.50',
        credit: '12.50',
      }).success,
    ).toBe(false);
  });

  it('applique le montant nul par défaut et refuse une précision non décimale', () => {
    expect(
      JournalLineInputSchema.parse({
        ledgerAccountId: validLine.ledgerAccountId,
        credit: '12.50',
      }),
    ).toMatchObject({ debit: '0', credit: '12.50' });
    expect(
      JournalLineInputSchema.safeParse({
        ...validLine,
        credit: '12.501',
      }).success,
    ).toBe(false);
  });
});

describe('JournalEntriesService', () => {
  it('charge la page et les lignes de la même organisation puis les groupe', async () => {
    const { service, repo } = createService();
    const row = entryRow();
    const firstLine = lineRow();
    const secondLine = lineRow({
      id: '88888888-8888-4888-8888-888888888888',
      lineNo: 2,
      debit: '0.00',
      credit: '25.00',
    });
    const query = { limit: 20 };
    vi.mocked(repo.list).mockResolvedValue({
      rows: [row],
      nextCursor: 'next-page',
    });
    vi.mocked(repo.linesForEntries).mockResolvedValue([firstLine, secondLine]);

    const result = await service.list(ctx, query);

    expect(repo.list).toHaveBeenCalledWith(ctx, organizationId, query);
    expect(repo.linesForEntries).toHaveBeenCalledWith(ctx, organizationId, [
      entryId,
    ]);
    expect(result).toEqual({
      items: [
        expect.objectContaining({
          id: entryId,
          createdAt: '2026-01-15T10:00:00.000Z',
          postedAt: null,
          lines: [
            expect.objectContaining({ id: firstLine.id, lineNo: 1 }),
            expect.objectContaining({ id: secondLine.id, lineNo: 2 }),
          ],
        }),
      ],
      nextCursor: 'next-page',
    });
  });

  it('ne tente pas de lire le dépôt si le contexte ne contient pas d’organisation', async () => {
    const { service, repo } = createService();

    await expect(
      service.list({ ...ctx, organizationId: null }, { limit: 20 }),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repo.list).not.toHaveBeenCalled();
  });

  it('calcule les totaux monétaires en centimes exacts au-delà de Number.MAX_SAFE_INTEGER', async () => {
    const { service, repo } = createService();
    const result: TrialBalanceRows = {
      planId: '99999999-9999-4999-8999-999999999999',
      baseCurrency: 'XAF',
      accounts: [
        {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          number: '411',
          label: 'Clients',
          debit: '9007199254740991.99',
          credit: '9007199254740992.00',
          balance: '-0.01',
        },
        {
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          number: '512',
          label: 'Banque',
          debit: '0.01',
          credit: '0.00',
          balance: '0.01',
        },
      ],
    };
    vi.mocked(repo.trialBalance).mockResolvedValue(result);

    const balance = await service.trialBalance(ctx, {
      from: '2026-01-01',
      to: '2026-12-31',
    });

    expect(repo.trialBalance).toHaveBeenCalledWith(ctx, organizationId, {
      from: '2026-01-01',
      to: '2026-12-31',
    });
    expect(balance).toMatchObject({
      organizationId,
      planId: result.planId,
      currency: 'XAF',
      totals: {
        debit: '9007199254740992.00',
        credit: '9007199254740992.00',
        balance: '0.00',
      },
    });
  });

  it('refuse de calculer une balance sans plan validé', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.trialBalance).mockResolvedValue(null);

    await expect(service.trialBalance(ctx, {})).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('retourne 404 et ne charge pas les lignes si l’écriture est absente', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.findById).mockResolvedValue(null);

    await expect(service.findById(ctx, entryId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(repo.findById).toHaveBeenCalledWith(ctx, organizationId, entryId);
    expect(repo.linesForEntries).not.toHaveBeenCalled();
  });

  it('mappe le détail et ses lignes en conservant les valeurs nulles', async () => {
    const { service, repo } = createService();
    const row = entryRow({ postedAt: new Date('2026-01-16T00:00:00.000Z') });
    const line = lineRow();
    vi.mocked(repo.findById).mockResolvedValue(row);
    vi.mocked(repo.linesForEntries).mockResolvedValue([line]);

    const response = await service.findById(ctx, entryId);

    expect(response).toEqual(
      expect.objectContaining({
        id: entryId,
        postedAt: '2026-01-16T00:00:00.000Z',
        postedBy: null,
        reversalEntryId: null,
        sourceId: null,
        lines: [
          expect.objectContaining({
            id: line.id,
            originalCurrency: null,
            originalAmount: null,
            exchangeRate: null,
          }),
        ],
      }),
    );
  });

  it('transmet le tenant, l’auteur, la corrélation et les données de création', async () => {
    const { service, repo } = createService();
    const input = {
      journalId,
      entryDate: '2026-01-15',
      description: 'Écriture manuelle',
      lines: [],
    };
    vi.mocked(repo.createDraft).mockResolvedValue({
      entry: entryRow(),
      lines: [],
    });

    await service.create(ctx, input);

    expect(repo.createDraft).toHaveBeenCalledWith(
      ctx,
      organizationId,
      userId,
      corrId,
      input,
    );
  });

  it('refuse une création sans identité utilisateur avant toute écriture', async () => {
    const { service, repo } = createService();

    await expect(
      service.create(
        { ...ctx, userId: null },
        {
          journalId,
          entryDate: '2026-01-15',
          description: 'Écriture manuelle',
          lines: [],
        },
      ),
    ).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(repo.createDraft).not.toHaveBeenCalled();
  });

  it('délègue le posting puis relit la nouvelle représentation complète', async () => {
    const { service, repo, postUseCase } = createService();
    vi.mocked(postUseCase.execute).mockResolvedValue({ id: entryId });
    vi.mocked(repo.findById).mockResolvedValue(entryRow({ status: 'posted' }));
    vi.mocked(repo.linesForEntries).mockResolvedValue([]);

    const result = await service.post(ctx, entryId);

    expect(postUseCase.execute).toHaveBeenCalledWith(ctx, {
      journalEntryId: entryId,
    });
    expect(repo.findById).toHaveBeenCalledWith(ctx, organizationId, entryId);
    expect(result.status).toBe('posted');
  });

  it('délègue l’extourne et relit l’écriture créée par le use case', async () => {
    const { service, repo, reverseUseCase } = createService();
    const reversalId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const input = { reversalDate: '2026-02-01', reason: 'Correction requise' };
    vi.mocked(reverseUseCase.execute).mockResolvedValue({
      id: reversalId,
      reversedEntryId: entryId,
    });
    vi.mocked(repo.findById).mockResolvedValue(
      entryRow({ id: reversalId, status: 'posted' }),
    );
    vi.mocked(repo.linesForEntries).mockResolvedValue([]);

    const result = await service.reverse(ctx, entryId, input);

    expect(reverseUseCase.execute).toHaveBeenCalledWith(ctx, {
      journalEntryId: entryId,
      ...input,
    });
    expect(repo.findById).toHaveBeenCalledWith(ctx, organizationId, reversalId);
    expect(result.id).toBe(reversalId);
  });

  it('supprime le brouillon sans autre lecture lorsque le dépôt confirme la suppression', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.deleteDraft).mockResolvedValue(true);

    await expect(service.deleteDraft(ctx, entryId)).resolves.toBeUndefined();
    expect(repo.deleteDraft).toHaveBeenCalledWith(
      ctx,
      organizationId,
      userId,
      corrId,
      entryId,
    );
    expect(repo.findById).not.toHaveBeenCalled();
  });

  it('distingue un brouillon non supprimable d’une écriture inexistante', async () => {
    const { service, repo } = createService();
    vi.mocked(repo.deleteDraft).mockResolvedValue(false);
    vi.mocked(repo.findById).mockResolvedValue(entryRow({ status: 'posted' }));

    await expect(service.deleteDraft(ctx, entryId)).rejects.toBeInstanceOf(
      ConflictException,
    );

    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(service.deleteDraft(ctx, entryId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
