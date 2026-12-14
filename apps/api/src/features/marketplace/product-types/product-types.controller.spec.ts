/**
 * Rôle : Tests unitaires du `ProductTypesController` — deux lectures
 * publiques et trois mutations protégées pour le référentiel global.
 *
 * Couverture :
 *   - liste paginée et détail par code, avec propagation des erreurs ;
 *   - création, PATCH partiel et désactivation logique ;
 *   - métadonnées `@Public()`, permission plateforme et guard de rôle ;
 *   - surface HTTP exacte (list, findByCode, create, update, softDisable).
 *
 * Stratégie : instanciation directe avec un service mocké. Les pipes Zod et
 * les guards sont couverts par leurs tests dédiés; ici les bodies sont déjà
 * validés et les métadonnées d'autorisation sont vérifiées directement.
 *
 * Dépend de :
 *   - `product-types.controller.ts` et `product-types.service.ts` ;
 *   - décorateurs de contexte, d'accès public et de permission ;
 *   - `PlatformRoleGuard` et Vitest.
 *
 * Ressources DB touchées : aucune (mock).
 */

import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';
import type {
  ListProductTypesResponseDto,
  ProductTypeResponse,
} from './product-types.dto';
import { ProductTypesController } from './product-types.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte `@Public()` (aucune session). Le `PublicGuard` a posé
 * `userId: null` + `organizationIds: []`. Le service `ProductTypes`
 * ignore ces valeurs (table globale, pas de RLS tenant).
 */
function makePublicCtx(): RequestContext {
  return {
    userId: null,
    organizationIds: [],
    organizationId: null,
    permissions: new Set(),
    user: null,
    sessionId: null,
    membershipId: null,
    correlationId: 'corr-product-types-uuid',
    rateLimitPolicy: null,
  };
}

/** Row `ProductTypeResponse`. */
function makeProductType(
  overrides: Partial<ProductTypeResponse> = {},
): ProductTypeResponse {
  return {
    code: 'tshirt',
    label: 'T-shirt',
    scope: 'fashion',
    iconName: 'shirt',
    attributeDefinitionCodes: ['color', 'size'],
    attributeDefinitionCount: 2,
    isActive: true,
    sortOrder: 10,
    createdAt: '2026-01-15T08:00:00.000Z',
    ...overrides,
  };
}

