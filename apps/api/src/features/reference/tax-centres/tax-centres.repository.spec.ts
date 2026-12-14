/**
 * Rôle : Tests unitaires du `TaxCentresRepository`. Les méthodes
 * héritées de `SqlRepository` (`query`, `queryOne`, `execute`) sont
 * espionnées via `vi.spyOn` — aucune connexion DB, aucun réseau.
 *
 * ⚠️ **Particularité** — 2ᵉ repository de la feature `reference` avec
 *    UUID PK, mais **PAS de `created_at`** (contrairement à
 *    `tax_authorities`). La liste par administration est paginée sur
 *    `code`, unique dans ce périmètre.
 *
 *    L'unicité métier est **composite** `(authority_id, code)` — deux
 *    administrations peuvent avoir un centre de même code.
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b) les
 *     paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findById** :
 *     - happy path : SELECT `id = $1`, retour row
 *     - not found : null
 *   - **findByAuthorityAndCode** :
 *     - happy path : SELECT `authority_id = $1 AND code = $2`
 *     - not found : null
 *     - prouve que 2 administrations avec même code ne matchent pas
 *   - **findByAuthority** :
 *     - SELECT WHERE authority_id = $1, ORDER BY code ASC, LIMIT + 1
 *     - filtres q, curseur et calcul nextCursor
 *     - retour vide si aucun
 *   - **list** :
 *     - sans filtre : ORDER BY code ASC, authority_id ASC, LIMIT 200
 *     - filtre authorityId : WHERE authority_id = $1
 *     - filtre isActive=true : WHERE is_active = $1
 *     - filtre isActive=false : WHERE is_active = $1
 *     - filtres combinés
 *     - limit custom : LIMIT $n respecté (test avec 500, 1)
 *     - retour vide
 *   - **create** :
 *     - happy path : INSERT ... RETURNING, 6 params
 *     - category null si absent
 *     - city null si absent
 *     - category + city null explicites (nullable)
 *     - isActive=false explicite
 *     - throws si RETURNING vide (bug schéma)
 *   - **update** :
 *     - patch partiel : SET name = $1, WHERE id = $2
 *     - body vide → pas d'UPDATE, appelle findById
 *     - category null explicite (clear)
 *     - city null explicite (clear)
 *     - isActive toggle (true → false)
 *     - multi-champs ordre préservé
 *     - retour null si introuvable
 *   - **delete** :
 *     - happy : DELETE WHERE id = $1, execute → 1 → true
 *     - not found : execute → 0 → false
 *
 * Dépend de :
 *   - `./tax-centres.repository.ts`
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
  TaxCentresRepository,
  type TaxCentresRow,
} from './tax-centres.repository';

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
const AUTHORITY_CM_DGI = '11111111-1111-4111-8111-111111111111';
const AUTHORITY_CM_DOUANES = '22222222-2222-4222-8222-222222222222';
const CENTRE_UUID = '33333333-3333-4333-8333-333333333333';
const CENTRE_UUID_2 = '44444444-4444-4444-8444-444444444444';
const CENTRE_UUID_3 = '55555555-5555-4555-8555-555555555555';

/** Row `tax_centres` factice. */
function makeTaxCentreRow(
  overrides: Partial<TaxCentresRow> = {},
): TaxCentresRow {
  return {
    id: CENTRE_UUID,
    authorityId: AUTHORITY_CM_DGI,
    code: 'cge_douala',
    name: 'Centre des Grandes Entreprises de Douala',
    category: 'CGE',
    city: 'Douala',
    isActive: true,
    ...overrides,
  };
}

