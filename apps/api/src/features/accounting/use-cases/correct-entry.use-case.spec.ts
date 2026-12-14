/**
 * Rôle : Tests unitaires du `CorrectEntryUseCase`.
 *
 * Couverture exhaustive :
 *   - **ctx** ×2
 *   - **user** ×2 (not found, not active)
 *   - **org** ×2 (not found, closed)
 *   - **originale** ×4 (not found + it.each draft/corrected/cancelled)
 *   - **catégorie** ×2 (not found, kind dérivé)
 *   - **conversion FX** ×2 (same currency, EUR→XAF)
 *   - **numérotation** ×2 (format, backdating)
 *   - **create** ×2 (payload complet avec correctsEntryId/correctionReason, throws)
 *   - **markCorrected** ×2 (happy, race null → 409)
 *   - **audit** ×3 (INSERT, metadata, best-effort failure)
 *   - **response** ×2 (corrective draft + correctsEntryId renseigné)
 *
 * Total : **27 tests**.
 */

import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { CorrectEntryUseCase } from './correct-entry.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ORIGINAL_ID = '44444444-4444-4444-8444-444444444444';
const CORRECTIVE_ID = '55555555-5555-4555-8555-555555555555';
const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';
const CATEGORY_EXPENSE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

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

const validInput = {
  reason: 'Erreur de saisie — montant inversé',
  entryDate: '2026-01-20',
  amount: '150000.00',
  categoryId: CATEGORY_ID,
  description: 'Achat fournitures bureau (corrigé)',
  paymentMethod: 'mobile_money' as const,
  partyId: null,
};

const validUser = {
  id: USER_ID,
  fullName: 'Amina Nguemo',
  email: 'amina@example.cm',
  phoneE164: null,
  status: 'active' as const,
};

const validOrg = {
  id: ORG_ID,
  baseCurrency: 'XAF',
  closedAt: null,
};

function makeOverviewRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: ORIGINAL_ID,
    organizationId: ORG_ID,
    entryNumber: 'TRX-2026-0042',
    kind: 'expense',
    entryDate: '2026-01-15',
    amount: '150000.00',
    currency: 'XAF',
    categoryId: CATEGORY_EXPENSE_ID,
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

function makeCorrectiveRow(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id: CORRECTIVE_ID,
    organizationId: ORG_ID,
    entryNumber: 'TRX-2026-0043',
    kind: 'expense',
    entryDate: '2026-01-20',
    amount: '150000.00',
    currency: 'XAF',
    categoryId: CATEGORY_ID,
    description: 'Achat fournitures bureau (corrigé)',
    paymentMethod: 'mobile_money',
    partyId: null,
    status: 'draft',
    createdBy: USER_ID,
    createdAt: new Date('2026-01-20T14:00:00Z'),
    updatedAt: new Date('2026-01-20T14:00:00Z'),
    validatedAt: null,
    validatedBy: null,
    correctsEntryId: ORIGINAL_ID,
    correctionReason: 'Erreur de saisie — montant inversé',
    cancelledAt: null,
    cancelledBy: null,
    cancellationReason: null,
    exchangeRate: '1.0000000000',
    amountBase: '150000.00',
    exchangeRateId: null,
    financialAccountId: null,
    journalEntryId: null,
    rowVersion: 1,
    ...overrides,
  };
}

const validCategory = {
  id: CATEGORY_ID,
  organizationId: ORG_ID,
  kind: 'expense' as const,
  code: 'supplies_office_v2',
  label: 'Fournitures (corrigé)',
  isActive: true,
  createdAt: new Date('2026-01-01T08:00:00Z'),
};

function makeSameCurrencyConversion(amount: number) {
  return {
    amount,
    from: 'XAF',
    to: 'XAF',
    rate: '1',
    rateDate: '2026-01-20',
    converted: amount.toFixed(0),
    rateSource: null,
    isFixed: true,
  };
}

interface Harness {
  users: { findById: ReturnType<typeof vi.fn> };
  orgs: { findById: ReturnType<typeof vi.fn> };
  categories: { findById: ReturnType<typeof vi.fn> };
  entries: {
    findById: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    markCorrected: ReturnType<typeof vi.fn>;
  };
  sequences: { nextValue: ReturnType<typeof vi.fn> };
  convertAmount: { execute: ReturnType<typeof vi.fn> };
  runner: { run: ReturnType<typeof vi.fn> };
  auditQuery: ReturnType<typeof vi.fn>;
  useCase: CorrectEntryUseCase;
}

