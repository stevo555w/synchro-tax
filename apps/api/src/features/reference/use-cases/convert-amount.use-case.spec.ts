/**
 * Rôle : Tests unitaires du `ConvertAmountUseCase` (fusionné) + de la
 * fonction pure `convertWithRate`.
 *
 * ⚠️ **Trois suites de tests** :
 *   1. `convertWithRate` — fonction pure, arrondi multi-précision.
 *   2. `ConvertAmountUseCase` — conversion (same-currency, direct,
 *      pivot, pivot rejeté).
 *   3. `ConvertAmountUseCase — gate de souscription` — gate appliqué
 *      sur les sources non-fixes (`central_bank`, `provider`, `manual`),
 *      **pas** sur `fixed_parity` ni `null` (same-currency).
 *
 * Stratégie :
 *   - Fonction pure testée séparément (indépendante de Nest).
 *   - Use-case instancié directement avec 3 mocks : `rates`,
 *     `currencies`, `routeExecutor`.
 *   - `routeExecutor.getActiveSubscriptions` mocké pour les tests de
 *     gate (retourne `[]` par défaut → gate rejette).
 *
 * Couverture exhaustive :
 *   - **convertWithRate** (6 tests) : minor_unit 0/2/3, rate='1',
 *     arrondi au plus proche (.456 et .454).
 *   - **same-currency** (2) : return `rateSource=null, isFixed=true,
 *     rate='1', converted=amount` ; devise inexistante → 404.
 *   - **validation devises** (2) : from introuvable → 404 ;
 *     to introuvable → 404.
 *   - **taux direct** (3) : propagation `rate/rateDate/rateSource/isFixed` ;
 *     `rateSource=provider` propagé ; date fournie utilisée.
 *   - **pivot EUR** (2) : composite rate + `rateDate` min + source
 *     synthétique ; `isFixed=true` seulement si les 2 legs sont fixed.
 *   - **pivot rejeté** (5) : direct absent + from=EUR → 404 ;
 *     direct absent + to=EUR → 404 ; from→EUR absent → 404 ;
 *     EUR→to absent → 404 ; message détaillé.
 *   - **gate de souscription** (8) :
 *     - same-currency → pas de gate (getActiveSubscriptions non appelé)
 *     - direct fixed_parity → pas de gate
 *     - direct provider SANS souscription → 403
 *     - direct provider AVEC souscription → 200
 *     - direct provider + organizationId null → 500
 *     - direct central_bank SANS souscription → 403
 *     - direct manual SANS souscription → 403
 *     - pivot (provider synthétique) SANS souscription → 403
 *
 * Dépend de :
 *   - `./convert-amount.use-case.ts`
 *   - `../currencies/currencies.repository.ts` (type)
 *   - `../exchange-rates/exchange-rates.repository.ts` (type)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : `0004_reference_data`, `0011_row_level_security`,
 *   `0023_integration_addons`
 */

import {
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { CurrenciesRow } from '../currencies/currencies.repository';
import type { ExchangeRatesRow } from '../exchange-rates/exchange-rates.repository';
import {
  ConvertAmountUseCase,
  convertWithRate,
} from './convert-amount.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

/** Contexte tenant par défaut — `organizationId` valide. */
function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Row `currencies` factice. */
function makeCurrency(code: string, minorUnit: number): CurrenciesRow {
  return { code, name: code, minorUnit, isEnabled: true };
}

/** Row `exchange_rates` factice. */
function makeRate(overrides: Partial<ExchangeRatesRow> = {}): ExchangeRatesRow {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    baseCurrency: 'EUR',
    quoteCurrency: 'XAF',
    rate: '655.9570000000',
    rateDate: '2026-01-15',
    source: 'fixed_parity',
    sourceReference: 'BEAC — parité fixe',
    isFixed: true,
    recordedBy: null,
    recordedAt: new Date('2026-01-15T08:00:00Z'),
    ...overrides,
  };
}

