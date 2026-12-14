/**
 * Rôle : Tests unitaires du `CancelEntryUseCase`.
 *
 * Couverture exhaustive :
 *   - **validation ctx** ×3
 *   - **user** ×5 (not found + it.each 4 statuses)
 *   - **entry** ×4 (not found + it.each statut draft + cancelled = not-cancellable)
 *   - **markCancelled** ×2 (happy, race null → 409)
 *   - **audit** ×3 (happy, metadata, best-effort failure)
 *   - **response mapping** ×2 (cancelledAt ISO, flags absents)
 *
 * Total : **19 tests**.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { CancelEntryUseCase } from './cancel-entry.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ENTRY_ID = '44444444-4444-4444-8444-444444444444';
const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['accounting.correct']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

const validInput = { reason: 'Doublon détecté — écriture annulée' };

const validUser = {
  id: USER_ID,
  fullName: 'Amina Nguemo',
  email: 'amina@example.cm',
  phoneE164: null,
  status: 'active' as const,
};

function makeOverviewRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: ENTRY_ID,
    organizationId: ORG_ID,
    entryNumber: 'TRX-2026-0042',
    kind: 'expense',
    entryDate: '2026-01-15',
    amount: '150000.00',
    currency: 'XAF',
    categoryId: CATEGORY_ID,
    description: 'Achat fournitures bureau',
    paymentMethod: 'mobile_money',
    partyId: null,
    status: 'validated',
    createdBy: USER_ID,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-20T10:00:00Z'),
    validatedAt: new Date('2026-01-20T10:00:00Z'),
    validatedBy: USER_ID,
    correctsEntryId: null,
    correctionReason: null,
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: null,
    exchangeRate: '1.0000000000',
    amountBase: '150000.00',
    exchangeRateId: null,
    financialAccountId: null,
    journalEntryId: null,
    rowVersion: 2,
    hasDocument: false,
    receiptMissing: false,
    ...overrides,
  };
}

function makeCancelledRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    ...makeOverviewRow(),
    status: 'cancelled',
    cancelledAt: new Date('2026-01-22T14:00:00Z'),
    cancelledBy: USER_ID,
    cancellationReason: 'Doublon détecté — écriture annulée',
    updatedAt: new Date('2026-01-22T14:00:00Z'),
    rowVersion: 3,
    // Retirer les flags (retour de table, pas de vue)
    hasDocument: undefined,
    receiptMissing: undefined,
    ...overrides,
  };
}

interface Harness {
  users: { findById: ReturnType<typeof vi.fn> };
  entries: {
    findById: ReturnType<typeof vi.fn>;
    markCancelled: ReturnType<typeof vi.fn>;
  };
  runner: { run: ReturnType<typeof vi.fn> };
  auditQuery: ReturnType<typeof vi.fn>;
  useCase: CancelEntryUseCase;
}

function createHarness(): Harness {
  const users = { findById: vi.fn() };
  const entries = { findById: vi.fn(), markCancelled: vi.fn() };
  const auditQuery = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: auditQuery })),
  };
  const useCase = new CancelEntryUseCase(
    users as never,
    entries as never,
    runner as never,
  );
  return { users, entries, runner, auditQuery, useCase };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CancelEntryUseCase', () => {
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
        h.useCase.execute(makeCtx({ userId: null }), ENTRY_ID, validInput),
      ).rejects.toThrow('CancelEntryUseCase : userId manquant');
    });

    it('organizationId null → 500', async () => {
      await expect(
        h.useCase.execute(
          makeCtx({ organizationId: null, organizationIds: [] }),
          ENTRY_ID,
          validInput,
        ),
      ).rejects.toThrow('CancelEntryUseCase : organizationId manquant');
    });

    it('aucun lookup si ctx invalide', async () => {
      await expect(
        h.useCase.execute(makeCtx({ userId: null }), ENTRY_ID, validInput),
      ).rejects.toThrow();
      expect(h.users.findById).not.toHaveBeenCalled();
      expect(h.entries.findById).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // user
  // ──────────────────────────────────────────────────────────────────────

  describe('utilisateur', () => {
    it('user introuvable → 404', async () => {
      h.users.findById.mockResolvedValue(null);

      await expect(
        h.useCase.execute(ctx, ENTRY_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_found' }),
      });
    });

    it.each([
      ['pending_verification'],
      ['locked'],
      ['disabled'],
      ['anonymized'],
    ])('user status=%s → 400', async (status) => {
      h.users.findById.mockResolvedValue({ ...validUser, status });

      await expect(
        h.useCase.execute(ctx, ENTRY_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // entry
  // ──────────────────────────────────────────────────────────────────────

  describe('écriture', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('introuvable → 404', async () => {
      h.entries.findById.mockResolvedValue(null);

      await expect(
        h.useCase.execute(ctx, ENTRY_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.not_found',
        }),
      });
    });

    it('statut=draft → 409 (brouillon non annulable)', async () => {
      h.entries.findById.mockResolvedValue(
        makeOverviewRow({
          status: 'draft',
          validatedAt: null,
          validatedBy: null,
        }),
      );

      await expect(
        h.useCase.execute(ctx, ENTRY_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.not_cancellable',
        }),
      });
      expect(h.entries.markCancelled).not.toHaveBeenCalled();
    });

    it('statut=cancelled → 409 (déjà annulée)', async () => {
      h.entries.findById.mockResolvedValue(
        makeOverviewRow({ status: 'cancelled' }),
      );

      await expect(
        h.useCase.execute(ctx, ENTRY_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.not_cancellable',
        }),
      });
      expect(h.entries.markCancelled).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // markCancelled
  // ──────────────────────────────────────────────────────────────────────

  describe('markCancelled', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('happy validated → cancelled', async () => {
      h.entries.findById.mockResolvedValue(makeOverviewRow());
      h.entries.markCancelled.mockResolvedValue(makeCancelledRow());

      const result = await h.useCase.execute(ctx, ENTRY_ID, validInput);

      expect(h.entries.markCancelled).toHaveBeenCalledWith(
        ctx,
        ENTRY_ID,
        USER_ID,
        'Doublon détecté — écriture annulée',
      );
      expect(result.status).toBe('cancelled');
    });

    it('happy corrected → cancelled', async () => {
      h.entries.findById.mockResolvedValue(
        makeOverviewRow({
          status: 'corrected',
          correctsEntryId: null,
          correctionReason: 'Erreur de saisie',
        }),
      );
      h.entries.markCancelled.mockResolvedValue(makeCancelledRow());

      const result = await h.useCase.execute(ctx, ENTRY_ID, validInput);

      expect(result.status).toBe('cancelled');
    });

    it('race (retourne null) → 409', async () => {
      h.entries.findById.mockResolvedValue(makeOverviewRow());
      h.entries.markCancelled.mockResolvedValue(null);

      await expect(
        h.useCase.execute(ctx, ENTRY_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.not_cancellable',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // audit
  // ──────────────────────────────────────────────────────────────────────

  describe('audit', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.entries.findById.mockResolvedValue(makeOverviewRow());
      h.entries.markCancelled.mockResolvedValue(makeCancelledRow());
    });

    it('INSERT audit_events action accounting.entry_cancelled', async () => {
      await h.useCase.execute(ctx, ENTRY_ID, validInput);

      expect(h.runner.run).toHaveBeenCalledTimes(1);
      const [sql, params] = h.auditQuery.mock.calls[0];
      expect(sql).toContain('INSERT INTO audit_events');
      expect(sql).toContain('accounting.entry_cancelled');
      expect(params[1]).toBe(ORG_ID);
      expect(params[2]).toBe(ENTRY_ID);
    });

    it('metadata JSONB contient previousStatus + cancellationReason', async () => {
      await h.useCase.execute(ctx, ENTRY_ID, validInput);

      const [, params] = h.auditQuery.mock.calls[0];
      const metadata = JSON.parse(params[5] as string);
      expect(metadata).toMatchObject({
        entryNumber: 'TRX-2026-0042',
        previousStatus: 'validated',
        cancellationReason: 'Doublon détecté — écriture annulée',
      });
    });

    it('échec d’audit → warning, annulation OK', async () => {
      h.auditQuery.mockRejectedValueOnce(new Error('audit table locked'));

      const result = await h.useCase.execute(ctx, ENTRY_ID, validInput);

      expect(result.status).toBe('cancelled');
      expect(h.entries.markCancelled).toHaveBeenCalledTimes(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // response mapping
  // ──────────────────────────────────────────────────────────────────────

  describe('response mapping', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.entries.findById.mockResolvedValue(makeOverviewRow());
      h.entries.markCancelled.mockResolvedValue(makeCancelledRow());
    });

    it('cancelledAt en ISO 8601 + cancelledBy + cancellationReason', async () => {
      const result = await h.useCase.execute(ctx, ENTRY_ID, validInput);

      expect(result.cancelledAt).toBe('2026-01-22T14:00:00.000Z');
      expect(result.cancelledBy).toBe(USER_ID);
      expect(result.cancellationReason).toBe(
        'Doublon détecté — écriture annulée',
      );
    });

    it('hasDocument / receiptMissing absents (row de table)', async () => {
      const result = await h.useCase.execute(ctx, ENTRY_ID, validInput);

      expect(result.hasDocument).toBeUndefined();
      expect(result.receiptMissing).toBeUndefined();
    });
  });
});
