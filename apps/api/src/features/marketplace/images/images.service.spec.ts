/**
 * Rôle : Tests unitaires de `ImagesService`. Le repo est mocké via
 * `vi.fn()` — aucune connexion DB.
 *
 * Périmètre :
 *   - 7 méthodes publiques couvertes
 *   - 3 helpers purs testés indirectement (`toTenantCtx`,
 *     `requireOrgId`, `toImageResponse`)
 *   - 2 codes d'erreur vérifiés (`images.not_found`,
 *     `catalog_items.not_found` via 23503 filtre)
 *
 * Couverture exhaustive :
 *   - `findById` : happy, 404
 *   - `listForItem` : happy (N images triées), vide
 *   - `create` : happy, 500 si orgId null, 23505 propagé, 23503 propagé
 *   - `update` : happy, body vide, 404, 23505 propagé
 *   - `delete` : happy (void), 404
 *   - `setPrimary` : happy (2 SELECT + 1 transaction), pré-check 404,
 *     ordre list→setPrimary→list
 *   - `reorder` : happy (1 SELECT + 1 transaction), pré-check 404 si
 *     un id missing, ordre list→reorder
 *   - Anti-régression (4) : pas de softDisable (hard delete),
 *     `isPrimary` exclu du DTO update, `catalogItemId`+`organizationId`
 *     exclus du DTO create, pré-check listForItem AVANT setPrimary+reorder
 *
 * Total : 24 tests.
 *
 * Dépend de :
 *   - `./images.service.ts`
 *   - `./images.repository.ts` (type `ImageRow`)
 *   - `./images.dto.ts` (types `CreateImageDto`, `UpdateImageDto`,
 *     `ReorderImagesDto`)
 *   - vitest
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll`
 *   - `0024_organization_marketplace`
 */

