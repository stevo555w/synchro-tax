/**
 * Rôle : Tests unitaires du `SyncExchangeRatesUseCase` — architecture
 * V2 (post-migration `0016`).
 *
 * ⚠️ **4 collaborateurs mockés** :
 *   - `ExchangeRatesRepository` : `insert` (retourne `Row | null`)
 *   - `CurrenciesRepository` : `listEnabled`
 *   - `RouteExecutor` : `execute` (system mode)
 *   - `TenantContextRunner` : `run` (transparent → `q.query`)
 *
 * Stratégie :
 *   - Instanciation directe du use-case avec les 4 mocks.
 *   - `vi.useFakeTimers({ toFake: ['Date'] })` fige à `2026-01-15`
 *     pour rendre `todayIso()` déterministe.
 *   - `runner.run` est **transparent** : il invoque immédiatement le
 *     callback avec un `q.query` mocké. Ça permet d'observer toutes
 *     les requêtes SQL (sync_ensure_currency + audit_events) sur un
 *     seul mock partagé.
 *
 * Couverture :
 *   - **Validation XAF** (2) : absente → 500 ; présente → proceed
 *   - **RouteExecutor system mode** (2) : skipSubscriptionCheck: true,
 *     organizationId nil, capability fx.rates.fetch ; payload SANS
 *     `pairs` (adapter retourne tout)
 *   - **Succès global** (2) : N inserts, updated=0, sourceReference
 *     fallback si vide
 *   - **Échec global** (3) : failed / fallback / attempts vide
 *   - **providerReference invalide** (4) : non-JSON / non-array /
 *     objet mal formé / undefined
 *   - **ensureCurrencies** (5) : nom humain / fallback Devise X /
 *     minor_unit JPY=0 / dedup codes / erreur devise non-fatale
 *   - **insert idempotent (null → skip)** (3) : tous null / tous row /
 *     mix
 *   - **insert throw → errors[]** (2) : une erreur / mix
 *   - **payload** (2) : date fournie / providers fournis
 *   - **audit best-effort** (2) : success ; échec audit non-fatal
 *
 * Dépend de :
 *   - `./sync-exchange-rates.use-case.ts`
 *   - `../currencies/currencies.repository.ts` (type `CurrenciesRow`)
 *   - `../exchange-rates/exchange-rates.repository.ts` (type `ExchangeRatesRow`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : `0004_reference_data`, `0015_integration_routing`,
 *   `0016_sync_currency_ensure`
 */

import { InternalServerErrorException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CurrenciesRow } from '../currencies/currencies.repository';
import type { ExchangeRatesRow } from '../exchange-rates/exchange-rates.repository';
import { SyncExchangeRatesUseCase } from './sync-exchange-rates.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const SYSTEM_ORG_ID = '00000000-0000-0000-0000-000000000000';

/** Row `currencies` factice. */
function makeCurrency(code: string): CurrenciesRow {
  return {
    code,
    name: code,
    minorUnit: code === 'XAF' ? 0 : 2,
    isEnabled: true,
  };
}

/** Row `exchange_rates` factice — pour les mocks `insert() → Row`. */
function makeRateRow(
  base: string,
  quote: string,
  rateDate: string,
): ExchangeRatesRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    baseCurrency: base,
    quoteCurrency: quote,
    rate: '1.0000000000',
    rateDate,
    source: 'provider',
    sourceReference: 'test',
    isFixed: false,
    recordedBy: null,
    recordedAt: new Date('2026-01-01T00:00:00Z'),
  };
}

/** Crée une erreur PG typée avec un code SQLSTATE. */
function pgError(code: string, message = 'pg error'): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

/** Item de `FxRatePayload` — shape JSON de `providerReference`. */
function fxPayloadItem(
  base: string,
  quote: string,
  rate: string,
  rateDate = '2026-01-15',
  source:
    'fixed_parity' | 'central_bank' | 'provider' | 'manual' = 'central_bank',
) {
  return {
    base,
    quote,
    rate,
    rateDate,
    source,
    sourceReference: `${base}/${quote} — ${rateDate}`,
  };
}

/** Harness : 4 collaborateurs mockés + `q.query` transparent. */
interface Harness {
  rates: { insert: ReturnType<typeof vi.fn> };
  currencies: { listEnabled: ReturnType<typeof vi.fn> };
  routeExecutor: { execute: ReturnType<typeof vi.fn> };
  runner: { run: ReturnType<typeof vi.fn> };
  q: { query: ReturnType<typeof vi.fn> };
  useCase: SyncExchangeRatesUseCase;
}