/** Souscription active avec `fx.rates.fetch`. */
const SUBSCRIPTION_WITH_FX = {
  subscription_id: 's1',
  provider_id: 'p1',
  plan_id: 'pl1',
  status: 'active',
  current_period_end: null,
  included_capabilities: ['fx.rates.fetch', 'payment.collect'],
};

/** Souscription active SANS `fx.rates.fetch`. */
const SUBSCRIPTION_WITHOUT_FX = {
  subscription_id: 's1',
  provider_id: 'p1',
  plan_id: 'pl1',
  status: 'active',
  current_period_end: null,
  included_capabilities: ['payment.collect'],
};

/** Harness : 3 mocks + use-case. */
interface Harness {
  rates: { findByCurrencyPairAndDate: ReturnType<typeof vi.fn> };
  currencies: { findByCode: ReturnType<typeof vi.fn> };
  routeExecutor: { getActiveSubscriptions: ReturnType<typeof vi.fn> };
  useCase: ConvertAmountUseCase;
}

function createHarness(): Harness {
  const rates = { findByCurrencyPairAndDate: vi.fn() };
  const currencies = { findByCode: vi.fn() };
  const routeExecutor = {
    getActiveSubscriptions: vi.fn().mockResolvedValue([]),
  };
  const useCase = new ConvertAmountUseCase(
    rates as never,
    currencies as never,
    routeExecutor as never,
  );
  return { rates, currencies, routeExecutor, useCase };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 1 — convertWithRate (fonction pure)
// ══════════════════════════════════════════════════════════════════════════════

describe('convertWithRate (pure function)', () => {
  it('minor_unit=0 (XAF) : arrondi à l’entier', () => {
    expect(convertWithRate('100', '655.9570000000', 0)).toBe('65596');
  });

  it('minor_unit=2 (EUR) : arrondi au centime', () => {
    expect(convertWithRate('100', '0.9200000000', 2)).toBe('92.00');
  });

  it('minor_unit=3 (BHD) : arrondi au millime', () => {
    expect(convertWithRate('100', '0.0010000000', 3)).toBe('0.100');
  });

  it('rate="1" (same-currency) : conserve le montant arrondi', () => {
    expect(convertWithRate('100', '1', 2)).toBe('100.00');
    expect(convertWithRate('100', '1', 0)).toBe('100');
  });

  it('arrondi au plus proche : 100.456 → 100.46', () => {
    expect(convertWithRate('100.456', '1', 2)).toBe('100.46');
  });

  it('arrondi au plus proche : 100.454 → 100.45', () => {
    expect(convertWithRate('100.454', '1', 2)).toBe('100.45');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 2 — ConvertAmountUseCase (conversion)
// ══════════════════════════════════════════════════════════════════════════════

describe('ConvertAmountUseCase — conversion', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Same-currency
  // ──────────────────────────────────────────────────────────────────────

  describe('same-currency', () => {
    it('from === to : rate=1, rateSource=null, isFixed=true, converted=amount', async () => {
      h.currencies.findByCode.mockResolvedValue(makeCurrency('XAF', 0));

      const result = await h.useCase.execute(ctx, {
        from: 'XAF',
        to: 'XAF',
        amount: 1000,
      });

      expect(h.rates.findByCurrencyPairAndDate).not.toHaveBeenCalled();
      expect(h.currencies.findByCode).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        amount: 1000,
        from: 'XAF',
        to: 'XAF',
        rate: '1',
        rateDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        converted: '1000',
        rateSource: null,
        isFixed: true,
      });
    });

    it('from === to mais devise inexistante → 404 currencies.not_found', async () => {
      h.currencies.findByCode.mockResolvedValue(null);

      await expect(
        h.useCase.execute(ctx, { from: 'XXX', to: 'XXX', amount: 100 }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'currencies.not_found' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Validation des devises
  // ──────────────────────────────────────────────────────────────────────

  describe('validation devises', () => {
    it('from introuvable → 404 currencies.not_found', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(makeCurrency('XAF', 0));

      await expect(
        h.useCase.execute(ctx, { from: 'XXX', to: 'XAF', amount: 100 }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'currencies.not_found' }),
      });
      expect(h.rates.findByCurrencyPairAndDate).not.toHaveBeenCalled();
    });

    it('to introuvable → 404 currencies.not_found', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('EUR', 2))
        .mockResolvedValueOnce(null);

      await expect(
        h.useCase.execute(ctx, { from: 'EUR', to: 'XXX', amount: 100 }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'currencies.not_found' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Taux direct
  // ──────────────────────────────────────────────────────────────────────

  describe('taux direct', () => {
    it('direct trouvé → rate + rateDate + rateSource + isFixed propagés', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('EUR', 2))
        .mockResolvedValueOnce(makeCurrency('XAF', 0));
      h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(
        makeRate({
          baseCurrency: 'EUR',
          quoteCurrency: 'XAF',
          rate: '655.9570000000',
          rateDate: '2026-01-15',
          source: 'fixed_parity',
          isFixed: true,
        }),
      );

      const result = await h.useCase.execute(ctx, {
        from: 'EUR',
        to: 'XAF',
        amount: 100,
      });

      expect(h.rates.findByCurrencyPairAndDate).toHaveBeenCalledTimes(1);
      expect(h.rates.findByCurrencyPairAndDate).toHaveBeenCalledWith(
        ctx,
        'EUR',
        'XAF',
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      );
      expect(result.rate).toBe('655.9570000000');
      expect(result.rateDate).toBe('2026-01-15');
      expect(result.rateSource).toBe('fixed_parity');
      expect(result.isFixed).toBe(true);
      expect(result.converted).toBe('65596');
    });

    it('rateSource=provider propagé (pas de pivot)', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('USD', 2))
        .mockResolvedValueOnce(makeCurrency('XAF', 0));
      h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(
        makeRate({
          baseCurrency: 'USD',
          quoteCurrency: 'XAF',
          rate: '605.1200000000',
          source: 'provider',
          isFixed: false,
        }),
      );
      // Souscription active pour passer le gate
      h.routeExecutor.getActiveSubscriptions.mockResolvedValue([
        SUBSCRIPTION_WITH_FX,
      ]);

      const result = await h.useCase.execute(ctx, {
        from: 'USD',
        to: 'XAF',
        amount: 100,
      });

      expect(result.rateSource).toBe('provider');
      expect(result.isFixed).toBe(false);
    });

    it('date fournie → utilisée telle quelle', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('EUR', 2))
        .mockResolvedValueOnce(makeCurrency('XAF', 0));
      h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(makeRate());

      await h.useCase.execute(ctx, {
        from: 'EUR',
        to: 'XAF',
        amount: 100,
        date: '2025-12-01',
      });

      expect(h.rates.findByCurrencyPairAndDate).toHaveBeenCalledWith(
        ctx,
        'EUR',
        'XAF',
        '2025-12-01',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Pivot EUR
  // ──────────────────────────────────────────────────────────────────────

  describe('pivot EUR', () => {
    it('direct absent + 2 legs trouvés → rate composite, rateDate=plus restrictive', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('USD', 2))
        .mockResolvedValueOnce(makeCurrency('XAF', 0));

      h.rates.findByCurrencyPairAndDate
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(
          makeRate({
            baseCurrency: 'USD',
            quoteCurrency: 'EUR',
            rate: '0.9200000000',
            rateDate: '2026-01-10',
            source: 'provider',
            isFixed: false,
          }),
        )
        .mockResolvedValueOnce(
          makeRate({
            baseCurrency: 'EUR',
            quoteCurrency: 'XAF',
            rate: '655.9570000000',
            rateDate: '2026-01-15',
            source: 'fixed_parity',
            isFixed: true,
          }),
        );

      // Souscription active pour passer le gate pivot
      h.routeExecutor.getActiveSubscriptions.mockResolvedValue([
        SUBSCRIPTION_WITH_FX,
      ]);

      const result = await h.useCase.execute(ctx, {
        from: 'USD',
        to: 'XAF',
        amount: 100,
      });

      expect(h.rates.findByCurrencyPairAndDate).toHaveBeenCalledTimes(3);
      expect(result.rate).toBe('603.4804400000');
      expect(result.rateDate).toBe('2026-01-10');
      expect(result.rateSource).toBe('provider');
      expect(result.isFixed).toBe(false);
    });

    it('isFixed=true si les deux legs sont fixed_parity', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('XOF', 0))
        .mockResolvedValueOnce(makeCurrency('XAF', 0));

      h.rates.findByCurrencyPairAndDate
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(
          makeRate({
            baseCurrency: 'XOF',
            quoteCurrency: 'EUR',
            rate: '0.0015244900',
            rateDate: '2026-01-15',
            source: 'fixed_parity',
            isFixed: true,
          }),
        )
        .mockResolvedValueOnce(
          makeRate({
            baseCurrency: 'EUR',
            quoteCurrency: 'XAF',
            rate: '655.9570000000',
            rateDate: '2026-01-15',
            source: 'fixed_parity',
            isFixed: true,
          }),
        );

      h.routeExecutor.getActiveSubscriptions.mockResolvedValue([
        SUBSCRIPTION_WITH_FX,
      ]);

      const result = await h.useCase.execute(ctx, {
        from: 'XOF',
        to: 'XAF',
        amount: 1000,
      });

      expect(result.isFixed).toBe(true);
      // Source synthétique conservatrice malgré tout
      expect(result.rateSource).toBe('provider');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Pivot rejeté
  // ──────────────────────────────────────────────────────────────────────

  describe('pivot rejeté', () => {
    it('direct absent + from=EUR → 404 (pas de pivot)', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('EUR', 2))
        .mockResolvedValueOnce(makeCurrency('XAF', 0));
      h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(null);

      await expect(
        h.useCase.execute(ctx, { from: 'EUR', to: 'XAF', amount: 100 }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'exchange_rates.not_found' }),
      });
      expect(h.rates.findByCurrencyPairAndDate).toHaveBeenCalledTimes(1);
    });

    it('direct absent + to=EUR → 404 (pas de pivot)', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('XAF', 0))
        .mockResolvedValueOnce(makeCurrency('EUR', 2));
      h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(null);

      await expect(
        h.useCase.execute(ctx, { from: 'XAF', to: 'EUR', amount: 100 }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'exchange_rates.not_found' }),
      });
      expect(h.rates.findByCurrencyPairAndDate).toHaveBeenCalledTimes(1);
    });

    it('direct absent + from→EUR absent → 404', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('USD', 2))
        .mockResolvedValueOnce(makeCurrency('XAF', 0));
      h.rates.findByCurrencyPairAndDate
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(makeRate());

      await expect(
        h.useCase.execute(ctx, { from: 'USD', to: 'XAF', amount: 100 }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'exchange_rates.not_found' }),
      });
    });

    it('direct absent + EUR→to absent → 404', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('USD', 2))
        .mockResolvedValueOnce(makeCurrency('XAF', 0));
      h.rates.findByCurrencyPairAndDate
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(makeRate())
        .mockResolvedValueOnce(null);

      await expect(
        h.useCase.execute(ctx, { from: 'USD', to: 'XAF', amount: 100 }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'exchange_rates.not_found' }),
      });
    });

    it('message d’erreur inclut les deux devises et la date', async () => {
      h.currencies.findByCode
        .mockResolvedValueOnce(makeCurrency('USD', 2))
        .mockResolvedValueOnce(makeCurrency('XAF', 0));
      h.rates.findByCurrencyPairAndDate
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);

      await expect(
        h.useCase.execute(ctx, {
          from: 'USD',
          to: 'XAF',
          amount: 100,
          date: '2026-01-15',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'exchange_rates.not_found',
          detail: expect.stringContaining('USD → XAF'),
        }),
      });
    });
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// SUITE 3 — ConvertAmountUseCase — gate de souscription
// ══════════════════════════════════════════════════════════════════════════════