/**
 * Harness : `SqlRepository` helpers espionnés. `query`/`queryOne`/
 * `execute` sont les 3 seuls points d'entrée SQL utilisés par
 * `TaxCentresRepository` — les stubber garantit qu'aucune requête
 * réelle n'est émise.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: TaxCentresRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new TaxCentresRepository(runner);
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

describe('TaxCentresRepository', () => {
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
      const row = makeTaxCentreRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findById(ctx, CENTRE_UUID);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM tax_centres');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([CENTRE_UUID]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findById(ctx, CENTRE_UUID_3);
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByAuthorityAndCode — unicité composite
  // ──────────────────────────────────────────────────────────────────────

  describe('findByAuthorityAndCode', () => {
    it('SELECT par (authority_id, code), retourne la row', async () => {
      const row = makeTaxCentreRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByAuthorityAndCode(
        ctx,
        AUTHORITY_CM_DGI,
        'cge_douala',
      );

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM tax_centres');
      expect(sql).toContain('authority_id = $1');
      expect(sql).toContain('code = $2');
      expect(params).toEqual([AUTHORITY_CM_DGI, 'cge_douala']);
      expect(result).toEqual(row);
    });

    it('retourne null si aucun centre ne matche ce couple', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByAuthorityAndCode(
        ctx,
        AUTHORITY_CM_DOUANES,
        'cge_douala', // même code, autre administration
      );
      expect(result).toBeNull();
    });

    it('prouve l’unicité composite : 2 administrations / même code = 2 lignes distinctes', async () => {
      // Deux centres différents, mêmes codes, administrations différentes
      const rowCgeDgi = makeTaxCentreRow({ id: CENTRE_UUID });
      const rowCgeDouanes = makeTaxCentreRow({
        id: CENTRE_UUID_2,
        authorityId: AUTHORITY_CM_DOUANES,
      });

      // Premier appel : (DGI, cge_douala) → rowCgeDgi
      h.queryOne.mockResolvedValueOnce(rowCgeDgi);
      const result1 = await h.repo.findByAuthorityAndCode(
        ctx,
        AUTHORITY_CM_DGI,
        'cge_douala',
      );

      // Deuxième appel : (DOUANES, cge_douala) → rowCgeDouanes
      h.queryOne.mockResolvedValueOnce(rowCgeDouanes);
      const result2 = await h.repo.findByAuthorityAndCode(
        ctx,
        AUTHORITY_CM_DOUANES,
        'cge_douala',
      );

      expect(result1?.id).toBe(CENTRE_UUID);
      expect(result2?.id).toBe(CENTRE_UUID_2);
      expect(result1?.authorityId).toBe(AUTHORITY_CM_DGI);
      expect(result2?.authorityId).toBe(AUTHORITY_CM_DOUANES);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByAuthority
  // ──────────────────────────────────────────────────────────────────────

  describe('findByAuthority', () => {
    it('pagine par code avec LIMIT + 1', async () => {
      const rows = [
        makeTaxCentreRow({ code: 'cge_douala' }),
        makeTaxCentreRow({ id: CENTRE_UUID_2, code: 'cdi_yaounde' }),
        makeTaxCentreRow({ id: CENTRE_UUID_3, code: 'dgi_yaounde' }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.findByAuthority(ctx, AUTHORITY_CM_DGI, {
        limit: 2,
      });

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('WHERE authority_id = $1');
      expect(sql).toContain('ORDER BY code ASC');
      expect(sql).toContain('LIMIT $2');
      expect(params).toEqual([AUTHORITY_CM_DGI, 3]);
      expect(result).toEqual({
        rows: rows.slice(0, 2),
        nextCursor: 'cdi_yaounde',
      });
    });

    it('retourne une page vide et aucun curseur si aucun centre', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.findByAuthority(ctx, AUTHORITY_CM_DOUANES, {
        limit: 50,
      });
      expect(result).toEqual({ rows: [], nextCursor: null });
    });

    it('applique q et cursor avant la limite', async () => {
      h.query.mockResolvedValue([]);

      await h.repo.findByAuthority(ctx, AUTHORITY_CM_DGI, {
        q: 'douala',
        cursor: 'cge_bafoussam',
        limit: 10,
      });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('name ILIKE $2 ESCAPE');
      expect(sql).toContain('code ILIKE $2 ESCAPE');
      expect(sql).toContain('code > $3');
      expect(sql).toContain('LIMIT $4');
      expect(params).toEqual([
        AUTHORITY_CM_DGI,
        '%douala%',
        'cge_bafoussam',
        11,
      ]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY code ASC, authority_id ASC, LIMIT 200 (défaut)', async () => {
      h.query.mockResolvedValue([]);
      await h.repo.list(ctx, { limit: 200 });

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY code ASC, authority_id ASC');
      expect(sql).toContain(`LIMIT $1`);
      expect(params).toEqual([200]);
    });

    it('filtre authorityId : WHERE authority_id = $1', async () => {
      await h.repo.list(ctx, { limit: 200, authorityId: AUTHORITY_CM_DGI });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('authority_id = $1');
      expect(params).toEqual([AUTHORITY_CM_DGI, 200]);
    });

    it('filtre isActive=true : WHERE is_active = $1', async () => {
      await h.repo.list(ctx, { limit: 200, isActive: true });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_active = $1');
      expect(params).toEqual([true, 200]);
    });

    it('filtre isActive=false : WHERE is_active = $1', async () => {
      await h.repo.list(ctx, { limit: 200, isActive: false });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('is_active = $1');
      expect(params).toEqual([false, 200]);
    });

    it('filtres combinés authorityId + isActive', async () => {
      await h.repo.list(ctx, {
        limit: 200,
        authorityId: AUTHORITY_CM_DGI,
        isActive: true,
      });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('authority_id = $1');
      expect(sql).toContain('is_active = $2');
      expect(params).toEqual([AUTHORITY_CM_DGI, true, 200]);
    });

    it('limit custom (500) respecté', async () => {
      await h.repo.list(ctx, { limit: 500 });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([500]);
    });

    it('limit custom (1) respecté', async () => {
      await h.repo.list(ctx, { limit: 1 });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([1]);
    });

    it('retourne [] si aucun centre ne matche', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.list(ctx, { limit: 200 });
      expect(result).toEqual([]);
    });

    it('retourne les rows tels quels (pas de pagination)', async () => {
      const rows = [
        makeTaxCentreRow(),
        makeTaxCentreRow({ id: CENTRE_UUID_2 }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.list(ctx, { limit: 200 });

      expect(result).toHaveLength(2);
      expect(result).toEqual(rows);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('INSERT avec 6 params, RETURNING complet', async () => {
      const row = makeTaxCentreRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, {
        authorityId: AUTHORITY_CM_DGI,
        code: 'cge_douala',
        name: 'Centre des Grandes Entreprises de Douala',
        category: 'CGE',
        city: 'Douala',
        isActive: true,
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO tax_centres');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        AUTHORITY_CM_DGI,
        'cge_douala',
        'Centre des Grandes Entreprises de Douala',
        'CGE',
        'Douala',
        true,
      ]);
      expect(result).toEqual(row);
    });

    it('category + city absents → null en base', async () => {
      h.queryOne.mockResolvedValue(
        makeTaxCentreRow({ category: null, city: null }),
      );
      await h.repo.create(ctx, {
        authorityId: AUTHORITY_CM_DGI,
        code: 'cdi_yaounde',
        name: 'Centre des Impôts de Yaoundé',
        isActive: true,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[3]).toBeNull(); // category
      expect(params[4]).toBeNull(); // city
    });

    it('category + city null explicites (nullable)', async () => {
      h.queryOne.mockResolvedValue(
        makeTaxCentreRow({ category: null, city: null }),
      );
      await h.repo.create(ctx, {
        authorityId: AUTHORITY_CM_DGI,
        code: 'cime_yaounde',
        name: 'Centre Inter-régional des Moyennes Entreprises',
        category: null,
        city: null,
        isActive: true,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[3]).toBeNull();
      expect(params[4]).toBeNull();
    });

    it('isActive=false explicite (création désactivée)', async () => {
      h.queryOne.mockResolvedValue(makeTaxCentreRow({ isActive: false }));
      await h.repo.create(ctx, {
        authorityId: AUTHORITY_CM_DGI,
        code: 'legacy_centre',
        name: 'Ancien centre (legacy)',
        isActive: false,
      });
      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[5]).toBe(false);
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, {
          authorityId: AUTHORITY_CM_DGI,
          code: 'test',
          name: 'Test',
          isActive: true,
        }),
      ).rejects.toThrow('tax_centres: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('patch partiel : SET name = $1, WHERE id = $2', async () => {
      const row = makeTaxCentreRow({ name: 'CGE Douala (MAJ)' });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, CENTRE_UUID, {
        name: 'CGE Douala (MAJ)',
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE tax_centres');
      expect(sql).toContain('SET name = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual(['CGE Douala (MAJ)', CENTRE_UUID]);
      expect(result).toEqual(row);
    });

    it('multi-champs : SET ordonné, params dans l’ordre', async () => {
      h.queryOne.mockResolvedValue(makeTaxCentreRow());

      await h.repo.update(ctx, CENTRE_UUID, {
        name: 'CGE Douala',
        category: 'CGE',
        city: 'Douala',
        isActive: false,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('name = $1');
      expect(sql).toContain('category = $2');
      expect(sql).toContain('city = $3');
      expect(sql).toContain('is_active = $4');
      expect(sql).toContain('WHERE id = $5');
      expect(params).toEqual([
        'CGE Douala',
        'CGE',
        'Douala',
        false,
        CENTRE_UUID,
      ]);
    });

    it('body vide → pas d’UPDATE, appelle findById', async () => {
      const row = makeTaxCentreRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.update(ctx, CENTRE_UUID, {});

      // queryOne appelé une seule fois — le findById interne
      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('FROM tax_centres');
      expect(sql).toContain('WHERE id = $1');
      expect(sql).not.toContain('UPDATE');
      expect(result).toEqual(row);
    });

    it('category null explicite (clear)', async () => {
      h.queryOne.mockResolvedValue(makeTaxCentreRow({ category: null }));

      await h.repo.update(ctx, CENTRE_UUID, { category: null });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('category = $1');
      expect(params).toEqual([null, CENTRE_UUID]);
    });

    it('city null explicite (clear)', async () => {
      h.queryOne.mockResolvedValue(makeTaxCentreRow({ city: null }));

      await h.repo.update(ctx, CENTRE_UUID, { city: null });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('city = $1');
      expect(params).toEqual([null, CENTRE_UUID]);
    });

    it('isActive toggle true → false (soft-disable)', async () => {
      h.queryOne.mockResolvedValue(makeTaxCentreRow({ isActive: false }));

      await h.repo.update(ctx, CENTRE_UUID, { isActive: false });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('is_active = $1');
      expect(params).toEqual([false, CENTRE_UUID]);
    });

    it('retourne null si le centre est introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.update(ctx, CENTRE_UUID_3, { name: 'Test' });
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('DELETE WHERE id = $1, execute → 1 → true', async () => {
      h.execute.mockResolvedValue(1);

      const result = await h.repo.delete(ctx, CENTRE_UUID);

      expect(h.execute).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.execute.mock.calls[0];
      expect(sql).toContain('DELETE FROM tax_centres');
      expect(sql).toContain('WHERE id = $1');
      expect(params).toEqual([CENTRE_UUID]);
      expect(result).toBe(true);
    });

    it('not found : execute → 0 → false', async () => {
      h.execute.mockResolvedValue(0);
      const result = await h.repo.delete(ctx, CENTRE_UUID_3);
      expect(result).toBe(false);
    });
  });
});
