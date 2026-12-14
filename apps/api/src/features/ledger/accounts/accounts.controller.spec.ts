/**
 * Spécification de contrat du contrôleur organisationnel des comptes.
 *
 * Couverture :
 *   - délégation des cinq routes avec le contexte, l'UUID, les filtres et les
 *     corps sans transformation métier dans la couche HTTP;
 *   - permissions de lecture sur les consultations et d'écriture sur les
 *     mutations;
 *   - validation Zod des filtres, numéros, parents et mises à jour strictes;
 *   - propagation non masquée des erreurs émises par le service.
 *
 * Ces tests instancient directement le contrôleur. Ils ne simulent ni les
 * guards globaux, ni les pipes Nest exécutés par le serveur HTTP, ni
 * l'intercepteur d'idempotence, ni la RLS PostgreSQL. Ces frontières sont
 * vérifiées par les suites HTTP, d'autorisation et de repository.
 *
 * Dépendances :
 *   - `LedgerAccountsController` et `ledger-accounts.dto.ts`;
 *   - `LedgerAccountsService`, remplacé par des spies Vitest typés;
 *   - `PERMISSION_METADATA_KEY` et `LEDGER_PERMISSIONS`.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Modèle de données introduit par la migration `0017_treasury_ledger`.
 */
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import {
  CreateOrganizationLedgerAccountSchema,
  CreatePlatformLedgerAccountSchema,
  ListLedgerAccountsQuerySchema,
  ListPlatformLedgerAccountsQuerySchema,
  UpdateLedgerAccountSchema,
  UpdatePlatformLedgerAccountSchema,
  type CreateOrganizationLedgerAccountDto,
  type CreatePlatformLedgerAccountDto,
  type LedgerAccountResponse,
  type ListLedgerAccountsQuery,
  type ListPlatformLedgerAccountsQuery,
  type PlatformLedgerAccountResponse,
  type OrganizationLedgerAccountsResponseDto,
  type UpdateLedgerAccountDto,
  type UpdatePlatformLedgerAccountDto,
} from './accounts.dto';
import { LedgerAccountsController } from './accounts.controller';
import type { LedgerAccountsService } from './accounts.service';
import { PlatformLedgerAccountsController } from './platform.controller';

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const ACCOUNT_ID = '22222222-2222-4222-8222-222222222222';
const PARENT_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';

const ctx = {
  userId: USER_ID,
  organizationId: ORGANIZATION_ID,
  organizationIds: [ORGANIZATION_ID],
  correlationId: 'corr-ledger-account',
} as RequestContext;

function makeAccount(
  overrides: Partial<LedgerAccountResponse> = {},
): LedgerAccountResponse {
  return {
    id: ACCOUNT_ID,
    planId: PARENT_ID,
    organizationId: ORGANIZATION_ID,
    number: '411001',
    label: 'Clients locaux',
    class: 4,
    kind: 'asset',
    parentId: PARENT_ID,
    parentNumber: '411',
    parentLabel: 'Clients',
    isPostable: true,
    isActive: true,
    origin: 'custom',
    ...overrides,
  };
}

function makePlatformAccount(
  overrides: Partial<PlatformLedgerAccountResponse> = {},
): PlatformLedgerAccountResponse {
  return {
    id: ACCOUNT_ID,
    planId: PARENT_ID,
    organizationId: null,
    number: '411001',
    label: 'Clients locaux',
    class: 4,
    kind: 'asset',
    parentId: PARENT_ID,
    parentNumber: '411',
    parentLabel: 'Clients',
    isPostable: true,
    isActive: true,
    origin: 'system',
    planCode: 'syscohada',
    planName: 'SYSCOHADA révisé',
    planCountryCode: 'CM',
    planStatus: 'draft',
    ...overrides,
  };
}

function makeService() {
  return {
    listForPlatform: vi.fn<LedgerAccountsService['listForPlatform']>(),
    findForPlatform: vi.fn<LedgerAccountsService['findForPlatform']>(),
    createForPlatform: vi.fn<LedgerAccountsService['createForPlatform']>(),
    updateForPlatform: vi.fn<LedgerAccountsService['updateForPlatform']>(),
    deleteForPlatform: vi.fn<LedgerAccountsService['deleteForPlatform']>(),
    listForOrganization: vi.fn<LedgerAccountsService['listForOrganization']>(),
    findForOrganization: vi.fn<LedgerAccountsService['findForOrganization']>(),
    createForOrganization:
      vi.fn<LedgerAccountsService['createForOrganization']>(),
    updateForOrganization:
      vi.fn<LedgerAccountsService['updateForOrganization']>(),
    disableForOrganization:
      vi.fn<LedgerAccountsService['disableForOrganization']>(),
  };
}