function createHarness(): Harness {
  const rates = { insert: vi.fn() };
  const currencies = { listEnabled: vi.fn() };
  const routeExecutor = { execute: vi.fn() };
  const q = { query: vi.fn().mockResolvedValue({ rows: [] }) };
  const runner = {
    run: vi.fn(
      async (
        _ctx: unknown,
        cb: (_: { query: typeof q.query }) => Promise<unknown>,
      ) => cb({ query: q.query }),
    ),
  };
  const useCase = new SyncExchangeRatesUseCase(
    rates as never,
    currencies as never,
    routeExecutor as never,
    runner as never,
  );
  return { rates, currencies, routeExecutor, runner, q, useCase };
}

/** Réponse `execute()` RouteExecutor minimale. */
function makeExecResult(
  providerReference: string | undefined,
  overrides: Partial<{
    outcome: 'confirmed' | 'pending' | 'failed' | 'fallback';
    providerCode: string;
    fallback: { kind: 'manual' | 'queue'; reason: string };
    reason: string;
  }> = {},
) {
  return {
    outcome: overrides.outcome ?? 'confirmed',
    providerReference,
    fallback: overrides.fallback,
    reason: overrides.reason,
    attempts: overrides.providerCode
      ? [
          {
            providerCode: overrides.providerCode,
            routeStep: 1,
            mode: 'live',
            durationMs: 50,
            status: 'confirmed',
            attempts: 1,
          },
        ]
      : [],
    correlationId: 'corr-uuid',
  };
}

/**
 * Extrait les appels SQL `sync_ensure_currency` du mock `q.query`.
 * Retourne `[sql, params]` tuples typés.
 */
function extractSyncCurrencyCalls(
  q: Harness['q'],
): Array<[string, [string, string, number]]> {
  return q.query.mock.calls.filter(
    (c): c is [string, [string, string, number]] =>
      typeof c[0] === 'string' && c[0].includes('sync_ensure_currency'),
  );
}

/**
 * Extrait les appels SQL `audit_events` du mock `q.query`.
 */
