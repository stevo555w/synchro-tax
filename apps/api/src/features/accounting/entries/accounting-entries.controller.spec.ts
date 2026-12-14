/**
 * Rôle : Tests unitaires du `AccountingEntriesController`.
 *
 * Périmètre :
 *   - Pass-through service (findById, list) pour les lectures
 *   - Pass-through use-cases pour les mutations + agrégats
 *   - Propagation d'exceptions (404, 409, 403)
 *   - Metadata `@RequirePermission` sur les 8 méthodes
 *   - Permissions correctes par route :
 *       * GET → ACCOUNTING_READ
 *       * POST / → ACCOUNTING_WRITE
 *       * POST /:id/validate → ACCOUNTING_VALIDATE
 *       * POST /:id/correct → ACCOUNTING_CORRECT
 *       * POST /:id/cancel → ACCOUNTING_CORRECT
 *   - Absence de `@UseGuards` local (guards globaux)
 *   - Absence de `@Public()` (toutes routes exigent une session)
 *
 * Dépend de :
 *   - `./accounting-entries.controller.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccountingEntryResponse,
  CancelAccountingEntryDto,
  CorrectAccountingEntryDto,
  CreateAccountingEntryDto,
} from './accounting-entries.dto';
import { AccountingEntriesController } from './accounting-entries.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ENTRY_ID = '33333333-3333-4333-8333-333333333333';
const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';
const PARTY_ID = '55555555-5555-4555-8555-555555555555';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set([
      'accounting.read',
      'accounting.write',
      'accounting.validate',
      'accounting.correct',
    ]),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeEntryResponse(
  overrides: Partial<AccountingEntryResponse> = {},
): AccountingEntryResponse {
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
    status: 'draft',
    createdBy: USER_ID,
    createdAt: '2026-01-15T08:00:00.000Z',
    updatedAt: '2026-01-15T08:00:00.000Z',
    validatedAt: null,
    validatedBy: null,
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
    rowVersion: 1,
    ...overrides,
  };
}

interface Harness {
  svc: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
  };
  recordEntry: { execute: ReturnType<typeof vi.fn> };
  validateEntry: { execute: ReturnType<typeof vi.fn> };
  correctEntry: { execute: ReturnType<typeof vi.fn> };
  cancelEntry: { execute: ReturnType<typeof vi.fn> };
  dashboardSummary: { execute: ReturnType<typeof vi.fn> };
  detectDuplicates: { execute: ReturnType<typeof vi.fn> };
  controller: AccountingEntriesController;
}

function createHarness(): Harness {
  const svc = { findById: vi.fn(), list: vi.fn() };
  const recordEntry = { execute: vi.fn() };
  const validateEntry = { execute: vi.fn() };
  const correctEntry = { execute: vi.fn() };
  const cancelEntry = { execute: vi.fn() };
  const dashboardSummary = { execute: vi.fn() };
  const detectDuplicates = { execute: vi.fn() };
  const controller = new AccountingEntriesController(
    svc as never,
    recordEntry as never,
    validateEntry as never,
    correctEntry as never,
    cancelEntry as never,
    dashboardSummary as never,
    detectDuplicates as never,
  );
  return {
    svc,
    recordEntry,
    validateEntry,
    correctEntry,
    cancelEntry,
    dashboardSummary,
    detectDuplicates,
    controller,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccountingEntriesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET / — list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('pass-through : svc.list(ctx, query)', async () => {
      const expected = { items: [makeEntryResponse()], nextCursor: null };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });

    it('filtres passés tels quels', async () => {
      h.svc.list.mockResolvedValue({ items: [], nextCursor: null });

      await h.controller.list(ctx, {
        limit: 100,
        kind: 'expense',
        status: 'validated',
        entryDateFrom: '2026-01-01',
        entryDateTo: '2026-03-31',
      });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        kind: 'expense',
        status: 'validated',
        entryDateFrom: '2026-01-01',
        entryDateTo: '2026-03-31',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /dashboard — agrégat
  // ──────────────────────────────────────────────────────────────────────

  describe('dashboard', () => {
    it('pass-through : dashboardSummary.execute(ctx, query)', async () => {
      const expected = {
        cashflow: [],
        trialBalance: [],
        totals: {
          totalIncome: '0.00',
          totalExpenses: '0.00',
          totalNet: '0.00',
        },
      };
      h.dashboardSummary.execute.mockResolvedValue(expected);

      const query = { periodFrom: '2026-01-01', periodTo: '2026-03-31' };
      const result = await h.controller.dashboard(ctx, query);

      expect(h.dashboardSummary.execute).toHaveBeenCalledWith(ctx, query);
      expect(result).toBe(expected);
    });

    it('categoryIds passé tel quel', async () => {
      h.dashboardSummary.execute.mockResolvedValue({
        cashflow: [],
        trialBalance: [],
        totals: { totalIncome: '0', totalExpenses: '0', totalNet: '0' },
      });

      await h.controller.dashboard(ctx, {
        periodFrom: '2026-01-01',
        periodTo: '2026-03-31',
        categoryIds: [CATEGORY_ID],
      });

      expect(h.dashboardSummary.execute).toHaveBeenCalledWith(ctx, {
        periodFrom: '2026-01-01',
        periodTo: '2026-03-31',
        categoryIds: [CATEGORY_ID],
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /duplicates — détection
  // ──────────────────────────────────────────────────────────────────────

  describe('duplicates', () => {
    it('pass-through : detectDuplicates.execute(ctx, query)', async () => {
      const expected = { groups: [], totalGroups: 0, totalEntries: 0 };
      h.detectDuplicates.execute.mockResolvedValue(expected);

      const query = {
        periodFrom: '2026-01-01',
        periodTo: '2026-03-31',
        minOccurrences: 2,
      };
      const result = await h.controller.duplicates(ctx, query);

      expect(h.detectDuplicates.execute).toHaveBeenCalledWith(ctx, query);
      expect(result).toBe(expected);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:id — findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('pass-through : svc.findById(ctx, id)', async () => {
      const expected = makeEntryResponse();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, ENTRY_ID);

      expect(h.svc.findById).toHaveBeenCalledWith(ctx, ENTRY_ID);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Écriture introuvable'),
      );

      await expect(h.controller.findById(ctx, ENTRY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const body: CreateAccountingEntryDto = {
      kind: 'expense',
      entryDate: '2026-01-15',
      amount: 150000,
      categoryId: CATEGORY_ID,
      description: 'Achat fournitures',
      paymentMethod: 'mobile_money',
      partyId: null,
      financialAccountId: null,
    };

    it('pass-through : recordEntry.execute(ctx, body)', async () => {
      const expected = makeEntryResponse();
      h.recordEntry.execute.mockResolvedValue(expected);

      const result = await h.controller.create(ctx, body);

      expect(h.recordEntry.execute).toHaveBeenCalledWith(ctx, body);
      expect(result).toBe(expected);
    });

    it('propage ConflictException (409 — kind mismatch)', async () => {
      h.recordEntry.execute.mockRejectedValue(
        new ConflictException('category.kind mismatch'),
      );

      await expect(h.controller.create(ctx, body)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage ForbiddenException (403 — permission absente)', async () => {
      h.recordEntry.execute.mockRejectedValue(
        new ForbiddenException('accounting.write absente'),
      );

      await expect(h.controller.create(ctx, body)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST /:id/validate
  // ──────────────────────────────────────────────────────────────────────

  describe('validate', () => {
    it('pass-through : validateEntry.execute(ctx, id)', async () => {
      const expected = makeEntryResponse({
        status: 'validated',
        validatedAt: '2026-01-20T10:00:00.000Z',
        validatedBy: USER_ID,
      });
      h.validateEntry.execute.mockResolvedValue(expected);

      const result = await h.controller.validate(ctx, ENTRY_ID);

      expect(h.validateEntry.execute).toHaveBeenCalledWith(ctx, ENTRY_ID);
      expect(result.status).toBe('validated');
    });

    it('propage ConflictException (409 — pas de période ouverte)', async () => {
      h.validateEntry.execute.mockRejectedValue(
        new ConflictException('no open period'),
      );

      await expect(h.controller.validate(ctx, ENTRY_ID)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage NotFoundException (404 — écriture introuvable)', async () => {
      h.validateEntry.execute.mockRejectedValue(
        new NotFoundException('Écriture introuvable'),
      );

      await expect(h.controller.validate(ctx, ENTRY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST /:id/correct
  // ──────────────────────────────────────────────────────────────────────

  describe('correct', () => {
    const body: CorrectAccountingEntryDto = {
      reason: 'Erreur de saisie — montant inversé',
      entryDate: '2026-01-20',
      amount: 150000,
      categoryId: CATEGORY_ID,
      description: 'Achat fournitures (corrigé)',
      paymentMethod: 'mobile_money',
      partyId: null,
    };

    it('pass-through : correctEntry.execute(ctx, id, body)', async () => {
      const expected = makeEntryResponse({
        status: 'draft',
        correctsEntryId: ENTRY_ID,
        correctionReason: body.reason,
      });
      h.correctEntry.execute.mockResolvedValue(expected);

      const result = await h.controller.correct(ctx, ENTRY_ID, body);

      expect(h.correctEntry.execute).toHaveBeenCalledWith(ctx, ENTRY_ID, body);
      expect(result.correctsEntryId).toBe(ENTRY_ID);
    });

    it('propage ConflictException (409 — statut ≠ validated)', async () => {
      h.correctEntry.execute.mockRejectedValue(
        new ConflictException('not validated'),
      );

      await expect(h.controller.correct(ctx, ENTRY_ID, body)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage NotFoundException (404 — catégorie corrective)', async () => {
      h.correctEntry.execute.mockRejectedValue(
        new NotFoundException('Catégorie corrective introuvable'),
      );

      await expect(h.controller.correct(ctx, ENTRY_ID, body)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST /:id/cancel
  // ──────────────────────────────────────────────────────────────────────

  describe('cancel', () => {
    const body: CancelAccountingEntryDto = {
      reason: 'Doublon détecté',
    };

    it('pass-through : cancelEntry.execute(ctx, id, body)', async () => {
      const expected = makeEntryResponse({
        status: 'cancelled',
        cancelledAt: '2026-01-22T14:00:00.000Z',
        cancelledBy: USER_ID,
        cancellationReason: body.reason,
      });
      h.cancelEntry.execute.mockResolvedValue(expected);

      const result = await h.controller.cancel(ctx, ENTRY_ID, body);

      expect(h.cancelEntry.execute).toHaveBeenCalledWith(ctx, ENTRY_ID, body);
      expect(result.status).toBe('cancelled');
    });

    it('propage ConflictException (409 — brouillon non annulable)', async () => {
      h.cancelEntry.execute.mockRejectedValue(
        new ConflictException('draft not cancellable'),
      );

      await expect(h.controller.cancel(ctx, ENTRY_ID, body)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage NotFoundException (404)', async () => {
      h.cancelEntry.execute.mockRejectedValue(
        new NotFoundException('Écriture introuvable'),
      );

      await expect(h.controller.cancel(ctx, ENTRY_ID, body)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — metadata de garde
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — metadata', () => {
    it('list : ACCOUNTING_READ', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingEntriesController.prototype.list,
      );
      expect(perm).toContain('accounting.read');
    });

    it('dashboard : ACCOUNTING_READ', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingEntriesController.prototype.dashboard,
      );
      expect(perm).toContain('accounting.read');
    });

    it('duplicates : ACCOUNTING_READ', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingEntriesController.prototype.duplicates,
      );
      expect(perm).toContain('accounting.read');
    });

    it('findById : ACCOUNTING_READ', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingEntriesController.prototype.findById,
      );
      expect(perm).toContain('accounting.read');
    });

    it('create : ACCOUNTING_WRITE', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingEntriesController.prototype.create,
      );
      expect(perm).toContain('accounting.write');
    });

    it('validate : ACCOUNTING_VALIDATE', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingEntriesController.prototype.validate,
      );
      expect(perm).toContain('accounting.validate');
    });

    it('correct : ACCOUNTING_CORRECT', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingEntriesController.prototype.correct,
      );
      expect(perm).toContain('accounting.correct');
    });

    it('cancel : ACCOUNTING_CORRECT', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingEntriesController.prototype.cancel,
      );
      expect(perm).toContain('accounting.correct');
    });

    it('aucune méthode n’a de @UseGuards local (guards globaux)', () => {
      const methods = [
        'list',
        'dashboard',
        'duplicates',
        'findById',
        'create',
        'validate',
        'correct',
        'cancel',
      ] as const;
      for (const m of methods) {
        const guards = Reflect.getMetadata(
          'guards',
          AccountingEntriesController.prototype[m],
        );
        expect(guards).toBeUndefined();
      }
    });

    it('aucune méthode n’est @Public()', () => {
      const methods = [
        'list',
        'dashboard',
        'duplicates',
        'findById',
        'create',
        'validate',
        'correct',
        'cancel',
      ] as const;
      for (const m of methods) {
        const isPublic = Reflect.getMetadata(
          'isPublic',
          AccountingEntriesController.prototype[m],
        );
        expect(isPublic).toBeUndefined();
      }
    });
  });
});
