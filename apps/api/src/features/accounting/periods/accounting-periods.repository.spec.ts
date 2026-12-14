/**
 * Rôle : Tests unitaires du `AccountingPeriodsRepository`. Les
 * méthodes héritées de `SqlRepository` (`query`, `queryOne`,
 * `execute`) sont espionnées via `vi.spyOn` — aucune connexion DB,
 * aucun réseau.
 *
 * ⚠️ **Particularité `daterange`** — le repo fait une conversion
 *    bidirectionnelle `INCLUSIVE (DTO) ↔ [lower, upper) (SQL)`.
 *    Les tests vérifient EXPLICITEMENT les deux sens :
 *      - INSERT : `daterange($from::date, ($to::date + INTERVAL '1 day')::date, '[)')`
 *      - SELECT : `lower(period)::text` + `(upper(period) - INTERVAL '1 day')::date::text`
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Le curseur est construit en test via `Buffer.from(JSON.stringify(...),
 *     'utf-8').toString('base64url')` pour matcher exactement le
 *     format `{d, i}` attendu par `decodePeriodCursor`.
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b)
 *     les paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findById** : happy, not found
 *   - **list** :
 *     - sans filtre : ORDER BY lower(period) DESC, id DESC, LIMIT 51
 *     - filtre status : WHERE status = $1::period_status
 *     - curseur `{d, i}` : WHERE (lower(period), id) < ($1::date, $2::uuid)
 *     - filtre + curseur combinés
 *     - pagination : rows > limit → nextCursor encodé
 *     - dernière page → nextCursor = null
 *     - page vide → nextCursor = null
 *   - **findOverlapping** :
 *     - happy : opérateur `&&` avec `daterange($2::date, ($3::date + INTERVAL '1 day')::date, '[)')`
 *     - retour vide si aucun chevauchement
 *     - retourne les deux périodes si chevauchement multiple
 *   - **create** :
 *     - happy path : conversion INCLUSIVE → daterange `[)`, status hardcodé 'open'
 *     - vérifie le `+ INTERVAL '1 day'` sur `$3` (borne haute)
 *     - vérifie le `'[)'` dans le SQL (datarange bound flags)
 *     - throws si RETURNING vide
 *   - **close** :
 *     - happy : UPDATE status='closed', closed_at=now(), closed_by=$1
 *       WHERE id=$2 AND status='open'
 *     - retour null si déjà closed / introuvable (garde SQL)
 *   - **anti-régression — workflow append-only** :
 *     - le repo n'expose PAS de `delete()`
 *     - le repo n'expose PAS de `update()` (les bornes sont immuables)
 *     - le repo n'expose PAS de `reopen()` (closed est terminal)
 *
 * Dépend de :
 *   - `./accounting-periods.repository.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import {
  AccountingPeriodsRepository,
  type AccountingPeriodsRow,
} from './accounting-periods.repository';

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
const PERIOD_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '66666666-6666-4666-8666-666666666666';

/**
 * Row `accounting_periods` factice — période mensuelle Janvier 2026
 * (bornes INCLUSIVES telles qu'exposées par le DTO).
 */
function makeRow(
  overrides: Partial<AccountingPeriodsRow> = {},
): AccountingPeriodsRow {
  return {
    id: PERIOD_ID,
    organizationId: ORG_ID,
    periodFrom: '2026-01-01',
    periodTo: '2026-01-31',
    status: 'open',
    closedAt: null,
    closedBy: null,
    ...overrides,
  };
}

/**
 * Harness : `SqlRepository` helpers espionnés.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: AccountingPeriodsRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new AccountingPeriodsRepository(runner);
  const query = vi.fn().mockResolvedValue([]);
  const queryOne = vi.fn().mockResolvedValue(null);
  const execute = vi.fn().mockResolvedValue(0);

  (repo as unknown as { query: typeof query }).query = query;
  (repo as unknown as { queryOne: typeof queryOne }).queryOne = queryOne;
  (repo as unknown as { execute: typeof execute }).execute = execute;

  return { runner, query, queryOne, execute, repo };
}

/**
 * Encode un curseur `{d, i}` au format base64url — doit matcher
 * exactement ce que `decodePeriodCursor` attend.
 */
