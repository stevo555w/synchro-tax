/**
 * Rôle : Tests unitaires de `ProductTypesService`. Le repo est mocké
 * via `vi.fn()` — aucune connexion DB.
 *
 * Périmètre :
 *   - lecture, création, mise à jour et désactivation logique couvertes
 *   - 2 helpers purs testés indirectement (`notFoundProductType`,
 *     `toResponse`)
 *   - 1 code d'erreur vérifié (`product_types.not_found`)
 *
 * Couverture exhaustive :
 *   - `list` : 7 tests
 *     * happy (items mappés + total + limit + offset en echo)
 *     * vide (items=[], total=0)
 *     * isActive default → true (undefined → true appliqué)
 *     * isActive=false explicite respecté
 *     * isActive=true explicite respecté
 *     * scope + search passthrough
 *     * anti-leak : pas de champs hors DTO
 *   - `findByCode` : 3 tests
 *     * happy (9 champs mappés)
 *     * 404 product_types.not_found
 *     * pas de filtre isActive (types désactivés résolus)
 *   - CRUD plateforme : création, PATCH partiel, 404, désactivation et 409
 *   - pas de requireOrgId : le référentiel reste global
 *
 * Total : 15 tests.
 *
 * Dépend de :
 *   - `./product-types.service.ts`
 *   - `./product-types.repository.ts` (type `ProductTypeRow`)
 *   - `./product-types.dto.ts` (types `ListProductTypesQuery`,
 *     `ListProductTypesResponseDto`, `ProductTypeResponse`)
 *   - vitest
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll`
 *   - `0021_rls_supabase_hardening`
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { ProductTypesService } from './product-types.service';
import type {
  ProductTypeRow,
  ProductTypesRepository,
} from './product-types.repository';
import type { ListProductTypesQuery } from './product-types.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte `@Public()` — userId null, aucune org. Le repo l'utilise
 * uniquement pour acquérir une connexion via `TenantContextRunner`
 * (la table globale n'a pas de RLS tenant).
 */
function makePublicCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

