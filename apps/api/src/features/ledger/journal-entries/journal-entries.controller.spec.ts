/**
 * Spécification unitaire de `JournalEntriesController`.
 *
 * Objectif :
 *   Vérifier le contrat entre les handlers HTTP et `JournalEntriesService`,
 *   les métadonnées de permission posées sur chaque route, ainsi que les
 *   contrats d'entrée Zod utilisés par les pipes. Ces tests protègent le
 *   câblage du contrôleur sans démarrer Nest ni ouvrir de connexion DB.
 *
 * Scénarios couverts :
 *   - chaque handler transmet le contexte courant, l'UUID et le DTO attendu;
 *   - les mutations renvoient ou propagent exactement le résultat du service;
 *   - les routes de lecture exigent `accounting.read`, les créations et
 *     suppressions `accounting.write`, et les transitions
 *     `accounting.validate`;
 *   - les filtres de liste appliquent les valeurs par défaut et refusent les
 *     propriétés inconnues ou les intervalles de dates inversés;
 *   - les corps de création et d'extourne respectent leur forme stricte,
 *     notamment les valeurs par défaut des côtés débit/crédit;
 *   - les erreurs de service ne sont pas avalées ni transformées par le
 *     contrôleur.
 *
 * Ce que cette spécification ne prétend pas vérifier :
 *   - l'exécution des guards globaux Session/Organization/Permissions;
 *   - l'isolation SQL réelle entre tenants, couverte par les tests du dépôt;
 *   - les contraintes PostgreSQL et l'intercepteur d'idempotence;
 *   - le binding HTTP réel des pipes, paramètres et codes de statut Nest.
 * Les tests du guard, des repositories et des endpoints d'intégration ont
 * chacun leur propre responsabilité.
 *
 * Dépendances :
 *   - `journal-entries.controller.ts` : handlers et décorateurs;
 *   - `journal-entries.dto.ts` : création, extourne et filtres;
 *   - `trial-balance.dto.ts` : contrat de requête de balance;
 *   - `RequirePermission` et `LEDGER_PERMISSIONS` : métadonnées d'accès;
 *   - `JournalEntriesService` : remplacé par des `vi.fn()`.
 *
 * Fixtures :
 *   - contexte de requête organisationnel synthétique;
 *   - UUID stables réservés aux tests;
 *   - aucun seed SQL ni serveur HTTP.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Migration liée au modèle persisté : `0017_treasury_ledger`.
 */
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import {
  CreateJournalEntrySchema,
  ListJournalEntriesQuerySchema,
  ReverseJournalEntrySchema,
  type JournalEntryResponse,
} from './journal-entries.dto';
import { JournalEntriesController } from './journal-entries.controller';
import type { JournalEntriesService } from './journal-entries.service';
import {
  TrialBalanceQuerySchema,
  type TrialBalanceResponse,
} from './trial-balance.dto';

const organizationId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const entryId = '33333333-3333-4333-8333-333333333333';
const ctx = {
  organizationId,
  organizationIds: [organizationId],
  userId,
  correlationId: '44444444-4444-4444-8444-444444444444',
} as RequestContext;

function entryResponse(
  overrides: Partial<JournalEntryResponse> = {},
): JournalEntryResponse {
  return {
    id: entryId,
    organizationId,
    journalId: '55555555-5555-4555-8555-555555555555',
    entryDate: '2026-02-01',
    reference: null,
    description: 'Saisie manuelle',
    status: 'draft',
    journalKind: 'general',
    currency: 'XAF',
    createdBy: userId,
    createdAt: '2026-02-01T10:00:00.000Z',
    postedAt: null,
    postedBy: null,
    reversalEntryId: null,
    sourceType: 'manual',
    sourceId: null,
    lines: [],
    ...overrides,
  };
}

