/**
 * Rôle : Tests unitaires du `CatalogItemsController` — **consolidé
 * 7 endpoints** (fusion admin org-scoped + public anonyme).
 *
 * ⚠️ **Périmètre — 7 endpoints (2 publics + 5 admin)** :
 *
 *    | Verbe  | Route                                                    | Méthode service              | Auth            |
 *    |---|---|---|---|
 *    | `GET`    | `/v1/marketplace/:slug/catalog-items`                    | `listPublicBySlug`          | `@Public()`     |
 *    | `GET`    | `/v1/marketplace/:slug/catalog-items/:itemSlug`          | `findPublicBySlugAndId`     | `@Public()`     |
 *    | `GET`    | `/v1/marketplace/catalog-items`                          | `list`                      | 3 guards        |
 *    | `GET`    | `/v1/marketplace/catalog-items/:id`                      | `findById`                  | 3 guards        |
 *    | `POST`   | `/v1/marketplace/catalog-items`                          | `create`                    | 3 guards        |
 *    | `PATCH`  | `/v1/marketplace/catalog-items/:id`                      | `update`                    | 3 guards        |
 *    | `DELETE` | `/v1/marketplace/catalog-items/:id`                      | `softDisable`               | 3 guards        |
 *
 * ⚠️ **Stratégie — instanciation directe** — `new CatalogItemsController(mockSvc)`
 *    sans passer par `Test.createTestingModule` ni `supertest`. Justification :
 *      - Les guards (`SessionGuard`, `OrganizationGuard`,
 *        `PermissionsGuard`, `PublicGuard`) sont `APP_GUARD` globaux —
 *        les tester ici dupliquerait leur couverture.
 *      - Les pipes (`ZodValidationPipe`, `ParseUUIDPipe`) sont testés
 *        dans leurs specs dédiées. Les bodies/queries passés ici sont
 *        **déjà validés**.
 *      - Aucune latence HTTP — les ~55 tests s'exécutent en < 100 ms.
 *
 * ⚠️ **Harness — 7 méthodes service mockées** :
 *
 *    | Méthode | Utilisé par |
 *    |---|---|
 *    | `listPublicBySlug` | Route publique liste |
 *    | `findPublicBySlugAndId` | Route publique détail |
 *    | `list` | Route admin liste |
 *    | `findById` | Route admin détail |
 *    | `create` | Route admin création |
 *    | `update` | Route admin mise à jour |
 *    | `softDisable` | Route admin désactivation |
 *
 * ⚠️ **Couverture exhaustive — ~55 tests** :
 *
 *    **`listPublicBySlug` (5 tests)** :
 *    - happy path (items mappés + nextCursor)
 *    - empty list (`items: []`, `nextCursor: null`)
 *    - verify service called with (ctx, slug, query) — 3 args
 *    - propage `NotFoundException` (`marketplace.organization_not_found`)
 *    - passthrough strict de `slug` + query
 *
 *    **`findPublicBySlugAndId` (4 tests)** :
 *    - happy path (fiche + images + attributes)
 *    - verify service called with (ctx, slug, itemSlug) — 3 args
 *    - propage `NotFoundException` (`marketplace.item_not_found`)
 *    - passthrough strict de `slug` + `itemSlug`
 *
 *    **`list` (4 tests)** :
 *    - happy path (items mappés + nextCursor)
 *    - empty list (`items: []`)
 *    - verify service called with (ctx, query) — 2 args
 *    - propage `Error` générique (DB crash)
 *
 *    **`findById` (3 tests)** :
 *    - happy path
 *    - verify service called with (ctx, id) — 2 args
 *    - propage `NotFoundException`
 *
 *    **`create` (5 tests)** :
 *    - happy path (retourne le DTO créé)
 *    - verify service called with (ctx, body) — 2 args
 *    - propage `ConflictException` (sku taken)
 *    - propage `ConflictException` (FK invalide)
 *    - propage `ForbiddenException` (permission absente)
 *
 *    **`update` (4 tests)** :
 *    - happy path
 *    - verify service called with (ctx, id, body) — 3 args
 *    - propage `NotFoundException`
 *    - propage `ConflictException` (sku taken)
 *
 *    **`softDisable` (4 tests)** :
 *    - happy path → void
 *    - verify service called with (ctx, id) — 2 args
 *    - propage `NotFoundException`
 *    - propage `ConflictException` (already disabled)
 *
 *    **Metadata — routing + guards + http code (7 tests)** :
 *    - `listPublicBySlug` : `@Public()` (métadonnée `isPublic = true`)
 *    - `findPublicBySlugAndId` : `@Public()`
 *    - `list` : `@RequirePermission(MARKETPLACE_READ)`
 *    - `findById` : `@RequirePermission(MARKETPLACE_READ)`
 *    - `create` : `@RequirePermission(MARKETPLACE_WRITE)`
 *    - `update` : `@RequirePermission(MARKETPLACE_WRITE)`
 *    - `softDisable` : `@RequirePermission(MARKETPLACE_WRITE)` +
 *      `@HttpCode(204)`
 *
 *    **Anti-régression (3 tests)** :
 *    - Pas de `@UseGuards` local sur aucune méthode (guards globaux).
 *    - Les 2 routes publiques ne sont PAS `@RequirePermission`.
 *    - Les 5 routes admin ne sont PAS `@Public()`.
 *
 * Dépend de :
 *   - `apps/api/src/features/marketplace/catalog-items/catalog-items.controller.ts`
 *   - `apps/api/src/features/marketplace/catalog-items/catalog-items.service.ts`
 *     (type seulement)
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *     (`PERMISSION_METADATA_KEY`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (type `RequestContext`)
 *   - `vitest` (describe, it, expect, vi, beforeEach)
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll`
 *   - `0024_organization_marketplace`
 */

