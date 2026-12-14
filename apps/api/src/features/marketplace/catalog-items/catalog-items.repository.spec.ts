/**
 * Rôle : Tests unitaires du `CatalogItemsRepository`. Les méthodes
 * héritées de `SqlRepository` (`query`, `queryOne`, `execute`) sont
 * espionnées via `vi.spyOn` — aucune connexion DB, aucun réseau.
 *
 * ⚠️ **Table minimaliste du module accounting** — 13 colonnes, pas de
 *    `row_version` ni d'`archived_at` ni de `user_id`. Soft-disable
 *    via `is_active` uniquement.
 *
 * ⚠️ **`unit_price NUMERIC(18,4)` — 4 décimales** — précision testée
 *    par le cast `::text` dans le SELECT.
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Le curseur keyset est construit en test via
 *     `Buffer.from(JSON.stringify({createdAt, id}), 'utf-8').toString('base64url')`
 *     — même format que `buildCursorClause` / `encodeCursor`.
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b)
 *     les paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findById** : happy (full row, y compris désactivé), not found
 *   - **list** :
 *     - sans filtre : ORDER BY created_at DESC, id DESC, LIMIT 51
 *     - filtre `kind` (cast `::catalog_item_kind`)
 *     - filtre `isActive=true` / `isActive=false`
 *     - recherche `q` (escape `%` / `_`)
 *     - curseur keyset (createdAt, id)
 *     - filtres combinés + curseur
 *     - pagination : rows > limit → nextCursor encodé
 *     - dernière page → nextCursor = null
 *     - page vide → nextCursor = null
 *   - **create** :
 *     - happy path : INSERT 11 params, casts `::catalog_item_kind` /
 *       `::numeric` sur `unit_price` et `default_tax_rate_percent`
 *     - `sku = null` (autorise plusieurs articles sans SKU)
 *     - `description / unit / imageUrl / defaultTaxRatePercent = null`
 *     - `isActive = false` explicite (création désactivée)
 *     - throws si RETURNING vide
 *   - **update** :
 *     - patch `name` seul (sans cast)
 *     - patch `unit_price` + `default_tax_rate_percent` (casts `::numeric`)
 *     - patch `sku = null` (retrait)
 *     - patch `isActive = false` (via update)
 *     - body vide → pas d'UPDATE, appelle `findById`
 *     - retour null si introuvable
 *     - anti-régression : `kind`, `currency`, `organization_id`,
 *       `created_at`, `updated_at` JAMAIS dans les SET
 *   - **softDisable** :
 *     - happy : UPDATE is_active = false WHERE id = $1 AND is_active = TRUE
 *     - retour null si déjà désactivé (idempotence SQL)
 *     - retour null si introuvable
 *   - **anti-régression — workflow soft-disable only** :
 *     - le repo n'expose PAS de `delete()`
 *     - le repo n'expose PAS de `reactivate()` dédié
 *       (l'update générique couvre)
 *     - `softDisable()` contient la garde `AND is_active = TRUE`
 *     - `create()` expose `currency` (immuable après) mais
 *       `update()` ne l'expose PAS
 *     - `create()` expose `kind` (immuable après) mais
 *       `update()` ne l'expose PAS
 *
 * Total : **34 tests**.
 *
 * Dépend de :
 *   - `./catalog-items.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0018_catalog_payroll_advances`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  CatalogItemsRepository,
  type CatalogItemsRow,
} from './catalog-items.repository';
import {
  CreateCatalogItemSchema,
  UpdateCatalogItemSchema,
} from './catalog-items.dto';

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
const ITEM_ID = '33333333-3333-4333-8333-333333333333';

/**
 * Row `catalog_items` factice — article `product` actif, avec SKU.
 * Tous les champs nullables remplis.
 */
