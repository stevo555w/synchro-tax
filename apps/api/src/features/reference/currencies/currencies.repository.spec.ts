/**
 * Rôle : Tests unitaires du `CurrenciesRepository`. Les méthodes
 * héritées de `SqlRepository` (`query`, `queryOne`, `execute`) sont
 * espionnées via `vi.spyOn` — aucune connexion DB, aucun réseau.
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b) les
 *     paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findByCode** :
 *     - happy path : SELECT `code = $1`, retour row
 *     - not found : null
 *   - **list** :
 *     - sans filtre : SELECT simple, ORDER BY code ASC, LIMIT 51
 *     - filtre isEnabled : WHERE is_enabled = $1
 *     - curseur : WHERE code > $cursor
 *     - pagination : rows > limit → nextCursor = dernier code
 *     - dernière page : rows ≤ limit → nextCursor = null
 *     - page vide : nextCursor = null
 *   - **listEnabled** :
 *     - SELECT WHERE is_enabled = TRUE, ORDER BY code ASC
 *     - retour vide si aucune devise activée
 *   - **create** :
 *     - happy path : INSERT ... RETURNING, 4 params
 *     - isEnabled true par défaut via Zod
 *     - throws si RETURNING vide (bug schéma)
 *   - **update** :
 *     - patch partiel : SET name = $1, WHERE code = $2
 *     - body vide → pas d'UPDATE, appelle findByCode
 *     - multi-champs ordre préservé
 *     - retour null si introuvable
 *   - **delete** :
 *     - happy : DELETE WHERE code = $1, execute → 1 → true
 *     - not found : execute → 0 → false
 *
 * Dépend de :
 *   - `./currencies.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { TenantContextRunner } from '../../../database/tenant-context';
import {
  CurrenciesRepository,
  type CurrenciesRow,
} from './currencies.repository';
import { ListCurrenciesQuerySchema } from './currencies.dto';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Contexte tenant minimal — pas utilisé par les policies (table globale). */
function makeCtx(): TenantContext {
  return {
    userId: 'user-uuid',
    organizationIds: [],
  };
}

/** Row `currencies` factice. */
function makeCurrencyRow(
  overrides: Partial<CurrenciesRow> = {},
): CurrenciesRow {
  return {
    code: 'XAF',
    name: 'Franc CFA (BEAC)',
    minorUnit: 0,
    isEnabled: true,
    ...overrides,
  };
}

