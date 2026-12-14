/**
 * Spécification unitaire de `JournalsController`.
 *
 * Périmètre réalisé :
 *   - appels de liste, détail, création, modification et suppression;
 *   - passage exact du `RequestContext`, de l'UUID, des filtres et du corps au
 *     service, sans transformation métier dans le contrôleur;
 *   - permissions de lecture sur GET et permission d'écriture sur les trois
 *     mutations;
 *   - validation des contrats Zod de création, mise à jour et pagination,
 *     dont le caractère strict et les valeurs par défaut;
 *   - propagation non masquée des erreurs de service.
 *
 * Il s'agit de tests directs des handlers et des métadonnées Nest. Les guards
 * globaux, le parsing effectif par les pipes, l'idempotence HTTP, les erreurs
 * PostgreSQL et l'isolation réelle des tenants ne sont pas simulés ici; ils
 * relèvent des suites spécialisées.
 *
 * Dépendances :
 *   - `journals.controller.ts` et `journals.dto.ts`;
 *   - `JournalsService`, remplacé par des `vi.fn()`;
 *   - `PERMISSION_METADATA_KEY` et `LEDGER_PERMISSIONS`.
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
  CreateJournalSchema,
  ListJournalsQuerySchema,
  UpdateJournalSchema,
} from './journals.dto';
import { JournalsController } from './journals.controller';
import type { JournalsService } from './journals.service';

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const journalId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ctx = {
  organizationId,
  organizationIds: [organizationId],
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
} as RequestContext;

function createController() {
  const service = {
    list: vi.fn<JournalsService['list']>(),
    findById: vi.fn<JournalsService['findById']>(),
    create: vi.fn<JournalsService['create']>(),
    update: vi.fn<JournalsService['update']>(),
    delete: vi.fn<JournalsService['delete']>(),
  };
  return {
    controller: new JournalsController(service as unknown as JournalsService),
    service,
  };
}

function permissionFor(method: keyof JournalsController): string[] {
  const handler = Object.getOwnPropertyDescriptor(
    JournalsController.prototype,
    method,
  )?.value;
  return Reflect.getMetadata(PERMISSION_METADATA_KEY, handler) as string[];
}

describe('JournalsController', () => {
  it('transmet les filtres à la liste sans les modifier', async () => {
    const { controller, service } = createController();
    const query = {
      limit: 20,
      kind: 'bank' as const,
      isActive: 'true' as const,
    };
    const page = { items: [], nextCursor: null };
    vi.mocked(service.list).mockResolvedValue(page);

    await expect(controller.list(ctx, query)).resolves.toBe(page);
    expect(service.list).toHaveBeenCalledWith(ctx, query);
  });

  it('transmet l’UUID du détail au service', async () => {
    const { controller, service } = createController();
    const journal = {
      id: journalId,
      organizationId,
      code: 'OD',
      label: 'Opérations diverses',
      kind: 'general' as const,
      isActive: true,
    };
    vi.mocked(service.findById).mockResolvedValue(journal);

    await expect(controller.findById(ctx, journalId)).resolves.toBe(journal);
    expect(service.findById).toHaveBeenCalledWith(ctx, journalId);
  });

  it('transmet le corps de création strict au service', async () => {
    const { controller, service } = createController();
    const body = {
      code: 'OD',
      label: 'Opérations diverses',
      kind: 'general' as const,
    };
    const journal = {
      id: journalId,
      organizationId,
      ...body,
      isActive: true,
    };
    vi.mocked(service.create).mockResolvedValue(journal);

    await expect(controller.create(ctx, body)).resolves.toBe(journal);
    expect(service.create).toHaveBeenCalledWith(ctx, body);
  });

  it('transmet l’identifiant et les seuls champs modifiés', async () => {
    const { controller, service } = createController();
    const body = { isActive: false };
    const journal = {
      id: journalId,
      organizationId,
      code: 'OD',
      label: 'Opérations diverses',
      kind: 'general' as const,
      isActive: false,
    };
    vi.mocked(service.update).mockResolvedValue(journal);

    await expect(controller.update(ctx, journalId, body)).resolves.toBe(
      journal,
    );
    expect(service.update).toHaveBeenCalledWith(ctx, journalId, body);
  });

  it('attend la suppression et renvoie void', async () => {
    const { controller, service } = createController();
    vi.mocked(service.delete).mockResolvedValue(undefined);

    await expect(controller.delete(ctx, journalId)).resolves.toBeUndefined();
    expect(service.delete).toHaveBeenCalledWith(ctx, journalId);
  });

  it.each([
    ['list', LEDGER_PERMISSIONS.ACCOUNTING_READ],
    ['findById', LEDGER_PERMISSIONS.ACCOUNTING_READ],
    ['create', LEDGER_PERMISSIONS.ACCOUNTING_WRITE],
    ['update', LEDGER_PERMISSIONS.ACCOUNTING_WRITE],
    ['delete', LEDGER_PERMISSIONS.ACCOUNTING_WRITE],
  ] as const)(
    'déclare la permission %s pour le handler %s',
    (method, permission) => {
      expect(permissionFor(method)).toEqual([permission]);
    },
  );

  it('normalise la limite de liste et accepte les filtres reconnus', () => {
    expect(ListJournalsQuerySchema.parse({})).toEqual({ limit: 50 });
    expect(
      ListJournalsQuerySchema.parse({
        limit: '25',
        kind: 'bank',
        isActive: 'false',
      }),
    ).toEqual({ limit: 25, kind: 'bank', isActive: 'false' });
  });

  it('refuse les champs de query inconnus et les types non reconnus', () => {
    expect(ListJournalsQuerySchema.safeParse({ organizationId }).success).toBe(
      false,
    );
    expect(ListJournalsQuerySchema.safeParse({ kind: 'unknown' }).success).toBe(
      false,
    );
  });

  it('exige au moins un champ dans une mise à jour et valide les codes', () => {
    expect(UpdateJournalSchema.safeParse({}).success).toBe(false);
    expect(UpdateJournalSchema.safeParse({ code: 'x-invalid' }).success).toBe(
      false,
    );
    expect(UpdateJournalSchema.safeParse({ isActive: false }).success).toBe(
      true,
    );
  });

  it('refuse les champs non contractuels dans les corps stricts', () => {
    expect(
      CreateJournalSchema.safeParse({
        code: 'OD',
        label: 'Opérations diverses',
        kind: 'general',
        organizationId,
      }).success,
    ).toBe(false);
    expect(
      UpdateJournalSchema.safeParse({
        label: 'Nouveau libellé',
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it('propage les erreurs du service au filtre HTTP Nest', async () => {
    const { controller, service } = createController();
    const failure = new Error('journal encore utilisé');
    vi.mocked(service.delete).mockRejectedValue(failure);

    await expect(controller.delete(ctx, journalId)).rejects.toBe(failure);
  });
});