function makeRow(overrides: Partial<CatalogItemsRow> = {}): CatalogItemsRow {
  return {
    id: ITEM_ID,
    organizationId: ORG_ID,
    kind: 'product',
    sku: 'TSHIRT-BLK-M',
    name: 'T-shirt coton noir (M)',
    description: 'T-shirt 100 % coton, coupe droite',
    unit: 'pièce',
    unitPrice: '12.5000',
    currency: 'XAF',
    imageUrl: 'https://cdn.example.com/tshirt-black-m.jpg',
    defaultTaxRatePercent: '19.2500',
    isActive: true,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: CatalogItemsRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new CatalogItemsRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

/**
 * Encode un curseur `{createdAt, id}` au format base64url — même
 * format que `encodeCursor` / `buildCursorClause`.
 */
function encodeItemCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt, id }), 'utf-8').toString(
    'base64url',
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CatalogItemsRepository', () => {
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

      const result = await h.repo.findById(ctx, ITEM_ID);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM catalog_items');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('unit_price::text');
      expect(sql).toContain('default_tax_rate_percent::text');
      expect(params).toEqual([ITEM_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findById(ctx, 'unknown-uuid');
      expect(result).toBeNull();
    });

    it('retourne un article désactivé (pas de filtre is_active)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isActive: false }));

      const result = await h.repo.findById(ctx, ITEM_ID);

      expect(result?.isActive).toBe(false);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).not.toContain('is_active = TRUE');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY created_at DESC, id DESC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY created_at DESC, id DESC');
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre kind : WHERE kind = $1::catalog_item_kind', async () => {
      await h.repo.list(ctx, { limit: 50, kind: 'service' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('kind = $1::catalog_item_kind');
      expect(params).toEqual(['service', 51]);
    });

    it('filtre isActive=true', async () => {
      await h.repo.list(ctx, { limit: 50, isActive: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_active = $1');
      expect(params).toEqual([true, 51]);
    });

    it('filtre isActive=false (désactivés uniquement)', async () => {
      await h.repo.list(ctx, { limit: 50, isActive: false });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_active = $1');
      expect(params).toEqual([false, 51]);
    });

    it('recherche q : ILIKE sur name (escape)', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'tshirt_%' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain(`name ILIKE $1 ESCAPE '\\'`);
      expect(params[0]).toBe('%tshirt\\_\\%%');
    });

    it('curseur keyset (createdAt, id)', async () => {
      const cursor = encodeItemCursor(
        new Date('2026-01-15T00:00:00Z'),
        ITEM_ID,
      );

      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toMatch(/created_at/);
      expect(sql).toMatch(/id/);
      expect(params[params.length - 1]).toBe(51);
      expect(params).toContain(ITEM_ID);
    });

    it('filtres combinés kind + isActive + q + curseur', async () => {
      const cursor = encodeItemCursor(
        new Date('2026-01-15T00:00:00Z'),
        ITEM_ID,
      );

      await h.repo.list(ctx, {
        limit: 50,
        kind: 'product',
        isActive: true,
        q: 'tshirt',
        cursor,
      });

      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('kind = $1::catalog_item_kind');
      expect(sql).toContain('is_active = $2');
      expect(sql).toContain('name ILIKE $');
      expect(sql).toMatch(/created_at/);
    });

    it('pagination : rows > limit → nextCursor encodé base64url', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          createdAt: new Date(
            `2026-01-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
          ),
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
      expect(decoded.id).toBe(pageRows[49].id);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([makeRow()]);
      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 50 });
      expect(rows).toHaveLength(1);
      expect(nextCursor).toBeNull();
    });

    it('page vide : nextCursor = null', async () => {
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
      kind: 'product' as const,
      sku: 'TSHIRT-BLK-M',
      name: 'T-shirt coton noir (M)',
      description: 'T-shirt 100 % coton',
      unit: 'pièce',
      unitPrice: '12.5000',
      currency: 'XAF',
      imageUrl: 'https://cdn.example.com/tshirt.jpg',
      defaultTaxRatePercent: '19.2500',
      isActive: true,
    };

    it('INSERT 11 params, casts `::catalog_item_kind` + `::numeric`', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, ORG_ID, validDto);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO catalog_items');
      expect(sql).toContain('$2::catalog_item_kind');
      expect(sql).toContain('$7::numeric');
      expect(sql).toContain('$10::numeric');
      expect(sql).toContain('RETURNING');
      expect(params).toHaveLength(11);
      expect(params[0]).toBe(ORG_ID);
      expect(params[1]).toBe('product');
      expect(params[2]).toBe('TSHIRT-BLK-M');
      expect(params[3]).toBe('T-shirt coton noir (M)');
      expect(params[4]).toBe('T-shirt 100 % coton');
      expect(params[5]).toBe('pièce');
      expect(params[6]).toBe('12.5000');
      expect(params[7]).toBe('XAF');
      expect(params[8]).toBe('https://cdn.example.com/tshirt.jpg');
      expect(params[9]).toBe('19.2500');
      expect(params[10]).toBe(true);
      expect(result).toEqual(row);
    });

    it('sku = null (plusieurs articles sans SKU autorisés)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ sku: null }));

      await h.repo.create(ctx, ORG_ID, {
        ...validDto,
        sku: null,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[2]).toBeNull();
    });

    it('champs optionnels null (description, unit, imageUrl, taxRate)', async () => {
      h.queryOne.mockResolvedValue(
        makeRow({
          description: null,
          unit: null,
          imageUrl: null,
          defaultTaxRatePercent: null,
        }),
      );

      await h.repo.create(ctx, ORG_ID, {
        kind: 'service',
        name: 'Consultation ponctuelle',
        unitPrice: '5000.0000',
        currency: 'XAF',
        isActive: true,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[2]).toBeNull(); // sku
      expect(params[4]).toBeNull(); // description
      expect(params[5]).toBeNull(); // unit
      expect(params[8]).toBeNull(); // imageUrl
      expect(params[9]).toBeNull(); // defaultTaxRatePercent
    });

    it('isActive = false explicite (création désactivée)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isActive: false }));

      await h.repo.create(ctx, ORG_ID, {
        ...validDto,
        isActive: false,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[10]).toBe(false);
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(h.repo.create(ctx, ORG_ID, validDto)).rejects.toThrow(
        'catalog_items: INSERT sans RETURNING',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch name seul : SET name = $1, WHERE id = $2', async () => {
      const row = makeRow({ name: 'Nouveau nom' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, ITEM_ID, {
        name: 'Nouveau nom',
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE catalog_items');
      expect(sql).toContain('SET name = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['Nouveau nom', ITEM_ID]);
      expect(result).toEqual(row);
    });

    it('patch unitPrice + defaultTaxRatePercent (casts `::numeric`)', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.update(ctx, ITEM_ID, {
        unitPrice: '99.9999',
        defaultTaxRatePercent: '5.5000',
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('unit_price = $1::numeric');
      expect(sql).toContain('default_tax_rate_percent = $2::numeric');
      expect(params).toEqual(['99.9999', '5.5000', ITEM_ID]);
    });

    it('patch sku = null (retrait du SKU)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ sku: null }));

      await h.repo.update(ctx, ITEM_ID, { sku: null });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('sku = $1');
      expect(params[0]).toBeNull();
    });

    it('patch isActive = false via update (équivalent softDisable)', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isActive: false }));

      await h.repo.update(ctx, ITEM_ID, { isActive: false });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('is_active = $1');
      expect(params).toEqual([false, ITEM_ID]);
    });

    it('body vide → pas d’UPDATE, appelle findById', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, ITEM_ID, {});

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM catalog_items');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'unknown-uuid', {
        name: 'X',
      });
      expect(result).toBeNull();
    });

    it('anti-régression : `kind`, `currency`, `organization_id`, `created_at`, `updated_at` JAMAIS dans les SET', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.update(ctx, ITEM_ID, { name: 'Test' });

      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).not.toMatch(/SET[^W]*\bkind\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bcurrency\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\borganization_id\s*=/);
      expect(sql).not.toMatch(/SET[^W]*\bcreated_at\s*=/);
      // `updated_at` est bumpé par trigger `set_updated_at`, jamais
      // dans le SET applicatif.
      expect(sql).not.toMatch(/SET[^W]*\bupdated_at\s*=/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // softDisable
  // ──────────────────────────────────────────────────────────────────────

  describe('softDisable', () => {
    it('UPDATE SET is_active = false WHERE id = $1 AND is_active = TRUE', async () => {
      const row = makeRow({ isActive: false });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.softDisable(ctx, ITEM_ID);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE catalog_items');
      expect(sql).toContain('SET is_active = false');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).toContain('AND is_active = TRUE');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([ITEM_ID]);
      expect(result?.isActive).toBe(false);
    });

    it('retourne null si déjà désactivé (garde SQL `is_active = TRUE`)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.softDisable(ctx, ITEM_ID);
      expect(result).toBeNull();
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('AND is_active = TRUE');
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.softDisable(ctx, 'unknown-uuid');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — workflow soft-disable only
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — workflow soft-disable only', () => {
    it('le repo n’expose PAS de méthode delete() (FK bloquante + pas de hard delete)', () => {
      // `invoice_lines.catalog_item_id` (FK NO ACTION) bloque le
      // DELETE si l'article est référencé. Le plan ne prévoit PAS de
      // hard DELETE — seul `softDisable()` retire l'article d'usage.
      expect(
        (h.repo as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode reactivate() dédiée', () => {
      // La réactivation passe par `update({ isActive: true })` — pas
      // de méthode dédiée dans le plan.
      expect(
        (h.repo as unknown as Record<string, unknown>).reactivate,
      ).toBeUndefined();
    });

    it('softDisable() contient la garde `AND is_active = TRUE`', async () => {
      h.queryOne.mockResolvedValue(makeRow({ isActive: false }));

      await h.repo.softDisable(ctx, ITEM_ID);

      const [, sql] = h.queryOne.mock.calls[0];
      // Anti-régression : sans cette garde, un double-disable
      // réussirait silencieusement (idempotence par absence de
      // changement). Avec la garde, le second appel retourne null —
      // le service peut distinguer 404 vs 409.
      expect(sql).toContain('AND is_active = TRUE');
    });

    it('create() expose currency (obligatoire) mais update() ne l’expose PAS', async () => {
      // Vérifie la structure du DTO — `kind` et `currency` présents
      // dans le create, absents du update.
      const createDtoKeys = Object.keys(CreateCatalogItemSchema.shape);
      const updateDtoKeys = Object.keys(UpdateCatalogItemSchema.shape);
      expect(createDtoKeys).toContain('kind');
      expect(createDtoKeys).toContain('currency');
      expect(updateDtoKeys).not.toContain('kind');
      expect(updateDtoKeys).not.toContain('currency');
    });

    it('create() et update() excluent organization_id (déduit du ctx)', async () => {
      const createDtoKeys = Object.keys(CreateCatalogItemSchema.shape);
      const updateDtoKeys = Object.keys(UpdateCatalogItemSchema.shape);
      expect(createDtoKeys).not.toContain('organizationId');
      expect(updateDtoKeys).not.toContain('organizationId');
    });
  });
});