function encodePeriodCursor(d: string, i: string): string {
  return Buffer.from(JSON.stringify({ d, i }), 'utf-8').toString('base64url');
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccountingPeriodsRepository', () => {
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
    it('SELECT par id = $1, retourne la row avec bornes INCLUSIVES', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findById(ctx, PERIOD_ID);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM accounting_periods');
      expect(sql).toContain('WHERE id = $1');
      // Conversion daterange → bornes inclusives
      expect(sql).toContain('lower(period)::text');
      expect(sql).toContain(`(upper(period) - INTERVAL '1 day')::date::text`);
      expect(params).toEqual([PERIOD_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si introuvable', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findById(ctx, 'unknown-uuid');
      expect(result).toBeNull();
    });

    it('retourne une row avec status closed + trace si applicable', async () => {
      h.queryOne.mockResolvedValue(
        makeRow({
          status: 'closed',
          closedAt: new Date('2026-02-01T08:00:00Z'),
          closedBy: USER_ID,
        }),
      );

      const result = await h.repo.findById(ctx, PERIOD_ID);

      expect(result?.status).toBe('closed');
      expect(result?.closedAt).toBeInstanceOf(Date);
      expect(result?.closedBy).toBe(USER_ID);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — paginé keyset sur (lower(period) DESC, id DESC)
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY lower(period) DESC, id DESC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY lower(period) DESC, id DESC');
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre status : WHERE status = $1::period_status', async () => {
      await h.repo.list(ctx, { limit: 50, status: 'open' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('status = $1::period_status');
      expect(params).toEqual(['open', 51]);
    });

    it('filtre status=closed', async () => {
      await h.repo.list(ctx, { limit: 50, status: 'closed' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('status = $1::period_status');
      expect(params).toEqual(['closed', 51]);
    });

    it('curseur {d, i} : WHERE (lower(period), id) < ($1::date, $2::uuid)', async () => {
      const cursor = encodePeriodCursor('2026-01-01', PERIOD_ID);

      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toMatch(
        /\(lower\(period\), id\) < \(\$\d+::date, \$\d+::uuid\)/,
      );
      expect(params[params.length - 1]).toBe(51);
      expect(params).toContain('2026-01-01');
      expect(params).toContain(PERIOD_ID);
    });

    it('filtre status + curseur combinés', async () => {
      const cursor = encodePeriodCursor('2026-01-01', PERIOD_ID);

      await h.repo.list(ctx, { limit: 50, status: 'open', cursor });

      const [, sql] = h.query.mock.calls[0];
      expect(sql).toContain('status = $1::period_status');
      expect(sql).toMatch(/\(lower\(period\), id\) < /);
    });

    it('pagination : rows > limit → nextCursor encodé {d, i}', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          periodFrom: `2026-01-${String(i + 1).padStart(2, '0')}`,
          periodTo: `2026-01-${String(i + 1).padStart(2, '0')}`,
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
      expect(decoded.d).toBe(pageRows[49].periodFrom);
      expect(decoded.i).toBe(pageRows[49].id);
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
  // findOverlapping — opérateur `&&` avec daterange
  // ──────────────────────────────────────────────────────────────────────

  describe('findOverlapping', () => {
    it("happy : WHERE period && daterange(from, to+1j, '[)')", async () => {
      const rows = [makeRow()];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.findOverlapping(
        ctx,
        ORG_ID,
        '2026-01-01',
        '2026-01-31',
      );

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('FROM accounting_periods');
      expect(sql).toContain('organization_id = $1');
      expect(sql).toContain('period && daterange(');
      expect(sql).toContain(`($3::date + INTERVAL '1 day')::date`);
      expect(sql).toContain(`'[)'`);
      expect(sql).toContain('ORDER BY lower(period) ASC');
      expect(params).toEqual([ORG_ID, '2026-01-01', '2026-01-31']);
      expect(result).toEqual(rows);
    });

    it('retourne [] si aucun chevauchement', async () => {
      h.query.mockResolvedValue([]);
      const result = await h.repo.findOverlapping(
        ctx,
        ORG_ID,
        '2027-01-01',
        '2027-12-31',
      );
      expect(result).toEqual([]);
    });

    it('retourne plusieurs rows si chevauchement multiple', async () => {
      const rows = [
        makeRow(),
        makeRow({
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          periodFrom: '2026-01-15',
          periodTo: '2026-02-15',
        }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.findOverlapping(
        ctx,
        ORG_ID,
        '2026-01-20',
        '2026-01-25',
      );

      expect(result).toHaveLength(2);
    });

    it('cas entrée unique (from === to) : couvre une écriture d’un jour', async () => {
      h.query.mockResolvedValue([makeRow()]);

      await h.repo.findOverlapping(ctx, ORG_ID, '2026-01-15', '2026-01-15');

      const [, , params] = h.query.mock.calls[0];
      // from === to : le `+ 1 day` transforme en `[2026-01-15, 2026-01-16)`
      // → couvre bien la journée du 15
      expect(params).toEqual([ORG_ID, '2026-01-15', '2026-01-15']);
    });

    it('retourne les rows sans filtrer par status (caller décide)', async () => {
      const rows = [
        makeRow({ status: 'open' }),
        makeRow({
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          status: 'closed',
        }),
      ];
      h.query.mockResolvedValue(rows);

      const result = await h.repo.findOverlapping(
        ctx,
        ORG_ID,
        '2026-01-15',
        '2026-01-15',
      );

      expect(result).toHaveLength(2);
      expect(result.map((r) => r.status).sort()).toEqual(['closed', 'open']);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create — conversion INCLUSIVE → daterange [)
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('conversion INCLUSIVE → daterange [), status hardcodé open', async () => {
      const row = makeRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.create(ctx, ORG_ID, {
        periodFrom: '2026-01-01',
        periodTo: '2026-01-31',
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO accounting_periods');
      expect(sql).toContain("'open'::period_status");
      expect(sql).toContain('daterange(');
      expect(sql).toContain(`($3::date + INTERVAL '1 day')::date`);
      expect(sql).toContain(`'[)'`);
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([ORG_ID, '2026-01-01', '2026-01-31']);
      expect(result).toEqual(row);
    });

    it('vérifie que la borne haute reçoit +1 jour (exclusive en DB)', async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, ORG_ID, {
        periodFrom: '2026-01-01',
        periodTo: '2026-01-31',
      });

      const [, sql] = h.queryOne.mock.calls[0];
      // La transformation critique : sans le +1 jour, la période ne
      // couvrirait PAS le 31 janvier (upper exclusive).
      expect(sql).toContain(`($3::date + INTERVAL '1 day')::date`);
    });

    it('période d’un jour (from === to) : conversion en [d, d+1)', async () => {
      h.queryOne.mockResolvedValue(
        makeRow({ periodFrom: '2026-03-15', periodTo: '2026-03-15' }),
      );

      await h.repo.create(ctx, ORG_ID, {
        periodFrom: '2026-03-15',
        periodTo: '2026-03-15',
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params).toEqual([ORG_ID, '2026-03-15', '2026-03-15']);
      // La conversion SQL donne `[2026-03-15, 2026-03-16)` → couvre
      // bien le seul 15 mars.
    });

    it('throws si RETURNING vide (bug schéma)', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.create(ctx, ORG_ID, {
          periodFrom: '2026-01-01',
          periodTo: '2026-01-31',
        }),
      ).rejects.toThrow('accounting_periods: INSERT sans RETURNING');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // close — transition open → closed
  // ──────────────────────────────────────────────────────────────────────

  describe('close', () => {
    it('UPDATE open → closed avec trace complète', async () => {
      const row = makeRow({
        status: 'closed',
        closedAt: new Date('2026-02-01T08:00:00Z'),
        closedBy: USER_ID,
      });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.close(ctx, PERIOD_ID, USER_ID);

      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('UPDATE accounting_periods');
      expect(sql).toContain("SET status = 'closed'::period_status");
      expect(sql).toContain('closed_at = now()');
      expect(sql).toContain('closed_by = $1');
      expect(sql).toContain('WHERE id = $2');
      expect(sql).toContain("AND status = 'open'::period_status");
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([USER_ID, PERIOD_ID]);
      expect(result).toEqual(row);
    });

    it('retourne null si déjà closed (garde SQL)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.close(ctx, PERIOD_ID, USER_ID);
      expect(result).toBeNull();
    });

    it('retourne null si introuvable (garde SQL)', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.close(ctx, 'unknown-uuid', USER_ID);
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — workflow append-only unidirectionnel
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — workflow append-only', () => {
    it('le repo n’expose PAS de méthode delete()', () => {
      // Une période se clôt, elle ne se supprime pas (traçabilité).
      expect(
        (h.repo as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode update() générique', () => {
      // Les bornes (`periodFrom`/`periodTo`) sont immuables après
      // création. La seule mutation autorisée = `close()`.
      expect(
        (h.repo as unknown as Record<string, unknown>).update,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode reopen() (closed est terminal)', () => {
      // state_transitions interdit closed → open. Le repo n’expose
      // aucune méthode qui permettrait de contourner.
      expect(
        (h.repo as unknown as Record<string, unknown>).reopen,
      ).toBeUndefined();
    });

    it("close() contient la garde `AND status = 'open'::period_status`", async () => {
      h.queryOne.mockResolvedValue(makeRow({ status: 'closed' }));

      await h.repo.close(ctx, PERIOD_ID, USER_ID);

      const [, sql] = h.queryOne.mock.calls[0];
      // Anti-régression : sans cette garde, un double-close
      // réécrirait `closed_at`/`closed_by`, cassant la traçabilité.
      expect(sql).toContain("AND status = 'open'::period_status");
    });

    it("create() hardcode `status = 'open'::period_status` dans le SQL", async () => {
      h.queryOne.mockResolvedValue(makeRow());

      await h.repo.create(ctx, ORG_ID, {
        periodFrom: '2026-01-01',
        periodTo: '2026-01-31',
      });

      const [, sql] = h.queryOne.mock.calls[0];
      // Anti-régression : le caller ne peut PAS créer une période
      // directement en `closed` (workflow strict).
      expect(sql).toContain("'open'::period_status");
    });
  });
});
