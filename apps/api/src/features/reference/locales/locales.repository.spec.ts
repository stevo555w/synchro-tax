/**
 * Rôle : Tests unitaires du `LocalesRepository`. Les méthodes héritées
 * de `SqlRepository` (`query`, `queryOne`, `execute`) sont espionnées
 * via `vi.spyOn` — aucune connexion DB, aucun réseau.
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
 *     - filtre isRtl : WHERE is_rtl = $1
 *     - filtre isEnabled + isRtl combinés
 *     - curseur : WHERE code > $cursor
 *     - filtre + curseur combinés
 *     - pagination : rows > limit → nextCursor = dernier code
 *     - dernière page : rows ≤ limit → nextCursor = null
 *     - page vide : nextCursor = null
 *   - **listEnabled** :
 *     - SELECT WHERE is_enabled = TRUE, ORDER BY code ASC
 *     - retour vide si aucune locale activée
 *   - **create** :
 *     - happy path : INSERT ... RETURNING, 5 params
 *     - logoUrl null si absent
 *     - throws si RETURNING vide (bug schéma)
 *   - **update** :
 *     - patch partiel : SET name = $1, WHERE code = $2
 *     - body vide → pas d'UPDATE, appelle findByCode
 *     - logoUrl null explicite (clear)
 *     - multi-champs ordre préservé
 *     - retour null si introuvable
 *   - **delete** :
 *     - happy : DELETE WHERE code = $1, execute → 1 → true
 *     - not found : execute → 0 → false
 *
 * Dépend de :
 *   - `./locales.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import type { TenantContext } from '../../../database/tenant-context';
import type { TenantContextRunner } from '../../../database/tenant-context';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ListLocalesQuerySchema } from './locales.dto';
import { LocalesRepository, type LocalesRow } from './locales.repository';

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

/** Row `locales` factice. */
function makeLocaleRow(overrides: Partial<LocalesRow> = {}): LocalesRow {
  return {
    code: 'fr',
    name: 'Français',
    logoUrl: null,
    isRtl: false,
    isEnabled: true,
    ...overrides,
  };
}

