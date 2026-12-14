/**
 * Tests de contrat des routes organisationnelles de configuration des mappings.
 *
 * Les handlers sont invoqués directement avec un service mocké pour vérifier
 * la propagation du contexte, des paramètres validés, le code 204 de
 * suppression et les métadonnées des permissions centralisées. Les schémas
 * Zod sont également exercés ici; l'application effective des guards globaux
 * relève des tests HTTP d'intégration.
 */
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import {
  ListAccountingCategoryAccountsQuerySchema,
  SetAccountingCategoryAccountSchema,
} from './accounting-category-accounts.dto';
import { AccountingCategoryAccountsController } from './accounting-category-accounts.controller';

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';
const CATEGORY_ID = '22222222-2222-4222-8222-222222222222';
const ACCOUNT_ID = '33333333-3333-4333-8333-333333333333';
const ctx = {
  userId: '44444444-4444-4444-8444-444444444444',
  organizationId: ORGANIZATION_ID,
  organizationIds: [ORGANIZATION_ID],
  correlationId: 'corr-category-account',
} as RequestContext;

function makeService() {
  return {
    list: vi.fn(),
    findByCategoryId: vi.fn(),
    set: vi.fn(),
    clear: vi.fn(),
  };
}

function requiredPermissions(controllerPrototype: object, methodName: string) {
  const method = Object.getOwnPropertyDescriptor(
    controllerPrototype,
    methodName,
  )?.value;
  return Reflect.getMetadata(PERMISSION_METADATA_KEY, method);
}

describe('AccountingCategoryAccountsController', () => {
  it('transmet contexte courant et filtres de liste au service', async () => {
    const service = makeService();
    const query = {
      limit: 25,
      cursor: 'page-cursor',
      kind: 'income' as const,
      isActive: 'true' as const,
    };
    const result = { items: [], nextCursor: null };
    service.list.mockResolvedValue(result);
    const controller = new AccountingCategoryAccountsController(
      service as never,
    );

    await expect(controller.list(ctx, query)).resolves.toBe(result);
    expect(service.list).toHaveBeenCalledWith(ctx, query);
  });

  it('transmet l’identifiant de catégorie et le contexte à la lecture', async () => {
    const service = makeService();
    const result = { categoryId: CATEGORY_ID };
    service.findByCategoryId.mockResolvedValue(result);
    const controller = new AccountingCategoryAccountsController(
      service as never,
    );

    await expect(controller.findByCategoryId(ctx, CATEGORY_ID)).resolves.toBe(
      result,
    );
    expect(service.findByCategoryId).toHaveBeenCalledWith(ctx, CATEGORY_ID);
  });

  it('transmet le mapping à créer ou remplacer', async () => {
    const service = makeService();
    const body = { ledgerAccountId: ACCOUNT_ID };
    const result = { categoryId: CATEGORY_ID, ledgerAccountId: ACCOUNT_ID };
    service.set.mockResolvedValue(result);
    const controller = new AccountingCategoryAccountsController(
      service as never,
    );

    await expect(controller.set(ctx, CATEGORY_ID, body)).resolves.toBe(result);
    expect(service.set).toHaveBeenCalledWith(ctx, CATEGORY_ID, body);
  });

  it('attend la suppression et ne retourne aucun contenu', async () => {
    const service = makeService();
    service.clear.mockResolvedValue(undefined);
    const controller = new AccountingCategoryAccountsController(
      service as never,
    );

    await expect(controller.clear(ctx, CATEGORY_ID)).resolves.toBeUndefined();
    expect(service.clear).toHaveBeenCalledWith(ctx, CATEGORY_ID);
  });

  it('déclare uniquement les permissions comptables lecture/écriture requises', () => {
    const prototype = AccountingCategoryAccountsController.prototype;

    expect(requiredPermissions(prototype, 'list')).toEqual([
      LEDGER_PERMISSIONS.ACCOUNTING_READ,
    ]);
    expect(requiredPermissions(prototype, 'findByCategoryId')).toEqual([
      LEDGER_PERMISSIONS.ACCOUNTING_READ,
    ]);
    expect(requiredPermissions(prototype, 'set')).toEqual([
      LEDGER_PERMISSIONS.ACCOUNTING_WRITE,
    ]);
    expect(requiredPermissions(prototype, 'clear')).toEqual([
      LEDGER_PERMISSIONS.ACCOUNTING_WRITE,
    ]);
  });

  it('applique les valeurs par défaut de pagination et de filtre actif', () => {
    expect(ListAccountingCategoryAccountsQuerySchema.parse({})).toEqual({
      limit: 50,
      isActive: 'true',
    });
    expect(
      ListAccountingCategoryAccountsQuerySchema.parse({
        limit: '100',
        kind: 'expense',
        isActive: 'false',
      }),
    ).toEqual({
      limit: 100,
      kind: 'expense',
      isActive: 'false',
    });
  });

  it('rejette les paramètres inconnus, les limites invalides et les UUID non conformes', () => {
    expect(
      ListAccountingCategoryAccountsQuerySchema.safeParse({
        organizationId: ORGANIZATION_ID,
      }).success,
    ).toBe(false);
    expect(
      ListAccountingCategoryAccountsQuerySchema.safeParse({ limit: '201' })
        .success,
    ).toBe(false);
    expect(
      SetAccountingCategoryAccountSchema.safeParse({
        ledgerAccountId: 'not-an-uuid',
      }).success,
    ).toBe(false);
    expect(
      SetAccountingCategoryAccountSchema.safeParse({
        ledgerAccountId: ACCOUNT_ID,
        organizationId: ORGANIZATION_ID,
      }).success,
    ).toBe(false);
  });
});
