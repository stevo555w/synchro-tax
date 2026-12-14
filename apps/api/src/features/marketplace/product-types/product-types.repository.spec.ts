/**
 * Rôle : Tests unitaires de `ProductTypesRepository`. `query` et
 * `queryOne` sont espionnés — aucune connexion DB.
 *
 * ⚠️ **Table globale** — mutations plateforme vérifiées avec des
 *    requêtes paramétrées; aucune connexion DB réelle.
 *
 * Couverture :
 *   - list (10 tests) — sans filtre / scope / isActive / search /
 *     escape % et _ / combinés / LIMIT+OFFSET corrects / total via
 *     COUNT / page vide avec total > 0 / ORDER BY
 *   - findByCode (3 tests) — happy / not found / code désactivé
 *     (pas de filtre is_active)
 *   - create / update / softDisable — SQL, paramètres et sémantique
 *
 * Total : ~18 tests.
 *
 * Dépend de : ./product-types.repository.ts, ./product-types.dto.ts,
 * vitest
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0018_commerce_payroll` (seed 28 types),
 * `0021_rls_supabase_hardening` (REVOKE).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  ProductTypesRepository,
  type ProductTypeRow,
} from './product-types.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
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
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  repo: ProductTypesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new ProductTypesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;

  return { runner, query, queryOne, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('ProductTypesRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : 2 requêtes (COUNT + SELECT), ORDER BY sort_order, code', async () => {
      h.queryOne.mockResolvedValue({ total: '28' });
      h.query.mockResolvedValue([makeRow()]);

      const result = await h.repo.list(ctx, { limit: 50, offset: 0 });

      // 1. COUNT (queryOne) sans LIMIT
      const [ctxArg, countSql, countParams] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(countSql).toContain('SELECT COUNT(*)::text AS total');
      expect(countSql).toContain('FROM product_types');
      expect(countSql).not.toContain('LIMIT');
      expect(countParams).toEqual([]);

      // 2. SELECT paginé (query)
      const [, rowSql, rowParams] = h.query.mock.calls[0];
      expect(rowSql).toContain('FROM product_types');
      expect(rowSql).toContain('ORDER BY sort_order ASC, code ASC');
      expect(rowSql).toContain('LIMIT $1 OFFSET $2');
      expect(rowParams).toEqual([50, 0]);

      // Résultat
      expect(result.items).toHaveLength(1);
      expect(result.total).toBe(28);
    });

    it('filtre scope : cast ::product_type_scope', async () => {
      h.queryOne.mockResolvedValue({ total: '5' });
      h.query.mockResolvedValue([]);

      await h.repo.list(ctx, {
        limit: 50,
        offset: 0,
        scope: 'fashion',
      });

      // COUNT avec filtre
      const [, countSql, countParams] = h.queryOne.mock.calls[0];
      expect(countSql).toContain('WHERE scope = $1::product_type_scope');
      expect(countParams).toEqual(['fashion']);

      // SELECT avec filtre + pagination
      const [, rowSql, rowParams] = h.query.mock.calls[0];
      expect(rowSql).toContain('WHERE scope = $1::product_type_scope');
      expect(rowSql).toContain('LIMIT $2 OFFSET $3');
      expect(rowParams).toEqual(['fashion', 50, 0]);
    });

    it('filtre isActive=true', async () => {
      h.queryOne.mockResolvedValue({ total: '10' });
      h.query.mockResolvedValue([]);

      await h.repo.list(ctx, { limit: 50, offset: 0, isActive: true });

      const [, countSql, countParams] = h.queryOne.mock.calls[0];
      expect(countSql).toContain('WHERE is_active = $1');
      expect(countParams).toEqual([true]);
    });

    it('projects active associated definition codes and counts from the link table', async () => {
      h.queryOne.mockResolvedValue({ total: '1' });
      h.query.mockResolvedValue([makeRow()]);

      await h.repo.list(ctx, { limit: 20, offset: 0 });

      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('FROM product_type_attribute_definitions pta');
      expect(sql).toContain(
        'array_agg(pad.code ORDER BY pta.sort_order, pad.code)',
      );
      expect(sql).toContain('AS "attributeDefinitionCodes"');
      expect(sql).toContain('AS "attributeDefinitionCount"');
      expect(sql).toContain('pta.product_type_scope = product_types.scope');
      expect(sql).toContain('pad.is_active = TRUE');
    });

    it('recherche search : ILIKE sur label ET code', async () => {
      h.queryOne.mockResolvedValue({ total: '3' });
      h.query.mockResolvedValue([]);

      await h.repo.list(ctx, {
        limit: 50,
        offset: 0,
        search: 'shirt',
      });

      const [, countSql, countParams] = h.queryOne.mock.calls[0];
      expect(countSql).toContain(
        `label ILIKE $1 ESCAPE '\\' OR code ILIKE $1 ESCAPE '\\'`,
      );
      expect(countParams).toEqual(['%shirt%']);
    });

    it('escape % et _ dans search', async () => {
      h.queryOne.mockResolvedValue({ total: '0' });
      h.query.mockResolvedValue([]);

      await h.repo.list(ctx, {
        limit: 50,
        offset: 0,
        search: 'tshirt_%',
      });

      const [, , countParams] = h.queryOne.mock.calls[0];
      expect(countParams[0]).toBe('%tshirt\\_\\%%');
    });

    it('filtres combinés scope + isActive + search', async () => {
      h.queryOne.mockResolvedValue({ total: '2' });
      h.query.mockResolvedValue([]);

      await h.repo.list(ctx, {
        limit: 50,
        offset: 0,
        scope: 'fashion',
        isActive: true,
        search: 'shirt',
      });

      const [, countSql, countParams] = h.queryOne.mock.calls[0];
      expect(countSql).toContain('scope = $1::product_type_scope');
      expect(countSql).toContain('is_active = $2');
      expect(countSql).toContain('label ILIKE $3');
      expect(countParams).toEqual(['fashion', true, '%shirt%']);
    });

    it('LIMIT et OFFSET indices corrects (après filtres)', async () => {
      h.queryOne.mockResolvedValue({ total: '0' });
      h.query.mockResolvedValue([]);

      await h.repo.list(ctx, {
        limit: 20,
        offset: 40,
        scope: 'fashion',
        isActive: true,
      });

      // 2 filtres → LIMIT $3, OFFSET $4
      const [, rowSql, rowParams] = h.query.mock.calls[0];
      expect(rowSql).toContain('LIMIT $3 OFFSET $4');
      expect(rowParams).toEqual(['fashion', true, 20, 40]);
    });

    it('total retourné depuis COUNT (conversion string → number)', async () => {
      h.queryOne.mockResolvedValue({ total: '28' });
      h.query.mockResolvedValue([]);

      const result = await h.repo.list(ctx, { limit: 50, offset: 0 });

      expect(result.total).toBe(28);
      expect(typeof result.total).toBe('number');
    });

    it('page vide avec total > 0 (OFFSET au-delà du total)', async () => {
      h.queryOne.mockResolvedValue({ total: '28' });
      h.query.mockResolvedValue([]); // page vide

      const result = await h.repo.list(ctx, { limit: 50, offset: 1000 });

      expect(result.items).toEqual([]);
      // Le total reste correct malgré la page vide
      expect(result.total).toBe(28);
    });

    it('COUNT null (erreur silencieuse) → total = 0', async () => {
      h.queryOne.mockResolvedValue(null);
      h.query.mockResolvedValue([]);

      const result = await h.repo.list(ctx, { limit: 50, offset: 0 });

      expect(result.total).toBe(0);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('SELECT par code = $1, retourne la row complète', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(ctx, 'tshirt');

      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM product_types');
      expect(sql).toContain('WHERE code = $1');
      expect(sql).toContain('product_type_attribute_definitions');
      expect(params).toEqual(['tshirt']);
      expect(result).toEqual(row);
    });

    it('retourne null si code inconnu', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCode(ctx, 'unknown');
      expect(result).toBeNull();
    });

    it('retourne un type désactivé (pas de filtre is_active)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isActive: false }));
      const result = await h.repo.findByCode(ctx, 'tshirt');
      expect(result?.isActive).toBe(false);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).not.toContain('WHERE is_active');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // CRUD plateforme
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('insère les champs validés et retourne la projection complète', async () => {
      const row = makeRow({ code: 'coffee_beans', label: 'Grains de café' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, {
        code: 'coffee_beans',
        label: 'Grains de café',
        scope: 'food',
        iconName: null,
        sortOrder: 5,
        isActive: true,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO product_types');
      expect(sql).toContain('scope, icon_name, sort_order, is_active');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        'coffee_beans',
        'Grains de café',
        'food',
        null,
        5,
        true,
      ]);
      expect(result).toBe(row);
    });
  });

  describe('update', () => {
    it('met à jour uniquement les champs fournis et conserve le code immuable', async () => {
      const row = makeRow({ label: 'T-shirt premium' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'tshirt', {
        label: 'T-shirt premium',
        isActive: false,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE product_types');
      expect(sql).toContain('label = $1');
      expect(sql).toContain('is_active = $2');
      expect(sql).toContain('WHERE code = $3');
      expect(sql).not.toContain('code = $1,');
      expect(params).toEqual(['T-shirt premium', false, 'tshirt']);
      expect(result).toBe(row);
    });

    it('un body vide lit la valeur courante sans UPDATE', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'tshirt', {});

      expect(result).toBe(row);
      expect(h.queryOne).toHaveBeenCalledTimes(1);
      expect(h.queryOne.mock.calls[0][1]).toContain('WHERE code = $1');
      expect(h.queryOne.mock.calls[0][1]).not.toContain('UPDATE product_types');
    });
  });

  describe('softDisable', () => {
    it('désactive uniquement une ligne active et retourne sa réponse', async () => {
      const row = makeRow({ isActive: false });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.softDisable(ctx, 'tshirt');

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('SET is_active = FALSE');
      expect(sql).toContain('WHERE code = $1');
      expect(sql).toContain('AND is_active = TRUE');
      expect(params).toEqual(['tshirt']);
      expect(result).toBe(row);
    });
  });
});
