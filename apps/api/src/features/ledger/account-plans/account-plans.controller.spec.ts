/**
 * Tests de contrat des contrôleurs organisationnel et plateforme des plans.
 *
 * Les tests instancient les contrôleurs directement : ils vérifient le
 * transfert des valeurs de contexte et de route vers le service, ainsi que
 * les métadonnées de permission. L'application des guards globaux et des
 * pipes est couverte par la couche HTTP d'intégration, pas simulée ici.
 */
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import type {
  AccountPlanResponse,
  CreateAccountPlanDto,
  ListAccountPlansQuery,
  ListAccountPlansResponseDto,
  ListAvailableAccountPlansQuery,
  ListSelectableAccountPlansQuery,
  OrganizationAccountPlanResponse,
  UpdateAccountPlanDto,
} from './account-plans.dto';
import { AccountPlansController } from './account-plans.controller';
import { PlatformAccountPlansController } from './platform.controller';

const ctx = {
  userId: '22222222-2222-4222-8222-222222222222',
  organizationId: '11111111-1111-4111-8111-111111111111',
  organizationIds: ['11111111-1111-4111-8111-111111111111'],
  correlationId: 'corr-account-plan',
} as RequestContext;

const PLAN_ID = '33333333-3333-4333-8333-333333333333';
const page = { items: [], nextCursor: null } as ListAccountPlansResponseDto;
const accountPlan = { accountPlan: null } as OrganizationAccountPlanResponse;
const response = { id: PLAN_ID } as AccountPlanResponse;

function makeService() {
  return {
    listAvailableForOrganization: vi.fn(),
    listSelectableForCountry: vi.fn(),
    currentForOrganization: vi.fn(),
    selectPlanForOrganization: vi.fn(),
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    validate: vi.fn(),
    deleteDraft: vi.fn(),
  };
}

function requiredPermissions(controllerPrototype: object, methodName: string) {
  const method = Object.getOwnPropertyDescriptor(
    controllerPrototype,
    methodName,
  )?.value;
  return Reflect.getMetadata(PERMISSION_METADATA_KEY, method);
}

describe('AccountPlansController', () => {
  it('transmet au catalogue le pays choisi avant la création d’une organisation', async () => {
    const service = makeService();
    const query: ListSelectableAccountPlansQuery = {
      countryCode: 'CM',
      limit: 50,
      q: 'ohada',
    };
    service.listSelectableForCountry.mockResolvedValue(page);
    const controller = new AccountPlansController(service as never);

    await expect(controller.catalog(ctx, query)).resolves.toBe(page);
    expect(service.listSelectableForCountry).toHaveBeenCalledWith(ctx, query);
  });

  it('transmet contexte et filtres de recherche au service organisationnel', async () => {
    const service = makeService();
    const query: ListAvailableAccountPlansQuery = {
      limit: 30,
      cursor: 'page-cursor',
      q: 'ohada',
    };
    service.listAvailableForOrganization.mockResolvedValue(page);
    const controller = new AccountPlansController(service as never);

    await expect(controller.list(ctx, query)).resolves.toBe(page);
    expect(service.listAvailableForOrganization).toHaveBeenCalledWith(
      ctx,
      query,
    );
  });

  it('délègue la lecture du plan courant sans identifiant organisation client', async () => {
    const service = makeService();
    service.currentForOrganization.mockResolvedValue(accountPlan);
    const controller = new AccountPlansController(service as never);

    await expect(controller.current(ctx)).resolves.toBe(accountPlan);
    expect(service.currentForOrganization).toHaveBeenCalledWith(ctx);
    expect(service.currentForOrganization).toHaveBeenCalledTimes(1);
  });

  it('transmet le plan sélectionné et le contexte authentifié', async () => {
    const service = makeService();
    service.selectPlanForOrganization.mockResolvedValue(accountPlan);
    const controller = new AccountPlansController(service as never);

    await expect(controller.select(ctx, PLAN_ID)).resolves.toBe(accountPlan);
    expect(service.selectPlanForOrganization).toHaveBeenCalledWith(
      ctx,
      PLAN_ID,
    );
  });

  it('déclare les permissions de lecture et d’écriture attendues', () => {
    const prototype = AccountPlansController.prototype;

    expect(requiredPermissions(prototype, 'catalog')).toBeUndefined();
    expect(requiredPermissions(prototype, 'list')).toEqual([
      LEDGER_PERMISSIONS.ACCOUNTING_READ,
    ]);
    expect(requiredPermissions(prototype, 'current')).toEqual([
      LEDGER_PERMISSIONS.ACCOUNTING_READ,
    ]);
    expect(requiredPermissions(prototype, 'select')).toEqual([
      LEDGER_PERMISSIONS.ACCOUNTING_WRITE,
    ]);
  });
});

describe('PlatformAccountPlansController', () => {
  it('transmet les filtres de liste au service plateforme', async () => {
    const service = makeService();
    const query: ListAccountPlansQuery = {
      limit: 25,
      status: 'draft',
      countryCode: 'CM',
      q: 'ohada',
    };
    service.list.mockResolvedValue(page);
    const controller = new PlatformAccountPlansController(service as never);

    await expect(controller.list(ctx, query)).resolves.toBe(page);
    expect(service.list).toHaveBeenCalledWith(ctx, query);
  });

  it('délègue les opérations de détail, création, modification et validation', async () => {
    const service = makeService();
    const createBody: CreateAccountPlanDto = {
      code: 'ohada',
      version: '2017',
      name: 'Système comptable OHADA',
    };
    const updateBody: UpdateAccountPlanDto = { name: 'OHADA révisé' };
    service.findById.mockResolvedValue(response);
    service.create.mockResolvedValue(response);
    service.update.mockResolvedValue(response);
    service.validate.mockResolvedValue(response);
    const controller = new PlatformAccountPlansController(service as never);

    await expect(controller.findById(ctx, PLAN_ID)).resolves.toBe(response);
    await expect(controller.create(ctx, createBody)).resolves.toBe(response);
    await expect(controller.update(ctx, PLAN_ID, updateBody)).resolves.toBe(
      response,
    );
    await expect(controller.validate(ctx, PLAN_ID)).resolves.toBe(response);

    expect(service.findById).toHaveBeenCalledWith(ctx, PLAN_ID);
    expect(service.create).toHaveBeenCalledWith(ctx, createBody);
    expect(service.update).toHaveBeenCalledWith(ctx, PLAN_ID, updateBody);
    expect(service.validate).toHaveBeenCalledWith(ctx, PLAN_ID);
  });

  it('attend la fin de la suppression et délègue au service', async () => {
    const service = makeService();
    service.deleteDraft.mockResolvedValue(undefined);
    const controller = new PlatformAccountPlansController(service as never);

    await expect(controller.delete(ctx, PLAN_ID)).resolves.toBeUndefined();
    expect(service.deleteDraft).toHaveBeenCalledWith(ctx, PLAN_ID);
  });

  it('protège toutes les routes de référence par la permission plateforme', () => {
    const prototype = PlatformAccountPlansController.prototype;

    for (const methodName of [
      'list',
      'findById',
      'create',
      'update',
      'validate',
      'delete',
    ]) {
      expect(requiredPermissions(prototype, methodName)).toEqual([
        LEDGER_PERMISSIONS.PLATFORM_MANAGE_REFERENCES,
      ]);
    }
  });
});
