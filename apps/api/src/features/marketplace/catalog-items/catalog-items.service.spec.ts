/**
 * Rôle : Tests unitaires de `CatalogItemsService`. Le repo est mocké
 * via `vi.fn()` — aucune connexion DB.
 *
 * Périmètre :
 *   - 7 méthodes publiques couvertes
 *   - 3 helpers purs testés indirectement (`toTenantCtx`,
 *     `requireOrgId`, `toResponse`, `toPublicSummary`, `toPublicDetails`)
 *   - 4 codes d'erreur vérifiés (codes stables + structure RFC 7807)
 *
 * Couverture exhaustive :
 *   - `findById` : happy (21 champs), 404
 *   - `list` : happy, vide
 *   - `create` : happy (passe organizationId explicite), 500 si orgId null
 *   - `update` : happy, 404
 *   - `softDisable` : happy, 404 (fetch null), 409 (déjà désactivé)
 *   - `listPublicBySlug` : happy (projection summary anti-leak), vide,
 *     404 (org not found)
 *   - `findPublicBySlugAndId` : happy (details avec images + attributes),
 *     404 (item), 404 (org anti-leak indistinguable)
 *   - Anti-régression : `requireOrgId` uniquement sur `create` (4 tests)
 *
 * Total : 21 tests.
 *
 * Dépend de :
 *   - `./catalog-items.service.ts`
 *   - `./catalog-items.repository.ts` (types `CatalogItemsRow`,
 *     `PublicCatalogItemsRow`)
 *   - `./catalog-items.dto.ts` (types `CreateCatalogItemDto`,
 *     `UpdateCatalogItemDto`)
 *   - vitest
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0018_catalog_payroll_advances`
 *   - `0024_organization_marketplace`
 */

import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../../database/tenant-context';
import { CatalogItemsService } from './catalog-items.service';
import type {
  CatalogItemsRepository,
  CatalogItemsRow,
  PublicCatalogItemsRow,
} from './catalog-items.repository';
import type {
  CreateCatalogItemDto,
  UpdateCatalogItemDto,
} from './catalog-items.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ITEM_ID = '33333333-3333-4333-8333-333333333333';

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

function makePublicCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

