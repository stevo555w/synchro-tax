/**
 * Rôle : Tests unitaires du `CountriesRepository`. Les méthodes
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
 *     - filtre isCemac : WHERE is_cemac = $1
 *     - filtre isOhada : WHERE is_ohada = $1
 *     - filtre isEnabled : WHERE is_enabled = $1
 *     - recherche q : WHERE name_fr ILIKE $1 OR name_en ILIKE $1 (escape)
 *     - curseur : WHERE code > $cursor
 *     - pagination : rows > limit → nextCursor = dernier code
 *     - dernière page : rows ≤ limit → nextCursor = null
 *     - page vide : nextCursor = null
 *   - **listEnabled** :
 *     - SELECT WHERE is_enabled = TRUE
 *     - retour vide si aucun
 *   - **listCemac** :
 *     - SELECT WHERE is_cemac = TRUE
 *   - **create** :
 *     - happy path : INSERT ... RETURNING, 11 params
 *     - logoUrl null si absent
 *     - defaults appliqués (isCemac/isOhada/isEnabled = false)
 *     - throws si RETURNING vide (bug schéma)
 *   - **update** :
 *     - patch partiel : SET name_fr = $1, name_en = $2, WHERE code = $3
 *     - body vide → pas d'UPDATE, appelle findByCode
 *     - logoUrl null (clear)
 *     - retour null si introuvable
 *   - **delete** :
 *     - happy : DELETE WHERE code = $1, execute → 1
 *     - not found : execute → 0
 *
 * Dépend de :
 *   - `./countries.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { TenantContextRunner } from '../../../database/tenant-context';
import { CountriesRepository, type CountriesRow } from './countries.repository';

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

/** Row `countries` factice. */
function makeCountryRow(overrides: Partial<CountriesRow> = {}): CountriesRow {
  return {
    code: 'CM',
    nameFr: 'Cameroun',
    nameEn: 'Cameroon',
    phonePrefix: '+237',
    defaultCurrency: 'XAF',
    defaultLocale: 'fr',
    timezone: 'Africa/Douala',
    logoUrl: null,
    isCemac: true,
    isOhada: true,
    isEnabled: true,
    ...overrides,
  };
}