import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { ImagesService } from './images.service';
import type { ImageRow, ImagesRepository } from './images.repository';
import type {
  CreateImageDto,
  ReorderImagesDto,
  UpdateImageDto,
} from './images.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';
const IMG_ID = '44444444-4444-4444-8444-444444444444';
const IMG2_ID = '55555555-5555-4555-8555-555555555555';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationIds: [ORG_ID],
    organizationId: ORG_ID,
    permissions: new Set(['marketplace.read', 'marketplace.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(overrides: Partial<ImageRow> = {}): ImageRow {
  return {
    id: IMG_ID,
    organizationId: ORG_ID,
    catalogItemId: ITEM_ID,
    url: 'https://cdn.guc.cm/items/tshirt-1.jpg',
    altText: 'T-shirt vue de face',
    position: 0,
    isPrimary: false,
    width: 800,
    height: 800,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    listForItem: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    setPrimary: ReturnType<typeof vi.fn>;
    reorder: ReturnType<typeof vi.fn>;
  };
  service: ImagesService;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    listForItem: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    setPrimary: vi.fn(),
    reorder: vi.fn(),
  };
  const service = new ImagesService(repo as unknown as ImagesRepository);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('ImagesService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('happy path : mappe les 10 champs (date ISO)', async () => {
      h.repo.findById.mockResolvedValue(makeRow());

      const result = await h.service.findById(ctx, IMG_ID);

      expect(h.repo.findById).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        IMG_ID,
      );
      expect(result.id).toBe(IMG_ID);
      expect(result.organizationId).toBe(ORG_ID);
      expect(result.catalogItemId).toBe(ITEM_ID);
      expect(result.url).toBe('https://cdn.guc.cm/items/tshirt-1.jpg');
      expect(result.altText).toBe('T-shirt vue de face');
      expect(result.position).toBe(0);
      expect(result.isPrimary).toBe(false);
      expect(result.width).toBe(800);
      expect(result.height).toBe(800);
      expect(result.createdAt).toBe('2026-01-15T08:00:00.000Z');
    });

    it('404 avec code images.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);

      try {
        await h.service.findById(ctx, 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        const res = (err as NotFoundException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.code).toBe('images.not_found');
        expect(res.status).toBe(404);
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listForItem
  // ──────────────────────────────────────────────────────────────────────

  describe('listForItem', () => {
    it('happy path : galerie triée retournée', async () => {
      h.repo.listForItem.mockResolvedValue([
        makeRow({ id: IMG_ID, position: 0, isPrimary: true }),
        makeRow({ id: IMG2_ID, position: 1 }),
      ]);

      const result = await h.service.listForItem(ctx, ITEM_ID);

      expect(h.repo.listForItem).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        ITEM_ID,
      );
      expect(result.items).toHaveLength(2);
      expect(result.items[0].id).toBe(IMG_ID);
      expect(result.items[1].id).toBe(IMG2_ID);
    });

    it('vide : items=[]', async () => {
      h.repo.listForItem.mockResolvedValue([]);
      const result = await h.service.listForItem(ctx, ITEM_ID);
      expect(result.items).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create — requireOrgId
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const dto: CreateImageDto = {
      url: 'https://cdn.guc.cm/items/new.jpg',
      position: 2,
    };

    it('happy path : délègue au repo avec organizationId explicite', async () => {
      h.repo.create.mockResolvedValue(
        makeRow({ url: 'https://cdn.guc.cm/items/new.jpg', position: 2 }),
      );

      const result = await h.service.create(ctx, ITEM_ID, dto);

      expect(h.repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        ORG_ID,
        ITEM_ID,
        dto,
      );
      expect(result.position).toBe(2);
    });

    it('500 si organizationId absent (bug câblage)', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;

      await expect(h.service.create(badCtx, ITEM_ID, dto)).rejects.toThrow(
        InternalServerErrorException,
      );
      expect(h.repo.create).not.toHaveBeenCalled();
    });

    it('23505 propagé (position taken) — mappé en 409 par le filtre global', async () => {
      const err = new Error('duplicate key') as Error & { code: string };
      err.code = '23505';
      h.repo.create.mockRejectedValue(err);

      await expect(h.service.create(ctx, ITEM_ID, dto)).rejects.toThrow(
        'duplicate key',
      );
    });

    it('23503 propagé (item not found) — mappé en 404 par le filtre global', async () => {
      const err = new Error('foreign key violation') as Error & {
        code: string;
      };
      err.code = '23503';
      h.repo.create.mockRejectedValue(err);

      await expect(h.service.create(ctx, ITEM_ID, dto)).rejects.toThrow(
        'foreign key violation',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update — pas de requireOrgId
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : passe le dto au repo et mappe la row', async () => {
      h.repo.update.mockResolvedValue(makeRow({ altText: 'Nouveau texte' }));

      const dto: UpdateImageDto = { altText: 'Nouveau texte' };
      const result = await h.service.update(ctx, IMG_ID, dto);

      expect(h.repo.update).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        IMG_ID,
        dto,
      );
      expect(result.altText).toBe('Nouveau texte');
    });

    it('body vide → findById via repo update (état courant)', async () => {
      h.repo.update.mockResolvedValue(makeRow());

      const result = await h.service.update(ctx, IMG_ID, {});

      expect(h.repo.update).toHaveBeenCalledWith(expect.anything(), IMG_ID, {});
      expect(result.id).toBe(IMG_ID);
    });

    it('404 si introuvable (repo retourne null)', async () => {
      h.repo.update.mockResolvedValue(null);

      try {
        await h.service.update(ctx, 'ghost', { altText: 'X' });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'images.not_found',
        });
      }
    });

    it('23505 propagé (position taken) — mappé en 409 par le filtre global', async () => {
      const err = new Error('duplicate key') as Error & { code: string };
      err.code = '23505';
      h.repo.update.mockRejectedValue(err);

      await expect(
        h.service.update(ctx, IMG_ID, { position: 5 }),
      ).rejects.toThrow('duplicate key');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete — hard DELETE
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('happy path : retourne void (204 côté contrôleur)', async () => {
      h.repo.delete.mockResolvedValue(true);

      const result = await h.service.delete(ctx, IMG_ID);

      expect(result).toBeUndefined();
      expect(h.repo.delete).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        IMG_ID,
      );
    });

    it('404 images.not_found si absente', async () => {
      h.repo.delete.mockResolvedValue(false);

      try {
        await h.service.delete(ctx, 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'images.not_found',
        });
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // setPrimary — 2 SELECT + 1 transaction UPDATE
  // ──────────────────────────────────────────────────────────────────────

  describe('setPrimary', () => {
    it('happy path : retourne la galerie complète (état final)', async () => {
      // 1er appel listForItem : état AVANT (IMG2 primaire)
      // 2ème appel listForItem : état APRÈS (IMG primaire)
      h.repo.listForItem
        .mockResolvedValueOnce([
          makeRow({ id: IMG_ID, position: 0, isPrimary: false }),
          makeRow({ id: IMG2_ID, position: 1, isPrimary: true }),
        ])
        .mockResolvedValueOnce([
          makeRow({ id: IMG_ID, position: 0, isPrimary: true }),
          makeRow({ id: IMG2_ID, position: 1, isPrimary: false }),
        ]);
      h.repo.setPrimary.mockResolvedValue(makeRow({ isPrimary: true }));

      const result = await h.service.setPrimary(ctx, ITEM_ID, IMG_ID);

      expect(h.repo.setPrimary).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        ITEM_ID,
        IMG_ID,
      );
      // Galerie complète retournée
      expect(result.items).toHaveLength(2);
      expect(result.items[0].isPrimary).toBe(true);
      expect(result.items[1].isPrimary).toBe(false);
    });

    it('404 images.not_found si l’image cible n’appartient pas à l’article', async () => {
      h.repo.listForItem.mockResolvedValueOnce([
        makeRow({ id: IMG2_ID, position: 0 }),
      ]);

      try {
        await h.service.setPrimary(ctx, ITEM_ID, IMG_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'images.not_found',
        });
      }
      // Anti-régression : repo.setPrimary NE doit PAS être appelé si
      // pré-check échoue
      expect(h.repo.setPrimary).not.toHaveBeenCalled();
    });

    it('ordre : listForItem → setPrimary → listForItem', async () => {
      const callOrder: string[] = [];
      h.repo.listForItem.mockImplementation(async () => {
        callOrder.push('listForItem');
        return [makeRow({ id: IMG_ID, position: 0 })];
      });
      h.repo.setPrimary.mockImplementation(async () => {
        callOrder.push('setPrimary');
        return makeRow({ isPrimary: true });
      });

      await h.service.setPrimary(ctx, ITEM_ID, IMG_ID);

      expect(callOrder).toEqual(['listForItem', 'setPrimary', 'listForItem']);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // reorder — 1 SELECT + 1 transaction (N UPDATE + 1 SELECT)
  // ──────────────────────────────────────────────────────────────────────

  describe('reorder', () => {
    const dto: ReorderImagesDto = {
      items: [
        { id: IMG_ID, position: 1 },
        { id: IMG2_ID, position: 0 },
      ],
    };

    it('happy path : retourne la galerie complète réordonnée', async () => {
      h.repo.listForItem.mockResolvedValue([
        makeRow({ id: IMG_ID, position: 0 }),
        makeRow({ id: IMG2_ID, position: 1 }),
      ]);
      h.repo.reorder.mockResolvedValue([
        makeRow({ id: IMG2_ID, position: 0 }),
        makeRow({ id: IMG_ID, position: 1 }),
      ]);

      const result = await h.service.reorder(ctx, ITEM_ID, dto);

      expect(h.repo.reorder).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        ITEM_ID,
        dto,
      );
      expect(result.items).toHaveLength(2);
      expect(result.items[0].id).toBe(IMG2_ID);
      expect(result.items[0].position).toBe(0);
      expect(result.items[1].id).toBe(IMG_ID);
      expect(result.items[1].position).toBe(1);
    });

    it('404 images.not_found si un id n’appartient pas à l’article', async () => {
      h.repo.listForItem.mockResolvedValue([
        makeRow({ id: IMG_ID, position: 0 }),
        // IMG2_ID absent de la galerie
      ]);

      try {
        await h.service.reorder(ctx, ITEM_ID, dto);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'images.not_found',
        });
      }
      // Anti-régression : repo.reorder NE doit PAS être appelé si
      // pré-check échoue
      expect(h.repo.reorder).not.toHaveBeenCalled();
    });

    it('ordre : listForItem → reorder (pré-check AVANT transaction)', async () => {
      const callOrder: string[] = [];
      h.repo.listForItem.mockImplementation(async () => {
        callOrder.push('listForItem');
        return [
          makeRow({ id: IMG_ID, position: 0 }),
          makeRow({ id: IMG2_ID, position: 1 }),
        ];
      });
      h.repo.reorder.mockImplementation(async () => {
        callOrder.push('reorder');
        return [];
      });

      await h.service.reorder(ctx, ITEM_ID, dto);

      expect(callOrder).toEqual(['listForItem', 'reorder']);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression', () => {
    it('le service n’expose PAS de softDisable (hard DELETE uniquement)', () => {
      expect(
        (h.service as unknown as Record<string, unknown>).softDisable,
      ).toBeUndefined();
    });

    it('le DTO UpdateImageSchema exclut isPrimary', () => {
      // Vérification sémantique : le DTO ne doit pas exposer isPrimary
      // (utiliser setPrimary à la place).
      const { UpdateImageSchema } = require('./images.dto');
      const keys = Object.keys(UpdateImageSchema.shape);
      expect(keys).not.toContain('isPrimary');
    });

    it('le DTO CreateImageSchema exclut catalogItemId + organizationId', () => {
      // Vérification sémantique : le body ne doit pas exposer
      // catalogItemId (dans le path) ni organizationId (dans ctx).
      const { CreateImageSchema } = require('./images.dto');
      const keys = Object.keys(CreateImageSchema.shape);
      expect(keys).not.toContain('catalogItemId');
      expect(keys).not.toContain('organizationId');
    });

    it('requireOrgId uniquement sur create (pas sur setPrimary/reorder)', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;

      // create échoue
      await expect(
        h.service.create(badCtx, ITEM_ID, {
          url: 'https://cdn.guc.cm/x.jpg',
          position: 0,
        }),
      ).rejects.toThrow(InternalServerErrorException);

      // setPrimary passe (RLS fait foi)
      h.repo.listForItem.mockResolvedValue([
        makeRow({ id: IMG_ID, position: 0 }),
      ]);
      h.repo.setPrimary.mockResolvedValue(makeRow({ isPrimary: true }));
      await expect(
        h.service.setPrimary(badCtx, ITEM_ID, IMG_ID),
      ).resolves.toBeDefined();

      // reorder passe (RLS fait foi)
      h.repo.reorder.mockResolvedValue([]);
      await expect(
        h.service.reorder(badCtx, ITEM_ID, {
          items: [{ id: IMG_ID, position: 1 }],
        }),
      ).resolves.toBeDefined();
    });
  });
});