import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import type {
  CatalogItemResponse,
  CreateCatalogItemDto,
  ListPublicCatalogItemsResponseDto,
  PublicCatalogItemDetails,
  UpdateCatalogItemDto,
} from './catalog-items.dto';
import { CatalogItemsController } from './catalog-items.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';
const ORG_SLUG = 'acme-cm';
const ITEM_SLUG = 'tshirt-noir-m';

/** Contexte admin org-scoped (3 guards globaux auront posé ces valeurs). */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['marketplace.read', 'marketplace.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/**
 * Contexte `@Public()` (marketplace anonyme). Le `PublicGuard` a posé
 * `userId: null` + `organizationIds: []`. On simule un visiteur
 * totalement anonyme.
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
    correlationId: 'corr-public-uuid',
    rateLimitPolicy: null,
  };
}

/** Row admin complète (`CatalogItemResponse`) — 22 champs. */
function makeItemResponse(
  overrides: Partial<CatalogItemResponse> = {},
): CatalogItemResponse {
  return {
    id: ITEM_ID,
    organizationId: ORG_ID,
    kind: 'product',
    sku: 'TSHIRT-BLK-M',
    name: 'T-shirt coton noir (M)',
    slug: ITEM_SLUG,
    description: 'T-shirt 100 % coton, coupe droite',
    unit: 'pièce',
    unitPrice: '12500.0000',
    currency: 'XAF',
    imageUrl: 'https://cdn.guc.cm/items/tshirt.jpg',
    defaultTaxRatePercent: '19.2500',
    categoryId: null,
    productTypeCode: 'tshirt',
    metadata: { origine: 'Cameroun' },
    tags: ['coton', 'homme', 'noir'],
    isFeatured: false,
    viewCount: 0,
    stockQuantity: 100,
    isActive: true,
    createdAt: '2026-01-15T08:00:00.000Z',
    updatedAt: '2026-06-15T12:00:00.000Z',
    ...overrides,
  };
}

/** Résumé public (`PublicCatalogItemSummary`) — 12 champs. */
function makePublicSummary() {
  return {
    id: ITEM_ID,
    slug: ITEM_SLUG,
    name: 'T-shirt coton noir (M)',
    kind: 'product' as const,
    unit: 'pièce',
    unitPrice: '12500.0000',
    currency: 'XAF',
    primaryImageUrl: 'https://cdn.guc.cm/items/tshirt.jpg',
    categoryCode: 'vetements',
    productTypeCode: 'tshirt',
    tags: ['coton', 'homme', 'noir'],
    isFeatured: false,
  };
}