function platformPermissionFor(
  method: keyof PlatformLedgerAccountsController,
): string[] {
  const handler = Object.getOwnPropertyDescriptor(
    PlatformLedgerAccountsController.prototype,
    method,
  )?.value;
  return Reflect.getMetadata(PERMISSION_METADATA_KEY, handler) as string[];
}

function permissionFor(method: keyof LedgerAccountsController): string[] {
  const handler = Object.getOwnPropertyDescriptor(
    LedgerAccountsController.prototype,
    method,
  )?.value;
  return Reflect.getMetadata(PERMISSION_METADATA_KEY, handler) as string[];
}

describe('LedgerAccountsController', () => {
  it('transmet contexte et filtres à la liste du plan courant', async () => {
    const service = makeService();
    const query: ListLedgerAccountsQuery = {
      limit: 25,
      cursor: 'cursor-next',
      isActive: 'false',
      q: 'Clients',
      parentId: PARENT_ID,
    };
    const page = {
      planId: PARENT_ID,
      planName: 'SYSCOHADA',
      items: [],
      nextCursor: null,
    } satisfies OrganizationLedgerAccountsResponseDto;
    service.listForOrganization.mockResolvedValue(page);
    const controller = new LedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.list(ctx, query)).resolves.toBe(page);
    expect(service.listForOrganization).toHaveBeenCalledWith(ctx, query);
  });

  it('transmet le contexte et l’UUID du détail au service', async () => {
    const service = makeService();
    const account = makeAccount({ organizationId: null, origin: 'system' });
    service.findForOrganization.mockResolvedValue(account);
    const controller = new LedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.findById(ctx, ACCOUNT_ID)).resolves.toBe(account);
    expect(service.findForOrganization).toHaveBeenCalledWith(ctx, ACCOUNT_ID);
  });

  it('délègue la création du sous-compte avec le parent obligatoire', async () => {
    const service = makeService();
    const body: CreateOrganizationLedgerAccountDto = {
      number: '411001',
      label: 'Clients locaux',
      kind: 'asset',
      parentId: PARENT_ID,
      isPostable: true,
    };
    const account = makeAccount();
    service.createForOrganization.mockResolvedValue(account);
    const controller = new LedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.create(ctx, body)).resolves.toBe(account);
    expect(service.createForOrganization).toHaveBeenCalledWith(ctx, body);
  });

  it('délègue les seuls champs de modification autorisés', async () => {
    const service = makeService();
    const body: UpdateLedgerAccountDto = {
      label: 'Clients nationaux',
      isPostable: false,
    };
    const account = makeAccount({
      label: body.label!,
      isPostable: false,
    });
    service.updateForOrganization.mockResolvedValue(account);
    const controller = new LedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.update(ctx, ACCOUNT_ID, body)).resolves.toBe(
      account,
    );
    expect(service.updateForOrganization).toHaveBeenCalledWith(
      ctx,
      ACCOUNT_ID,
      body,
    );
  });

  it('attend la désactivation logique et retourne le compte modifié', async () => {
    const service = makeService();
    const inactive = makeAccount({ isActive: false });
    service.disableForOrganization.mockResolvedValue(inactive);
    const controller = new LedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.disable(ctx, ACCOUNT_ID)).resolves.toBe(inactive);
    expect(service.disableForOrganization).toHaveBeenCalledWith(
      ctx,
      ACCOUNT_ID,
    );
  });

  it.each([
    ['list', LEDGER_PERMISSIONS.ACCOUNTING_READ],
    ['findById', LEDGER_PERMISSIONS.ACCOUNTING_READ],
    ['create', LEDGER_PERMISSIONS.ACCOUNTING_WRITE],
    ['update', LEDGER_PERMISSIONS.ACCOUNTING_WRITE],
    ['disable', LEDGER_PERMISSIONS.ACCOUNTING_WRITE],
  ] as const)('déclare la permission attendue sur %s', (method, permission) => {
    expect(permissionFor(method)).toEqual([permission]);
  });

  it('applique les valeurs par défaut et les filtres organisationnels', () => {
    expect(ListLedgerAccountsQuerySchema.parse({})).toEqual({
      limit: 50,
      isActive: 'true',
    });
    expect(
      ListLedgerAccountsQuerySchema.parse({
        limit: '20',
        isActive: 'false',
        parentId: PARENT_ID,
        class: '4',
        kind: 'asset',
      }),
    ).toEqual({
      limit: 20,
      isActive: 'false',
      parentId: PARENT_ID,
      class: 4,
      kind: 'asset',
    });
    expect(
      ListLedgerAccountsQuerySchema.safeParse({ class: '10' }).success,
    ).toBe(false);
    expect(
      ListLedgerAccountsQuerySchema.safeParse({ kind: 'unknown' }).success,
    ).toBe(false);
  });

  it('impose un parent UUID à la création organisationnelle', () => {
    const valid = {
      number: '411001',
      label: 'Clients locaux',
      kind: 'asset',
      parentId: PARENT_ID,
    };
    expect(CreateOrganizationLedgerAccountSchema.safeParse(valid).success).toBe(
      true,
    );
    expect(
      CreateOrganizationLedgerAccountSchema.safeParse({
        ...valid,
        parentId: undefined,
      }).success,
    ).toBe(false);
    expect(
      CreateOrganizationLedgerAccountSchema.safeParse({
        ...valid,
        organizationId: ORGANIZATION_ID,
      }).success,
    ).toBe(false);
  });

  it('refuse une mise à jour vide ou comportant des champs non contractuels', () => {
    expect(UpdateLedgerAccountSchema.safeParse({}).success).toBe(false);
    expect(
      UpdateLedgerAccountSchema.safeParse({
        number: '411002',
      }).success,
    ).toBe(false);
    expect(
      UpdateLedgerAccountSchema.safeParse({
        isActive: false,
        unexpected: true,
      }).success,
    ).toBe(false);
  });

  it('propage les erreurs métier du service sans les convertir', async () => {
    const service = makeService();
    const failure = new Error('compte déjà utilisé');
    service.disableForOrganization.mockRejectedValue(failure);
    const controller = new LedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.disable(ctx, ACCOUNT_ID)).rejects.toBe(failure);
  });
});

