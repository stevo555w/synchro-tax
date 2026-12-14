/**
 * Rôle : Tests unitaires du `ImagesController` — **7 endpoints**
 * (aucun public, tous admin org-scoped), galerie multi-images par
 * article.
 *
 * ⚠️ **Périmètre — 7 endpoints (aucun public)** :
 *
 *    | Verbe  | Route                                                                  | Méthode service  | Permission          | Code HTTP |
 *    |---|---|---|---|---|
 *    | `GET`    | `/v1/marketplace/catalog-items/:itemId/images`                         | `listForItem`    | `marketplace.read`  | 200       |
 *    | `POST`   | `/v1/marketplace/catalog-items/:itemId/images`                         | `create`         | `marketplace.write` | 201       |
 *    | `PUT`    | `/v1/marketplace/catalog-items/:itemId/images/reorder`                 | `reorder`        | `marketplace.write` | 200       |
 *    | `GET`    | `/v1/marketplace/catalog-items/:itemId/images/:id`                     | `findById`       | `marketplace.read`  | 200       |
 *    | `PATCH`  | `/v1/marketplace/catalog-items/:itemId/images/:id`                     | `update`         | `marketplace.write` | 200       |
 *    | `DELETE` | `/v1/marketplace/catalog-items/:itemId/images/:id`                     | `delete`         | `marketplace.write` | **204**   |
 *    | `POST`   | `/v1/marketplace/catalog-items/:itemId/images/:id/primary`             | `setPrimary`     | `marketplace.write` | **200**   |
 *
 * ⚠️ **Deux `@HttpCode` EXPLICITES à vérifier** :
 *    - `delete` → `@HttpCode(204)` (voit le service retourner `void`).
 *    - `setPrimary` → `@HttpCode(200)` (POST action idempotente, PAS
 *      201 — pas de ressource créée).
 *
 * ⚠️ **Stratégie — instanciation directe** — `new ImagesController(mockSvc)`
 *    sans `Test.createTestingModule` ni `supertest`. Justification :
 *      - Les guards (`SessionGuard`, `OrganizationGuard`,
 *        `PermissionsGuard`) sont `APP_GUARD` globaux — les tester ici
 *        dupliquerait leur couverture.
 *      - Les pipes (`ZodValidationPipe`, `ParseUUIDPipe`) sont testés
 *        dans leurs specs dédiées. Les bodies passés ici sont déjà
 *        validés.
 *      - Aucune latence HTTP — les ~45 tests s'exécutent en < 100 ms.
 *
 * ⚠️ **Harness — 7 méthodes service mockées** :
 *
 *    | Méthode | Utilisé par |
 *    |---|---|
 *    | `listForItem` | GET /images |
 *    | `create` | POST /images |
 *    | `reorder` | PUT /images/reorder |
 *    | `findById` | GET /images/:id |
 *    | `update` | PATCH /images/:id |
 *    | `delete` | DELETE /images/:id |
 *    | `setPrimary` | POST /images/:id/primary |
 *
 * ⚠️ **Couverture exhaustive — ~45 tests** :
 *
 *    **`listForItem` (4 tests)** :
 *    - happy path (items mappés, tri position ASC)
 *    - empty list (`items: []` — article sans image OU inconnu)
 *    - verify service called with (ctx, itemId) — 2 args + références
 *    - propage Error générique (DB crash)
 *
 *    **`create` (5 tests)** :
 *    - happy path (201 + DTO créé)
 *    - verify service called with (ctx, itemId, body) — 3 args
 *    - propage NotFoundException (`catalog_items.not_found` — FK 23503)
 *    - propage ConflictException (`images.position_taken` — 23505)
 *    - propage ConflictException (`images.primary_already_set` — 23505)
 *
 *    **`reorder` (5 tests)** :
 *    - happy path (200 + galerie complète)
 *    - verify service called with (ctx, itemId, body) — 3 args
 *    - propage NotFoundException (`images.not_found` — un ID absent)
 *    - propage ConflictException (`images.position_taken` — 409 au COMMIT)
 *    - propage BadRequestException (Zod — items vide ou dupliqué)
 *
 *    **`findById` (3 tests)** :
 *    - happy path (DTO complet)
 *    - verify service called with (ctx, id) — 2 args
 *    - propage NotFoundException (`images.not_found`)
 *
 *    **`update` (4 tests)** :
 *    - happy path (DTO mis à jour)
 *    - verify service called with (ctx, id, body) — 3 args
 *    - propage NotFoundException (`images.not_found`)
 *    - propage ConflictException (`images.position_taken` — 23505)
 *
 *    **`delete` (4 tests)** :
 *    - happy path → void (204 côté HTTP)
 *    - verify service called with (ctx, id) — 2 args
 *    - propage NotFoundException (`images.not_found`)
 *    - passthrough strict de `id`
 *
 *    **`setPrimary` (5 tests)** :
 *    - happy path (galerie complète retournée)
 *    - verify service called with (ctx, itemId, imageId) — 3 args
 *    - propage NotFoundException (`images.not_found` — image hors article)
 *    - idempotent — image déjà primaire → galerie inchangée
 *    - galerie complète (pas juste l'image promue)
 *
 *    **Metadata — permissions + http codes (9 tests)** :
 *    - 7 endpoints : permissions correctes (READ vs WRITE)
 *    - `delete` : `@HttpCode(204)` explicite
 *    - `setPrimary` : `@HttpCode(200)` explicite (PAS 201)
 *    - Aucun endpoint n'est `@Public()`
 *
 *    **Anti-régression (3 tests)** :
 *    - Aucune méthode n'a de `@UseGuards` local
 *    - Aucune méthode n'est `@Public()`
 *    - Toutes les méthodes ont `@RequirePermission`
 *
 * Dépend de :
 *   - `apps/api/src/features/marketplace/catalog-items/images/images.controller.ts`
 *   - `apps/api/src/features/marketplace/catalog-items/images/images.service.ts`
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
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import type {
  CreateImageDto,
  ImageResponse,
  ListImagesResponseDto,
  ReorderImagesDto,
  UpdateImageDto,
} from './images.dto';
import { ImagesController } from './images.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';
const IMG_ID = '44444444-4444-4444-8444-444444444444';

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

/** Row image complète (`ImageResponse`) — 10 champs. */
function makeImage(overrides: Partial<ImageResponse> = {}): ImageResponse {
  return {
    id: IMG_ID,
    organizationId: ORG_ID,
    catalogItemId: ITEM_ID,
    url: 'https://cdn.guc.cm/items/tshirt-noir-1.jpg',
    altText: 'T-shirt coton noir vue de face',
    position: 0,
    isPrimary: false,
    width: 800,
    height: 800,
    createdAt: '2026-01-15T08:00:00.000Z',
    ...overrides,
  };
}

