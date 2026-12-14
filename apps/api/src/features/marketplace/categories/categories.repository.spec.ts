/**
 * Rôle : Tests unitaires de `CategoriesRepository`. `query` et
 * `queryOne` sont espionnés — aucune connexion DB.
 *
 * Couverture :
 *   - findById (3 tests) — happy / not found / inactive
 *   - list (13 tests) — sans filtre / parentId uuid / parentId null
 *     (racines) / parentId undefined (toutes) / isActive / search /
 *     curseur 3-tuple / curseur malformé / combinés / pagination /
 *     dernière page / vide / ORDER BY
 *   - create (6 tests) — happy 9 params / parentId null / defaults /
 *     throws si RETURNING vide
 *   - update (9 tests) — name seul / parentId uuid / parentId null /
 *     description / imageUrl / iconName / sortOrder / isActive / body
 *     vide → findById / not found / anti-régression code+org
 *   - softDisable (3 tests) — happy / déjà désactivée / not found
 *   - findTreeFlat (6 tests) — WITH RECURSIVE / includeInactive /
 *     maxDepth / ORDER BY / vide / colonnes
 *   - wouldCreateCycle (5 tests) — true (cycle) / false (unrelated) /
 *     self-parent / chaîne vide / introuvable
 *   - anti-régression workflow (5 tests) — pas de delete / pas de
 *     reactivate / garde softDisable / code exclus update / org_id
 *     exclu DTO
 *
 * Total : ~50 tests.
 *
 * Dépend de : ./categories.repository.ts, ./categories.dto.ts, vitest
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  CategoriesRepository,
  encodeCategoryCursor,
  type CategoryRow,
  type CategoryNodeRow,
} from './categories.repository';
import { CreateCategorySchema, UpdateCategorySchema } from './categories.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return {
    userId: 'admin-org-uuid',
    organizationIds: ['11111111-1111-4111-8111-111111111111'],
  };
}

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const CAT_ID = '22222222-2222-4222-8222-222222222222';
const PARENT_ID = '33333333-3333-4333-8333-333333333333';

function makeRow(overrides: Partial<CategoryRow> = {}): CategoryRow {
  return {
    id: CAT_ID,
    parentId: null,
    code: 'vetements',
    name: 'Vêtements',
    description: 'Tout ce qui se porte',
    imageUrl: 'https://cdn.guc.cm/vetements.jpg',
    iconName: 'shirt',
    sortOrder: 10,
    isActive: true,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

function makeTreeNode(
  overrides: Partial<CategoryNodeRow> = {},
): CategoryNodeRow {
  return {
    ...makeRow(),
    depth: 1,
    ...overrides,
  };
}

interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: CategoriesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new CategoriesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CategoriesRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('SELECT par id = $1, retourne la row complète', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findById(ctx, CAT_ID);

      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM product_categories');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('parent_id');
      expect(sql).toContain('sort_order');
      expect(params).toEqual([CAT_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.findById(ctx, 'unknown')).toBeNull();
    });

    it('retourne une catégorie désactivée (pas de filtre is_active)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isActive: false }));
      const result = await h.repo.findById(ctx, CAT_ID);
      expect(result?.isActive).toBe(false);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).not.toContain('is_active = TRUE');
    });

    it('limite la lecture organisationnelle aux catégories sélectionnées', async () => {
      await h.repo.findById(ctx, CAT_ID, ORG_ID);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('organization_product_categories');
      expect(sql).toContain('selected.organization_id = $2');
      expect(params).toEqual([CAT_ID, ORG_ID]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY sort_order, name, id + LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY sort_order ASC, name ASC, id ASC');
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it("compte les articles actifs dans le périmètre de l'organisation", async () => {
      await h.repo.list(ctx, { limit: 5 }, ORG_ID);

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('FROM catalog_items ci');
      expect(sql).toContain('ci.organization_id = $1');
      expect(sql).toContain('ci.is_active = TRUE');
      expect(params).toEqual([ORG_ID, 6]);
    });

    it('filtre les catégories sélectionnées par organisation', async () => {
      await h.repo.list(ctx, { limit: 50 }, ORG_ID);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('organization_product_categories');
      expect(sql).toContain('selected.organization_id = $1');
      expect(params).toEqual([ORG_ID, 51]);
    });

    it('les catégories disponibles excluent les sélections et attendent leur parent', async () => {
      await h.repo.listAvailable(ctx, { limit: 50 }, ORG_ID);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('NOT EXISTS');
      expect(sql).toContain('selected_parent');
      expect(params).toEqual([ORG_ID, 51]);
    });

    it('parentId = null → WHERE parent_id IS NULL (racines)', async () => {
      await h.repo.list(ctx, { limit: 50, parentId: null });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('parent_id IS NULL');
      expect(params).toEqual([51]);
    });

    it('parentId = uuid → WHERE parent_id = $1', async () => {
      await h.repo.list(ctx, { limit: 50, parentId: PARENT_ID });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('parent_id = $1');
      expect(params).toEqual([PARENT_ID, 51]);
    });

    it('parentId absent → pas de filtre parent', async () => {
      await h.repo.list(ctx, { limit: 50 });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE parent_id');
    });

    it('filtre isActive=true', async () => {
      await h.repo.list(ctx, { limit: 50, isActive: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_active = $1');
      expect(params).toEqual([true, 51]);
    });

    it('recherche search : ILIKE sur name ET code (escape)', async () => {
      await h.repo.list(ctx, { limit: 50, search: 'vet_%' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain(
        `name ILIKE $1 ESCAPE '\\' OR code ILIKE $1 ESCAPE '\\'`,
      );
      expect(params[0]).toBe('%vet\\_\\%%');
    });

    it('curseur 3-tuple (sortOrder, name, id)', async () => {
      const cursor = encodeCategoryCursor(10, 'Vêtements', CAT_ID);
      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('(sort_order, name, id) > ($1, $2, $3)');
      expect(params.slice(0, 3)).toEqual([10, 'Vêtements', CAT_ID]);
      expect(params[params.length - 1]).toBe(51);
    });

    it('curseur malformé → traité comme absent', async () => {
      await h.repo.list(ctx, { limit: 50, cursor: 'invalid-json' });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).not.toContain('(sort_order, name, id) >');
    });

    it('filtres combinés parentId + isActive + search + curseur', async () => {
      const cursor = encodeCategoryCursor(10, 'Vêtements', CAT_ID);
      await h.repo.list(ctx, {
        limit: 50,
        parentId: PARENT_ID,
        isActive: true,
        search: 'vet',
        cursor,
      });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('parent_id = $1');
      expect(sql).toContain('is_active = $2');
      expect(sql).toContain('name ILIKE $3');
      expect(sql).toContain('(sort_order, name, id) >');
    });

    it('pagination : rows > limit → nextCursor encodé 3-tuple', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          sortOrder: 10,
          name: `Cat ${String(i).padStart(2, '0')}`,
        }),
      );
      h.query.mockResolvedValue(rows);

      const { rows: pageRows, nextCursor } = await h.repo.list(ctx, {
        limit: 50,
      });

      expect(pageRows).toHaveLength(50);
      expect(nextCursor).not.toBeNull();
      const decoded = JSON.parse(
        Buffer.from(nextCursor!, 'base64url').toString('utf-8'),
      );
      expect(decoded.so).toBe(10);
      expect(decoded.n).toBe(pageRows[49].name);
      expect(decoded.i).toBe(pageRows[49].id);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([makeRow()]);
      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 50 });
      expect(rows).toHaveLength(1);
      expect(nextCursor).toBeNull();
    });

    it('page vide → nextCursor = null', async () => {
      h.query.mockResolvedValue([]);
      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 50 });
      expect(rows).toEqual([]);
      expect(nextCursor).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const validDto = {
      code: 'vetements',
      name: 'Vêtements',
      parentId: null,
      description: 'Tout ce qui se porte',
      imageUrl: 'https://cdn.guc.cm/vetements.jpg',
      iconName: 'shirt',
      sortOrder: 10,
      isActive: true,
    };

    it('INSERT les champs du référentiel sans portée organisationnelle', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, validDto);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO product_categories');
      expect(sql).toContain('parent_id, code, name, description');
      expect(sql).not.toContain('organization_id');
      expect(sql).not.toContain('is_system');
      expect(sql).toContain('RETURNING');
      expect(params).toHaveLength(8);
      expect(params[0]).toBeNull(); // parentId
      expect(params[1]).toBe('vetements');
      expect(params[2]).toBe('Vêtements');
      expect(params[3]).toBe('Tout ce qui se porte');
      expect(params[4]).toBe('https://cdn.guc.cm/vetements.jpg');
      expect(params[5]).toBe('shirt');
      expect(params[6]).toBe(10);
      expect(params[7]).toBe(true);
    });

    describe('organization category selection', () => {
      it('insère une sélection idempotente', async () => {
        await h.repo.selectForOrganization(ctx, ORG_ID, CAT_ID, 'user-id');
        const [, sql, params] = h.execute.mock.calls[0];
        expect(sql).toContain('INSERT INTO organization_product_categories');
        expect(sql).toContain(
          'ON CONFLICT (organization_id, category_id) DO NOTHING',
        );
        expect(params).toEqual([ORG_ID, CAT_ID, 'user-id']);
      });

      it('retourne false si aucune sélection n’a été retirée', async () => {
        h.queryOne.mockResolvedValue(null);
        await expect(
          h.repo.deselectForOrganization(ctx, ORG_ID, CAT_ID),
        ).resolves.toBe(false);
      });
    });

    it('parentId = uuid (sous-catégorie)', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.create(ctx, { ...validDto, parentId: PARENT_ID });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[0]).toBe(PARENT_ID);
    });

    it('défauts : sortOrder=0, isActive=true', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.create(ctx, {
        code: 'chaussures',
        name: 'Chaussures',
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[6]).toBe(0);
      expect(params[7]).toBe(true);
    });

    it('champs optionnels null', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.create(ctx, {
        code: 'x',
        name: 'X',
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[0]).toBeNull(); // parentId
      expect(params[3]).toBeNull(); // description
      expect(params[4]).toBeNull(); // imageUrl
      expect(params[5]).toBeNull(); // iconName
    });

    it('throws si RETURNING vide', async () => {
      h.queryOne.mockResolvedValue(null);
      await expect(h.repo.create(ctx, validDto)).rejects.toThrow(
        'product_categories: INSERT sans RETURNING',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch name seul', async () => {
      h.queryOne.mockResolvedValue(makeRow({ name: 'X' }));
      await h.repo.update(ctx, CAT_ID, { name: 'X' });
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SET name = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(params).toEqual(['X', CAT_ID]);
    });

    it('patch parentId = uuid', async () => {
      h.queryOne.mockResolvedValue(makeRow({ parentId: PARENT_ID }));
      await h.repo.update(ctx, CAT_ID, { parentId: PARENT_ID });
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('parent_id = $1');
      expect(params).toEqual([PARENT_ID, CAT_ID]);
    });

    it('patch parentId = null (promotion en racine)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ parentId: null }));
      await h.repo.update(ctx, CAT_ID, { parentId: null });
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('parent_id = $1');
      expect(params).toEqual([null, CAT_ID]);
    });

    it('patch description', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, CAT_ID, { description: 'Nouvelle desc' });
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('description = $1');
      expect(params).toEqual(['Nouvelle desc', CAT_ID]);
    });

    it('patch imageUrl', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, CAT_ID, {
        imageUrl: 'https://cdn.guc.cm/x.jpg',
      });
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('image_url = $1');
    });

    it('patch iconName', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, CAT_ID, { iconName: 'x' });
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('icon_name = $1');
    });

    it('patch sortOrder', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, CAT_ID, { sortOrder: 20 });
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('sort_order = $1');
      expect(params).toEqual([20, CAT_ID]);
    });

    it('patch isActive = false', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, CAT_ID, { isActive: false });
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('is_active = $1');
    });

    it('body vide → pas d’UPDATE, appelle findById', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, CAT_ID, {});
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM product_categories');
      expect(sql).not.toContain('UPDATE');
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'unknown', { name: 'X' });
      expect(result).toBeNull();
    });

    it('anti-régression : code + organization_id JAMAIS dans SET', async () => {
      h.queryOne.mockResolvedValue(makeRow());
      await h.repo.update(ctx, CAT_ID, { name: 'X' });
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).not.toMatch(/SET[^W]*\bcode\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\borganization_id\s*=/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // softDisable
  // ──────────────────────────────────────────────────────────────────────

  describe('softDisable', () => {
    it('UPDATE SET is_active = false WHERE id = $1 AND is_active = TRUE', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isActive: false }));
      const result = await h.repo.softDisable(ctx, CAT_ID);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SET is_active = false');
      expect(sql).toContain('AND is_active = TRUE');
      expect(params).toEqual([CAT_ID]);
      expect(result?.isActive).toBe(false);
    });

    it('retourne null si déjà désactivée', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.softDisable(ctx, CAT_ID)).toBeNull();
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('AND is_active = TRUE');
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      expect(await h.repo.softDisable(ctx, 'unknown')).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findTreeFlat
  // ──────────────────────────────────────────────────────────────────────

  describe('findTreeFlat', () => {
    it('WITH RECURSIVE, anchor + join parent_id', async () => {
      h.query.mockResolvedValue([makeTreeNode()]);

      await h.repo.findTreeFlat(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });

      const [ctxArg, sql, params] = h.query.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('WITH RECURSIVE tree AS');
      expect(sql).toContain('WHERE parent_id IS NULL');
      expect(sql).toContain('JOIN tree t ON t.id = c.parent_id');
      expect(sql).toContain('t.depth < $2');
      expect(sql).toContain('1 AS depth');
      expect(sql).toContain('t.depth + 1');
      expect(params).toEqual([false, 5]);
    });

    it("compte les articles actifs par organisation dans chaque niveau de l'arbre", async () => {
      await h.repo.findTreeFlat(
        ctx,
        { includeInactive: false, maxDepth: 5 },
        ORG_ID,
      );

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql.match(/SELECT COUNT\(\*\)::integer/g)).toHaveLength(2);
      expect(sql).toContain('ci.organization_id = $3');
      expect(sql).toContain('ci.is_active = TRUE');
      expect(params).toEqual([false, 5, ORG_ID]);
    });

    it('includeInactive = false → filtre is_active = TRUE', async () => {
      h.query.mockResolvedValue([]);
      await h.repo.findTreeFlat(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });
      const [, , params] = h.query.mock.calls[0];
      expect(params[0]).toBe(false);
    });

    it('includeInactive = true → pas de filtre is_active', async () => {
      h.query.mockResolvedValue([]);
      await h.repo.findTreeFlat(ctx, {
        includeInactive: true,
        maxDepth: 5,
      });
      const [, , params] = h.query.mock.calls[0];
      expect(params[0]).toBe(true);
    });

    it('maxDepth transmis ($2)', async () => {
      h.query.mockResolvedValue([]);
      await h.repo.findTreeFlat(ctx, {
        includeInactive: false,
        maxDepth: 10,
      });
      const [, , params] = h.query.mock.calls[0];
      expect(params[1]).toBe(10);
    });

    it('ORDER BY depth, sortOrder, name, id', async () => {
      h.query.mockResolvedValue([]);
      await h.repo.findTreeFlat(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });
      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain(
        'ORDER BY depth ASC, "sortOrder" ASC, name ASC, id ASC',
      );
    });

    it('retourne [] si aucune catégorie', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.findTreeFlat(ctx, {
        includeInactive: false,
        maxDepth: 5,
      });
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // wouldCreateCycle
  // ──────────────────────────────────────────────────────────────────────

  describe('wouldCreateCycle', () => {
    it('true si cycle (parent proposé est un descendant)', async () => {
      h.queryOne.mockResolvedValue({ wouldCycle: true });
      const result = await h.repo.wouldCreateCycle(ctx, CAT_ID, PARENT_ID);
      expect(result).toBe(true);
    });

    it('false si pas de cycle (catégories non liées)', async () => {
      h.queryOne.mockResolvedValue({ wouldCycle: false });
      const result = await h.repo.wouldCreateCycle(ctx, CAT_ID, PARENT_ID);
      expect(result).toBe(false);
    });

    it('true si self-parent (proposedParentId = categoryId)', async () => {
      h.queryOne.mockResolvedValue({ wouldCycle: true });
      const result = await h.repo.wouldCreateCycle(ctx, CAT_ID, CAT_ID);
      expect(result).toBe(true);
    });

    it('false si proposedParentId introuvable (chaîne vide)', async () => {
      h.queryOne.mockResolvedValue({ wouldCycle: false });
      const result = await h.repo.wouldCreateCycle(ctx, CAT_ID, PARENT_ID);
      expect(result).toBe(false);
    });

    it('SQL : WITH RECURSIVE chain sur les ancêtres', async () => {
      h.queryOne.mockResolvedValue({ wouldCycle: false });
      await h.repo.wouldCreateCycle(ctx, CAT_ID, PARENT_ID);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('WITH RECURSIVE chain AS');
      expect(sql).toContain('JOIN chain c ON c.parent_id = p.id');
      expect(sql).toContain('EXISTS (SELECT 1 FROM chain WHERE id = $2)');
      expect(params).toEqual([PARENT_ID, CAT_ID]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — workflow
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — workflow', () => {
    it('pas de méthode delete()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('pas de méthode reactivate() dédiée', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).reactivate,
      ).toBeUndefined();
    });

    it('softDisable() contient la garde AND is_active = TRUE', async () => {
      h.queryOne.mockResolvedValue(null);
      await h.repo.softDisable(ctx, CAT_ID);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('AND is_active = TRUE');
    });

    it('create() expose code, update() ne l’expose pas', () => {
      const createKeys = Object.keys(CreateCategorySchema.shape);
      const updateKeys = Object.keys(UpdateCategorySchema.shape);
      expect(createKeys).toContain('code');
      expect(updateKeys).not.toContain('code');
    });

    it('create() et update() excluent organizationId', () => {
      const createKeys = Object.keys(CreateCategorySchema.shape);
      const updateKeys = Object.keys(UpdateCategorySchema.shape);
      expect(createKeys).not.toContain('organizationId');
      expect(updateKeys).not.toContain('organizationId');
    });
  });
});