describe('PlatformLedgerAccountsController', () => {
  it('transmet les filtres de recherche plateforme sans les modifier', async () => {
    const service = makeService();
    const query: ListPlatformLedgerAccountsQuery = {
      limit: 15,
      planId: PARENT_ID,
      isActive: 'false',
      q: 'Clients',
      class: 4,
      kind: 'asset',
    };
    const page = { items: [], nextCursor: null };
    service.listForPlatform.mockResolvedValue(page);
    const controller = new PlatformLedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.list(ctx, query)).resolves.toBe(page);
    expect(service.listForPlatform).toHaveBeenCalledWith(ctx, query);
  });

  it('délègue le détail global au service plateforme', async () => {
    const service = makeService();
    const account = makePlatformAccount();
    service.findForPlatform.mockResolvedValue(account);
    const controller = new PlatformLedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.findById(ctx, ACCOUNT_ID)).resolves.toBe(account);
    expect(service.findForPlatform).toHaveBeenCalledWith(ctx, ACCOUNT_ID);
  });

  it('délègue la création globale avec son plan explicite', async () => {
    const service = makeService();
    const body: CreatePlatformLedgerAccountDto = {
      number: '411',
      label: 'Clients',
      kind: 'asset',
      parentId: PARENT_ID,
      isPostable: true,
      planId: PARENT_ID,
    };
    const account = makePlatformAccount();
    service.createForPlatform.mockResolvedValue(account);
    const controller = new PlatformLedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.create(ctx, body)).resolves.toBe(account);
    expect(service.createForPlatform).toHaveBeenCalledWith(ctx, body);
  });

  it('délègue la modification et attend la suppression plateforme', async () => {
    const service = makeService();
    const body: UpdatePlatformLedgerAccountDto = { isActive: false };
    const account = makePlatformAccount({ isActive: false });
    service.updateForPlatform.mockResolvedValue(account);
    service.deleteForPlatform.mockResolvedValue(undefined);
    const controller = new PlatformLedgerAccountsController(
      service as unknown as LedgerAccountsService,
    );

    await expect(controller.update(ctx, ACCOUNT_ID, body)).resolves.toBe(
      account,
    );
    await expect(controller.delete(ctx, ACCOUNT_ID)).resolves.toBeUndefined();
    expect(service.updateForPlatform).toHaveBeenCalledWith(
      ctx,
      ACCOUNT_ID,
      body,
    );
    expect(service.deleteForPlatform).toHaveBeenCalledWith(ctx, ACCOUNT_ID);
  });

  it('déclare la permission plateforme sur chaque route globale', () => {
    for (const method of [
      'list',
      'findById',
      'create',
      'update',
      'delete',
    ] as const) {
      expect(platformPermissionFor(method)).toEqual([
        LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES,
      ]);
    }
  });

  it('valide les filtres et corps plateforme stricts', () => {
    expect(
      ListPlatformLedgerAccountsQuerySchema.parse({ limit: '10' }),
    ).toEqual({ limit: 10 });
    expect(
      CreatePlatformLedgerAccountSchema.safeParse({
        planId: PARENT_ID,
        number: '411',
        label: 'Clients',
        kind: 'asset',
        parentId: PARENT_ID,
      }).success,
    ).toBe(true);
    expect(
      UpdatePlatformLedgerAccountSchema.safeParse({
        organizationId: ORGANIZATION_ID,
      }).success,
    ).toBe(false);
  });
});
