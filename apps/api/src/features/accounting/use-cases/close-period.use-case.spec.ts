/**
 * Rôle : Tests unitaires du `ClosePeriodUseCase`.
 *
 * Couverture exhaustive :
 *   - **ctx** ×2
 *   - **user** ×5 (not found + it.each 4 statuses)
 *   - **period** ×3 (not found + it.each statut closed + race close)
 *   - **drafts** ×2 (aucun → OK, drafts présents → 409)
 *   - **cascade** ×3 (no FY match, FY match + siblings, FY erreur)
 *   - **audit** ×3 (happy, metadata, best-effort failure)
 *   - **response** ×2 (closedAt ISO, status closed)
 *
 * Total : **20 tests**.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { ClosePeriodUseCase } from './close-period.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const PERIOD_ID = '55555555-5555-4555-8555-555555555555';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['accounting.close_period']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

const validUser = {
  id: USER_ID,
  fullName: 'Amina Nguemo',
  email: 'amina@example.cm',
  phoneE164: null,
  status: 'active' as const,
};

const openPeriod = {
  id: PERIOD_ID,
  organizationId: ORG_ID,
  periodFrom: '2026-01-01',
  periodTo: '2026-01-31',
  status: 'open' as const,
  closedAt: null,
  closedBy: null,
};

const closedPeriod = {
  ...openPeriod,
  status: 'closed' as const,
  closedAt: new Date('2026-02-01T08:00:00Z'),
  closedBy: USER_ID,
};

interface Harness {
  users: { findById: ReturnType<typeof vi.fn> };
  periods: {
    findById: ReturnType<typeof vi.fn>;
    close: ReturnType<typeof vi.fn>;
  };
  entries: { countDraftsInRange: ReturnType<typeof vi.fn> };
  runner: { run: ReturnType<typeof vi.fn> };
  auditQuery: ReturnType<typeof vi.fn>;
  useCase: ClosePeriodUseCase;
}

function createHarness(): Harness {
  const users = { findById: vi.fn() };
  const periods = { findById: vi.fn(), close: vi.fn() };
  const entries = { countDraftsInRange: vi.fn() };
  const auditQuery = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: auditQuery })),
  };
  const useCase = new ClosePeriodUseCase(
    users as never,
    periods as never,
    entries as never,
    runner as never,
  );
  return { users, periods, entries, runner, auditQuery, useCase };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('ClosePeriodUseCase', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // ctx
  // ──────────────────────────────────────────────────────────────────────

  describe('validation ctx', () => {
    it('userId null → 500', async () => {
      await expect(
        h.useCase.execute(makeCtx({ userId: null }), PERIOD_ID),
      ).rejects.toThrow('ClosePeriodUseCase : userId manquant');
    });

    it('organizationId null → 500', async () => {
      await expect(
        h.useCase.execute(
          makeCtx({ organizationId: null, organizationIds: [] }),
          PERIOD_ID,
        ),
      ).rejects.toThrow('ClosePeriodUseCase : organizationId manquant');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // user
  // ──────────────────────────────────────────────────────────────────────

  describe('utilisateur', () => {
    it('introuvable → 404', async () => {
      h.users.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, PERIOD_ID)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_found' }),
      });
    });

    it.each([
      ['pending_verification'],
      ['locked'],
      ['disabled'],
      ['anonymized'],
    ])('status=%s → 400', async (status) => {
      h.users.findById.mockResolvedValue({ ...validUser, status });

      await expect(h.useCase.execute(ctx, PERIOD_ID)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // period — existence + statut
  // ──────────────────────────────────────────────────────────────────────

  describe('période', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('introuvable → 404', async () => {
      h.periods.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, PERIOD_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_periods.not_found',
        }),
      });
    });

    it('déjà closed → 409 already_closed (pas de check drafts)', async () => {
      h.periods.findById.mockResolvedValue(closedPeriod);

      await expect(h.useCase.execute(ctx, PERIOD_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_periods.already_closed',
        }),
      });
      expect(h.entries.countDraftsInRange).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // drafts
  // ──────────────────────────────────────────────────────────────────────

  describe('écritures draft dans la plage', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.periods.findById.mockResolvedValue(openPeriod);
    });

    it('drafts présents → 409 has_draft_entries', async () => {
      h.entries.countDraftsInRange.mockResolvedValue(3);

      await expect(h.useCase.execute(ctx, PERIOD_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_periods.has_draft_entries',
        }),
      });
      expect(h.periods.close).not.toHaveBeenCalled();
    });

    it('countDraftsInRange appelé avec (orgId, from, to)', async () => {
      h.entries.countDraftsInRange.mockResolvedValue(0);
      h.periods.close.mockResolvedValue(closedPeriod);

      await h.useCase.execute(ctx, PERIOD_ID);

      expect(h.entries.countDraftsInRange).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        '2026-01-01',
        '2026-01-31',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // close
  // ──────────────────────────────────────────────────────────────────────

  describe('close', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.periods.findById.mockResolvedValue(openPeriod);
      h.entries.countDraftsInRange.mockResolvedValue(0);
    });

    it('happy path : close appelé avec (ctx, periodId, userId)', async () => {
      h.periods.close.mockResolvedValue(closedPeriod);

      const result = await h.useCase.execute(ctx, PERIOD_ID);

      expect(h.periods.close).toHaveBeenCalledWith(ctx, PERIOD_ID, USER_ID);
      expect(result.status).toBe('closed');
    });

    it('race (close retourne null) → 409', async () => {
      h.periods.close.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, PERIOD_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_periods.already_closed',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // cascade fiscal_year
  // ──────────────────────────────────────────────────────────────────────

  describe('cascade fiscal_year', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.periods.findById.mockResolvedValue(openPeriod);
      h.entries.countDraftsInRange.mockResolvedValue(0);
      h.periods.close.mockResolvedValue(closedPeriod);
    });

    it('pas de FY correspondant → cascade skip (0)', async () => {
      // 1er runner.run (findById period + countDrafts n'utilisent pas
      // runner) ; le 1er runner.run = SELECT fiscal_years → null
      h.auditQuery
        .mockResolvedValueOnce({ rows: [] }) // SELECT fiscal_years → aucun match
        .mockResolvedValueOnce({ rows: [] }); // audit

      const result = await h.useCase.execute(ctx, PERIOD_ID);

      expect(result.status).toBe('closed');
      // Pas d'UPDATE cascade tenté
      const updateCalls = h.auditQuery.mock.calls.filter((args) =>
        (args[0] as string).includes('UPDATE accounting_periods'),
      );
      expect(updateCalls).toHaveLength(0);
    });

    it('FY correspondant MAIS période ≠ FY range → pas de cascade', async () => {
      h.auditQuery.mockResolvedValueOnce({
        rows: [{ from: '2026-01-01', to: '2026-12-31' }],
      });
      h.auditQuery.mockResolvedValueOnce({ rows: [] }); // audit

      const result = await h.useCase.execute(ctx, PERIOD_ID);

      expect(result.status).toBe('closed');
      const updateCalls = h.auditQuery.mock.calls.filter((args) =>
        (args[0] as string).includes('UPDATE accounting_periods'),
      );
      expect(updateCalls).toHaveLength(0);
    });

    it('FY correspondant + range identique → cascade UPDATE exécuté', async () => {
      // Période test = [2026-01-01, 2026-01-31] ; FY = idem (mensuel)
      h.auditQuery
        .mockResolvedValueOnce({
          rows: [{ from: '2026-01-01', to: '2026-01-31' }],
        })
        .mockResolvedValueOnce({ rowCount: 2 }) // UPDATE cascade → 2 siblings
        .mockResolvedValueOnce({ rows: [] }); // audit

      const result = await h.useCase.execute(ctx, PERIOD_ID);

      expect(result.status).toBe('closed');
      const updateCalls = h.auditQuery.mock.calls.filter((args) =>
        (args[0] as string).includes('UPDATE accounting_periods'),
      );
      expect(updateCalls).toHaveLength(1);
      // Metadata audit doit contenir cascadedCount=2
      const auditCall = h.auditQuery.mock.calls.find((args) =>
        (args[0] as string).includes('INSERT INTO audit_events'),
      );
      expect(auditCall).toBeDefined();
      const metadata = JSON.parse(auditCall![1][5] as string);
      expect(metadata.cascadedCount).toBe(2);
    });

    it('erreur cascade → warning, clôture OK (row retournée)', async () => {
      h.auditQuery
        .mockResolvedValueOnce({
          rows: [{ from: '2026-01-01', to: '2026-01-31' }],
        })
        .mockRejectedValueOnce(new Error('cascade DB error'))
        .mockResolvedValueOnce({ rows: [] }); // audit

      const result = await h.useCase.execute(ctx, PERIOD_ID);

      // La clôture principale réussit malgré l'échec cascade
      expect(result.status).toBe('closed');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // audit
  // ──────────────────────────────────────────────────────────────────────

  describe('audit', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.periods.findById.mockResolvedValue(openPeriod);
      h.entries.countDraftsInRange.mockResolvedValue(0);
      h.periods.close.mockResolvedValue(closedPeriod);
    });

    it('INSERT audit_events action accounting.period_closed', async () => {
      h.auditQuery
        .mockResolvedValueOnce({ rows: [] }) // FY SELECT (aucun match)
        .mockResolvedValueOnce({ rows: [] }); // audit

      await h.useCase.execute(ctx, PERIOD_ID);

      const auditCall = h.auditQuery.mock.calls.find((args) =>
        (args[0] as string).includes('INSERT INTO audit_events'),
      );
      expect(auditCall).toBeDefined();
      expect(auditCall![0]).toContain('accounting.period_closed');
      expect(auditCall![0]).toContain('accounting_period');
      expect(auditCall![1][1]).toBe(ORG_ID);
      expect(auditCall![1][2]).toBe(PERIOD_ID);
    });

    it('metadata JSONB contient periodFrom, periodTo, cascadedCount', async () => {
      h.auditQuery
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });

      await h.useCase.execute(ctx, PERIOD_ID);

      const auditCall = h.auditQuery.mock.calls.find((args) =>
        (args[0] as string).includes('INSERT INTO audit_events'),
      );
      const metadata = JSON.parse(auditCall![1][5] as string);
      expect(metadata).toMatchObject({
        periodFrom: '2026-01-01',
        periodTo: '2026-01-31',
        closedBy: USER_ID,
        cascadedCount: 0,
      });
    });

    it('échec audit → warning, clôture OK', async () => {
      h.auditQuery
        .mockResolvedValueOnce({ rows: [] })
        .mockRejectedValueOnce(new Error('audit locked'));

      const result = await h.useCase.execute(ctx, PERIOD_ID);

      expect(result.status).toBe('closed');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // response
  // ──────────────────────────────────────────────────────────────────────

  describe('response mapping', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.periods.findById.mockResolvedValue(openPeriod);
      h.entries.countDraftsInRange.mockResolvedValue(0);
      h.periods.close.mockResolvedValue(closedPeriod);
      h.auditQuery
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] });
    });

    it('status closed + closedAt ISO + closedBy', async () => {
      const result = await h.useCase.execute(ctx, PERIOD_ID);

      expect(result.status).toBe('closed');
      expect(result.closedAt).toBe('2026-02-01T08:00:00.000Z');
      expect(result.closedBy).toBe(USER_ID);
    });

    it('tous les champs du DTO renseignés', async () => {
      const result = await h.useCase.execute(ctx, PERIOD_ID);

      expect(result).toMatchObject({
        id: PERIOD_ID,
        organizationId: ORG_ID,
        periodFrom: '2026-01-01',
        periodTo: '2026-01-31',
        status: 'closed',
      });
    });
  });
});