/** Réponse `ListProductTypesResponseDto` (items + total + limit + offset). */
function makeListResponse(
  overrides: Partial<ListProductTypesResponseDto> = {},
): ListProductTypesResponseDto {
  return {
    items: [makeProductType()],
    total: 1,
    limit: 20,
    offset: 0,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  svc: {
    list: ReturnType<typeof vi.fn>;
    findByCode: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    softDisable: ReturnType<typeof vi.fn>;
  };
  controller: ProductTypesController;
}

function createHarness(): Harness {
  const svc = {
    list: vi.fn(),
    findByCode: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDisable: vi.fn(),
  };
  const controller = new ProductTypesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('ProductTypesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makePublicCtx();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // list (GET /product-types)
  // ══════════════════════════════════════════════════════════════════════════

  describe('list', () => {
    it('happy path — items + total + limit + offset echo', async () => {
      const expected = makeListResponse({
        items: [
          makeProductType({ code: 'tshirt', sortOrder: 10 }),
          makeProductType({ code: 'sneaker', sortOrder: 20 }),
        ],
        total: 28,
        limit: 20,
        offset: 0,
      });
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, {
        limit: 20,
        offset: 0,
      });

      expect(h.svc.list).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.items).toHaveLength(2);
      // `total` reflète le NOMBRE TOTAL de rows matchant (pas juste la page)
      expect(result.total).toBe(28);
      // `limit` + `offset` renvoyés en echo
      expect(result.limit).toBe(20);
      expect(result.offset).toBe(0);
      // Projection : 9 champs par type
      expect(Object.keys(result.items[0]).length).toBe(9);
    });

    it('empty list — items=[], total=0', async () => {
      h.svc.list.mockResolvedValue({
        items: [],
        total: 0,
        limit: 20,
        offset: 0,
      });

      const result = await h.controller.list(ctx, {
        limit: 20,
        offset: 0,
      });

      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
    });

    it('verify service called with (ctx, query) — passthrough strict', async () => {
      h.svc.list.mockResolvedValue(makeListResponse());
      const query = {
        isActive: false as const,
        search: 'shirt',
        limit: 50,
        offset: 20,
      };

      await h.controller.list(ctx, query);

      // Références identiques (passthrough strict)
      expect(h.svc.list.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.list.mock.calls[0][1]).toBe(query);
    });

    it('propage Error générique (DB crash)', async () => {
      h.svc.list.mockRejectedValue(new Error('DB connection failed'));

      await expect(
        h.controller.list(ctx, { limit: 20, offset: 0 }),
      ).rejects.toThrow('DB connection failed');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // findByCode (GET /product-types/:code)
  // ══════════════════════════════════════════════════════════════════════════

  describe('findByCode', () => {
    it('happy path — retourne le DTO complet', async () => {
      const expected = makeProductType({ code: 'sneaker', label: 'Sneaker' });
      h.svc.findByCode.mockResolvedValue(expected);

      const result = await h.controller.findByCode(ctx, 'sneaker');

      expect(h.svc.findByCode).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.code).toBe('sneaker');
      expect(result.label).toBe('Sneaker');
      // 9 champs exacts
      expect(Object.keys(result).length).toBe(9);
    });

    describe('admin mutations', () => {
      it('passes validated creation input to the service', async () => {
        const body = {
          code: 'coffee_beans',
          label: 'Grains de café',
          scope: 'food' as const,
          iconName: null,
          sortOrder: 0,
          isActive: true,
        };
        const expected = makeProductType({
          code: body.code,
          label: body.label,
        });
        h.svc.create.mockResolvedValue(expected);

        await expect(h.controller.create(ctx, body)).resolves.toBe(expected);
        expect(h.svc.create).toHaveBeenCalledWith(ctx, body);
      });

      it('passes code and partial body to update', async () => {
        const body = { label: 'T-shirt premium' };
        const expected = makeProductType({ label: body.label });
        h.svc.update.mockResolvedValue(expected);

        await expect(h.controller.update(ctx, 'tshirt', body)).resolves.toBe(
          expected,
        );
        expect(h.svc.update).toHaveBeenCalledWith(ctx, 'tshirt', body);
      });

      it('delegates logical deletion to the service', async () => {
        const expected = makeProductType({ isActive: false });
        h.svc.softDisable.mockResolvedValue(expected);

        await expect(h.controller.softDisable(ctx, 'tshirt')).resolves.toBe(
          expected,
        );
        expect(h.svc.softDisable).toHaveBeenCalledWith(ctx, 'tshirt');
      });
    });

    it('verify service called with (ctx, code) — 2 args + références', async () => {
      h.svc.findByCode.mockResolvedValue(makeProductType());

      await h.controller.findByCode(ctx, 'tshirt');

      expect(h.svc.findByCode.mock.calls[0].length).toBe(2);
      expect(h.svc.findByCode.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.findByCode.mock.calls[0][1]).toBe('tshirt');
    });

    it('propage NotFoundException (product_types.not_found)', async () => {
      h.svc.findByCode.mockRejectedValue(
        new NotFoundException({
          code: 'product_types.not_found',
          message: 'Type de produit introuvable',
        }),
      );

      try {
        await h.controller.findByCode(ctx, 'unknown-code');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'product_types.not_found',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Metadata — public reads and protected writes
  // ══════════════════════════════════════════════════════════════════════════

  describe('metadata — public reads and protected writes', () => {
    it('list : @Public() présent', () => {
      const isPublic = Reflect.getMetadata(
        IS_PUBLIC_KEY,
        ProductTypesController.prototype.list,
      );
      expect(isPublic).toBeTruthy();
    });

    it('findByCode : @Public() présent', () => {
      const isPublic = Reflect.getMetadata(
        IS_PUBLIC_KEY,
        ProductTypesController.prototype.findByCode,
      );
      expect(isPublic).toBeTruthy();
    });

    it('les lectures publiques ne demandent pas de permission', () => {
      const methods = ['list', 'findByCode'] as const;
      for (const m of methods) {
        const perm = Reflect.getMetadata(
          PERMISSION_METADATA_KEY,
          ProductTypesController.prototype[m],
        );
        // Un @Public() + @RequirePermission serait incohérent (guard
        // no-op sur public, permission fantôme).
        expect(perm).toBeUndefined();
      }
    });

    it('les mutations exigent platform.manage_marketplace', () => {
      const methods = ['create', 'update', 'softDisable'] as const;
      for (const method of methods) {
        expect(
          Reflect.getMetadata(
            PERMISSION_METADATA_KEY,
            ProductTypesController.prototype[method],
          ),
        ).toEqual(['platform.manage_marketplace']);
      }
    });

    it('les mutations appliquent PlatformRoleGuard', () => {
      const methods = ['create', 'update', 'softDisable'] as const;
      for (const method of methods) {
        const guards = Reflect.getMetadata(
          '__guards__',
          ProductTypesController.prototype[method],
        );
        expect(guards).toContain(PlatformRoleGuard);
      }
    });

    it('les lectures publiques ne remplacent pas les guards globaux', () => {
      const methods = ['list', 'findByCode'] as const;
      for (const m of methods) {
        const guards = Reflect.getMetadata(
          '__guards__',
          ProductTypesController.prototype[m],
        );
        expect(guards).toBeUndefined();
      }
    });

    it('les GET ne surchargent pas leur code HTTP 200', () => {
      const methods = ['list', 'findByCode'] as const;
      for (const m of methods) {
        const httpCode = Reflect.getMetadata(
          '__httpCode__',
          ProductTypesController.prototype[m],
        );
        // GET → 200 par défaut NestJS. Aucun override nécessaire.
        expect(httpCode).toBeUndefined();
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Surface HTTP attendue
  // ══════════════════════════════════════════════════════════════════════════

  describe('surface HTTP', () => {
    it('expose les deux lectures et les trois mutations', () => {
      const proto = Object.getOwnPropertyNames(
        ProductTypesController.prototype,
      ).filter((n) => n !== 'constructor');
      expect(proto.sort()).toEqual([
        'create',
        'findByCode',
        'list',
        'softDisable',
        'update',
      ]);
    });
  });
});