/** Détail public (`PublicCatalogItemDetails`) — summary + 8 champs. */
function makePublicDetails(): PublicCatalogItemDetails {
  return {
    ...makePublicSummary(),
    description: 'T-shirt 100 % coton, coupe droite',
    defaultTaxRatePercent: '19.2500',
    categoryName: 'Vêtements',
    categoryImageUrl: 'https://cdn.guc.cm/cat/vetements.jpg',
    metadata: { origine: 'Cameroun' },
    stockQuantity: 100,
    images: [
      {
        url: 'https://cdn.guc.cm/items/tshirt.jpg',
        altText: 'T-shirt vue de face',
        position: 0,
        isPrimary: true,
      },
    ],
    attributes: { color: '#000000', size: 'M' },
  };
}

/** Réponse paginée publique (`ListPublicCatalogItemsResponseDto`). */
function makePublicListResponse(
  overrides: Partial<ListPublicCatalogItemsResponseDto> = {},
): ListPublicCatalogItemsResponseDto {
  return {
    items: [makePublicSummary()],
    nextCursor: null,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  svc: {
    listPublicBySlug: ReturnType<typeof vi.fn>;
    findPublicBySlugAndId: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    softDisable: ReturnType<typeof vi.fn>;
  };
  controller: CatalogItemsController;
}

function createHarness(): Harness {
  const svc = {
    listPublicBySlug: vi.fn(),
    findPublicBySlugAndId: vi.fn(),
    list: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDisable: vi.fn(),
  };
  const controller = new CatalogItemsController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('CatalogItemsController', () => {
  let h: Harness;

  beforeEach(() => {
    h = createHarness();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLIC — listPublicBySlug (@Public)
  // ══════════════════════════════════════════════════════════════════════════

  describe('listPublicBySlug', () => {
    it('happy path — items mappés + nextCursor', async () => {
      const expected = makePublicListResponse({
        items: [makePublicSummary(), makePublicSummary()],
        nextCursor: 'cursor-abc',
      });
      h.svc.listPublicBySlug.mockResolvedValue(expected);

      const result = await h.controller.listPublicBySlug(
        makePublicCtx(),
        ORG_SLUG,
        { featured: false, limit: 20 },
      );

      expect(h.svc.listPublicBySlug).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
      // Projection : 12 champs par article
      expect(Object.keys(result.items[0]).length).toBe(12);
    });

    it('empty list — items=[], nextCursor=null', async () => {
      h.svc.listPublicBySlug.mockResolvedValue({
        items: [],
        nextCursor: null,
      });

      const result = await h.controller.listPublicBySlug(
        makePublicCtx(),
        ORG_SLUG,
        { featured: false, limit: 20 },
      );

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });

    it('verify service called with (ctx, slug, query) — 3 args + références', async () => {
      h.svc.listPublicBySlug.mockResolvedValue(makePublicListResponse());
      const ctx = makePublicCtx();
      const query = {
        categoryCode: 'vetements',
        featured: true,
        tag: 'coton',
        limit: 10,
      };

      await h.controller.listPublicBySlug(ctx, ORG_SLUG, query);

      expect(h.svc.listPublicBySlug.mock.calls[0].length).toBe(3);
      expect(h.svc.listPublicBySlug.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.listPublicBySlug.mock.calls[0][1]).toBe(ORG_SLUG);
      expect(h.svc.listPublicBySlug.mock.calls[0][2]).toBe(query);
    });

    it('propage NotFoundException (marketplace.organization_not_found)', async () => {
      h.svc.listPublicBySlug.mockRejectedValue(
        new NotFoundException({
          code: 'marketplace.organization_not_found',
          message: 'Organisation introuvable',
        }),
      );

      try {
        await h.controller.listPublicBySlug(makePublicCtx(), 'ghost', {
          featured: false,
          limit: 20,
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.organization_not_found',
        });
      }
    });

    it('passthrough strict de `slug` et `query`', async () => {
      h.svc.listPublicBySlug.mockResolvedValue(makePublicListResponse());
      const customSlug = 'custom-slug-123';

      await h.controller.listPublicBySlug(makePublicCtx(), customSlug, {
        featured: false,
        limit: 10,
      });

      expect(h.svc.listPublicBySlug.mock.calls[0][1]).toBe(customSlug);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PUBLIC — findPublicBySlugAndId (@Public)
  // ══════════════════════════════════════════════════════════════════════════

  describe('findPublicBySlugAndId', () => {
    it('happy path — fiche + images + attributes', async () => {
      const expected = makePublicDetails();
      h.svc.findPublicBySlugAndId.mockResolvedValue(expected);

      const result = await h.controller.findPublicBySlugAndId(
        makePublicCtx(),
        ORG_SLUG,
        ITEM_SLUG,
      );

      expect(h.svc.findPublicBySlugAndId).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.images).toHaveLength(1);
      expect(result.images[0].isPrimary).toBe(true);
      expect(result.attributes).toEqual({ color: '#000000', size: 'M' });
      // Projection : 20 champs (summary 12 + details 8)
      expect(Object.keys(result).length).toBe(20);
    });

    it('verify service called with (ctx, slug, itemSlug) — 3 args + références', async () => {
      h.svc.findPublicBySlugAndId.mockResolvedValue(makePublicDetails());
      const ctx = makePublicCtx();

      await h.controller.findPublicBySlugAndId(ctx, ORG_SLUG, ITEM_SLUG);

      expect(h.svc.findPublicBySlugAndId.mock.calls[0].length).toBe(3);
      expect(h.svc.findPublicBySlugAndId.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.findPublicBySlugAndId.mock.calls[0][1]).toBe(ORG_SLUG);
      expect(h.svc.findPublicBySlugAndId.mock.calls[0][2]).toBe(ITEM_SLUG);
    });

    it('propage NotFoundException (marketplace.item_not_found)', async () => {
      h.svc.findPublicBySlugAndId.mockRejectedValue(
        new NotFoundException({
          code: 'marketplace.item_not_found',
          message: 'Article introuvable',
        }),
      );

      try {
        await h.controller.findPublicBySlugAndId(
          makePublicCtx(),
          ORG_SLUG,
          'ghost',
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.item_not_found',
        });
      }
    });

    it('passthrough strict de `slug` et `itemSlug`', async () => {
      h.svc.findPublicBySlugAndId.mockResolvedValue(makePublicDetails());

      await h.controller.findPublicBySlugAndId(
        makePublicCtx(),
        'custom-org',
        'custom-item',
      );

      expect(h.svc.findPublicBySlugAndId.mock.calls[0][1]).toBe('custom-org');
      expect(h.svc.findPublicBySlugAndId.mock.calls[0][2]).toBe('custom-item');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — list (GET /catalog-items)
  // ══════════════════════════════════════════════════════════════════════════

  describe('list', () => {
    it('happy path — items mappés + nextCursor', async () => {
      const expected = {
        items: [makeItemResponse()],
        nextCursor: 'cursor-abc',
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(makeCtx(), { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      // Projection admin : 22 champs
      expect(Object.keys(result.items[0]).length).toBe(22);
    });

    it('empty list — items=[]', async () => {
      h.svc.list.mockResolvedValue({ items: [], nextCursor: null });

      const result = await h.controller.list(makeCtx(), { limit: 50 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });

    it('verify service called with (ctx, query) — passthrough strict', async () => {
      h.svc.list.mockResolvedValue({ items: [], nextCursor: null });
      const ctx = makeCtx();
      const query = {
        limit: 100,
        kind: 'service' as const,
        isActive: true,
        search: 'consultation',
      };

      await h.controller.list(ctx, query);

      expect(h.svc.list.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.list.mock.calls[0][1]).toBe(query);
    });

    it('propage Error générique (DB crash)', async () => {
      h.svc.list.mockRejectedValue(new Error('DB connection failed'));

      await expect(h.controller.list(makeCtx(), { limit: 50 })).rejects.toThrow(
        'DB connection failed',
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — findById (GET /catalog-items/:id)
  // ══════════════════════════════════════════════════════════════════════════

  describe('findById', () => {
    it('happy path — retourne le DTO admin complet', async () => {
      const expected = makeItemResponse();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(makeCtx(), ITEM_ID);

      expect(h.svc.findById).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.id).toBe(ITEM_ID);
    });

    it('verify service called with (ctx, id) — 2 args + références', async () => {
      h.svc.findById.mockResolvedValue(makeItemResponse());
      const ctx = makeCtx();

      await h.controller.findById(ctx, ITEM_ID);

      expect(h.svc.findById.mock.calls[0].length).toBe(2);
      expect(h.svc.findById.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.findById.mock.calls[0][1]).toBe(ITEM_ID);
    });

    it('propage NotFoundException', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Article introuvable'),
      );

      await expect(h.controller.findById(makeCtx(), ITEM_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — create (POST /catalog-items)
  // ══════════════════════════════════════════════════════════════════════════

  describe('create', () => {
    const body: CreateCatalogItemDto = {
      kind: 'product',
      sku: 'NEW-SKU',
      name: 'Nouveau produit',
      unitPrice: '15.0000',
      currency: 'XAF',
      isActive: true,
    };

    it('happy path — retourne le DTO créé', async () => {
      const expected = makeItemResponse({
        sku: 'NEW-SKU',
        name: 'Nouveau produit',
        unitPrice: '15.0000',
      });
      h.svc.create.mockResolvedValue(expected);

      const result = await h.controller.create(makeCtx(), body);

      expect(h.svc.create).toHaveBeenCalledTimes(1);
      expect(result.sku).toBe('NEW-SKU');
      expect(result.name).toBe('Nouveau produit');
    });

    it('verify service called with (ctx, body) — 2 args + références', async () => {
      h.svc.create.mockResolvedValue(makeItemResponse());
      const ctx = makeCtx();

      await h.controller.create(ctx, body);

      expect(h.svc.create.mock.calls[0].length).toBe(2);
      expect(h.svc.create.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.create.mock.calls[0][1]).toBe(body);
    });

    it('propage ConflictException (sku collision 23505)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException({
          code: 'catalog_items.sku_taken',
          message: 'SKU déjà utilisé',
        }),
      );

      try {
        await h.controller.create(makeCtx(), body);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'catalog_items.sku_taken',
        });
      }
    });

    it('propage ConflictException (FK invalide 23503)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException({
          code: 'catalog_items.currency_invalid',
          message: 'Devise invalide',
        }),
      );

      await expect(h.controller.create(makeCtx(), body)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage ForbiddenException (permission absente)', async () => {
      h.svc.create.mockRejectedValue(
        new ForbiddenException('marketplace.write absente'),
      );

      await expect(h.controller.create(makeCtx(), body)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — update (PATCH /catalog-items/:id)
  // ══════════════════════════════════════════════════════════════════════════

  describe('update', () => {
    const body: UpdateCatalogItemDto = {
      unitPrice: '20.0000',
    };

    it('happy path — retourne le DTO mis à jour', async () => {
      const expected = makeItemResponse({ unitPrice: '20.0000' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(makeCtx(), ITEM_ID, body);

      expect(h.svc.update).toHaveBeenCalledTimes(1);
      expect(result.unitPrice).toBe('20.0000');
    });

    it('verify service called with (ctx, id, body) — 3 args + références', async () => {
      h.svc.update.mockResolvedValue(makeItemResponse());
      const ctx = makeCtx();

      await h.controller.update(ctx, ITEM_ID, body);

      expect(h.svc.update.mock.calls[0].length).toBe(3);
      expect(h.svc.update.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.update.mock.calls[0][1]).toBe(ITEM_ID);
      expect(h.svc.update.mock.calls[0][2]).toBe(body);
    });

    it('propage NotFoundException', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Article introuvable'),
      );

      await expect(
        h.controller.update(makeCtx(), ITEM_ID, body),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (sku collision 23505)', async () => {
      h.svc.update.mockRejectedValue(
        new ConflictException({
          code: 'catalog_items.sku_taken',
          message: 'SKU déjà utilisé',
        }),
      );

      await expect(
        h.controller.update(makeCtx(), ITEM_ID, { sku: 'TAKEN' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ADMIN — softDisable (DELETE /catalog-items/:id)
  // ══════════════════════════════════════════════════════════════════════════

  describe('softDisable', () => {
    it('happy path — retourne void (204 côté HTTP)', async () => {
      h.svc.softDisable.mockResolvedValue(undefined);

      const result = await h.controller.softDisable(makeCtx(), ITEM_ID);

      expect(h.svc.softDisable).toHaveBeenCalledTimes(1);
      expect(result).toBeUndefined();
    });

    it('verify service called with (ctx, id) — 2 args + références', async () => {
      h.svc.softDisable.mockResolvedValue(undefined);
      const ctx = makeCtx();

      await h.controller.softDisable(ctx, ITEM_ID);

      expect(h.svc.softDisable.mock.calls[0].length).toBe(2);
      expect(h.svc.softDisable.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.softDisable.mock.calls[0][1]).toBe(ITEM_ID);
    });

    it('propage NotFoundException', async () => {
      h.svc.softDisable.mockRejectedValue(
        new NotFoundException('Article introuvable'),
      );

      await expect(
        h.controller.softDisable(makeCtx(), ITEM_ID),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (already disabled)', async () => {
      h.svc.softDisable.mockRejectedValue(
        new ConflictException({
          code: 'catalog_items.already_disabled',
          message: 'Déjà désactivé',
        }),
      );

      try {
        await h.controller.softDisable(makeCtx(), ITEM_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'catalog_items.already_disabled',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Metadata — routing + guards + http code
  // ══════════════════════════════════════════════════════════════════════════

  describe('metadata — @Public + @RequirePermission + @HttpCode', () => {
    it('listPublicBySlug : @Public() présent', () => {
      const isPublic = Reflect.getMetadata(
        'isPublic',
        CatalogItemsController.prototype.listPublicBySlug,
      );
      expect(isPublic).toBeTruthy();
    });

    it('findPublicBySlugAndId : @Public() présent', () => {
      const isPublic = Reflect.getMetadata(
        'isPublic',
        CatalogItemsController.prototype.findPublicBySlugAndId,
      );
      expect(isPublic).toBeTruthy();
    });

    it('list : @RequirePermission(MARKETPLACE_READ)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CatalogItemsController.prototype.list,
      );
      expect(perm).toEqual(['marketplace.read']);
    });

    it('findById : @RequirePermission(MARKETPLACE_READ)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CatalogItemsController.prototype.findById,
      );
      expect(perm).toEqual(['marketplace.read']);
    });

    it('create : @RequirePermission(MARKETPLACE_WRITE)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CatalogItemsController.prototype.create,
      );
      expect(perm).toEqual(['marketplace.write']);
    });

    it('update : @RequirePermission(MARKETPLACE_WRITE)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CatalogItemsController.prototype.update,
      );
      expect(perm).toEqual(['marketplace.write']);
    });

    it('softDisable : @RequirePermission(MARKETPLACE_WRITE) + @HttpCode(204)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        CatalogItemsController.prototype.softDisable,
      );
      expect(perm).toEqual(['marketplace.write']);

      const httpCode = Reflect.getMetadata(
        '__httpCode__',
        CatalogItemsController.prototype.softDisable,
      );
      expect(httpCode).toBe(204);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Anti-régression
  // ══════════════════════════════════════════════════════════════════════════

  describe('anti-régression', () => {
    it('aucune méthode n’a de @UseGuards local (guards globaux)', () => {
      const methods = [
        'listPublicBySlug',
        'findPublicBySlugAndId',
        'list',
        'findById',
        'create',
        'update',
        'softDisable',
      ] as const;

      for (const m of methods) {
        const guards = Reflect.getMetadata(
          'guards',
          CatalogItemsController.prototype[m],
        );
        expect(guards).toBeUndefined();
      }
    });

    it('les 2 routes publiques ne sont PAS @RequirePermission', () => {
      const publicMethods = [
        'listPublicBySlug',
        'findPublicBySlugAndId',
      ] as const;

      for (const m of publicMethods) {
        const perm = Reflect.getMetadata(
          PERMISSION_METADATA_KEY,
          CatalogItemsController.prototype[m],
        );
        expect(perm).toBeUndefined();
      }
    });

    it('les 5 routes admin ne sont PAS @Public()', () => {
      const adminMethods = [
        'list',
        'findById',
        'create',
        'update',
        'softDisable',
      ] as const;

      for (const m of adminMethods) {
        const isPublic = Reflect.getMetadata(
          'isPublic',
          CatalogItemsController.prototype[m],
        );
        expect(isPublic).toBeUndefined();
      }
    });
  });
});
