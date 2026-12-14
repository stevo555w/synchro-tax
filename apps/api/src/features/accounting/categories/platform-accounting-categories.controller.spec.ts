/**
 * Tests unitaires du contrôleur plateforme des catégories comptables.
 * Les méthodes de service sont simulées; aucun accès à la base n'est effectué.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PATH_METADATA } from '@nestjs/common/constants';

import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import {
  CreatePlatformAccountingCategorySchema,
  ListPlatformAccountingCategoriesQuerySchema,
  type AccountingCategoryResponse,
} from './accounting-categories.dto';
import { PlatformAccountingCategoriesController } from './platform.controller';

const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';
const ORG_ID = '11111111-1111-4111-8111-111111111111';

function makeCtx(): RequestContext {
  return {
    userId: '22222222-2222-4222-8222-222222222222',
    organizationId: null,
    organizationIds: [],
    permissions: new Set(['platform.manage_references']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
  };
}

function makeResponse(): AccountingCategoryResponse {
  return {
    id: CATEGORY_ID,
    organizationId: null,
    isSystem: true,
    kind: 'income',
    code: 'system_sales',
    label: 'Ventes',
    defaultAccountNumber: null,
    accountClass: null,
    description: null,
    counterpartyAccountNumber: null,
    ledgerKind: null,
    isActive: true,
    createdAt: '2026-01-15T08:00:00.000Z',
  };
}

describe('PlatformAccountingCategoriesController', () => {
  const service = {
    listForPlatform: vi.fn(),
    findByIdForPlatform: vi.fn(),
    createForPlatform: vi.fn(),
    update: vi.fn(),
    deleteForPlatform: vi.fn(),
  };
  let controller: PlatformAccountingCategoriesController;
  const ctx = makeCtx();

  beforeEach(() => {
    vi.clearAllMocks();
    controller = new PlatformAccountingCategoriesController(service as never);
  });

  it('coerce la limite de pagination reçue comme chaîne HTTP', () => {
    expect(
      ListPlatformAccountingCategoriesQuerySchema.parse({ limit: '50' }),
    ).toEqual({
      limit: 50,
    });
  });

  it('passe les filtres à la liste plateforme', async () => {
    const response = { items: [makeResponse()], nextCursor: null };
    service.listForPlatform.mockResolvedValue(response);
    const query = { limit: 50, scopeKind: 'system' as const };

    await expect(controller.list(ctx, query)).resolves.toBe(response);
    expect(service.listForPlatform).toHaveBeenCalledWith(ctx, query);
  });

  it('délègue la lecture détail', async () => {
    const response = makeResponse();
    service.findByIdForPlatform.mockResolvedValue(response);

    await expect(controller.findById(ctx, CATEGORY_ID)).resolves.toBe(response);
    expect(service.findByIdForPlatform).toHaveBeenCalledWith(ctx, CATEGORY_ID);
  });

  it('crée une catégorie système et rejette les champs de portée organisationnelle', async () => {
    const response = makeResponse();
    service.createForPlatform.mockResolvedValue(response);
    const body = {
      kind: 'income' as const,
      code: 'system_sales',
      label: 'Ventes',
      isActive: true,
    };

    expect(CreatePlatformAccountingCategorySchema.safeParse(body).success).toBe(
      true,
    );
    expect(
      CreatePlatformAccountingCategorySchema.safeParse({
        ...body,
        scopeKind: 'organization',
        organizationId: ORG_ID,
      }).success,
    ).toBe(false);
    await expect(controller.create(ctx, body)).resolves.toBe(response);
    expect(service.createForPlatform).toHaveBeenCalledWith(ctx, body);
  });

  it('délègue la mise à jour et la suppression plateforme', async () => {
    const response = makeResponse();
    service.update.mockResolvedValue(response);
    service.deleteForPlatform.mockResolvedValue(undefined);

    await expect(
      controller.update(ctx, CATEGORY_ID, { label: 'Ventes modifiées' }),
    ).resolves.toBe(response);
    await expect(controller.delete(ctx, CATEGORY_ID)).resolves.toBeUndefined();
    expect(service.update).toHaveBeenCalledWith(ctx, CATEGORY_ID, {
      label: 'Ventes modifiées',
    });
    expect(service.deleteForPlatform).toHaveBeenCalledWith(ctx, CATEGORY_ID);
  });

  it('protège le contrôleur par rôle plateforme et chaque route par permission', () => {
    expect(
      Reflect.getMetadata(
        PATH_METADATA,
        PlatformAccountingCategoriesController,
      ),
    ).toBe('platform/accounting/categories');
    expect(
      Reflect.getMetadata('guards', PlatformAccountingCategoriesController),
    ).toContain(PlatformRoleGuard);

    for (const method of [
      'list',
      'findById',
      'create',
      'update',
      'delete',
    ] as const) {
      expect(
        Reflect.getMetadata(
          PERMISSION_METADATA_KEY,
          PlatformAccountingCategoriesController.prototype[method],
        ),
      ).toContain('platform.manage_references');
    }
  });
});
