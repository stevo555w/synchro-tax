/**
 * Rôle : Tests unitaires du `TaxAuthoritiesRepository`. Les méthodes
 * héritées de `SqlRepository` (`query`, `queryOne`, `execute`) sont
 * espionnées via `vi.spyOn` — aucune connexion DB, aucun réseau.
 *
 * ⚠️ **Particularité** — premier repository de la feature `reference`
 *    avec UUID PK + `created_at`. La pagination keyset est
 *    `(createdAt DESC, id DESC)` via `encodeCursor`/`buildCursorClause`
 *    (comme `users.repository.ts`), contrairement aux 3 premiers
 *    référentiels qui paginent sur `code ASC`.
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Le curseur est construit en test via `encodeCursor` (fonction
 *     réelle importée) pour garantir le round-trip.
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b) les
 *     paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findById** :
 *     - happy path : SELECT `id = $1`, retour row
 *     - not found : null
 *   - **findByCode** :
 *     - happy path : SELECT `code = $1`, retour row
 *     - not found : null
 *   - **listByCountry** :
 *     - SELECT WHERE country_code = $1, ORDER BY created_at ASC
 *     - retour vide si aucun
 *   - **list** :
 *     - sans filtre : SELECT simple, ORDER BY created_at DESC, id DESC, LIMIT 51
 *     - filtre countryCode : WHERE country_code = $1
 *     - filtre kind : WHERE kind = $1
 *     - filtres combinés
 *     - recherche q : ILIKE sur name/code, paramètre unique et caractères génériques échappés
 *     - curseur : WHERE contient le prédicat keyset (created_at, id)
 *     - pagination : rows > limit → nextCursor = encodeCursor({createdAt, id})
 *     - dernière page : rows ≤ limit → nextCursor = null
 *     - page vide : nextCursor = null
 *   - **create** :
 *     - happy path : INSERT ... RETURNING, 6 params
 *     - logoUrl/websiteUrl null si absents
 *     - throws si RETURNING vide (bug schéma)
 *   - **update** :
 *     - patch partiel : SET name = $1, WHERE id = $2
 *     - body vide → pas d'UPDATE, appelle findById
 *     - logoUrl null explicite (clear)
 *     - multi-champs ordre préservé
 *     - retour null si introuvable
 *   - **delete** :
 *     - happy : DELETE WHERE id = $1, execute → 1 → true
 *     - not found : execute → 0 → false
 *
 * Dépend de :
 *   - `./tax-authorities.repository.ts`
 *   - `apps/api/src/common/pagination/cursor.ts` (`encodeCursor`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { encodeCursor } from '../../../common/pagination/cursor';
import type { TenantContext } from '../../../database/tenant-context';
import type { TenantContextRunner } from '../../../database/tenant-context';
import {
  TaxAuthoritiesRepository,
  type TaxAuthoritiesRow,
} from './tax-authorities.repository';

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

/** UUID valides pour les tests. */
const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';