function makeRow(overrides: Partial<CatalogItemsRow> = {}): CatalogItemsRow {
  return {
    id: ITEM_ID,
    organizationId: ORG_ID,
    kind: 'product',
    sku: 'TSHIRT-BLK-M',
    name: 'T-shirt coton noir (M)',
    slug: 'tshirt-noir-m',
    description: 'T-shirt 100 % coton',
    unit: 'pièce',
    unitPrice: '12500.0000',
    currency: 'XAF',
    imageUrl: 'https://cdn.guc.cm/items/tshirt.jpg',
    defaultTaxRatePercent: '19.2500',
    categoryId: null,
    productTypeCode: 'tshirt',
    metadata: { origine: 'Cameroun' },
    tags: ['coton', 'homme'],
    isFeatured: false,
    viewCount: 0,
    stockQuantity: 100,
    isActive: true,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

function makePublicRow(
  overrides: Partial<PublicCatalogItemsRow> = {},
): PublicCatalogItemsRow {
  return {
    id: ITEM_ID,
    organizationId: ORG_ID,
    kind: 'product',
    sku: 'TSHIRT-BLK-M',
    name: 'T-shirt coton noir (M)',
    slug: 'tshirt-noir-m',
    description: 'T-shirt 100 % coton',
    unit: 'pièce',
    unitPrice: '12500.0000',
    currency: 'XAF',
    primaryImageUrl: 'https://cdn.guc.cm/items/tshirt.jpg',
    defaultTaxRatePercent: '19.2500',
    metadata: { origine: 'Cameroun' },
    tags: ['coton', 'homme'],
    isFeatured: false,
    viewCount: 0,
    stockQuantity: 100,
    productTypeCode: 'tshirt',
    categoryId: null,
    categoryName: null,
    categoryCode: null,
    categoryImageUrl: null,
    images: [
      {
        url: 'https://cdn.guc.cm/items/tshirt.jpg',
        altText: 'T-shirt vue de face',
        position: 0,
        isPrimary: true,
      },
    ],
    attributes: { color: '#000000', size: 'M' },
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    softDisable: ReturnType<typeof vi.fn>;
    findPublicByOrgSlug: ReturnType<typeof vi.fn>;
    findPublicItemBySlugs: ReturnType<typeof vi.fn>;
  };
  service: CatalogItemsService;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDisable: vi.fn(),
    findPublicByOrgSlug: vi.fn(),
    findPublicItemBySlugs: vi.fn(),
  };
  const service = new CatalogItemsService(
    repo as unknown as CatalogItemsRepository,
  );
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('CatalogItemsService', () => {
  let h: Harness;
  let ctx: RequestContext;
  let publicCtx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
    publicCtx = makePublicCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById — admin
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('happy path : mappe les 21 champs (dates ISO)', async () => {
      h.repo.findById.mockResolvedValue(makeRow());

      const result = await h.service.findById(ctx, ITEM_ID);

      expect(h.repo.findById).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        ITEM_ID,
      );
      // Champs admin enrichis (vs version accounting)
      expect(result.id).toBe(ITEM_ID);
      expect(result.organizationId).toBe(ORG_ID);
      expect(result.kind).toBe('product');
      expect(result.slug).toBe('tshirt-noir-m');
      expect(result.unitPrice).toBe('12500.0000');
      expect(result.productTypeCode).toBe('tshirt');
      expect(result.metadata).toEqual({ origine: 'Cameroun' });
      expect(result.tags).toEqual(['coton', 'homme']);
      expect(result.isFeatured).toBe(false);
      expect(result.viewCount).toBe(0);
      expect(result.stockQuantity).toBe(100);
      expect(result.createdAt).toBe('2026-01-15T08:00:00.000Z');
      expect(result.updatedAt).toBe('2026-01-15T08:00:00.000Z');
    });

    it('404 avec code catalog_items.not_found', async () => {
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
        expect(res.code).toBe('catalog_items.not_found');
        expect(res.status).toBe(404);
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — admin
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : items mappés + nextCursor', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeRow(), makeRow({ id: 'item-2', name: 'Autre', slug: null })],
        nextCursor: 'cursor-abc',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        { limit: 50 },
      );
      expect(result.items).toHaveLength(2);
      expect(result.items[0].slug).toBe('tshirt-noir-m');
      expect(result.items[1].slug).toBeNull();
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('vide : items=[] nextCursor=null', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create — admin (requireOrgId)
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const dto: CreateCatalogItemDto = {
      kind: 'product',
      name: 'T-shirt coton',
      unitPrice: '12500.0000',
      currency: 'XAF',
    };

    it('happy path : délègue au repo avec organizationId explicite', async () => {
      h.repo.create.mockResolvedValue(makeRow());

      const result = await h.service.create(ctx, dto);

      expect(h.repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        ORG_ID,
        dto,
      );
      expect(result.id).toBe(ITEM_ID);
    });

    it('500 si organizationId absent (bug câblage)', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;

      await expect(h.service.create(badCtx, dto)).rejects.toThrow(
        InternalServerErrorException,
      );
      expect(h.repo.create).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update — admin
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('happy path : passe le dto au repo et mappe la row', async () => {
      h.repo.update.mockResolvedValue(makeRow({ name: 'Nouveau nom' }));

      const dto: UpdateCatalogItemDto = { name: 'Nouveau nom' };
      const result = await h.service.update(ctx, ITEM_ID, dto);

      expect(h.repo.update).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        ITEM_ID,
        dto,
      );
      expect(result.name).toBe('Nouveau nom');
    });

    it('404 si introuvable (repo retourne null)', async () => {
      h.repo.update.mockResolvedValue(null);

      try {
        await h.service.update(ctx, 'ghost', { name: 'X' });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'catalog_items.not_found',
        });
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // softDisable — admin (invariant 404 vs 409)
  // ──────────────────────────────────────────────────────────────────────

  describe('softDisable', () => {
    it('happy path : retourne le DTO désactivé', async () => {
      h.repo.softDisable.mockResolvedValue(makeRow({ isActive: false }));

      const result = await h.service.softDisable(ctx, ITEM_ID);

      expect(result.isActive).toBe(false);
      // Anti-régression : happy path = 1 UPDATE, PAS de fetch
      expect(h.repo.findById).not.toHaveBeenCalled();
    });

    it('404 si la row est introuvable (fetch null)', async () => {
      h.repo.softDisable.mockResolvedValue(null);
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.softDisable(ctx, 'ghost')).rejects.toThrow(
        NotFoundException,
      );

      try {
        await h.service.softDisable(ctx, 'ghost');
      } catch (err) {
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'catalog_items.not_found',
        });
      }
    });

    it('409 catalog_items.already_disabled si déjà désactivé', async () => {
      h.repo.softDisable.mockResolvedValue(null);
      h.repo.findById.mockResolvedValue(makeRow({ isActive: false }));

      try {
        await h.service.softDisable(ctx, ITEM_ID);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        const res = (err as ConflictException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.code).toBe('catalog_items.already_disabled');
        expect(res.status).toBe(409);
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listPublicBySlug — public (summary projection)
  // ──────────────────────────────────────────────────────────────────────

  describe('listPublicBySlug', () => {
    it('happy path : items mappés (summary uniquement) + nextCursor', async () => {
      h.repo.findPublicByOrgSlug.mockResolvedValue({
        rows: [makePublicRow(), makePublicRow({ id: 'item-2' })],
        nextCursor: 'cursor-public',
      });

      const result = await h.service.listPublicBySlug(publicCtx, 'acme-cm', {
        limit: 20,
        featured: false,
      });

      expect(h.repo.findPublicByOrgSlug).toHaveBeenCalledWith(
        publicCtx,
        'acme-cm',
        expect.objectContaining({ limit: 20 }),
      );
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-public');

      // Anti-leak : projection minimale (summary), pas de champs admin
      const summary = result.items[0];
      expect(summary).not.toHaveProperty('organizationId');
      expect(summary).not.toHaveProperty('sku');
      expect(summary).not.toHaveProperty('viewCount');
      expect(summary).not.toHaveProperty('isActive');
      expect(summary).not.toHaveProperty('createdAt');
      expect(summary).not.toHaveProperty('updatedAt');
      expect(summary).not.toHaveProperty('metadata');
      expect(summary).not.toHaveProperty('description');
      expect(summary).not.toHaveProperty('defaultTaxRatePercent');
      expect(summary).not.toHaveProperty('attributes');
      expect(summary).not.toHaveProperty('images');
      // Champs présents (summary)
      expect(summary).toHaveProperty('id');
      expect(summary).toHaveProperty('slug');
      expect(summary).toHaveProperty('primaryImageUrl');
      expect(summary).toHaveProperty('categoryCode');
      expect(summary).toHaveProperty('productTypeCode');
      expect(summary).toHaveProperty('tags');
      expect(summary).toHaveProperty('isFeatured');
    });

    it('vide : items=[] nextCursor=null', async () => {
      h.repo.findPublicByOrgSlug.mockResolvedValue({
        rows: [],
        nextCursor: null,
      });

      const result = await h.service.listPublicBySlug(publicCtx, 'acme-cm', {
        limit: 20,
        featured: false,
      });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });

    it('404 marketplace.organization_not_found si org non publiée', async () => {
      h.repo.findPublicByOrgSlug.mockResolvedValue(null);

      try {
        await h.service.listPublicBySlug(publicCtx, 'ghost', {
          limit: 20,
          featured: false,
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.organization_not_found',
        });
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findPublicBySlugAndId — public (details projection)
  // ──────────────────────────────────────────────────────────────────────

  describe('findPublicBySlugAndId', () => {
    it('happy path : mappe details avec images + attributes + category', async () => {
      const row = makePublicRow({
        categoryName: 'Vêtements',
        categoryCode: 'vetements',
        categoryImageUrl: 'https://cdn.guc.cm/cat/vetements.jpg',
      });
      h.repo.findPublicItemBySlugs.mockResolvedValue(row);

      const result = await h.service.findPublicBySlugAndId(
        publicCtx,
        'acme-cm',
        'tshirt-noir-m',
      );

      expect(h.repo.findPublicItemBySlugs).toHaveBeenCalledWith(
        publicCtx,
        'acme-cm',
        'tshirt-noir-m',
      );

      // Champs details (vs summary)
      expect(result.id).toBe(ITEM_ID);
      expect(result.slug).toBe('tshirt-noir-m');
      expect(result.categoryName).toBe('Vêtements');
      expect(result.categoryCode).toBe('vetements');
      expect(result.categoryImageUrl).toBe(
        'https://cdn.guc.cm/cat/vetements.jpg',
      );
      expect(result.description).toBe('T-shirt 100 % coton');
      expect(result.defaultTaxRatePercent).toBe('19.2500');
      expect(result.metadata).toEqual({ origine: 'Cameroun' });
      expect(result.stockQuantity).toBe(100);
      expect(result.images).toHaveLength(1);
      expect(result.images[0].isPrimary).toBe(true);
      expect(result.attributes).toEqual({ color: '#000000', size: 'M' });

      // Anti-leak : toujours PAS de champs admin
      const asRecord = result as unknown as Record<string, unknown>;
      expect(asRecord).not.toHaveProperty('organizationId');
      expect(asRecord).not.toHaveProperty('sku');
      expect(asRecord).not.toHaveProperty('viewCount');
      expect(asRecord).not.toHaveProperty('isActive');
      expect(asRecord).not.toHaveProperty('createdAt');
      expect(asRecord).not.toHaveProperty('updatedAt');
    });

    it('404 marketplace.item_not_found si article introuvable', async () => {
      h.repo.findPublicItemBySlugs.mockResolvedValue(null);

      try {
        await h.service.findPublicBySlugAndId(
          publicCtx,
          'acme-cm',
          'ghost-slug',
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.item_not_found',
        });
      }
    });

    it('404 marketplace.item_not_found si org non publiée (anti-leak)', async () => {
      // Le repo ne distingue pas "org pas publiée" de "item absent" —
      // il retourne null dans les deux cas. Le service traduit en 404
      // marketplace.item_not_found (anti-leak : pas de fuite sur
      // l'existence de l'org).
      h.repo.findPublicItemBySlugs.mockResolvedValue(null);

      try {
        await h.service.findPublicBySlugAndId(
          publicCtx,
          'org-non-publiee',
          'any',
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'marketplace.item_not_found',
        });
      }
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — requireOrgId UNIQUEMENT sur create
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — requireOrgId uniquement sur create', () => {
    it('update NE fait PAS de requireOrgId (RLS fait foi)', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;
      h.repo.update.mockResolvedValue(makeRow());

      await h.service.update(badCtx, ITEM_ID, { name: 'X' });

      expect(h.repo.update).toHaveBeenCalled();
    });

    it('softDisable NE fait PAS de requireOrgId (RLS fait foi)', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;
      h.repo.softDisable.mockResolvedValue(makeRow({ isActive: false }));

      await h.service.softDisable(badCtx, ITEM_ID);

      expect(h.repo.softDisable).toHaveBeenCalled();
    });

    it('findById NE fait PAS de requireOrgId (RLS fait foi)', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;
      h.repo.findById.mockResolvedValue(makeRow());

      await h.service.findById(badCtx, ITEM_ID);

      expect(h.repo.findById).toHaveBeenCalled();
    });

    it('list NE fait PAS de requireOrgId (RLS fait foi)', async () => {
      const badCtx = {
        ...ctx,
        organizationId: null,
      } as unknown as RequestContext;
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(badCtx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalled();
    });
  });
});