/**
 * Harness : `SqlRepository` helpers espionnés. `query`/`queryOne`/
 * `execute` sont les 3 seuls points d'entrée SQL utilisés par
 * `CurrenciesRepository` — les stubber garantit qu'aucune requête
 * réelle n'est émise.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: CurrenciesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new CurrenciesRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  // Remplace les helpers hérités de SqlRepository.
  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CurrenciesRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  describe('ListCurrenciesQuerySchema', () => {
    it('normalise et accepte une recherche de 1 à 100 caractères', () => {
      const query = ListCurrenciesQuerySchema.parse({ q: '  Franc  ' });

      expect(query.q).toBe('Franc');
    });

    it('rejette une recherche vide ou trop longue', () => {
      expect(() => ListCurrenciesQuerySchema.parse({ q: '   ' })).toThrow();
      expect(() =>
        ListCurrenciesQuerySchema.parse({ q: 'x'.repeat(101) }),
      ).toThrow();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('SELECT par code = $1, retourne la row', async () => {
      const row = makeCurrencyRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(ctx, 'XAF');

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM currencies');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['XAF']);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCode(ctx, 'XXX');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : SELECT simple, ORDER BY code ASC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY code ASC');
      expect(sql).toContain(`LIMIT $1`);
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre isEnabled=true : WHERE is_enabled = $1', async () => {
      await h.repo.list(ctx, { limit: 50, isEnabled: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_enabled = $1');
      expect(params).toEqual([true, 51]);
    });

    it('filtre isEnabled=false : WHERE is_enabled = $1', async () => {
      await h.repo.list(ctx, { limit: 50, isEnabled: false });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_enabled = $1');
      expect(params).toEqual([false, 51]);
    });

    it('recherche q sur le code et le nom, insensible à la casse', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'Franc' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('(code ILIKE $1 OR name ILIKE $1)');
      expect(params).toEqual(['%Franc%', 51]);
    });

    it('échappe les jokers SQL dans q', async () => {
      await h.repo.list(ctx, { limit: 50, q: String.raw`100%_\\euro` });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('(code ILIKE $1 OR name ILIKE $1)');
      expect(params).toEqual([String.raw`%100\%\_\\\\euro%`, 51]);
    });

    it('curseur : WHERE code > $cursor', async () => {
      await h.repo.list(ctx, { limit: 50, cursor: 'XAF' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('code > $1');
      expect(params).toEqual(['XAF', 51]);
    });

    it('combine filtre, recherche et curseur dans l’ordre des paramètres', async () => {
      await h.repo.list(ctx, {
        limit: 50,
        isEnabled: true,
        q: 'Franc',
        cursor: 'EUR',
      });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_enabled = $1');
      expect(sql).toContain('(code ILIKE $2 OR name ILIKE $2)');
      expect(sql).toContain('code > $3');
      expect(params).toEqual([true, '%Franc%', 'EUR', 51]);
    });

    it('filtre + curseur combinés', async () => {
      await h.repo.list(ctx, { limit: 50, isEnabled: true, cursor: 'EUR' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_enabled = $1');
      expect(sql).toContain('code > $2');
      expect(params).toEqual([true, 'EUR', 51]);
    });

    it('pagination : rows > limit → nextCursor = dernier code', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeCurrencyRow({ code: `D${String(i).padStart(2, '0')}` }),
      );
      h.query.mockResolvedValue(rows);

      const { rows: pageRows, nextCursor } = await h.repo.list(ctx, {
        limit: 50,
      });

      expect(pageRows).toHaveLength(50);
      expect(nextCursor).toBe(pageRows[49].code);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([
        makeCurrencyRow(),
        makeCurrencyRow({ code: 'XOF' }),
      ]);

      const { rows, nextCursor } = await h.repo.list(ctx, { limit: 50 });

      expect(rows).toHaveLength(2);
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
  // listEnabled
  // ──────────────────────────────────────────────────────────────────────

  describe('listEnabled', () => {
    it('SELECT WHERE is_enabled = TRUE, ORDER BY code ASC', async () => {
      const rows = [makeCurrencyRow()];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listEnabled(ctx);

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_enabled = TRUE');
      expect(sql).toContain('ORDER BY code ASC');
      expect(params).toEqual([]);
      expect(result).toEqual(rows);
    });

    it('retourne [] si aucune devise activée', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.listEnabled(ctx);
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('INSERT avec 4 params, RETURNING complet', async () => {
      const row = makeCurrencyRow({ code: 'EUR', name: 'Euro', minorUnit: 2 });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, {
        code: 'EUR',
        name: 'Euro',
        minorUnit: 2,
        isEnabled: true,
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO currencies');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['EUR', 'Euro', 2, true]);
      expect(result).toEqual(row);
    });

    it('isEnabled=false explicite respecté', async () => {
      h.queryOne.mockResolvedValue(makeCurrencyRow({ isEnabled: false }));
      await h.repo.create(ctx, {
        code: 'USD',
        name: 'Dollar',
        minorUnit: 2,
        isEnabled: false,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[3]).toBe(false);
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, {
          code: 'GBP',
          name: 'Pound',
          minorUnit: 2,
          isEnabled: true,
        }),
      ).rejects.toThrow('currencies: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch partiel : SET explicite, WHERE code = $n', async () => {
      const row = makeCurrencyRow({ name: 'Euro (UE)' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'EUR', { name: 'Euro (UE)' });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE currencies');
      expect(sql).toContain('SET name = $1');
      expect(sql).toContain('WHERE code = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['Euro (UE)', 'EUR']);
      expect(result).toEqual(row);
    });

    it('multi-champs : SET ordonné, params dans l’ordre', async () => {
      h.queryOne.mockResolvedValue(makeCurrencyRow());

      await h.repo.update(ctx, 'EUR', {
        name: 'Euro',
        minorUnit: 2,
        isEnabled: false,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('name = $1');
      expect(sql).toContain('minor_unit = $2');
      expect(sql).toContain('is_enabled = $3');
      expect(sql).toContain('WHERE code = $4');
      expect(params).toEqual(['Euro', 2, false, 'EUR']);
    });

    it('body vide → pas d’UPDATE, appelle findByCode', async () => {
      const row = makeCurrencyRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'XAF', {});

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM currencies');
      expect(sql).toContain('WHERE code = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('retourne null si la devise est introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'XXX', { name: 'Test' });
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE code = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, 'EUR');

      expect(h.execute).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM currencies');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['EUR']);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, 'XXX');
      expect(result).toBe(false);
    });
  });
});
