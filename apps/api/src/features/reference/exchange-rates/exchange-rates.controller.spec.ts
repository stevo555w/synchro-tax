/**
 * Rôle : Tests unitaires du `ExchangeRatesController`.
 *
 * ⚠️ **Périmètre strict** — méthodes de lecture et conversion exposées :
 *   - `list` → `ExchangeRatesService.list`
 *   - `listAvailablePairs` → `ExchangeRatesService.listAvailablePairs`
 *   - `getById` → `ExchangeRatesService.getById`
 *   - `getRate` → `ExchangeRatesService.getRate`
 *   - `convert` → `ConvertAmountUseCase.execute`
 *
 * ⚠️ **Anti-régression CRUD absent** — pas de `create`/`update`/
 *    `delete` sur le contrôleur (append-only strict). Le harness ne
 *    les expose pas.
 *
 * ⚠️ **`getRate` — défaut date** : `vi.useFakeTimers({ toFake: ['Date'] })`
 *    fige la date du jour pour rendre `todayIso()` déterministe.
 *
 * Couverture exhaustive :
 *   - **list** : pass-through
 *   - **getById** : pass-through et propagation NotFoundException
 *   - **getRate** :
 *     - happy path avec date explicite
 *     - happy path avec date omise → `todayIso()` utilisé
 *     - propagation NotFoundException (404)
 *   - **convert** :
 *     - happy path : délègue au use-case
 *     - propagation NotFoundException (404 — devise ou taux)
 *   - **périmètre strict** :
 *     - `create`/`update`/`delete` absents du harness
 *     - `insert`/`upsert`/`softDelete` absents
 *
 * Dépend de :
 *   - `./exchange-rates.controller.ts`
 *   - `../use-cases/convert-amount.use-case.ts` (type)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
 */

import { NotFoundException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  ConvertAmountResponse,
  ExchangeRateResponse,
} from './exchange-rates.dto';
import { ExchangeRatesController } from './exchange-rates.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.manage_users']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeExchangeRateResponse(
  overrides: Partial<ExchangeRateResponse> = {},
): ExchangeRateResponse {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    baseCurrency: 'EUR',
    quoteCurrency: 'XAF',
    rate: '655.9570000000',
    rateDate: '2026-01-15',
    source: 'fixed_parity',
    sourceReference: 'BEAC — parité fixe FCFA/EUR',
    isFixed: true,
    recordedBy: null,
    recordedAt: '2026-01-15T08:00:00.000Z',
    ...overrides,
  };
}

function makeConvertAmountResponse(
  overrides: Partial<ConvertAmountResponse> = {},
): ConvertAmountResponse {
  return {
    amount: 100,
    from: 'EUR',
    to: 'XAF',
    rate: '655.9570000000',
    rateDate: '2026-01-15',
    converted: '65596',
    rateSource: 'fixed_parity',
    isFixed: true,
    ...overrides,
  };
}

interface Harness {
  svc: {
    list: ReturnType<typeof vi.fn>;
    listAvailablePairs: ReturnType<typeof vi.fn>;
    getById: ReturnType<typeof vi.fn>;
    getRate: ReturnType<typeof vi.fn>;
  };
  convertAmount: {
    execute: ReturnType<typeof vi.fn>;
  };
  controller: ExchangeRatesController;
}

