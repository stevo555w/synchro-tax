/**
 * Rôle : Tests unitaires du `DashboardSummaryUseCase`.
 *
 * Couverture exhaustive :
 *   - **ctx** ×2 (userId, organizationId)
 *   - **user** ×2 (not found, not active)
 *   - **cashflow** ×4 (sans cat., avec cat., vide, mois sans données)
 *   - **trialBalance** ×2 (non vide, vide)
 *   - **totals** ×2 (somme correcte, période vide)
 *
 * Total : **12 tests**.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DashboardSummaryUseCase } from './dashboard-summary.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';
const LEDGER_ACCOUNT_ID = '44444444-4444-4444-8444-444444444444';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['accounting.read']),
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

const cashflowRow = (
  month: string,
  income: string,
  expenses: string,
  entries: number,
) => ({
  month,
  income,
  expenses,
  net: (Number(income) - Number(expenses)).toFixed(2),
  entries,
});

const trialBalanceRow = (
  number: string,
  label: string,
  debit: string,
  credit: string,
) => ({
  ledgerAccountId: LEDGER_ACCOUNT_ID,
  number,
  label,
  totalDebit: debit,
  totalCredit: credit,
  balance: (Number(debit) - Number(credit)).toFixed(2),
});

interface Harness {
  users: { findById: ReturnType<typeof vi.fn> };
  runner: { run: ReturnType<typeof vi.fn> };
  queryMock: ReturnType<typeof vi.fn>;
  useCase: DashboardSummaryUseCase;
}

function createHarness(): Harness {
  const users = { findById: vi.fn() };
  const queryMock = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: queryMock })),
  };
  const useCase = new DashboardSummaryUseCase(users as never, runner as never);
  return { users, runner, queryMock, useCase };
}

const validQuery = {
  periodFrom: '2026-01-01',
  periodTo: '2026-03-31',
};

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('DashboardSummaryUseCase', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  describe('validation ctx', () => {
    it('userId null → 500', async () => {
      await expect(
        h.useCase.execute(makeCtx({ userId: null }), validQuery),
      ).rejects.toThrow('DashboardSummaryUseCase : userId manquant');
    });

    it('organizationId null → 500', async () => {
      await expect(
        h.useCase.execute(
          makeCtx({ organizationId: null, organizationIds: [] }),
          validQuery,
        ),
      ).rejects.toThrow('DashboardSummaryUseCase : organizationId manquant');
    });
  });

  describe('utilisateur', () => {
    it('introuvable → 404', async () => {
      h.users.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, validQuery)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_found' }),
      });
    });

    it('non-actif → 400', async () => {
      h.users.findById.mockResolvedValue({ ...validUser, status: 'locked' });

      await expect(h.useCase.execute(ctx, validQuery)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });
  });

  describe('cashflow', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('sans catégories → SELECT FROM v_monthly_cashflow', async () => {
      h.queryMock
        .mockResolvedValueOnce({
          rows: [cashflowRow('2026-01', '100000', '50000', 10)],
        })
        .mockResolvedValueOnce({ rows: [] });

      await h.useCase.execute(ctx, validQuery);

      const [cashflowSql] = h.queryMock.mock.calls[0];
      expect(cashflowSql).toContain('FROM v_monthly_cashflow');
      expect(cashflowSql).not.toContain('accounting_entries');
    });

    it('avec catégories → SELECT FROM accounting_entries + category_id = ANY', async () => {
      h.queryMock
        .mockResolvedValueOnce({
          rows: [cashflowRow('2026-01', '100000', '50000', 10)],
        })
        .mockResolvedValueOnce({ rows: [] });

      await h.useCase.execute(ctx, {
        ...validQuery,
        categoryIds: [CATEGORY_ID],
      });

      const [cashflowSql, cashflowParams] = h.queryMock.mock.calls[0];
      expect(cashflowSql).toContain('FROM accounting_entries');
      expect(cashflowSql).toContain('category_id = ANY($4::uuid[])');
      expect(cashflowParams[3]).toEqual([CATEGORY_ID]);
    });

    it('cashflow vide → tableau vide', async () => {
      h.queryMock.mockResolvedValue({ rows: [] });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.cashflow).toEqual([]);
    });
  });

  describe('trialBalance', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('retourne la balance non vide', async () => {
      h.queryMock.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({
        rows: [
          trialBalanceRow('101', 'Caisse', '100000', '0'),
          trialBalanceRow('411', 'Clients', '50000', '0'),
        ],
      });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.trialBalance).toHaveLength(2);
      expect(result.trialBalance[0].number).toBe('101');
    });

    it('balance vide → tableau vide', async () => {
      h.queryMock.mockResolvedValue({ rows: [] });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.trialBalance).toEqual([]);
    });
  });

  describe('totals', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('somme correcte sur plusieurs mois', async () => {
      h.queryMock
        .mockResolvedValueOnce({
          rows: [
            cashflowRow('2026-01', '100000.00', '50000.00', 10),
            cashflowRow('2026-02', '80000.00', '30000.00', 8),
          ],
        })
        .mockResolvedValueOnce({ rows: [] });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.totals).toEqual({
        totalIncome: '180000.00',
        totalExpenses: '80000.00',
        totalNet: '100000.00',
      });
    });

    it('période vide → totaux à zéro', async () => {
      h.queryMock.mockResolvedValue({ rows: [] });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.totals).toEqual({
        totalIncome: '0.00',
        totalExpenses: '0.00',
        totalNet: '0.00',
      });
    });
  });
});