function makeRow(overrides: Partial<ProductTypeRow> = {}): ProductTypeRow {
  return {
    code: 'tshirt',
    label: 'T-shirt',
    scope: 'fashion',
    iconName: 'shirt',
    attributeDefinitionCodes: ['size', 'color'],
    attributeDefinitionCount: 2,
    isActive: true,
    sortOrder: 10,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

interface Harness {
  repo: {
    list: ReturnType<typeof vi.fn>;
    findByCode: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    softDisable: ReturnType<typeof vi.fn>;
  };
  service: ProductTypesService;
}

function createHarness(): Harness {
  const repo = {
    list: vi.fn(),
    findByCode: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    softDisable: vi.fn(),
  };
  const service = new ProductTypesService(
    repo as unknown as ProductTypesRepository,
  );
  return { repo, service };
}

/** Query par défaut — reflete ce que `ListProductTypesQuerySchema` produit. */
function makeQuery(
  overrides: Partial<ListProductTypesQuery> = {},
): ListProductTypesQuery {
  return {
    limit: 50,
    offset: 0,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('ProductTypesService', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makePublicCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : items mappés + total + limit + offset (echo)', async () => {
      h.repo.list.mockResolvedValue({
        items: [
          makeRow(),
          makeRow({ code: 'sneaker', label: 'Basket', sortOrder: 20 }),
        ],
        total: 28,
      });

      const result = await h.service.list(
        ctx,
        makeQuery({ limit: 20, offset: 0 }),
      );

      // Repo appelé avec le contexte + query (isActive default appliqué)
      expect(h.repo.list).toHaveBeenCalledWith(
        ctx,
        expect.objectContaining({ limit: 20, offset: 0, isActive: true }),
      );
      expect(result.items).toHaveLength(2);
      expect(result.items[0].code).toBe('tshirt');
      expect(result.items[0].createdAt).toBe('2026-01-15T08:00:00.000Z');
      expect(result.total).toBe(28);
      // Echo query pour que le client sache où il en est
      expect(result.limit).toBe(20);
      expect(result.offset).toBe(0);
    });

    it('vide : items=[], total=0', async () => {
      h.repo.list.mockResolvedValue({ items: [], total: 0 });

      const result = await h.service.list(ctx, makeQuery());

      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
      expect(result.limit).toBe(50);
      expect(result.offset).toBe(0);
    });

    it('isActive default : undefined → true (appliqué par le service)', async () => {
      h.repo.list.mockResolvedValue({ items: [], total: 0 });

      // Query sans isActive (undefined)
      await h.service.list(ctx, makeQuery());

      // Le service doit convertir undefined → true AVANT l'appel au repo
      expect(h.repo.list).toHaveBeenCalledWith(
        ctx,
        expect.objectContaining({ isActive: true }),
      );
    });

    it('isActive=false explicite respecté (pas écrasé par le default)', async () => {
      h.repo.list.mockResolvedValue({ items: [], total: 0 });

      await h.service.list(ctx, makeQuery({ isActive: false }));

      expect(h.repo.list).toHaveBeenCalledWith(
        ctx,
        expect.objectContaining({ isActive: false }),
      );
    });

    it('isActive=true explicite respecté', async () => {
      h.repo.list.mockResolvedValue({ items: [], total: 0 });

      await h.service.list(ctx, makeQuery({ isActive: true }));

      expect(h.repo.list).toHaveBeenCalledWith(
        ctx,
        expect.objectContaining({ isActive: true }),
      );
    });

    it('scope + search passthrough (pas modifiés par le service)', async () => {
      h.repo.list.mockResolvedValue({ items: [], total: 0 });

      await h.service.list(
        ctx,
        makeQuery({ scope: 'fashion', search: 'shirt' }),
      );

      expect(h.repo.list).toHaveBeenCalledWith(
        ctx,
        expect.objectContaining({
          scope: 'fashion',
          search: 'shirt',
          isActive: true, // default toujours appliqué
        }),
      );
    });

    it('anti-leak : le mapper retourne UNIQUEMENT les champs du DTO', async () => {
      h.repo.list.mockResolvedValue({
        items: [makeRow()],
        total: 1,
      });

      const result = await h.service.list(ctx, makeQuery());

      const item = result.items[0];
      // Champs présents (9)
      expect(item).toHaveProperty('code');
      expect(item).toHaveProperty('label');
      expect(item).toHaveProperty('scope');
      expect(item).toHaveProperty('iconName');
      expect(item).toHaveProperty('attributeDefinitionCodes');
      expect(item).toHaveProperty('attributeDefinitionCount');
      expect(item).toHaveProperty('isActive');
      expect(item).toHaveProperty('sortOrder');
      expect(item).toHaveProperty('createdAt');
      // Champs INTERDITS (rien d'autre dans le DTO)
      expect(item).not.toHaveProperty('organizationId'); // pas dans DTO
      expect(item).not.toHaveProperty('updatedAt'); // pas dans DTO
      expect(Object.keys(item).length).toBe(9);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('happy path : mappe les 9 champs (date ISO)', async () => {
      h.repo.findByCode.mockResolvedValue(makeRow());

      const result = await h.service.findByCode(ctx, 'tshirt');

      expect(h.repo.findByCode).toHaveBeenCalledWith(ctx, 'tshirt');
      expect(result.code).toBe('tshirt');
      expect(result.label).toBe('T-shirt');
      expect(result.scope).toBe('fashion');
      expect(result.iconName).toBe('shirt');
      expect(result.attributeDefinitionCount).toBe(2);
      expect(result.attributeDefinitionCodes).toEqual(['size', 'color']);
      expect(result.isActive).toBe(true);
      expect(result.sortOrder).toBe(10);
      expect(result.createdAt).toBe('2026-01-15T08:00:00.000Z');
    });

    it('404 product_types.not_found si code inconnu', async () => {
      h.repo.findByCode.mockResolvedValue(null);

      try {
        await h.service.findByCode(ctx, 'ghost');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        const res = (err as NotFoundException).getResponse() as Record<
          string,
          unknown
        >;
        expect(res.code).toBe('product_types.not_found');
        expect(res.status).toBe(404);
        expect(String(res.detail)).toContain('ghost');
      }
    });

    it('pas de filtre isActive : un type désactivé est résolu (pas de 404)', async () => {
      // Le repo retourne une row avec isActive=false — le service la
      // mappe sans broncher. Les types désactivés restent résolubles
      // pour les articles historiques.
      h.repo.findByCode.mockResolvedValue(makeRow({ isActive: false }));

      const result = await h.service.findByCode(ctx, 'tshirt');

      expect(result.isActive).toBe(false);
      // Le repo NE reçoit PAS de filtre isActive (WHERE code = $1 seul)
      // — c'est le repo qui garantit ça, mais on vérifie que le service
      // ne l'ajoute pas non plus.
      expect(h.repo.findByCode).toHaveBeenCalledWith(ctx, 'tshirt');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // CRUD plateforme
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('crée et mappe le type retourné par le repository', async () => {
      const row = makeRow({ code: 'coffee_beans', label: 'Grains de café' });
      h.repo.create.mockResolvedValue(row);

      const result = await h.service.create(ctx, {
        code: 'coffee_beans',
        label: 'Grains de café',
        scope: 'food',
        iconName: null,
        sortOrder: 0,
        isActive: true,
      });

      expect(h.repo.create).toHaveBeenCalledWith(
        ctx,
        expect.objectContaining({ code: 'coffee_beans', scope: 'food' }),
      );
      expect(result.code).toBe('coffee_beans');
      expect(result.createdAt).toBe('2026-01-15T08:00:00.000Z');
    });
  });

  describe('update', () => {
    it('met à jour le type et mappe sa réponse', async () => {
      const row = makeRow({ label: 'T-shirt premium' });
      h.repo.update.mockResolvedValue(row);

      const result = await h.service.update(ctx, 'tshirt', {
        label: 'T-shirt premium',
      });

      expect(h.repo.update).toHaveBeenCalledWith(ctx, 'tshirt', {
        label: 'T-shirt premium',
      });
      expect(result.label).toBe('T-shirt premium');
    });

    it('retourne 404 lorsque le type à modifier est absent', async () => {
      h.repo.update.mockResolvedValue(null);
      await expect(
        h.service.update(ctx, 'missing', { label: 'Missing' }),
      ).rejects.toMatchObject({
        status: 404,
        response: expect.objectContaining({ code: 'product_types.not_found' }),
      });
    });
  });

  describe('softDisable', () => {
    it('désactive et retourne la ligne', async () => {
      h.repo.softDisable.mockResolvedValue(makeRow({ isActive: false }));

      const result = await h.service.softDisable(ctx, 'tshirt');

      expect(result.isActive).toBe(false);
      expect(h.repo.softDisable).toHaveBeenCalledWith(ctx, 'tshirt');
    });

    it('distingue un code absent d’un type déjà désactivé', async () => {
      h.repo.softDisable.mockResolvedValue(null);
      h.repo.findByCode.mockResolvedValue(makeRow({ isActive: false }));

      await expect(h.service.softDisable(ctx, 'tshirt')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('retourne 404 si le code est inconnu', async () => {
      h.repo.softDisable.mockResolvedValue(null);
      h.repo.findByCode.mockResolvedValue(null);

      await expect(h.service.softDisable(ctx, 'missing')).rejects.toMatchObject(
        {
          status: 404,
          response: expect.objectContaining({
            code: 'product_types.not_found',
          }),
        },
      );
    });
  });

  describe('référentiel global', () => {
    it('pas de requireOrgId : le service accepte un TenantContext sans organizationId', async () => {
      // Le service ne doit JAMAIS throw pour cause d'organizationId
      // manquant — la table est globale.
      const publicCtx: TenantContext = { userId: null, organizationIds: [] };

      h.repo.list.mockResolvedValue({ items: [], total: 0 });
      await expect(
        h.service.list(publicCtx, makeQuery()),
      ).resolves.toBeDefined();

      h.repo.findByCode.mockResolvedValue(makeRow());
      await expect(
        h.service.findByCode(publicCtx, 'tshirt'),
      ).resolves.toBeDefined();
    });

    it('expose explicitement les opérations du CRUD global', () => {
      expect(typeof h.service.create).toBe('function');
      expect(typeof h.service.update).toBe('function');
      expect(typeof h.service.softDisable).toBe('function');
    });
  });
});
