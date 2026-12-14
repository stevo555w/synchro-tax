/**
 * Rôle : Tests unitaires du `AccountingEntriesService`.
 *
 * Périmètre :
 *   - Pass-through repo pour les lectures (`findById`, `list`)
 *   - 404 sur `findById` si introuvable
 *   - Mapping row → DTO (Dates → ISO, montants en string)
 *   - Absence de `hasDocument` / `receiptMissing` quand le repo ne les
 *     pose pas (état actuel du repo — table direct, pas de vue)
 *   - Présence conditionnelle de `hasDocument` / `receiptMissing` quand
 *     le repo les pose (état futur — vue `v_accounting_entries_overview`)
 *   - Aucun throw sur `list` (page vide valide)
 *
 * Dépend de :
 *   - `./accounting-entries.service.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccountingEntriesOverviewRow,
  AccountingEntriesRow,
} from './accounting-entries.repository';
import { AccountingEntriesService } from './accounting-entries.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ENTRY_ID = '33333333-3333-4333-8333-333333333333';
const CATEGORY_ID = '44444444-4444-4444-8444-444444444444';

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

function makeRow(
  overrides: Partial<AccountingEntriesRow> = {},
): AccountingEntriesRow {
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
    ...overrides,
  };
}

function makeOverviewRow(
  overrides: Partial<AccountingEntriesOverviewRow> = {},
): AccountingEntriesOverviewRow {
  return {
    ...makeRow(),
    hasDocument: true,
    receiptMissing: false,
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
  };
  service: AccountingEntriesService;
}

function createHarness(): Harness {
  const repo = { findById: vi.fn(), list: vi.fn() };
  const service = new AccountingEntriesService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccountingEntriesService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('happy path : DTO mappé (Dates → ISO, montants en string)', async () => {
      h.repo.findById.mockResolvedValue(makeRow());

      const result = await h.service.findById(ctx, ENTRY_ID);

      expect(h.repo.findById).toHaveBeenCalledWith(ctx, ENTRY_ID);
      expect(result).toEqual({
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
        createdAt: '2026-01-15T08:00:00.000Z',
        updatedAt: '2026-01-20T10:00:00.000Z',
        validatedAt: '2026-01-20T10:00:00.000Z',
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
      });
      // hasDocument / receiptMissing absents (row de table)
      expect(result.hasDocument).toBeUndefined();
      expect(result.receiptMissing).toBeUndefined();
    });

    it('404 si introuvable', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, ENTRY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code accounting_entries.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, ENTRY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.not_found',
        }),
      });
    });

    it('row overview : hasDocument + receiptMissing copiés', async () => {
      // Future-proofing : si le repo passe sur la vue, les flags sont
      // remontés.
      h.repo.findById.mockResolvedValue(
        makeOverviewRow({ hasDocument: true, receiptMissing: false }),
      );

      const result = await h.service.findById(ctx, ENTRY_ID);

      expect(result.hasDocument).toBe(true);
      expect(result.receiptMissing).toBe(false);
    });

    it('row overview : flags false remontés correctement', async () => {
      h.repo.findById.mockResolvedValue(
        makeOverviewRow({ hasDocument: false, receiptMissing: true }),
      );

      const result = await h.service.findById(ctx, ENTRY_ID);

      expect(result.hasDocument).toBe(false);
      expect(result.receiptMissing).toBe(true);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [makeRow(), makeRow({ id: 'aaaa' })],
        nextCursor: 'cursor-opaque',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-opaque');
    });

    it('page vide → { items: [], nextCursor: null } (pas de throw)', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('filtres passés tels quels au repo', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(ctx, {
        limit: 100,
        kind: 'expense',
        status: 'validated',
        categoryId: CATEGORY_ID,
        entryDateFrom: '2026-01-01',
        entryDateTo: '2026-03-31',
        q: 'fourniture',
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        kind: 'expense',
        status: 'validated',
        categoryId: CATEGORY_ID,
        entryDateFrom: '2026-01-01',
        entryDateTo: '2026-03-31',
        q: 'fourniture',
      });
    });

    it('rows overview : flags copiés sur chaque item', async () => {
      h.repo.list.mockResolvedValue({
        rows: [
          makeOverviewRow({
            id: 'aaa',
            hasDocument: true,
            receiptMissing: false,
          }),
          makeOverviewRow({
            id: 'bbb',
            hasDocument: false,
            receiptMissing: true,
          }),
        ],
        nextCursor: null,
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.items[0].hasDocument).toBe(true);
      expect(result.items[0].receiptMissing).toBe(false);
      expect(result.items[1].hasDocument).toBe(false);
      expect(result.items[1].receiptMissing).toBe(true);
    });
  });
});