/** Row `tax_authorities` factice. */
function makeTaxAuthorityRow(
  overrides: Partial<TaxAuthoritiesRow> = {},
): TaxAuthoritiesRow {
  return {
    id: UUID_1,
    countryCode: 'CM',
    code: 'cm_dgi',
    name: 'Direction Générale des Impôts (Cameroun)',
    kind: 'tax',
    logoUrl: null,
    websiteUrl: 'https://impots.cm',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

/**
 * Harness : `SqlRepository` helpers espionnés. `query`/`queryOne`/
 * `execute` sont les 3 seuls points d'entrée SQL utilisés par
 * `TaxAuthoritiesRepository` — les stubber garantit qu'aucune requête
 * réelle n'est émise.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: TaxAuthoritiesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new TaxAuthoritiesRepository(runner);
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

describe('TaxAuthoritiesRepository', () => {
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
    it('SELECT par id = $1, retourne la row', async () => {
      const row = makeTaxAuthorityRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findById(ctx, UUID_1);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM tax_authorities');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([UUID_1]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findById(ctx, UUID_3);
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('SELECT par code = $1, retourne la row', async () => {
      const row = makeTaxAuthorityRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCode(ctx, 'cm_dgi');

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM tax_authorities');
      expect(sql).toContain('WHERE code = $1');
      expect(params).toEqual(['cm_dgi']);
      expect(result).toEqual(row);
    });

    it('retourne null si le code n’existe pas', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCode(ctx, 'xx_unknown');
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listByCountry
  // ──────────────────────────────────────────────────────────────────────

  describe('listByCountry', () => {
    it('SELECT WHERE country_code = $1, ORDER BY created_at ASC, id ASC', async () => {
      const rows = [
        makeTaxAuthorityRow(),
        makeTaxAuthorityRow({
          id: UUID_2,
          code: 'cm_douanes',
          kind: 'customs',
        }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.listByCountry(ctx, 'CM');

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE country_code = $1');
      expect(sql).toContain('ORDER BY created_at ASC, id ASC');
      expect(params).toEqual(['CM']);
      expect(result).toEqual(rows);
    });

    it('retourne [] si aucun pays trouvé', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.listByCountry(ctx, 'XX');
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY created_at DESC, id DESC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY created_at DESC, id DESC');
      expect(sql).toContain(`LIMIT $1`);
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre countryCode : WHERE country_code = $1', async () => {
      await h.repo.list(ctx, { limit: 50, countryCode: 'CM' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('country_code = $1');
      expect(params).toEqual(['CM', 51]);
    });

    it('filtre kind : WHERE kind = $1', async () => {
      await h.repo.list(ctx, { limit: 50, kind: 'customs' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('kind = $1');
      expect(params).toEqual(['customs', 51]);
    });

    it('filtres combinés countryCode + kind', async () => {
      await h.repo.list(ctx, {
        limit: 50,
        countryCode: 'CM',
        kind: 'tax',
      });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('country_code = $1');
      expect(sql).toContain('kind = $2');
      expect(params).toEqual(['CM', 'tax', 51]);
    });

    it('recherche q : ILIKE sur name et code avec un paramètre partagé', async () => {
      await h.repo.list(ctx, { limit: 50, q: 'direction' });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('(name ILIKE $1 OR code ILIKE $1)');
      expect(params).toEqual(['%direction%', 51]);
    });

    it('échappe les jokers SQL dans q pour une recherche littérale', async () => {
      await h.repo.list(ctx, { limit: 50, q: String.raw`100%_\\` });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('(name ILIKE $1 OR code ILIKE $1)');
      expect(params).toEqual([String.raw`%100\%\_\\\\%`, 51]);
    });

    it('combine q avec countryCode, kind et le curseur avant la limite', async () => {
      const cursor = encodeCursor({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        id: UUID_1,
      });

      await h.repo.list(ctx, {
        limit: 50,
        countryCode: 'CM',
        kind: 'tax',
        q: 'direction',
        cursor,
      });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('country_code = $1');
      expect(sql).toContain('kind = $2');
      expect(sql).toContain('(name ILIKE $3 OR code ILIKE $3)');
      expect(params.slice(0, 3)).toEqual(['CM', 'tax', '%direction%']);
      expect(params.at(-1)).toBe(51);
    });

    it('curseur : WHERE contient un prédicat keyset (created_at, id)', async () => {
      // Build a valid cursor (round-trip via encodeCursor)
      const cursor = encodeCursor({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        id: UUID_1,
      });

      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      // The buildCursorClause function generates (created_at, id) < ($N, $N+1)
      // or a similar tuple comparison. We assert the structure exists.
      expect(sql).toMatch(/created_at/);
      expect(sql).toMatch(/id/);
      // Last param is limit (51), cursor params are before
      expect(params[params.length - 1]).toBe(51);
      // Cursor params should be present (2 values: createdAt, id)
      expect(params.length).toBe(3); // cursor_createdAt, cursor_id, limit
    });

    it('curseur + filtre countryCode combinés', async () => {
      const cursor = encodeCursor({
        createdAt: new Date('2026-01-01T00:00:00Z'),
        id: UUID_1,
      });

      await h.repo.list(ctx, { limit: 50, countryCode: 'CM', cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('country_code = $1');
      expect(sql).toMatch(/created_at/);
      expect(params[params.length - 1]).toBe(51);
    });

    it('pagination : rows > limit → nextCursor = encodeCursor({createdAt, id})', async () => {
      // Build 51 rows with distinct (createdAt, id) tuples
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeTaxAuthorityRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          code: `authority_${i}`,
          createdAt: new Date(Date.UTC(2026, 0, i + 1)),
        }),
      );
      h.query.mockResolvedValue(rows);

      const { rows: pageRows, nextCursor } = await h.repo.list(ctx, {
        limit: 50,
      });

      expect(pageRows).toHaveLength(50);
      const last = pageRows[49];
      expect(nextCursor).toBe(
        encodeCursor({ createdAt: last.createdAt, id: last.id }),
      );
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([
        makeTaxAuthorityRow(),
        makeTaxAuthorityRow({ id: UUID_2, code: 'cm_douanes' }),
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
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('INSERT avec 6 params, RETURNING complet', async () => {
      const row = makeTaxAuthorityRow({
        countryCode: 'GA',
        code: 'ga_dgi',
        name: 'Direction Générale des Impôts (Gabon)',
        kind: 'tax',
        logoUrl: 'https://cdn.guc.cm/ga_dgi.svg',
        websiteUrl: 'https://impots.ga',
      });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, {
        countryCode: 'GA',
        code: 'ga_dgi',
        name: 'Direction Générale des Impôts (Gabon)',
        kind: 'tax',
        logoUrl: 'https://cdn.guc.cm/ga_dgi.svg',
        websiteUrl: 'https://impots.ga',
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO tax_authorities');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        'GA',
        'ga_dgi',
        'Direction Générale des Impôts (Gabon)',
        'tax',
        'https://cdn.guc.cm/ga_dgi.svg',
        'https://impots.ga',
      ]);
      expect(result).toEqual(row);
    });

    it('logoUrl et websiteUrl absents → null en base', async () => {
      h.queryOne.mockResolvedValue(makeTaxAuthorityRow());
      await h.repo.create(ctx, {
        countryCode: 'CM',
        code: 'cm_cnps',
        name: 'Caisse Nationale de Prévoyance Sociale',
        kind: 'social_security',
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[4]).toBeNull(); // logoUrl
      expect(params[5]).toBeNull(); // websiteUrl
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, {
          countryCode: 'CM',
          code: 'cm_new',
          name: 'Test',
          kind: 'other',
        }),
      ).rejects.toThrow('tax_authorities: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch partiel : SET explicite, WHERE id = $n', async () => {
      const row = makeTaxAuthorityRow({ name: 'DGI (Cameroun) — MAJ' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, UUID_1, {
        name: 'DGI (Cameroun) — MAJ',
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE tax_authorities');
      expect(sql).toContain('SET name = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['DGI (Cameroun) — MAJ', UUID_1]);
      expect(result).toEqual(row);
    });

    it('multi-champs : SET ordonné, params dans l’ordre', async () => {
      h.queryOne.mockResolvedValue(makeTaxAuthorityRow());

      await h.repo.update(ctx, UUID_1, {
        name: 'DGI MAJ',
        kind: 'treasury',
        logoUrl: 'https://cdn.guc.cm/new.svg',
        websiteUrl: null,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('name = $1');
      expect(sql).toContain('kind = $2');
      expect(sql).toContain('logo_url = $3');
      expect(sql).toContain('website_url = $4');
      expect(sql).toContain('WHERE id = $5');
      expect(params).toEqual([
        'DGI MAJ',
        'treasury',
        'https://cdn.guc.cm/new.svg',
        null,
        UUID_1,
      ]);
    });

    it('body vide → pas d’UPDATE, appelle findById', async () => {
      const row = makeTaxAuthorityRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, UUID_1, {});

      // queryOne appelé une seule fois — le findById interne
      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM tax_authorities');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('logoUrl null explicite (clear)', async () => {
      h.queryOne.mockResolvedValue(makeTaxAuthorityRow({ logoUrl: null }));

      await h.repo.update(ctx, UUID_1, { logoUrl: null });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('logo_url = $1');
      expect(params).toEqual([null, UUID_1]);
    });

    it('websiteUrl null explicite (clear)', async () => {
      h.queryOne.mockResolvedValue(makeTaxAuthorityRow({ websiteUrl: null }));

      await h.repo.update(ctx, UUID_1, { websiteUrl: null });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('website_url = $1');
      expect(params).toEqual([null, UUID_1]);
    });

    it('retourne null si l’administration est introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, UUID_3, { name: 'Test' });
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE id = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, UUID_1);

      expect(h.execute).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM tax_authorities');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([UUID_1]);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, UUID_3);
      expect(result).toBe(false);
    });
  });
});
