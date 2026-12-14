/**
 * Spécification unitaire de `JournalLinesController`.
 *
 * Périmètre :
 *   - vérifier la délégation des deux routes de lecture vers le service;
 *   - vérifier que l'UUID du parent est envoyé comme paramètre de chemin et
 *     que la query imbriquée ne lui ajoute pas de filtre concurrent;
 *   - vérifier les métadonnées `accounting.read` portées par chaque handler;
 *   - vérifier les valeurs par défaut de pagination, les bornes de `limit`,
 *     le rejet des paramètres inconnus et le contrat distinct de chaque route;
 *   - vérifier que les erreurs du service remontent sans fallback HTTP local.
 *
 * Le contrôleur ne possède aucune définition locale de schema Zod, interface
 * ou DTO : les contrats exercés ici viennent de `journal-lines.dto.ts`.
 *
 * La spécification appelle les méthodes directement. Elle ne prétend donc
 * pas exercer `SessionGuard`, `OrganizationGuard`, `PermissionsGuard`,
 * `ParseUUIDPipe` ou `ZodValidationPipe`; l'exécution Nest réelle appartient
 * aux tests d'intégration.
 *
 * Dépendances :
 *   - `journal-lines.controller.ts`;
 *   - `journal-lines.dto.ts`;
 *   - `RequirePermission` et `LEDGER_PERMISSIONS`;
 *   - `JournalLinesService`, remplacé par des `vi.fn()`.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Migration liée aux ressources lues : `0017_treasury_ledger`.
 */
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import {
  ListJournalLinesForEntryQuerySchema,
  ListJournalLinesQuerySchema,
} from './journal-lines.dto';
import { JournalLinesController } from './journal-lines.controller';
import type { JournalLinesService } from './journal-lines.service';

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const journalEntryId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ctx = {
  organizationId,
  organizationIds: [organizationId],
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
} as RequestContext;
const page = { items: [], nextCursor: null };

function createController() {
  const service = {
    listForOrganization: vi.fn<JournalLinesService['listForOrganization']>(),
    listForEntry: vi.fn<JournalLinesService['listForEntry']>(),
  };
  return {
    controller: new JournalLinesController(
      service as unknown as JournalLinesService,
    ),
    service,
  };
}

function permissionFor(method: 'list' | 'listForEntry'): string[] {
  const handler = Object.getOwnPropertyDescriptor(
    JournalLinesController.prototype,
    method,
  )?.value;
  return Reflect.getMetadata(PERMISSION_METADATA_KEY, handler) as string[];
}

describe('JournalLinesController', () => {
  it('délègue la liste organisationnelle avec la query complète', async () => {
    const { controller, service } = createController();
    const query = {
      limit: 25,
      cursor: 'opaque',
      journalEntryId,
    };
    vi.mocked(service.listForOrganization).mockResolvedValue(page);

    await expect(controller.list(ctx, query)).resolves.toBe(page);
    expect(service.listForOrganization).toHaveBeenCalledWith(ctx, query);
  });

  it('délègue la liste imbriquée avec le parent du chemin et pagination uniquement', async () => {
    const { controller, service } = createController();
    const query = { limit: 10, cursor: 'entry-cursor' };
    vi.mocked(service.listForEntry).mockResolvedValue(page);

    await expect(
      controller.listForEntry(ctx, journalEntryId, query),
    ).resolves.toBe(page);
    expect(service.listForEntry).toHaveBeenCalledWith(
      ctx,
      journalEntryId,
      10,
      'entry-cursor',
    );
  });

  it.each(['list', 'listForEntry'] as const)(
    'déclare la permission de lecture comptable sur %s',
    (method) => {
      expect(permissionFor(method)).toEqual([
        LEDGER_PERMISSIONS.ACCOUNTING_READ,
      ]);
    },
  );

  it('normalise les valeurs par défaut de la query organisationnelle', () => {
    expect(ListJournalLinesQuerySchema.parse({})).toEqual({ limit: 50 });
    expect(
      ListJournalLinesQuerySchema.parse({
        limit: '100',
        journalEntryId,
      }),
    ).toEqual({ limit: 100, journalEntryId });
  });

  it('refuse une limite hors bornes et un paramètre inconnu', () => {
    expect(
      ListJournalLinesQuerySchema.safeParse({ limit: '201' }).success,
    ).toBe(false);
    expect(
      ListJournalLinesQuerySchema.safeParse({ organizationId }).success,
    ).toBe(false);
  });

  it('interdit le doublon journalEntryId dans la query de la route imbriquée', () => {
    expect(ListJournalLinesForEntryQuerySchema.parse({})).toEqual({
      limit: 50,
    });
    expect(
      ListJournalLinesForEntryQuerySchema.safeParse({ journalEntryId }).success,
    ).toBe(false);
  });

  it('propage les erreurs de lecture du service', async () => {
    const { controller, service } = createController();
    const failure = new Error('lecture SQL indisponible');
    vi.mocked(service.listForEntry).mockRejectedValue(failure);

    await expect(
      controller.listForEntry(ctx, journalEntryId, { limit: 50 }),
    ).rejects.toBe(failure);
  });
});