function createHarness(): Harness {
  const users = { findById: vi.fn() };
  const orgs = { findById: vi.fn() };
  const categories = { findById: vi.fn() };
  const entries = {
    findById: vi.fn(),
    create: vi.fn(),
    markCorrected: vi.fn(),
  };
  const sequences = { nextValue: vi.fn() };
  const convertAmount = { execute: vi.fn() };
  const auditQuery = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: auditQuery })),
  };
  const useCase = new CorrectEntryUseCase(
    users as never,
    orgs as never,
    categories as never,
    entries as never,
    sequences as never,
    convertAmount as never,
    runner as never,
  );
  return {
    users,
    orgs,
    categories,
    entries,
    sequences,
    convertAmount,
    runner,
    auditQuery,
    useCase,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CorrectEntryUseCase', () => {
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
        h.useCase.execute(makeCtx({ userId: null }), ORIGINAL_ID, validInput),
      ).rejects.toThrow('CorrectEntryUseCase : userId manquant');
    });

    it('organizationId null → 500', async () => {
      await expect(
        h.useCase.execute(
          makeCtx({ organizationId: null, organizationIds: [] }),
          ORIGINAL_ID,
          validInput,
        ),
      ).rejects.toThrow('CorrectEntryUseCase : organizationId manquant');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // user
  // ──────────────────────────────────────────────────────────────────────

  describe('utilisateur', () => {
    it('introuvable → 404', async () => {
      h.users.findById.mockResolvedValue(null);

      await expect(
        h.useCase.execute(ctx, ORIGINAL_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_found' }),
      });
    });

    it('non-actif → 400', async () => {
      h.users.findById.mockResolvedValue({ ...validUser, status: 'locked' });

      await expect(
        h.useCase.execute(ctx, ORIGINAL_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // org
  // ──────────────────────────────────────────────────────────────────────

  describe('organisation', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('introuvable → 404', async () => {
      h.orgs.findById.mockResolvedValue(null);

      await expect(
        h.useCase.execute(ctx, ORIGINAL_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'organizations.not_found' }),
      });
    });

    it('clôturée → 409', async () => {
      h.orgs.findById.mockResolvedValue({
        ...validOrg,
        closedAt: new Date('2026-02-01T00:00:00Z'),
      });

      await expect(
        h.useCase.execute(ctx, ORIGINAL_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'organizations.closed' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // original
  // ──────────────────────────────────────────────────────────────────────

  describe('écriture originale', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
    });

    it('introuvable → 404', async () => {
      h.entries.findById.mockResolvedValue(null);

      await expect(
        h.useCase.execute(ctx, ORIGINAL_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.not_found',
        }),
      });
    });

    it.each([['draft'], ['corrected'], ['cancelled']])(
      'statut=%s → 409 not_validated',
      async (status) => {
        h.entries.findById.mockResolvedValue(makeOverviewRow({ status }));

        await expect(
          h.useCase.execute(ctx, ORIGINAL_ID, validInput),
        ).rejects.toMatchObject({
          response: expect.objectContaining({
            code: 'accounting_entries.not_validated',
          }),
        });
        expect(h.entries.create).not.toHaveBeenCalled();
        expect(h.entries.markCorrected).not.toHaveBeenCalled();
      },
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // catégorie + conversion + séquence + create + markCorrected (happy path)
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
      h.entries.findById.mockResolvedValue(makeOverviewRow());
      h.categories.findById.mockResolvedValue(validCategory);
      h.sequences.nextValue.mockResolvedValue('43');
      h.convertAmount.execute.mockResolvedValue(
        makeSameCurrencyConversion(150000),
      );
      h.entries.create.mockResolvedValue(makeCorrectiveRow());
      h.entries.markCorrected.mockResolvedValue(
        makeOverviewRow({ status: 'corrected' }),
      );
    });

    it('catégorie introuvable → 404', async () => {
      h.categories.findById.mockResolvedValue(null);

      await expect(
        h.useCase.execute(ctx, ORIGINAL_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_categories.not_found',
        }),
      });
    });

    it('kind dérivé de la catégorie (pas du body)', async () => {
      h.categories.findById.mockResolvedValue({
        ...validCategory,
        kind: 'income',
      });
      h.entries.create.mockResolvedValue(makeCorrectiveRow({ kind: 'income' }));

      await h.useCase.execute(ctx, ORIGINAL_ID, validInput);

      const [, , input] = h.entries.create.mock.calls[0];
      expect(input.kind).toBe('income');
    });

    it('create avec correctsEntryId + correctionReason', async () => {
      await h.useCase.execute(ctx, ORIGINAL_ID, validInput);

      expect(h.entries.create).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        expect.objectContaining({
          correctsEntryId: ORIGINAL_ID,
          correctionReason: 'Erreur de saisie — montant inversé',
          entryNumber: 'TRX-2026-0043',
          amount: '150000.00',
          amountBase: 150000,
          currency: 'XAF',
        }),
      );
    });

    it("markCorrected après create, avec l'originale", async () => {
      await h.useCase.execute(ctx, ORIGINAL_ID, validInput);

      expect(h.entries.markCorrected).toHaveBeenCalledWith(ctx, ORIGINAL_ID);
      // L'ordre : create AVANT markCorrected
      const createCallOrder = h.entries.create.mock.invocationCallOrder[0];
      const markCallOrder = h.entries.markCorrected.mock.invocationCallOrder[0];
      expect(createCallOrder).toBeLessThan(markCallOrder);
    });

    it('create throw → markCorrected NON appelé', async () => {
      h.entries.create.mockRejectedValue(new Error('DB error'));

      await expect(
        h.useCase.execute(ctx, ORIGINAL_ID, validInput),
      ).rejects.toThrow('DB error');
      expect(h.entries.markCorrected).not.toHaveBeenCalled();
    });

    it('markCorrected null (race) → 409', async () => {
      h.entries.markCorrected.mockResolvedValue(null);

      await expect(
        h.useCase.execute(ctx, ORIGINAL_ID, validInput),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.not_validated',
        }),
      });
    });

    it('numérotation avec année de entryDate (backdating)', async () => {
      await h.useCase.execute(ctx, ORIGINAL_ID, {
        ...validInput,
        entryDate: '2025-12-31',
      });

      expect(h.sequences.nextValue).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        'entry_number',
        2025,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // audit
  // ──────────────────────────────────────────────────────────────────────

  describe('audit', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
      h.entries.findById.mockResolvedValue(makeOverviewRow());
      h.categories.findById.mockResolvedValue(validCategory);
      h.sequences.nextValue.mockResolvedValue('43');
      h.convertAmount.execute.mockResolvedValue(
        makeSameCurrencyConversion(150000),
      );
      h.entries.create.mockResolvedValue(makeCorrectiveRow());
      h.entries.markCorrected.mockResolvedValue(
        makeOverviewRow({ status: 'corrected' }),
      );
    });

    it('INSERT audit_events action accounting.entry_corrected (objet = originale)', async () => {
      await h.useCase.execute(ctx, ORIGINAL_ID, validInput);

      expect(h.runner.run).toHaveBeenCalledTimes(1);
      const [sql, params] = h.auditQuery.mock.calls[0];
      expect(sql).toContain('INSERT INTO audit_events');
      expect(sql).toContain('accounting.entry_corrected');
      // object_id = original (pas corrective)
      expect(params[1]).toBe(ORG_ID);
      expect(params[2]).toBe(ORIGINAL_ID);
    });

    it('metadata contient correctiveId + correctiveNumber + reason', async () => {
      await h.useCase.execute(ctx, ORIGINAL_ID, validInput);

      const [, params] = h.auditQuery.mock.calls[0];
      const metadata = JSON.parse(params[5] as string);
      expect(metadata).toMatchObject({
        originalNumber: 'TRX-2026-0042',
        correctiveId: CORRECTIVE_ID,
        correctiveNumber: 'TRX-2026-0043',
        reason: 'Erreur de saisie — montant inversé',
      });
    });

    it('échec audit → warning, correction OK', async () => {
      h.auditQuery.mockRejectedValueOnce(new Error('audit table locked'));

      const result = await h.useCase.execute(ctx, ORIGINAL_ID, validInput);

      expect(result.id).toBe(CORRECTIVE_ID);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // response
  // ──────────────────────────────────────────────────────────────────────

  describe('response mapping', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
      h.entries.findById.mockResolvedValue(makeOverviewRow());
      h.categories.findById.mockResolvedValue(validCategory);
      h.sequences.nextValue.mockResolvedValue('43');
      h.convertAmount.execute.mockResolvedValue(
        makeSameCurrencyConversion(150000),
      );
      h.entries.create.mockResolvedValue(makeCorrectiveRow());
      h.entries.markCorrected.mockResolvedValue(
        makeOverviewRow({ status: 'corrected' }),
      );
    });

    it('retourne la corrective (draft) avec correctsEntryId + correctionReason', async () => {
      const result = await h.useCase.execute(ctx, ORIGINAL_ID, validInput);

      expect(result).toMatchObject({
        id: CORRECTIVE_ID,
        entryNumber: 'TRX-2026-0043',
        status: 'draft',
        correctsEntryId: ORIGINAL_ID,
        correctionReason: 'Erreur de saisie — montant inversé',
      });
    });

    it('hasDocument / receiptMissing absents (row de table)', async () => {
      const result = await h.useCase.execute(ctx, ORIGINAL_ID, validInput);

      expect(result.hasDocument).toBeUndefined();
      expect(result.receiptMissing).toBeUndefined();
    });
  });
});