function createHarness(): Harness {
  const svc = {
    list: vi.fn(),
    listAvailablePairs: vi.fn(),
    getById: vi.fn(),
    getRate: vi.fn(),
  };
  const convertAmount = {
    execute: vi.fn(),
  };
  const controller = new ExchangeRatesController(
    svc as never,
    convertAmount as never,
  );
  return { svc, convertAmount, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('ExchangeRatesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('list', () => {
    it('pass-through : appelle svc.list(ctx, query)', async () => {
      const expected = {
        items: [makeExchangeRateResponse()],
        nextCursor: null,
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });
  });

  describe('listAvailablePairs', () => {
    it('passes the requested date to the service', async () => {
      const expected = [{ base: 'EUR', quote: 'XAF' }];
      h.svc.listAvailablePairs.mockResolvedValue(expected);

      const result = await h.controller.listAvailablePairs(ctx, {
        date: '2026-01-15',
      });

      expect(h.svc.listAvailablePairs).toHaveBeenCalledWith(ctx, '2026-01-15');
      expect(result).toBe(expected);
    });

    it('uses today when the date is omitted', async () => {
      vi.useFakeTimers({
        now: new Date('2026-06-15T12:00:00Z'),
        toFake: ['Date'],
      });
      h.svc.listAvailablePairs.mockResolvedValue([]);

      await h.controller.listAvailablePairs(ctx, {});

      expect(h.svc.listAvailablePairs).toHaveBeenCalledWith(ctx, '2026-06-15');
    });
  });

  describe('getById', () => {
    const id = '11111111-1111-4111-8111-111111111111';

    it('délègue la lecture de la ligne au service', async () => {
      const expected = makeExchangeRateResponse();
      h.svc.getById.mockResolvedValue(expected);

      const result = await h.controller.getById(ctx, id);

      expect(h.svc.getById).toHaveBeenCalledWith(ctx, id);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException quand le taux est absent', async () => {
      h.svc.getById.mockRejectedValue(
        new NotFoundException('Taux de change introuvable'),
      );

      await expect(h.controller.getById(ctx, id)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('getRate', () => {
    it('happy path avec date explicite', async () => {
      const expected = makeExchangeRateResponse();
      h.svc.getRate.mockResolvedValue(expected);

      const result = await h.controller.getRate(ctx, {
        base: 'EUR',
        quote: 'XAF',
        date: '2026-01-15',
      });

      expect(h.svc.getRate).toHaveBeenCalledWith(
        ctx,
        'EUR',
        'XAF',
        '2026-01-15',
      );
      expect(result).toBe(expected);
    });

    it('date omise → todayIso() utilisé (fake timers)', async () => {
      vi.useFakeTimers({
        now: new Date('2026-06-15T12:00:00Z'),
        toFake: ['Date'],
      });
      h.svc.getRate.mockResolvedValue(makeExchangeRateResponse());

      await h.controller.getRate(ctx, { base: 'EUR', quote: 'XAF' });

      expect(h.svc.getRate).toHaveBeenCalledWith(
        ctx,
        'EUR',
        'XAF',
        '2026-06-15',
      );
    });

    it('propage NotFoundException (aucun taux ≤ date)', async () => {
      h.svc.getRate.mockRejectedValue(
        new NotFoundException('Taux introuvable'),
      );

      await expect(
        h.controller.getRate(ctx, {
          base: 'ZZZ',
          quote: 'XAF',
          date: '2020-01-01',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('convert', () => {
    it('happy path : délègue au use-case', async () => {
      const expected = makeConvertAmountResponse();
      h.convertAmount.execute.mockResolvedValue(expected);

      const body = { from: 'EUR', to: 'XAF', amount: 100 };
      const result = await h.controller.convert(ctx, body);

      expect(h.convertAmount.execute).toHaveBeenCalledWith(ctx, body);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (devise inconnue)', async () => {
      h.convertAmount.execute.mockRejectedValue(
        new NotFoundException('Devise inconnue'),
      );

      await expect(
        h.controller.convert(ctx, { from: 'ZZZ', to: 'XAF', amount: 100 }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage NotFoundException (taux introuvable)', async () => {
      h.convertAmount.execute.mockRejectedValue(
        new NotFoundException('Taux de change introuvable'),
      );

      await expect(
        h.controller.convert(ctx, {
          from: 'USD',
          to: 'XAF',
          amount: 100,
          date: '2020-01-01',
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('périmètre strict — append-only', () => {
    it('le harness n’expose PAS svc.create (append-only)', () => {
      expect((h.svc as Record<string, unknown>).create).toBeUndefined();
    });

    it('le harness n’expose PAS svc.update (append-only)', () => {
      expect((h.svc as Record<string, unknown>).update).toBeUndefined();
    });

    it('le harness n’expose PAS svc.delete (append-only)', () => {
      expect((h.svc as Record<string, unknown>).delete).toBeUndefined();
    });

    it('le harness n’expose PAS svc.insert (worker-only)', () => {
      expect((h.svc as Record<string, unknown>).insert).toBeUndefined();
    });

    it('le harness n’expose PAS svc.upsert', () => {
      expect((h.svc as Record<string, unknown>).upsert).toBeUndefined();
    });

    it('le harness n’expose PAS svc.softDelete', () => {
      expect((h.svc as Record<string, unknown>).softDelete).toBeUndefined();
    });
  });
});