function createController() {
  const service = {
    list: vi.fn<JournalEntriesService['list']>(),
    findById: vi.fn<JournalEntriesService['findById']>(),
    create: vi.fn<JournalEntriesService['create']>(),
    post: vi.fn<JournalEntriesService['post']>(),
    reverse: vi.fn<JournalEntriesService['reverse']>(),
    deleteDraft: vi.fn<JournalEntriesService['deleteDraft']>(),
    trialBalance: vi.fn<JournalEntriesService['trialBalance']>(),
  };
  return {
    controller: new JournalEntriesController(
      service as unknown as JournalEntriesService,
    ),
    service,
  };
}

function permissionFor(method: keyof JournalEntriesController): string[] {
  const handler = Object.getOwnPropertyDescriptor(
    JournalEntriesController.prototype,
    method,
  )?.value;
  return Reflect.getMetadata(PERMISSION_METADATA_KEY, handler) as string[];
}

describe('JournalEntriesController', () => {
  describe('délégation aux services', () => {
    it('transmet le contexte et les filtres de liste sans les altérer', async () => {
      const { controller, service } = createController();
      const query = {
        limit: 25,
        cursor: 'opaque-cursor',
        status: 'posted' as const,
      };
      const result = { items: [], nextCursor: null };
      vi.mocked(service.list).mockResolvedValue(result);

      await expect(controller.list(ctx, query)).resolves.toBe(result);
      expect(service.list).toHaveBeenCalledWith(ctx, query);
    });

    it('transmet le contexte et l’identifiant au handler de détail', async () => {
      const { controller, service } = createController();
      const result = entryResponse();
      vi.mocked(service.findById).mockResolvedValue(result);

      await expect(controller.findById(ctx, entryId)).resolves.toBe(result);
      expect(service.findById).toHaveBeenCalledWith(ctx, entryId);
    });

    it('transmet le corps validé à la création du brouillon', async () => {
      const { controller, service } = createController();
      const body = {
        journalId: '55555555-5555-4555-8555-555555555555',
        entryDate: '2026-02-01',
        description: 'Saisie manuelle',
        lines: [],
      };
      const result = entryResponse();
      vi.mocked(service.create).mockResolvedValue(result);

      await expect(controller.create(ctx, body)).resolves.toBe(result);
      expect(service.create).toHaveBeenCalledWith(ctx, body);
    });

    it('délègue le posting sans recalculer la transition dans le contrôleur', async () => {
      const { controller, service } = createController();
      const result = entryResponse({ status: 'posted' });
      vi.mocked(service.post).mockResolvedValue(result);

      await expect(controller.post(ctx, entryId)).resolves.toBe(result);
      expect(service.post).toHaveBeenCalledWith(ctx, entryId);
    });

    it('transmet le motif et la date de l’extourne au service', async () => {
      const { controller, service } = createController();
      const body = { reversalDate: '2026-03-01', reason: 'Correction requise' };
      const result = entryResponse({ status: 'posted' });
      vi.mocked(service.reverse).mockResolvedValue(result);

      await expect(controller.reverse(ctx, entryId, body)).resolves.toBe(
        result,
      );
      expect(service.reverse).toHaveBeenCalledWith(ctx, entryId, body);
    });

    it('attend la suppression du brouillon et ne crée pas de réponse propre', async () => {
      const { controller, service } = createController();
      vi.mocked(service.deleteDraft).mockResolvedValue(undefined);

      await expect(
        controller.deleteDraft(ctx, entryId),
      ).resolves.toBeUndefined();
      expect(service.deleteDraft).toHaveBeenCalledWith(ctx, entryId);
    });

    it('délègue les bornes de période du calcul de balance', async () => {
      const { controller, service } = createController();
      const query = { from: '2026-01-01', to: '2026-01-31' };
      const result: TrialBalanceResponse = {
        organizationId,
        planId: '99999999-9999-4999-8999-999999999999',
        currency: 'XAF',
        from: query.from,
        to: query.to,
        accounts: [],
        totals: { debit: '0.00', credit: '0.00', balance: '0.00' },
      };
      vi.mocked(service.trialBalance).mockResolvedValue(result);

      await expect(controller.getTrialBalance(ctx, query)).resolves.toBe(
        result,
      );
      expect(service.trialBalance).toHaveBeenCalledWith(ctx, query);
    });

    it('laisse remonter les erreurs du service au filtre HTTP Nest', async () => {
      const { controller, service } = createController();
      const failure = new Error('transaction interrompue');
      vi.mocked(service.post).mockRejectedValue(failure);

      await expect(controller.post(ctx, entryId)).rejects.toBe(failure);
    });
  });

  describe('permissions déclarées', () => {
    it.each([
      ['list', LEDGER_PERMISSIONS.ACCOUNTING_READ],
      ['findById', LEDGER_PERMISSIONS.ACCOUNTING_READ],
      ['getTrialBalance', LEDGER_PERMISSIONS.ACCOUNTING_READ],
      ['create', LEDGER_PERMISSIONS.ACCOUNTING_WRITE],
      ['deleteDraft', LEDGER_PERMISSIONS.ACCOUNTING_WRITE],
      ['post', LEDGER_PERMISSIONS.ACCOUNTING_VALIDATE],
      ['reverse', LEDGER_PERMISSIONS.ACCOUNTING_VALIDATE],
    ] as const)('déclare %s sous la permission %s', (method, permission) => {
      expect(permissionFor(method)).toEqual([permission]);
    });
  });

  describe('contrats Zod attachés aux routes', () => {
    it('normalise les valeurs par défaut des filtres de liste', () => {
      expect(ListJournalEntriesQuerySchema.parse({})).toEqual({ limit: 50 });
      expect(
        ListJournalEntriesQuerySchema.parse({
          limit: '20',
          from: '2026-01-01',
          to: '2026-01-31',
        }),
      ).toEqual({
        limit: 20,
        from: '2026-01-01',
        to: '2026-01-31',
      });
    });

    it('refuse un filtre inconnu ou une plage inversée', () => {
      expect(
        ListJournalEntriesQuerySchema.safeParse({ organizationId }).success,
      ).toBe(false);
      expect(
        ListJournalEntriesQuerySchema.safeParse({
          from: '2026-02-01',
          to: '2026-01-01',
        }).success,
      ).toBe(false);
    });

    it('applique zéro aux montants omis et accepte une écriture multiligne', () => {
      expect(
        CreateJournalEntrySchema.parse({
          journalId: '55555555-5555-4555-8555-555555555555',
          entryDate: '2026-02-01',
          description: 'Saisie manuelle',
          lines: [
            {
              ledgerAccountId: '66666666-6666-4666-8666-666666666666',
              debit: '25.00',
            },
            {
              ledgerAccountId: '77777777-7777-4777-8777-777777777777',
              credit: '25.00',
            },
          ],
        }).lines,
      ).toMatchObject([
        { debit: '25.00', credit: '0' },
        { debit: '0', credit: '25.00' },
      ]);
    });

    it('refuse les champs hors contrat et les écritures avec moins de deux lignes', () => {
      const valid = {
        journalId: '55555555-5555-4555-8555-555555555555',
        entryDate: '2026-02-01',
        description: 'Saisie manuelle',
        lines: [
          {
            ledgerAccountId: '66666666-6666-4666-8666-666666666666',
            debit: '25.00',
          },
          {
            ledgerAccountId: '77777777-7777-4777-8777-777777777777',
            credit: '25.00',
          },
        ],
      };

      expect(
        CreateJournalEntrySchema.safeParse({
          ...valid,
          organizationId,
        }).success,
      ).toBe(false);
      expect(
        CreateJournalEntrySchema.safeParse({
          ...valid,
          lines: valid.lines.slice(0, 1),
        }).success,
      ).toBe(false);
    });

    it('valide le motif d’extourne et les bornes de date de balance', () => {
      expect(
        ReverseJournalEntrySchema.safeParse({
          reversalDate: '2026-03-01',
          reason: 'Correction requise',
        }).success,
      ).toBe(true);
      expect(
        ReverseJournalEntrySchema.safeParse({
          reversalDate: '2026-03-01',
          reason: 'x',
        }).success,
      ).toBe(false);
      expect(
        TrialBalanceQuerySchema.safeParse({
          from: '2026-02-01',
          to: '2026-01-01',
        }).success,
      ).toBe(false);
    });
  });
});