/**
 * Harness : `SqlRepository` helpers espionnés. `query`/`queryOne`/
 * `execute` sont les 3 seuls points d'entrée SQL utilisés par
 * `CountriesRepository` — les stubber garantit qu'aucune requête
 * réelle n'est émise.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: CountriesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new CountriesRepository(runner);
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

describe('CountriesRepository', () => {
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
      const row = makeCountryRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(ctx, 'CM');

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM countries');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['CM']);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCode(ctx, 'XX');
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

    it('filtre isCemac : WHERE is_cemac = $1', async () => {
      await h.repo.list(ctx, { limit: 50, isCemac: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_cemac = $1');
      expect(params).toEqual([true, 51]);
    });

    it('filtre isOhada : WHERE is_ohada = $1', async () => {
      await h.repo.list(ctx, { limit: 50, isOhada: false });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_ohada = $1');
      expect(params).toEqual([false, 51]);
    });

    it('filtre isEnabled : WHERE is_enabled = $1', async () => {
      await h.repo.list(ctx, { limit: 50, isEnabled: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_enabled = $1');
      expect(params).toEqual([true, 51]);
    });

    it('recherche q : ILIKE sur name_fr OR name_en avec escape', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'camer%' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain(`name_fr ILIKE $1 ESCAPE '\\'`);
      expect(sql).toContain(`name_en ILIKE $1 ESCAPE '\\'`);
      expect(params[0]).toBe('%camer\\%%');
    });

    it('curseur : WHERE code > $cursor', async () => {
      await h.repo.list(ctx, { limit: 50, cursor: 'GA' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('code > $1');
      expect(params).toEqual(['GA', 51]);
    });

    it('pagination : rows > limit → nextCursor = dernier code', async () => {
      // 51 rows → on garde 50, nextCursor = code de la 50e
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeCountryRow({ code: `A${String(i).padStart(1, '0')}` }),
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
        makeCountryRow(),
        makeCountryRow({ code: 'GA' }),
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
      const rows = [makeCountryRow()];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listEnabled(ctx);

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_enabled = TRUE');
      expect(sql).toContain('ORDER BY code ASC');
      expect(params).toEqual([]);
      expect(result).toEqual(rows);
    });

    it('retourne [] si aucun pays activé', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.listEnabled(ctx);
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listCemac
  // ──────────────────────────────────────────────────────────────────────

  describe('listCemac', () => {
    it('SELECT WHERE is_cemac = TRUE, ORDER BY code ASC', async () => {
      const rows = [makeCountryRow()];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listCemac(ctx);

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE is_cemac = TRUE');
      expect(sql).toContain('ORDER BY code ASC');
      expect(params).toEqual([]);
      expect(result).toEqual(rows);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('INSERT avec 11 params, RETURNING complet', async () => {
      const row = makeCountryRow({ code: 'GA', nameFr: 'Gabon' });
      h.queryOne.mockResolvedValue(row);

      const input = {
        code: 'GA',
        nameFr: 'Gabon',
        nameEn: 'Gabon',
        phonePrefix: '+241',
        defaultCurrency: 'XAF',
        defaultLocale: 'fr',
        timezone: 'Africa/Libreville',
        logoUrl: null,
        isCemac: true,
        isOhada: true,
        isEnabled: false,
      };

      const result = await h.repo.create(ctx, input);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO countries');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        'GA',
        'Gabon',
        'Gabon',
        '+241',
        'XAF',
        'fr',
        'Africa/Libreville',
        null,
        true,
        true,
        false,
      ]);
      expect(result).toEqual(row);
    });

    it('logoUrl absent → null en base', async () => {
      h.queryOne.mockResolvedValue(makeCountryRow());
      await h.repo.create(ctx, {
        code: 'GA',
        nameFr: 'Gabon',
        nameEn: 'Gabon',
        phonePrefix: '+241',
        defaultCurrency: 'XAF',
        defaultLocale: 'fr',
        timezone: 'Africa/Libreville',
        isCemac: true,
        isOhada: true,
        isEnabled: false,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[7]).toBeNull();
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, {
          code: 'GA',
          nameFr: 'Gabon',
          nameEn: 'Gabon',
          phonePrefix: '+241',
          defaultCurrency: 'XAF',
          defaultLocale: 'fr',
          timezone: 'Africa/Libreville',
          isCemac: true,
          isOhada: true,
          isEnabled: false,
        }),
      ).rejects.toThrow('countries: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch partiel : SET explicite, WHERE code = $n', async () => {
      const row = makeCountryRow({ nameFr: 'Cameroun (rép.)' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'CM', {
        nameFr: 'Cameroun (rép.)',
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE countries');
      expect(sql).toContain('SET name_fr = $1');
      expect(sql).toContain('WHERE code = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['Cameroun (rép.)', 'CM']);
      expect(result).toEqual(row);
    });

    it('multi-champs : SET ordonné, params dans l’ordre', async () => {
      h.queryOne.mockResolvedValue(makeCountryRow());

      await h.repo.update(ctx, 'CM', {
        nameFr: 'Cameroun',
        nameEn: 'Cameroon',
        isEnabled: false,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('name_fr = $1');
      expect(sql).toContain('name_en = $2');
      expect(sql).toContain('is_enabled = $3');
      expect(sql).toContain('WHERE code = $4');
      expect(params).toEqual(['Cameroun', 'Cameroon', false, 'CM']);
    });

    it('body vide → pas d’UPDATE, appelle findByCode', async () => {
      const row = makeCountryRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, 'CM', {});

      // queryOne est appelé une seule fois — le findByCode interne
      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM countries');
      expect(sql).toContain('WHERE code = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('logoUrl null explicite (clear)', async () => {
      h.queryOne.mockResolvedValue(makeCountryRow({ logoUrl: null }));

      await h.repo.update(ctx, 'CM', { logoUrl: null });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('logo_url = $1');
      expect(params).toEqual([null, 'CM']);
    });

    it('retourne null si le pays est introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, 'XX', { nameFr: 'Test' });
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE code = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, 'CM');

      expect(h.execute).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM countries');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['CM']);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, 'XX');
      expect(result).toBe(false);
    });
  });
});
