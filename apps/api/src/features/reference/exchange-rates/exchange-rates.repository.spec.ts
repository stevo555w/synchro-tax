/**
 * Rôle : Tests unitaires du `ExchangeRatesRepository`. Les méthodes
 * héritées de `SqlRepository` (`query`, `queryOne`, `execute`) sont
 * espionnées via `vi.spyOn` — aucune connexion DB, aucun réseau.
 *
 * ⚠️ **Particularités** :
 *    - **Append-only strict** — pas de `update()` ni `delete()` à
 *      tester (impossible par design — trigger DB)
 *    - **Pagination keyset `(rateDate DESC, id DESC)`** avec curseur
 *      **opaque base64url** (contrairement aux 4 premiers
 *      référentiels)
 *    - **`is_fixed` dérivé de `source`** — le caller ne peut pas
 *      passer un `isFixed` incohérent
 *
 * Stratégie :
 *   - Instanciation directe du repo avec un `TenantContextRunner`
 *     factice (le runner n'est pas appelé directement — les helpers
 *     `query`/`queryOne`/`execute` sont stubbés).
 *   - Le curseur est construit en test via `Buffer.from(...).toString('base64url')`
 *     pour garantir le round-trip avec le décodage interne.
 *   - Chaque test vérifie (a) le SQL émis (regex sur le texte), (b) les
 *     paramètres liés (`$1`, `$2`…), (c) le résultat mappé.
 *
 * Couverture exhaustive :
 *   - **findById** :
 *     - SELECT par UUID et retour de la ligne ou null
 *   - **findByCurrencyPairAndDate** :
 *     - happy path : SELECT WHERE pair + rate_date <= $date, ORDER BY
 *       tie-breaker, LIMIT 1
 *     - rateDate passé correctement en $3 (cast ::date)
 *     - retour null si aucun taux ≤ date
 *     - le tie-breaker `is_fixed DESC` figure dans le SQL (parité
 *       officielle prioritaire)
 *   - **list** :
 *     - sans filtre : SELECT simple, ORDER BY rate_date DESC, id DESC
 *     - filtre baseCurrency, quoteCurrency, rateDateFrom, rateDateTo,
 *       source (un test par filtre + un combiné)
 *     - curseur : WHERE (rate_date, id) < ($N::date, $N+1::uuid)
 *     - curseur invalide (base64url d'un JSON sans les clés) → throw
 *     - pagination : rows > limit → nextCursor encodé base64url
 *     - dernière page : rows ≤ limit → nextCursor = null
 *     - page vide : nextCursor = null
 *   - **insert** :
 *     - happy path provider : is_fixed=false (source≠fixed_parity)
 *     - happy path fixed_parity : is_fixed=true (dérivé)
 *     - happy path central_bank : is_fixed=false
 *     - happy path manual : is_fixed=false
 *     - recordedBy null accepté
 *     - throws si RETURNING vide (bug schéma)
 *
 * Dépend de :
 *   - `./exchange-rates.repository.ts`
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
  ExchangeRatesRepository,
  type ExchangeRatesRow,
} from './exchange-rates.repository';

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
const RATE_UUID_1 = '11111111-1111-4111-8111-111111111111';
const RATE_UUID_2 = '22222222-2222-4222-8222-222222222222';
const USER_UUID = '33333333-3333-4333-8333-333333333333';

/** Row `exchange_rates` factice. */
function makeRateRow(
  overrides: Partial<ExchangeRatesRow> = {},
): ExchangeRatesRow {
  return {
    id: RATE_UUID_1,
    baseCurrency: 'EUR',
    quoteCurrency: 'XAF',
    rate: '655.9570000000',
    rateDate: '2026-01-15',
    source: 'fixed_parity',
    sourceReference: 'BEAC — parité fixe FCFA/EUR',
    isFixed: true,
    recordedBy: null,
    recordedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

/** Construit un curseur base64url valide (même format que le repo). */
function makeRateCursor(c: { rateDate: string; id: string }): string {
  return Buffer.from(JSON.stringify(c), 'utf-8').toString('base64url');
}

/**
 * Harness : `SqlRepository` helpers espionnés. `query`/`queryOne`/
 * `execute` sont les 3 seuls points d'entrée SQL utilisés par
 * `ExchangeRatesRepository` — les stubber garantit qu'aucune requête
 * réelle n'est émise.
 */
interface Harness {
  runner: TenantContextRunner;
  query: ReturnType<typeof vi.fn>;
  queryOne: ReturnType<typeof vi.fn>;
  execute: ReturnType<typeof vi.fn>;
  repo: ExchangeRatesRepository;
}

function createHarness(): Harness {
  const runner = {} as TenantContextRunner;
  const repo = new ExchangeRatesRepository(runner);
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

describe('ExchangeRatesRepository', () => {
  let h: Harness;
  let ctx: TenantContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById — détail HTTP en lecture seule
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('sélectionne la ligne par UUID et retourne le résultat', async () => {
      const row = makeRateRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findById(ctx, RATE_UUID_1);

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM exchange_rates');
      expect(sql).toContain('WHERE id = $1::uuid');
      expect(sql).toContain('LIMIT 1');
      expect(params).toEqual([RATE_UUID_1]);
      expect(result).toEqual(row);
    });

    it('retourne null quand la ligne est absente', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(h.repo.findById(ctx, RATE_UUID_2)).resolves.toBeNull();
      expect(h.queryOne.mock.calls[0][2]).toEqual([RATE_UUID_2]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findByCurrencyPairAndDate — utilisé par ConvertAmountUseCase
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCurrencyPairAndDate', () => {
    it('SELECT WHERE pair + rate_date <= $3, ORDER BY tie-breaker, LIMIT 1', async () => {
      const row = makeRateRow();
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.findByCurrencyPairAndDate(
        ctx,
        'EUR',
        'XAF',
        '2026-01-15',
      );

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [ctxArg, sql, params] = h.queryOne.mock.calls[0];
      expect(ctxArg).toBe(ctx);
      expect(sql).toContain('FROM exchange_rates');
      expect(sql).toContain('base_currency = $1');
      expect(sql).toContain('quote_currency = $2');
      expect(sql).toContain('rate_date <= $3::date');
      expect(sql).toContain(
        'ORDER BY rate_date DESC, is_fixed DESC, recorded_at DESC',
      );
      expect(sql).toContain('LIMIT 1');
      expect(params).toEqual(['EUR', 'XAF', '2026-01-15']);
      expect(result).toEqual(row);
    });

    describe('listAvailablePairs', () => {
      it('returns distinct oriented pairs applicable on the requested date', async () => {
        const pairs = [
          { base: 'EUR', quote: 'XAF' },
          { base: 'USD', quote: 'EUR' },
        ];
        h.query.mockResolvedValue(pairs);

        const result = await h.repo.listAvailablePairs(ctx, '2026-06-15');

        expect(h.query).toHaveBeenCalledTimes(1);
        const [ctxArg, sql, params] = h.query.mock.calls[0];
        expect(ctxArg).toBe(ctx);
        expect(sql).toContain('SELECT DISTINCT');
        expect(sql).toContain('rate_date <= $1::date');
        expect(sql).toContain('ORDER BY base_currency, quote_currency');
        expect(params).toEqual(['2026-06-15']);
        expect(result).toEqual(pairs);
      });
    });

    it('tie-breaker `is_fixed DESC` est présent (parité officielle prioritaire)', async () => {
      h.queryOne.mockResolvedValue(makeRateRow());

      await h.repo.findByCurrencyPairAndDate(ctx, 'EUR', 'USD', '2026-01-15');

      const [, sql] = h.queryOne.mock.calls[0];
      // Le tie-breaker doit inclure is_fixed DESC avant recorded_at DESC
      const orderIdx = sql.indexOf('ORDER BY');
      const isFixedIdx = sql.indexOf('is_fixed DESC', orderIdx);
      const recordedAtIdx = sql.indexOf('recorded_at DESC', orderIdx);
      expect(isFixedIdx).toBeGreaterThan(orderIdx);
      expect(recordedAtIdx).toBeGreaterThan(isFixedIdx);
    });

    it('retourne null si aucun taux ≤ date', async () => {
      h.queryOne.mockResolvedValue(null);
      const result = await h.repo.findByCurrencyPairAndDate(
        ctx,
        'EUR',
        'XAF',
        '2020-01-01',
      );
      expect(result).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — paginé avec curseur opaque
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('sans filtre : ORDER BY rate_date DESC, id DESC, LIMIT 51', async () => {
      h.query.mockResolvedValue([]);
      const { nextCursor } = await h.repo.list(ctx, { limit: 50 });

      expect(h.query).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).not.toContain('WHERE');
      expect(sql).toContain('ORDER BY rate_date DESC, id DESC');
      expect(sql).toContain('LIMIT $1');
      expect(params).toEqual([51]);
      expect(nextCursor).toBeNull();
    });

    it('filtre baseCurrency : WHERE base_currency = $1', async () => {
      await h.repo.list(ctx, { limit: 50, baseCurrency: 'EUR' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('base_currency = $1');
      expect(params).toEqual(['EUR', 51]);
    });

    it('filtre quoteCurrency : WHERE quote_currency = $1', async () => {
      await h.repo.list(ctx, { limit: 50, quoteCurrency: 'XAF' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('quote_currency = $1');
      expect(params).toEqual(['XAF', 51]);
    });

    it('filtre rateDateFrom : WHERE rate_date >= $1::date', async () => {
      await h.repo.list(ctx, { limit: 50, rateDateFrom: '2026-01-01' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('rate_date >= $1::date');
      expect(params).toEqual(['2026-01-01', 51]);
    });

    it('filtre rateDateTo : WHERE rate_date <= $1::date', async () => {
      await h.repo.list(ctx, { limit: 50, rateDateTo: '2026-12-31' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('rate_date <= $1::date');
      expect(params).toEqual(['2026-12-31', 51]);
    });

    it('filtre source : WHERE source = $1::exchange_rate_source', async () => {
      await h.repo.list(ctx, { limit: 50, source: 'fixed_parity' });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('source = $1::exchange_rate_source');
      expect(params).toEqual(['fixed_parity', 51]);
    });

    it('filtres combinés (base + quote + date range + source)', async () => {
      await h.repo.list(ctx, {
        limit: 50,
        baseCurrency: 'EUR',
        quoteCurrency: 'XAF',
        rateDateFrom: '2026-01-01',
        rateDateTo: '2026-12-31',
        source: 'fixed_parity',
      });
      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toContain('base_currency = $1');
      expect(sql).toContain('quote_currency = $2');
      expect(sql).toContain('rate_date >= $3::date');
      expect(sql).toContain('rate_date <= $4::date');
      expect(sql).toContain('source = $5::exchange_rate_source');
      expect(params).toEqual([
        'EUR',
        'XAF',
        '2026-01-01',
        '2026-12-31',
        'fixed_parity',
        51,
      ]);
    });

    it('curseur : WHERE (rate_date, id) < ($N::date, $N+1::uuid)', async () => {
      const cursor = makeRateCursor({
        rateDate: '2026-01-15',
        id: RATE_UUID_1,
      });

      await h.repo.list(ctx, { limit: 50, cursor });

      const [, sql, params] = h.query.mock.calls[0];
      expect(sql).toMatch(
        /\(rate_date,\s*id\)\s*<\s*\(\$\d+::date,\s*\$\d+::uuid\)/,
      );
      // Le curseur décodé fournit rateDate et id AVANT le limit
      expect(params).toContain('2026-01-15');
      expect(params).toContain(RATE_UUID_1);
      expect(params[params.length - 1]).toBe(51); // limit en dernier
    });

    it('curseur invalide (JSON sans les clés) → throw', async () => {
      const badCursor = Buffer.from(
        JSON.stringify({ foo: 'bar' }),
        'utf-8',
      ).toString('base64url');

      await expect(
        h.repo.list(ctx, { limit: 50, cursor: badCursor }),
      ).rejects.toThrow(/Curseur de pagination invalide/);
    });

    it('pagination : rows > limit → nextCursor encodé base64url', async () => {
      const rows = Array.from({ length: 51 }, (_, i) =>
        makeRateRow({
          id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
          rateDate: `2026-01-${String(i + 1).padStart(2, '0')}`,
        }),
      );
      h.query.mockResolvedValue(rows);

      const { rows: pageRows, nextCursor } = await h.repo.list(ctx, {
        limit: 50,
      });

      expect(pageRows).toHaveLength(50);
      expect(nextCursor).not.toBeNull();
      // Décoder le curseur et vérifier qu'il correspond à la dernière row
      const decoded = JSON.parse(
        Buffer.from(nextCursor!, 'base64url').toString('utf-8'),
      );
      const last = pageRows[49];
      expect(decoded.rateDate).toBe(last.rateDate);
      expect(decoded.id).toBe(last.id);
    });

    it('dernière page : rows ≤ limit → nextCursor = null', async () => {
      h.query.mockResolvedValue([
        makeRateRow(),
        makeRateRow({ id: RATE_UUID_2 }),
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
  // insert — append-only avec is_fixed dérivé
  // ──────────────────────────────────────────────────────────────────────

  describe('insert', () => {
    it('provider : is_fixed=false (dérivé de source)', async () => {
      const row = makeRateRow({
        source: 'provider',
        isFixed: false,
        recordedBy: USER_UUID,
      });
      h.queryOne.mockResolvedValue(row);

      const result = await h.repo.insert({
        baseCurrency: 'EUR',
        quoteCurrency: 'USD',
        rate: '1.0850000000',
        rateDate: '2026-01-15',
        source: 'provider',
        sourceReference: 'OpenExchange API',
        recordedBy: USER_UUID,
      });

      expect(h.queryOne).toHaveBeenCalledTimes(1);
      const [, sql, params] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO exchange_rates');
      expect(sql).toContain('RETURNING');
      // Param 7 = is_fixed (dérivé → false pour provider)
      expect(params[6]).toBe(false);
      expect(result).toEqual(row);
    });

    it('fixed_parity : is_fixed=true (dérivé de source)', async () => {
      h.queryOne.mockResolvedValue(makeRateRow());

      await h.repo.insert({
        baseCurrency: 'EUR',
        quoteCurrency: 'XAF',
        rate: '655.9570000000',
        rateDate: '2026-01-15',
        source: 'fixed_parity',
        sourceReference: 'BEAC — parité fixe',
        recordedBy: null,
      });

      const [, sql, params] = h.queryOne.mock.calls[0];
      // Param 7 = is_fixed (dérivé → true pour fixed_parity)
      expect(params[6]).toBe(true);
      expect(sql).toContain('$5::exchange_rate_source');
    });

    it('central_bank : is_fixed=false (dérivé de source)', async () => {
      h.queryOne.mockResolvedValue(
        makeRateRow({
          source: 'central_bank',
          isFixed: false,
          sourceReference: 'BEAC — taux officiel du jour',
        }),
      );

      await h.repo.insert({
        baseCurrency: 'USD',
        quoteCurrency: 'XAF',
        rate: '605.1200000000',
        rateDate: '2026-01-15',
        source: 'central_bank',
        sourceReference: 'BEAC — taux officiel du jour',
        recordedBy: null,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[6]).toBe(false);
    });

    it('manual : is_fixed=false + recordedBy propagé', async () => {
      h.queryOne.mockResolvedValue(
        makeRateRow({
          source: 'manual',
          isFixed: false,
          recordedBy: USER_UUID,
        }),
      );

      await h.repo.insert({
        baseCurrency: 'GBP',
        quoteCurrency: 'XAF',
        rate: '765.3400000000',
        rateDate: '2026-01-15',
        source: 'manual',
        sourceReference: 'Saisie manuelle — admin plateforme',
        recordedBy: USER_UUID,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[6]).toBe(false);
      expect(params[7]).toBe(USER_UUID);
    });

    it('recordedBy null accepté (worker / seed)', async () => {
      h.queryOne.mockResolvedValue(makeRateRow({ recordedBy: null }));

      await h.repo.insert({
        baseCurrency: 'EUR',
        quoteCurrency: 'XAF',
        rate: '655.9570000000',
        rateDate: '2026-01-15',
        source: 'fixed_parity',
        sourceReference: 'Seed — parité fixe',
        recordedBy: null,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params[7]).toBeNull();
    });

    it('8 paramètres liés dans l’ordre attendu (base, quote, rate, date, source, ref, isFixed, recordedBy)', async () => {
      h.queryOne.mockResolvedValue(makeRateRow());

      await h.repo.insert({
        baseCurrency: 'EUR',
        quoteCurrency: 'XAF',
        rate: '655.9570000000',
        rateDate: '2026-01-15',
        source: 'fixed_parity',
        sourceReference: 'BEAC — parité fixe',
        recordedBy: null,
      });

      const [, , params] = h.queryOne.mock.calls[0];
      expect(params).toEqual([
        'EUR', // $1 baseCurrency
        'XAF', // $2 quoteCurrency
        '655.9570000000', // $3 rate
        '2026-01-15', // $4 rateDate
        'fixed_parity', // $5 source
        'BEAC — parité fixe', // $6 sourceReference
        true, // $7 isFixed (dérivé, pas fourni par caller)
        null, // $8 recordedBy
      ]);
    });

    it('cast `::numeric` sur rate, `::date` sur rateDate, `::exchange_rate_source` sur source', async () => {
      h.queryOne.mockResolvedValue(makeRateRow());

      await h.repo.insert({
        baseCurrency: 'EUR',
        quoteCurrency: 'XAF',
        rate: '655.9570000000',
        rateDate: '2026-01-15',
        source: 'fixed_parity',
        sourceReference: 'BEAC',
        recordedBy: null,
      });

      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('$3::numeric');
      expect(sql).toContain('$4::date');
      expect(sql).toContain('$5::exchange_rate_source');
    });

    it('SQL contient INSERT INTO exchange_rates + RETURNING complet', async () => {
      h.queryOne.mockResolvedValue(makeRateRow());

      await h.repo.insert({
        baseCurrency: 'EUR',
        quoteCurrency: 'XAF',
        rate: '655.9570000000',
        rateDate: '2026-01-15',
        source: 'fixed_parity',
        sourceReference: 'BEAC',
        recordedBy: null,
      });

      const [, sql] = h.queryOne.mock.calls[0];
      expect(sql).toContain('INSERT INTO exchange_rates');
      expect(sql).toContain('RETURNING');
      // Aucun UPDATE possible dans le SQL (append-only strict)
      expect(sql).not.toContain('UPDATE');
      expect(sql).toContain(
        'ON CONFLICT (base_currency, quote_currency, rate_date, source)',
      );
    });

    it('retourne null si ON CONFLICT ne crée aucune ligne', async () => {
      h.queryOne.mockResolvedValue(null);

      await expect(
        h.repo.insert({
          baseCurrency: 'EUR',
          quoteCurrency: 'XAF',
          rate: '655.9570000000',
          rateDate: '2026-01-15',
          source: 'fixed_parity',
          sourceReference: 'BEAC',
          recordedBy: null,
        }),
      ).resolves.toBeNull();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // ANTI-RÉGRESSION — APPEND-ONLY STRICT
  // ══════════════════════════════════════════════════════════════════════════
  //
  // La table `exchange_rates` a un trigger DB `exchange_rates_append_only`
  // qui refuse UPDATE et DELETE. Le repository NE DOIT PAS exposer de
  // méthode `update()` ni `delete()` — même pas en interne — car ce
  // serait un contournement du contrat append-only documenté dans la
  // JSDoc en tête de fichier. Ces tests prouvent l'absence de ces
  // méthodes sur le prototype.

  describe('anti-régression append-only', () => {
    it('le repo n’expose PAS de méthode update()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).update,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode delete()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode create() (seul insert existe)', () => {
      // Convention du projet : `create()` pour un INSERT exposé en HTTP,
      // `insert()` pour un INSERT programmatique (worker/seed). Cette
      // table n'a PAS de POST HTTP → seul `insert()` existe.
      expect(
        (h.repo as unknown as Record<string, unknown>).create,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode upsert()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).upsert,
      ).toBeUndefined();
    });

    it('le repo n’expose PAS de méthode softDelete()', () => {
      expect(
        (h.repo as unknown as Record<string, unknown>).softDelete,
      ).toBeUndefined();
    });
  });
});