/** Réponse galerie (`ListImagesResponseDto`). */
function makeListResponse(
  overrides: Partial<ListImagesResponseDto> = {},
): ListImagesResponseDto {
  return {
    items: [makeImage()],
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  svc: {
    listForItem: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    reorder: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    setPrimary: ReturnType<typeof vi.fn>;
  };
  controller: ImagesController;
}

function createHarness(): Harness {
  const svc = {
    listForItem: vi.fn(),
    create: vi.fn(),
    reorder: vi.fn(),
    findById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    setPrimary: vi.fn(),
  };
  const controller = new ImagesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('ImagesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // listForItem (GET /images)
  // ══════════════════════════════════════════════════════════════════════════

  describe('listForItem', () => {
    it('happy path — items mappés (galerie complète)', async () => {
      const expected = makeListResponse({
        items: [
          makeImage({ id: 'img-1', position: 0 }),
          makeImage({ id: 'img-2', position: 1 }),
          makeImage({ id: 'img-3', position: 2 }),
        ],
      });
      h.svc.listForItem.mockResolvedValue(expected);

      const result = await h.controller.listForItem(ctx, ITEM_ID);

      expect(h.svc.listForItem).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.items).toHaveLength(3);
      // Vérifie l'ordre (position ASC)
      expect(result.items.map((i) => i.position)).toEqual([0, 1, 2]);
      // Projection : 10 champs par image
      expect(Object.keys(result.items[0]).length).toBe(10);
    });

    it('empty list — items=[] (article sans image ou inconnu)', async () => {
      h.svc.listForItem.mockResolvedValue({ items: [] });

      const result = await h.controller.listForItem(ctx, ITEM_ID);

      expect(result.items).toEqual([]);
      // Sémantique « liste vide = aucune image », pas 404
    });

    it('verify service called with (ctx, itemId) — 2 args + références', async () => {
      h.svc.listForItem.mockResolvedValue(makeListResponse());

      await h.controller.listForItem(ctx, ITEM_ID);

      expect(h.svc.listForItem.mock.calls[0].length).toBe(2);
      expect(h.svc.listForItem.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.listForItem.mock.calls[0][1]).toBe(ITEM_ID);
    });

    it('propage Error générique (DB crash)', async () => {
      h.svc.listForItem.mockRejectedValue(new Error('DB connection failed'));

      await expect(h.controller.listForItem(ctx, ITEM_ID)).rejects.toThrow(
        'DB connection failed',
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // create (POST /images)
  // ══════════════════════════════════════════════════════════════════════════

  describe('create', () => {
    const body: CreateImageDto = {
      url: 'https://cdn.guc.cm/items/new.jpg',
      position: 2,
    };

    it('happy path — retourne le DTO créé', async () => {
      const expected = makeImage({
        url: 'https://cdn.guc.cm/items/new.jpg',
        position: 2,
      });
      h.svc.create.mockResolvedValue(expected);

      const result = await h.controller.create(ctx, ITEM_ID, body);

      expect(h.svc.create).toHaveBeenCalledTimes(1);
      expect(result.url).toBe('https://cdn.guc.cm/items/new.jpg');
      expect(result.position).toBe(2);
    });

    it('verify service called with (ctx, itemId, body) — 3 args', async () => {
      h.svc.create.mockResolvedValue(makeImage());

      await h.controller.create(ctx, ITEM_ID, body);

      expect(h.svc.create.mock.calls[0].length).toBe(3);
      expect(h.svc.create.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.create.mock.calls[0][1]).toBe(ITEM_ID);
      expect(h.svc.create.mock.calls[0][2]).toBe(body);
    });

    it('propage NotFoundException (catalog_items.not_found — FK 23503)', async () => {
      h.svc.create.mockRejectedValue(
        new NotFoundException({
          code: 'catalog_items.not_found',
          message: 'Article introuvable',
        }),
      );

      try {
        await h.controller.create(ctx, 'ghost-item', body);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'catalog_items.not_found',
        });
      }
    });

    it('propage ConflictException (images.position_taken — 23505)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException({
          code: 'images.position_taken',
          message: 'Position déjà occupée',
        }),
      );

      try {
        await h.controller.create(ctx, ITEM_ID, body);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'images.position_taken',
        });
      }
    });

    it('propage ConflictException (images.primary_already_set — 23505)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException({
          code: 'images.primary_already_set',
          message: 'Primaire déjà définie',
        }),
      );

      try {
        await h.controller.create(ctx, ITEM_ID, {
          ...body,
          isPrimary: true,
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'images.primary_already_set',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // reorder (PUT /images/reorder)
  // ══════════════════════════════════════════════════════════════════════════

  describe('reorder', () => {
    const body: ReorderImagesDto = {
      items: [
        { id: 'img-1', position: 0 },
        { id: 'img-2', position: 1 },
      ],
    };

    it('happy path — retourne la galerie complète réordonnée', async () => {
      const expected = makeListResponse({
        items: [
          makeImage({ id: 'img-1', position: 0 }),
          makeImage({ id: 'img-2', position: 1 }),
        ],
      });
      h.svc.reorder.mockResolvedValue(expected);

      const result = await h.controller.reorder(ctx, ITEM_ID, body);

      expect(h.svc.reorder).toHaveBeenCalledTimes(1);
      expect(result.items).toHaveLength(2);
      expect(result.items[0].id).toBe('img-1');
      expect(result.items[1].id).toBe('img-2');
    });

    it('verify service called with (ctx, itemId, body) — 3 args', async () => {
      h.svc.reorder.mockResolvedValue(makeListResponse());

      await h.controller.reorder(ctx, ITEM_ID, body);

      expect(h.svc.reorder.mock.calls[0].length).toBe(3);
      expect(h.svc.reorder.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.reorder.mock.calls[0][1]).toBe(ITEM_ID);
      expect(h.svc.reorder.mock.calls[0][2]).toBe(body);
    });

    it('propage NotFoundException (images.not_found — un ID absent)', async () => {
      h.svc.reorder.mockRejectedValue(
        new NotFoundException({
          code: 'images.not_found',
          message: 'Image introuvable dans l’article',
        }),
      );

      try {
        await h.controller.reorder(ctx, ITEM_ID, {
          items: [{ id: 'ghost', position: 0 }],
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'images.not_found',
        });
      }
    });

    it('propage ConflictException (images.position_taken — 409 au COMMIT)', async () => {
      h.svc.reorder.mockRejectedValue(
        new ConflictException({
          code: 'images.position_taken',
          message: 'Position occupée par une image hors requête',
        }),
      );

      try {
        await h.controller.reorder(ctx, ITEM_ID, body);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'images.position_taken',
        });
      }
    });

    it('propage BadRequestException (Zod — items vide ou dupliqué)', async () => {
      h.svc.reorder.mockRejectedValue(
        new BadRequestException('Les IDs doivent être uniques'),
      );

      await expect(h.controller.reorder(ctx, ITEM_ID, body)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // findById (GET /images/:id)
  // ══════════════════════════════════════════════════════════════════════════

  describe('findById', () => {
    it('happy path — retourne le DTO complet', async () => {
      const expected = makeImage();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, ITEM_ID, IMG_ID);

      expect(h.svc.findById).toHaveBeenCalledTimes(1);
      expect(result).toBe(expected);
      expect(result.id).toBe(IMG_ID);
    });

    it('verify service called with (ctx, id) — 2 args + références', async () => {
      h.svc.findById.mockResolvedValue(makeImage());

      await h.controller.findById(ctx, ITEM_ID, IMG_ID);

      // Note : le controller ignore `_catalogItemId` (path décoratif).
      // Le service reçoit (ctx, id) — 2 args seulement.
      expect(h.svc.findById.mock.calls[0].length).toBe(2);
      expect(h.svc.findById.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.findById.mock.calls[0][1]).toBe(IMG_ID);
    });

    it('propage NotFoundException (images.not_found)', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException({
          code: 'images.not_found',
          message: 'Image introuvable',
        }),
      );

      try {
        await h.controller.findById(ctx, ITEM_ID, 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'images.not_found',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // update (PATCH /images/:id)
  // ══════════════════════════════════════════════════════════════════════════

  describe('update', () => {
    const body: UpdateImageDto = {
      position: 5,
    };

    it('happy path — retourne le DTO mis à jour', async () => {
      const expected = makeImage({ position: 5 });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, ITEM_ID, IMG_ID, body);

      expect(h.svc.update).toHaveBeenCalledTimes(1);
      expect(result.position).toBe(5);
    });

    it('verify service called with (ctx, id, body) — 3 args', async () => {
      h.svc.update.mockResolvedValue(makeImage());

      await h.controller.update(ctx, ITEM_ID, IMG_ID, body);

      // Le controller ignore `_catalogItemId` (path décoratif).
      // Le service reçoit (ctx, id, body) — 3 args.
      expect(h.svc.update.mock.calls[0].length).toBe(3);
      expect(h.svc.update.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.update.mock.calls[0][1]).toBe(IMG_ID);
      expect(h.svc.update.mock.calls[0][2]).toBe(body);
    });

    it('propage NotFoundException (images.not_found)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException({
          code: 'images.not_found',
          message: 'Image introuvable',
        }),
      );

      await expect(
        h.controller.update(ctx, ITEM_ID, 'ghost', body),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (images.position_taken — 23505)', async () => {
      h.svc.update.mockRejectedValue(
        new ConflictException({
          code: 'images.position_taken',
          message: 'Position déjà occupée',
        }),
      );

      try {
        await h.controller.update(ctx, ITEM_ID, IMG_ID, { position: 0 });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'images.position_taken',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // delete (DELETE /images/:id)
  // ══════════════════════════════════════════════════════════════════════════

  describe('delete', () => {
    it('happy path — retourne void (204 côté HTTP)', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      const result = await h.controller.delete(ctx, ITEM_ID, IMG_ID);

      expect(h.svc.delete).toHaveBeenCalledTimes(1);
      expect(result).toBeUndefined();
    });

    it('verify service called with (ctx, id) — 2 args', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      await h.controller.delete(ctx, ITEM_ID, IMG_ID);

      // Le controller ignore `_catalogItemId` (path décoratif).
      expect(h.svc.delete.mock.calls[0].length).toBe(2);
      expect(h.svc.delete.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.delete.mock.calls[0][1]).toBe(IMG_ID);
    });

    it('propage NotFoundException (images.not_found)', async () => {
      h.svc.delete.mockRejectedValue(
        new NotFoundException({
          code: 'images.not_found',
          message: 'Image introuvable',
        }),
      );

      try {
        await h.controller.delete(ctx, ITEM_ID, 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'images.not_found',
        });
      }
    });

    it('passthrough strict de `id`', async () => {
      h.svc.delete.mockResolvedValue(undefined);
      const customId = '00000000-0000-4000-8000-000000000aaa';

      await h.controller.delete(ctx, ITEM_ID, customId);

      expect(h.svc.delete.mock.calls[0][1]).toBe(customId);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // setPrimary (POST /images/:id/primary)
  // ══════════════════════════════════════════════════════════════════════════

  describe('setPrimary', () => {
    it('happy path — retourne la galerie complète en état final', async () => {
      const expected = makeListResponse({
        items: [
          makeImage({ id: 'img-1', isPrimary: false }),
          makeImage({ id: 'img-2', isPrimary: true }),
        ],
      });
      h.svc.setPrimary.mockResolvedValue(expected);

      const result = await h.controller.setPrimary(ctx, ITEM_ID, 'img-2');

      expect(h.svc.setPrimary).toHaveBeenCalledTimes(1);
      // Galerie complète (pas juste l'image promue)
      expect(result.items).toHaveLength(2);
      expect(result.items[0].isPrimary).toBe(false); // ancienne primaire
      expect(result.items[1].isPrimary).toBe(true); // nouvelle primaire
    });

    it('verify service called with (ctx, itemId, imageId) — 3 args', async () => {
      h.svc.setPrimary.mockResolvedValue(makeListResponse());

      await h.controller.setPrimary(ctx, ITEM_ID, IMG_ID);

      expect(h.svc.setPrimary.mock.calls[0].length).toBe(3);
      expect(h.svc.setPrimary.mock.calls[0][0]).toBe(ctx);
      expect(h.svc.setPrimary.mock.calls[0][1]).toBe(ITEM_ID);
      expect(h.svc.setPrimary.mock.calls[0][2]).toBe(IMG_ID);
    });

    it('propage NotFoundException (images.not_found — image hors article)', async () => {
      h.svc.setPrimary.mockRejectedValue(
        new NotFoundException({
          code: 'images.not_found',
          message: 'Image n’appartient pas à l’article',
        }),
      );

      try {
        await h.controller.setPrimary(ctx, ITEM_ID, 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'images.not_found',
        });
      }
    });

    it('idempotent — image déjà primaire → galerie inchangée', async () => {
      // Le service est idempotent : si l'image cible est déjà primaire,
      // le repo exclut l'imageId du SET de désactivation → no-op.
      const unchanged = makeListResponse({
        items: [
          makeImage({ id: 'img-1', isPrimary: false }),
          makeImage({ id: 'img-2', isPrimary: true }),
        ],
      });
      h.svc.setPrimary.mockResolvedValue(unchanged);

      const result = await h.controller.setPrimary(ctx, ITEM_ID, 'img-2');

      // Galerie inchangée — img-2 toujours primaire
      expect(result.items[1].isPrimary).toBe(true);
      expect(h.svc.setPrimary).toHaveBeenCalledTimes(1);
    });

    it('galerie complète retournée (ancienne + nouvelle primaire)', async () => {
      const expected = makeListResponse({
        items: [
          makeImage({ id: 'img-1', isPrimary: false }),
          makeImage({ id: 'img-2', isPrimary: false }),
          makeImage({ id: 'img-3', isPrimary: true }),
        ],
      });
      h.svc.setPrimary.mockResolvedValue(expected);

      const result = await h.controller.setPrimary(ctx, ITEM_ID, 'img-3');

      // 3 images : 2 non-primaires + 1 primaire
      expect(result.items).toHaveLength(3);
      expect(result.items.filter((i) => i.isPrimary)).toHaveLength(1);
      expect(result.items[2].id).toBe('img-3');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Metadata — permissions + http codes
  // ══════════════════════════════════════════════════════════════════════════

  describe('metadata — @RequirePermission + @HttpCode', () => {
    it('listForItem : @RequirePermission(marketplace.read)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        ImagesController.prototype.listForItem,
      );
      expect(perm).toEqual(['marketplace.read']);
    });

    it('create : @RequirePermission(marketplace.write)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        ImagesController.prototype.create,
      );
      expect(perm).toEqual(['marketplace.write']);
    });

    it('reorder : @RequirePermission(marketplace.write)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        ImagesController.prototype.reorder,
      );
      expect(perm).toEqual(['marketplace.write']);
    });

    it('findById : @RequirePermission(marketplace.read)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        ImagesController.prototype.findById,
      );
      expect(perm).toEqual(['marketplace.read']);
    });

    it('update : @RequirePermission(marketplace.write)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        ImagesController.prototype.update,
      );
      expect(perm).toEqual(['marketplace.write']);
    });

    it('delete : @RequirePermission(marketplace.write) + @HttpCode(204)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        ImagesController.prototype.delete,
      );
      expect(perm).toEqual(['marketplace.write']);

      const httpCode = Reflect.getMetadata(
        '__httpCode__',
        ImagesController.prototype.delete,
      );
      expect(httpCode).toBe(204);
    });

    it('setPrimary : @RequirePermission(marketplace.write) + @HttpCode(200)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        ImagesController.prototype.setPrimary,
      );
      expect(perm).toEqual(['marketplace.write']);

      // ⚠️ POST mais @HttpCode(200) — c'est une action idempotente,
      // PAS une création (le défaut NestJS serait 201).
      const httpCode = Reflect.getMetadata(
        '__httpCode__',
        ImagesController.prototype.setPrimary,
      );
      expect(httpCode).toBe(200);
    });

    it('aucun endpoint n’est @Public() — galerie admin-only', () => {
      const methods = [
        'listForItem',
        'create',
        'reorder',
        'findById',
        'update',
        'delete',
        'setPrimary',
      ] as const;

      for (const m of methods) {
        const isPublic = Reflect.getMetadata(
          'isPublic',
          ImagesController.prototype[m],
        );
        expect(isPublic).toBeUndefined();
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Anti-régression
  // ══════════════════════════════════════════════════════════════════════════

  describe('anti-régression', () => {
    const allMethods = [
      'listForItem',
      'create',
      'reorder',
      'findById',
      'update',
      'delete',
      'setPrimary',
    ] as const;

    it('aucune méthode n’a de @UseGuards local (guards globaux)', () => {
      for (const m of allMethods) {
        const guards = Reflect.getMetadata(
          'guards',
          ImagesController.prototype[m],
        );
        expect(guards).toBeUndefined();
      }
    });

    it('toutes les méthodes ont @RequirePermission (pas de route non protégée)', () => {
      for (const m of allMethods) {
        const perm = Reflect.getMetadata(
          PERMISSION_METADATA_KEY,
          ImagesController.prototype[m],
        );
        expect(perm).toBeDefined();
        expect(Array.isArray(perm)).toBe(true);
        expect((perm as string[]).length).toBeGreaterThan(0);
      }
    });

    it('setPrimary n’est PAS @HttpCode(201) — c’est une action, pas une création', () => {
      // Vérification défensive : si quelqu'un retire le @HttpCode(200),
      // NestJS retombe sur 201 par défaut pour un POST — ce qui serait
      // trompeur (aucune ressource créée).
      const httpCode = Reflect.getMetadata(
        '__httpCode__',
        ImagesController.prototype.setPrimary,
      );
      expect(httpCode).not.toBe(201);
      expect(httpCode).toBe(200);
    });
  });
});