/**
 * Harness : `SqlRepository` helpers espionnés. `query`/`queryOne`/
 * `execute` sont les 3 seuls points d'entrée SQL utilisés par
 * `LocalesRepository` — les stubber garantit qu'aucune requête
 * réelle n'est émise.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: LocalesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new LocalesRepository(runner);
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

describe('LocalesRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('SELECT par code = $1, retourne la row', async () => {
      const row = makeLocaleRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(ctx, 'fr');

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM locales');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['fr']);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCode(ctx, 'xx');
      expect(result).toBeNull();
    });
  });

  describe('ListLocalesQuerySchema', () => {
    it('normalise et accepte une recherche q comprise entre 1 et 100 caractères', () => {
      expect(ListLocalesQuerySchema.parse({ q: '  français  ' })).toMatchObject(
        {
          q: 'français',
          limit: 50,
        },
      );
    });

    it('rejette une recherche q vide ou dépassant 100 caractères', () => {
      expect(ListLocalesQuerySchema.safeParse({ q: '   ' }).success).toBe(
        false,
      );
      expect(
        ListLocalesQuerySchema.safeParse({ q: 'x'.repeat(101) }).success,
      ).toBe(false);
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

    it('filtre isRtl=true : WHERE is_rtl = $1', async () => {
      await h.repo.list(ctx, { limit: 50, isRtl: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_rtl = $1');
      expect(params).toEqual([true, 51]);
    });

    it('recherche q sur le code et le nom, insensible à la casse', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'fran' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('(code ILIKE $1 OR name ILIKE $1)');
      expect(params).toEqual(['%fran%', 51]);
    });

    it('échappe les jokers SQL dans q', async () => {
      await h.repo.list(ctx, { limit: 50, q: String.raw`100%_\\lang` });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('(code ILIKE $1 OR name ILIKE $1)');
      expect(params).toEqual([String.raw`%100\%\_\\\\lang%`, 51]);
    });

    it('filtre isEnabled + isRtl combinés', async () => {
      await h.repo.list(ctx, { limit: 50, isEnabled: true, isRtl: false });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_enabled = $1');
      expect(sql).toContain('is_rtl = $2');
      expect(params).toEqual([true, false, 51]);
    });

    it('combine filtres, recherche et curseur dans l’ordre des paramètres', async () => {
      await h.repo.list(ctx, {
        limit: 50,
        isEnabled: true,
        isRtl: false,
        q: 'fran',
        cursor: 'ar',
      });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_enabled = $1');
      expect(sql).toContain('is_rtl = $2');
      expect(sql).toContain('(code ILIKE $3 OR name ILIKE $3)');
      expect(sql).toContain('code > $4');
      expect(params).toEqual([true, false, '%fran%', 'ar', 51]);
    });

    it('curseur : WHERE code > $cursor', async () => {
      await h.repo.list(ctx, { limit: 50, cursor: 'fr' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('code > $1');
      expect(params).toEqual(['fr', 51]);
    });

    it('filtre + curseur combinés', async () => {
      await h.repo.list(ctx, { limit: 50, isEnabled: true, cursor: 'ar' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_enabled = $1');
      expect(sql).toContain('code > $2');
      expect(params).toEqual([true, 'ar', 51]);
    });

    it('pagination : rows > limit → nextCursor = dernier code', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeLocaleRow({
          code: `l${String(i).padStart(2, '0')}`,
          name: `Langue ${i}`,
        }),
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
        makeLocaleRow(),
        makeLocaleRow({ code: 'pt', name: 'Português' }),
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
      const rows = [makeLocaleRow()];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listEnabled(ctx);

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_enabled = TRUE');
      expect(sql).toContain('ORDER BY code ASC');
      expect(params).toEqual([]);
      expect(result).toEqual(rows);
    });

    it('retourne [] si aucune locale activée', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.listEnabled(ctx);
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('INSERT avec 5 params, RETURNING complet', async () => {
      const row = makeLocaleRow({
        code: 'swa',
        name: 'Kiswahili',
        logoUrl: 'https://cdn.guc.cm/swa.svg',
      });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, {
        code: 'swa',
        name: 'Kiswahili',
        logoUrl: 'https://cdn.guc.cm/swa.svg',
        isRtl: false,
        isEnabled: true,
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO locales');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        'swa',
        'Kiswahili',
        'https://cdn.guc.cm/swa.svg',
        false,
        true,
      ]);
      expect(result).toEqual(row);
    });

    it('logoUrl absent → null en base', async () => {
      h.queryOne.mockResolvedValue(makeLocaleRow());
      await h.repo.create(ctx, {
        code: 'swa',
        name: 'Kiswahili',
        isRtl: false,
        isEnabled: true,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[2]).toBeNull();
    });

    it('isRtl=true (arabe) respecté', async () => {
      h.queryOne.mockResolvedValue(makeLocaleRow({ code: 'ar', isRtl: true }));
      await h.repo.create(ctx, {
        code: 'ar',
        name: 'العربية',
        isRtl: true,
        isEnabled: true,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[3]).toBe(true);
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, {
          code: 'de',
          name: 'Deutsch',
          isRtl: false,
          isEnabled: true,
        }),
      ).rejects.toThrow('locales: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch partiel : SET explicite, WHERE code = $n', async () => {
      const row = makeLocaleRow({ name: 'Français (France)' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'fr', {
        name: 'Français (France)',
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE locales');
      expect(sql).toContain('SET name = $1');
      expect(sql).toContain('WHERE code = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['Français (France)', 'fr']);
      expect(result).toEqual(row);
    });

    it('multi-champs : SET ordonné, params dans l’ordre', async () => {
      h.queryOne.mockResolvedValue(makeLocaleRow());

      await h.repo.update(ctx, 'ar', {
        name: 'العربية',
        isRtl: true,
        isEnabled: false,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('name = $1');
      expect(sql).toContain('is_rtl = $2');
      expect(sql).toContain('is_enabled = $3');
      expect(sql).toContain('WHERE code = $4');
      expect(params).toEqual(['العربية', true, false, 'ar']);
    });

    it('body vide → pas d’UPDATE, appelle findByCode', async () => {
      const row = makeLocaleRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'fr', {});

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM locales');
      expect(sql).toContain('WHERE code = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('logoUrl null explicite (clear)', async () => {
      h.queryOne.mockResolvedValue(makeLocaleRow({ logoUrl: null }));

      await h.repo.update(ctx, 'fr', { logoUrl: null });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('logo_url = $1');
      expect(params).toEqual([null, 'fr']);
    });

    it('retourne null si la locale est introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'xx', { name: 'Test' });
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE code = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, 'de');

      expect(h.execute).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM locales');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['de']);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, 'xx');
      expect(result).toBe(false);
    });
  });
});