describe('ConvertAmountUseCase — gate de souscription', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Cas gratuits — pas d'appel getActiveSubscriptions
  // ──────────────────────────────────────────────────────────────────────

  it('same-currency → pas de gate (getActiveSubscriptions non appelé)', async () => {
    h.currencies.findByCode.mockResolvedValue(makeCurrency('XAF', 0));

    await h.useCase.execute(ctx, {
      from: 'XAF',
      to: 'XAF',
      amount: 1000,
    });

    expect(h.routeExecutor.getActiveSubscriptions).not.toHaveBeenCalled();
  });

  it('direct fixed_parity → pas de gate (gratuit, getActiveSubscriptions non appelé)', async () => {
    h.currencies.findByCode
      .mockResolvedValueOnce(makeCurrency('EUR', 2))
      .mockResolvedValueOnce(makeCurrency('XAF', 0));
    h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(
      makeRate({ source: 'fixed_parity', isFixed: true }),
    );

    const result = await h.useCase.execute(ctx, {
      from: 'EUR',
      to: 'XAF',
      amount: 100,
    });

    expect(result.rateSource).toBe('fixed_parity');
    expect(h.routeExecutor.getActiveSubscriptions).not.toHaveBeenCalled();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Cas payants — gate appliqué
  // ──────────────────────────────────────────────────────────────────────

  it('direct provider SANS souscription → 403 reference.fx_subscription_required', async () => {
    h.currencies.findByCode
      .mockResolvedValueOnce(makeCurrency('USD', 2))
      .mockResolvedValueOnce(makeCurrency('XAF', 0));
    h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(
      makeRate({ source: 'provider', isFixed: false }),
    );
    h.routeExecutor.getActiveSubscriptions.mockResolvedValue([]);

    await expect(
      h.useCase.execute(ctx, { from: 'USD', to: 'XAF', amount: 100 }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      h.useCase.execute(ctx, { from: 'USD', to: 'XAF', amount: 100 }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'reference.fx_subscription_required',
      }),
    });
  });

  it('direct provider AVEC souscription → 200 (rate retourné)', async () => {
    h.currencies.findByCode
      .mockResolvedValueOnce(makeCurrency('USD', 2))
      .mockResolvedValueOnce(makeCurrency('XAF', 0));
    h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(
      makeRate({
        baseCurrency: 'USD',
        quoteCurrency: 'XAF',
        rate: '605.1200000000',
        source: 'provider',
        isFixed: false,
      }),
    );
    h.routeExecutor.getActiveSubscriptions.mockResolvedValue([
      SUBSCRIPTION_WITH_FX,
    ]);

    const result = await h.useCase.execute(ctx, {
      from: 'USD',
      to: 'XAF',
      amount: 100,
    });

    expect(result.rateSource).toBe('provider');
    expect(result.converted).toBe('60512');
    expect(h.routeExecutor.getActiveSubscriptions).toHaveBeenCalledWith(ORG_ID);
  });

  it('direct provider + organizationId null → 500 reference.organization_context_missing', async () => {
    const ctxNoOrg = makeCtx({ organizationId: null, organizationIds: [] });

    h.currencies.findByCode
      .mockResolvedValueOnce(makeCurrency('USD', 2))
      .mockResolvedValueOnce(makeCurrency('XAF', 0));
    h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(
      makeRate({ source: 'provider', isFixed: false }),
    );

    await expect(
      h.useCase.execute(ctxNoOrg, {
        from: 'USD',
        to: 'XAF',
        amount: 100,
      }),
    ).rejects.toThrow(InternalServerErrorException);

    await expect(
      h.useCase.execute(ctxNoOrg, {
        from: 'USD',
        to: 'XAF',
        amount: 100,
      }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'reference.organization_context_missing',
      }),
    });
    // Pas d'appel subscription (fail avant)
    expect(h.routeExecutor.getActiveSubscriptions).not.toHaveBeenCalled();
  });

  it('direct central_bank SANS souscription → 403', async () => {
    h.currencies.findByCode
      .mockResolvedValueOnce(makeCurrency('USD', 2))
      .mockResolvedValueOnce(makeCurrency('XAF', 0));
    h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(
      makeRate({ source: 'central_bank', isFixed: false }),
    );
    h.routeExecutor.getActiveSubscriptions.mockResolvedValue([]);

    await expect(
      h.useCase.execute(ctx, { from: 'USD', to: 'XAF', amount: 100 }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'reference.fx_subscription_required',
      }),
    });
  });

  it('direct manual SANS souscription → 403', async () => {
    h.currencies.findByCode
      .mockResolvedValueOnce(makeCurrency('USD', 2))
      .mockResolvedValueOnce(makeCurrency('XAF', 0));
    h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(
      makeRate({ source: 'manual', isFixed: false }),
    );
    h.routeExecutor.getActiveSubscriptions.mockResolvedValue([]);

    await expect(
      h.useCase.execute(ctx, { from: 'USD', to: 'XAF', amount: 100 }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'reference.fx_subscription_required',
      }),
    });
  });

  it('souscription présente mais capacité fx absente → 403', async () => {
    h.currencies.findByCode
      .mockResolvedValueOnce(makeCurrency('USD', 2))
      .mockResolvedValueOnce(makeCurrency('XAF', 0));
    h.rates.findByCurrencyPairAndDate.mockResolvedValueOnce(
      makeRate({ source: 'provider', isFixed: false }),
    );
    h.routeExecutor.getActiveSubscriptions.mockResolvedValue([
      SUBSCRIPTION_WITHOUT_FX,
    ]);

    await expect(
      h.useCase.execute(ctx, { from: 'USD', to: 'XAF', amount: 100 }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'reference.fx_subscription_required',
      }),
    });
  });

  it('pivot (provider synthétique) SANS souscription → 403', async () => {
    h.currencies.findByCode
      .mockResolvedValueOnce(makeCurrency('USD', 2))
      .mockResolvedValueOnce(makeCurrency('XAF', 0));

    h.rates.findByCurrencyPairAndDate
      .mockResolvedValueOnce(null) // direct absent
      .mockResolvedValueOnce(
        makeRate({
          baseCurrency: 'USD',
          quoteCurrency: 'EUR',
          rate: '0.9200000000',
          rateDate: '2026-01-10',
          source: 'provider',
          isFixed: false,
        }),
      )
      .mockResolvedValueOnce(
        makeRate({
          baseCurrency: 'EUR',
          quoteCurrency: 'XAF',
          rate: '655.9570000000',
          rateDate: '2026-01-15',
          source: 'fixed_parity',
          isFixed: true,
        }),
      );
    h.routeExecutor.getActiveSubscriptions.mockResolvedValue([]);

    await expect(
      h.useCase.execute(ctx, { from: 'USD', to: 'XAF', amount: 100 }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'reference.fx_subscription_required',
      }),
    });
    expect(h.routeExecutor.getActiveSubscriptions).toHaveBeenCalledWith(ORG_ID);
  });

  it('pivot AVEC souscription → 200', async () => {
    h.currencies.findByCode
      .mockResolvedValueOnce(makeCurrency('USD', 2))
      .mockResolvedValueOnce(makeCurrency('XAF', 0));

    h.rates.findByCurrencyPairAndDate
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(
        makeRate({
          baseCurrency: 'USD',
          quoteCurrency: 'EUR',
          rate: '0.9200000000',
          rateDate: '2026-01-10',
          source: 'provider',
          isFixed: false,
        }),
      )
      .mockResolvedValueOnce(
        makeRate({
          baseCurrency: 'EUR',
          quoteCurrency: 'XAF',
          rate: '655.9570000000',
          rateDate: '2026-01-15',
          source: 'fixed_parity',
          isFixed: true,
        }),
      );
    h.routeExecutor.getActiveSubscriptions.mockResolvedValue([
      SUBSCRIPTION_WITH_FX,
    ]);

    const result = await h.useCase.execute(ctx, {
      from: 'USD',
      to: 'XAF',
      amount: 100,
    });

    expect(result.rateSource).toBe('provider');
    expect(result.rate).toBe('603.4804400000');
  });
});