function extractAuditCalls(q: Harness['q']): Array<[string, unknown[]]> {
  return q.query.mock.calls.filter(
    (c): c is [string, unknown[]] =>
      typeof c[0] === 'string' && c[0].includes('INSERT INTO audit_events'),
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('SyncExchangeRatesUseCase', () => {
  let h: Harness;

  beforeEach(() => {
    vi.useFakeTimers({
      now: new Date('2026-01-15T08:00:00Z'),
      toFake: ['Date'],
    });
    h = createHarness();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Validation XAF
  // ──────────────────────────────────────────────────────────────────────

  describe('validation XAF', () => {
    it('XAF absente de listEnabled → 500 reference.xaf_not_enabled', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('EUR')]);

      await expect(h.useCase.execute({})).rejects.toThrow(
        InternalServerErrorException,
      );
      await expect(h.useCase.execute({})).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'reference.xaf_not_enabled',
        }),
      });
      expect(h.routeExecutor.execute).not.toHaveBeenCalled();
    });

    it('XAF présente → execute proceed (routeExecutor appelé)', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(JSON.stringify([]), { providerCode: 'ecb' }),
      );

      await h.useCase.execute({});

      expect(h.routeExecutor.execute).toHaveBeenCalledTimes(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // RouteExecutor — system mode
  // ──────────────────────────────────────────────────────────────────────

  describe('RouteExecutor system mode', () => {
    it('appel avec skipSubscriptionCheck=true, org nil, capability fx.rates.fetch', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([fxPayloadItem('EUR', 'XAF', '655.957')]),
          {
            providerCode: 'ecb',
          },
        ),
      );
      h.rates.insert.mockResolvedValue(makeRateRow('EUR', 'XAF', '2026-01-15'));

      await h.useCase.execute({});

      expect(h.routeExecutor.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          capability: 'fx.rates.fetch',
          organizationId: SYSTEM_ORG_ID,
          skipSubscriptionCheck: true,
        }),
      );
    });

    it('payload contient { date, providers } — PAS de champ pairs', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(JSON.stringify([]), { providerCode: 'ecb' }),
      );

      await h.useCase.execute({});

      const call = h.routeExecutor.execute.mock.calls[0][0];
      expect(call.payload).toEqual({
        date: '2026-01-15',
        providers: null,
      });
      expect(call.payload).not.toHaveProperty('pairs');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Succès global
  // ──────────────────────────────────────────────────────────────────────

  describe('succès global', () => {
    it('confirmed + 2 rates → inserted=2, updated=0, skipped=0', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957'),
            fxPayloadItem('USD', 'XAF', '605.12'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert
        .mockResolvedValueOnce(makeRateRow('EUR', 'XAF', '2026-01-15'))
        .mockResolvedValueOnce(makeRateRow('USD', 'XAF', '2026-01-15'));

      const result = await h.useCase.execute({});

      expect(result).toEqual({
        inserted: 2,
        updated: 0,
        skipped: 0,
        errors: [],
      });
      expect(h.rates.insert).toHaveBeenCalledTimes(2);
    });

    it('sourceReference vide → fallback "${provider}:auto-sync"', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            {
              base: 'EUR',
              quote: 'XAF',
              rate: '655.957',
              rateDate: '2026-01-15',
              source: 'central_bank',
              sourceReference: '',
            },
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert.mockResolvedValue(makeRateRow('EUR', 'XAF', '2026-01-15'));

      await h.useCase.execute({});

      expect(h.rates.insert).toHaveBeenCalledWith(
        expect.objectContaining({
          sourceReference: 'ecb:auto-sync',
        }),
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Échec global
  // ──────────────────────────────────────────────────────────────────────

  describe('échec global', () => {
    it("outcome=failed → error *, pas d'insert", async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue({
        outcome: 'failed',
        reason: 'all_routes_failed',
        attempts: [
          {
            providerCode: 'ecb',
            routeStep: 1,
            mode: 'live',
            durationMs: 100,
            status: 'failed',
            attempts: 3,
          },
        ],
        correlationId: 'corr-uuid',
      });

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toEqual({
        provider: 'ecb',
        pair: '*',
        message: 'Failed (all_routes_failed)',
      });
      expect(h.rates.insert).not.toHaveBeenCalled();
    });

    it('outcome=fallback → error avec reason', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue({
        outcome: 'fallback',
        fallback: { kind: 'queue', reason: 'All routes failed' },
        attempts: [],
        correlationId: 'corr-uuid',
      });

      const result = await h.useCase.execute({});

      expect(result.errors[0].message).toContain('queue');
      expect(result.errors[0].message).toContain('All routes failed');
    });

    it('attempts vide → provider="unknown"', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue({
        outcome: 'failed',
        reason: 'no_route',
        attempts: [],
        correlationId: 'corr-uuid',
      });

      const result = await h.useCase.execute({});

      expect(result.errors[0].provider).toBe('unknown');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // providerReference invalide
  // ──────────────────────────────────────────────────────────────────────

  describe('providerReference invalide', () => {
    it('non-JSON → erreur globale', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult('not a json', { providerCode: 'ecb' }),
      );

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(0);
      expect(result.errors[0].message).toContain('Invalid providerReference');
      expect(h.rates.insert).not.toHaveBeenCalled();
    });

    it('JSON non-array → erreur globale', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult('{"foo":"bar"}', { providerCode: 'ecb' }),
      );

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(0);
      expect(result.errors[0].message).toContain('Invalid providerReference');
    });

    it('objet sans champ requis → erreur globale', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([{ base: 'EUR', quote: 'XAF' }]), // rate manquant
          { providerCode: 'ecb' },
        ),
      );

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(0);
      expect(result.errors[0].message).toContain('Invalid providerReference');
    });

    it('undefined → erreur globale', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(undefined, { providerCode: 'ecb' }),
      );

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(0);
      expect(result.errors[0].message).toContain('Invalid providerReference');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // ensureCurrencies — nom humain + minor_unit
  // ──────────────────────────────────────────────────────────────────────

  describe('ensureCurrencies', () => {
    it('nom HUMAIN (pas le code) pour chaque devise mappée', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957'),
            fxPayloadItem('USD', 'XAF', '605.12'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert
        .mockResolvedValueOnce(makeRateRow('EUR', 'XAF', '2026-01-15'))
        .mockResolvedValueOnce(makeRateRow('USD', 'XAF', '2026-01-15'));

      await h.useCase.execute({});

      const syncCalls = extractSyncCurrencyCalls(h.q);
      // Codes uniques : EUR, XAF, USD
      expect(syncCalls).toHaveLength(3);
      const byCode = Object.fromEntries(syncCalls.map((c) => [c[1][0], c[1]]));
      expect(byCode.EUR).toEqual(['EUR', 'Euro', 2]);
      expect(byCode.XAF).toEqual(['XAF', 'Franc CFA (BEAC)', 0]);
      expect(byCode.USD).toEqual(['USD', 'Dollar des États-Unis', 2]);
    });

    it('devise non mappée → fallback "Devise ${code}"', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(JSON.stringify([fxPayloadItem('ZWL', 'XAF', '1')]), {
          providerCode: 'ecb',
        }),
      );
      h.rates.insert.mockResolvedValue(makeRateRow('ZWL', 'XAF', '2026-01-15'));

      await h.useCase.execute({});

      const syncCalls = extractSyncCurrencyCalls(h.q);
      const zwlCall = syncCalls.find((c) => c[1][0] === 'ZWL');
      expect(zwlCall?.[1]).toEqual(['ZWL', 'Devise ZWL', 2]);
    });

    it('JPY → minor_unit = 0 (MINOR_UNITS_OVERRIDE)', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(JSON.stringify([fxPayloadItem('JPY', 'XAF', '4.3')]), {
          providerCode: 'ecb',
        }),
      );
      h.rates.insert.mockResolvedValue(makeRateRow('JPY', 'XAF', '2026-01-15'));

      await h.useCase.execute({});

      const syncCalls = extractSyncCurrencyCalls(h.q);
      const jpyCall = syncCalls.find((c) => c[1][0] === 'JPY');
      expect(jpyCall?.[1]).toEqual(['JPY', 'Yen japonais', 0]);
    });

    it('codes dedupliqués (XAF quote répété) — 1 seul appel par code', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957'),
            fxPayloadItem('USD', 'XAF', '605.12'),
            fxPayloadItem('GBP', 'XAF', '765.34'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert
        .mockResolvedValueOnce(makeRateRow('EUR', 'XAF', '2026-01-15'))
        .mockResolvedValueOnce(makeRateRow('USD', 'XAF', '2026-01-15'))
        .mockResolvedValueOnce(makeRateRow('GBP', 'XAF', '2026-01-15'));

      await h.useCase.execute({});

      const syncCalls = extractSyncCurrencyCalls(h.q);
      const codes = syncCalls.map((c) => c[1][0]);
      // EUR, XAF, USD, GBP — XAF une seule fois malgré 3 occurrences en quote
      expect(codes.sort()).toEqual(['EUR', 'GBP', 'USD', 'XAF']);
    });

    it('échec ensureCurrency sur un code → WARN, autres continuent', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957'),
            fxPayloadItem('USD', 'XAF', '605.12'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      // sync_ensure_currency(USD) échoue (ex. permission denied)
      h.q.query.mockImplementation(async (sql: string, params: unknown[]) => {
        if (
          typeof sql === 'string' &&
          sql.includes('sync_ensure_currency') &&
          params?.[0] === 'USD'
        ) {
          throw new Error('permission denied for function');
        }
        return { rows: [] };
      });
      // Mais les 2 rates sont insérés
      h.rates.insert
        .mockResolvedValueOnce(makeRateRow('EUR', 'XAF', '2026-01-15'))
        .mockResolvedValueOnce(makeRateRow('USD', 'XAF', '2026-01-15'));

      const result = await h.useCase.execute({});

      // Les erreurs de devise ne vont PAS dans errors[] — le sync continue
      expect(result.inserted).toBe(2);
      expect(result.errors).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Insert idempotent (null → skip)
  // ──────────────────────────────────────────────────────────────────────

  describe('insert idempotent (null → skip)', () => {
    it('tous null → skipped=N, inserted=0', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957'),
            fxPayloadItem('USD', 'XAF', '605.12'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert.mockResolvedValue(null); // conflit = déjà présent

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(0);
      expect(result.skipped).toBe(2);
      expect(result.errors).toEqual([]);
    });

    it('tous row → inserted=N, skipped=0', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957'),
            fxPayloadItem('USD', 'XAF', '605.12'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert
        .mockResolvedValueOnce(makeRateRow('EUR', 'XAF', '2026-01-15'))
        .mockResolvedValueOnce(makeRateRow('USD', 'XAF', '2026-01-15'));

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(2);
      expect(result.skipped).toBe(0);
    });

    it('mix null + row → compteurs cohérents', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957'),
            fxPayloadItem('USD', 'XAF', '605.12'),
            fxPayloadItem('GBP', 'XAF', '765.34'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert
        .mockResolvedValueOnce(makeRateRow('EUR', 'XAF', '2026-01-15'))
        .mockResolvedValueOnce(null) // USD déjà présent
        .mockResolvedValueOnce(makeRateRow('GBP', 'XAF', '2026-01-15'));

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(2);
      expect(result.skipped).toBe(1);
      expect(result.errors).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Insert échoué (throw)
  // ──────────────────────────────────────────────────────────────────────

  describe('insert échoué (throw)', () => {
    it('une erreur → errors[] + autres continuent', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957'),
            fxPayloadItem('USD', 'XAF', '605.12'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert
        .mockResolvedValueOnce(makeRateRow('EUR', 'XAF', '2026-01-15'))
        .mockRejectedValueOnce(pgError('23503', 'foreign key violation'));

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(1);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].pair).toBe('USD→XAF');
      expect(result.errors[0].message).toContain('foreign key');
    });

    it('mix succès + erreur → compteurs + errors cohérents', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957'),
            fxPayloadItem('USD', 'XAF', '605.12'),
            fxPayloadItem('GBP', 'XAF', '765.34'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert
        .mockResolvedValueOnce(makeRateRow('EUR', 'XAF', '2026-01-15'))
        .mockResolvedValueOnce(null) // skip
        .mockRejectedValueOnce(pgError('23514', 'check violation')); // error

      const result = await h.useCase.execute({});

      expect(result.inserted).toBe(1);
      expect(result.skipped).toBe(1);
      expect(result.errors).toHaveLength(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Payload (date, providers)
  // ──────────────────────────────────────────────────────────────────────

  describe('payload (date, providers)', () => {
    it('date fournie → transmise dans payload', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([
            fxPayloadItem('EUR', 'XAF', '655.957', '2025-12-01'),
          ]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert.mockResolvedValue(makeRateRow('EUR', 'XAF', '2025-12-01'));

      await h.useCase.execute({ date: '2025-12-01' });

      const call = h.routeExecutor.execute.mock.calls[0][0];
      expect(call.payload.date).toBe('2025-12-01');
    });

    it('providers fournis → transmis dans payload', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(JSON.stringify([]), { providerCode: 'ecb' }),
      );

      await h.useCase.execute({ providers: ['ecb', 'openexchange'] });

      const call = h.routeExecutor.execute.mock.calls[0][0];
      expect(call.payload.providers).toEqual(['ecb', 'openexchange']);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Audit best-effort
  // ──────────────────────────────────────────────────────────────────────

  describe('audit best-effort', () => {
    it('succès → audit_events INSERT avec outcome=success', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([fxPayloadItem('EUR', 'XAF', '655.957')]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert.mockResolvedValue(makeRateRow('EUR', 'XAF', '2026-01-15'));

      await h.useCase.execute({});

      const auditCalls = extractAuditCalls(h.q);
      expect(auditCalls).toHaveLength(1);
      // params: [outcome, reason, metadata]
      expect(auditCalls[0][1][0]).toBe('success');
      // metadata JSON contient inserted=1
      const metadata = JSON.parse(auditCalls[0][1][2] as string);
      expect(metadata.inserted).toBe(1);
    });

    it('échec audit → sync réussit quand même (WARN, pas fatal)', async () => {
      h.currencies.listEnabled.mockResolvedValue([makeCurrency('XAF')]);
      h.routeExecutor.execute.mockResolvedValue(
        makeExecResult(
          JSON.stringify([fxPayloadItem('EUR', 'XAF', '655.957')]),
          { providerCode: 'ecb' },
        ),
      );
      h.rates.insert.mockResolvedValue(makeRateRow('EUR', 'XAF', '2026-01-15'));
      // audit_events échoue
      h.q.query.mockImplementation(async (sql: string) => {
        if (
          typeof sql === 'string' &&
          sql.includes('INSERT INTO audit_events')
        ) {
          throw new Error('audit table locked');
        }
        return { rows: [] };
      });

      const result = await h.useCase.execute({});

      // Le sync réussit malgré l'échec d'audit
      expect(result.inserted).toBe(1);
      expect(result.errors).toEqual([]);
    });
  });
});
