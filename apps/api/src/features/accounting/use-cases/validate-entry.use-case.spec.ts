/**
 * Rôle : Tests unitaires du `ValidateEntryUseCase`.
 *
 * Stratégie :
 *   - Instanciation directe avec 4 collaborateurs mockés.
 *   - Le `TenantContextRunner` exécute immédiatement le callback avec
 *     un helper `q.query` mocké (même pattern que `RecordEntryUseCase`).
 *
 * Couverture exhaustive :
 *   - **validation ctx** : userId null → 500, organizationId null → 500,
 *     aucun lookup si ctx invalide
 *   - **user** : not found → 404, non-active (it.each 4 statuses) → 400
 *   - **entry** : not found → 404, not-draft (validated/corrected/
 *     cancelled) → 409
 *   - **période** :
 *     - aucune période → 409 `accounting_periods.no_period_for_date`
 *     - période clôturée → 409 `accounting_periods.closed`
 *     - période ouverte existe → poste au grand livre
 *     - `findOverlapping` appelé avec `[entryDate, entryDate]`
 *   - **GenerateFromEntryUseCase** :
 *     - posting réussi : retourne la row comptabilisée
 *     - race (retourne null) → 409 `accounting_entries.not_draft`
 *   - **audit** :
 *     - INSERT audit_events avec action `accounting.entry_validated`
 *     - metadata JSONB contient entryNumber, amount, validatedBy,
 *       previousStatus='draft'
 *     - échec d'audit → warning, validation OK
 *   - **response mapping** :
 *     - `validatedAt` converti en ISO 8601
 *     - `hasDocument` / `receiptMissing` absents (undefined)
 *     - tous les champs renseignés (status='validated')
 *
 * Total : **22 tests**.
 *
 * Dépend de :
 *   - `./validate-entry.use-case.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0002_identity`, `0004_accounting`
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { ValidateEntryUseCase } from './validate-entry.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ENTRY_ID = '44444444-4444-4444-8444-444444444444';
const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';
const PERIOD_ID = '55555555-5555-4555-8555-555555555555';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['accounting.validate']),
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

/**
 * Row overview (findById) — `draft` par défaut. Inclut les flags
 * calculés par la vue `v_accounting_entries_overview`.
 */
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
    status: 'draft',
    createdBy: USER_ID,
    createdAt: new Date('2026-01-15T08:00:00Z'),
    updatedAt: new Date('2026-01-15T08:00:00Z'),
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
    hasDocument: false,
    receiptMissing: false,
    ...overrides,
  };
}

/**
 * Row retournée par `markValidated` (RETURNING de table — pas de
 * flags `hasDocument`/`receiptMissing`).
 */
function makeValidatedRow(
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
    updatedAt: new Date('2026-01-16T10:00:00Z'),
    validatedAt: new Date('2026-01-16T10:00:00Z'),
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

/** Période comptable ouverte couvrant janvier 2026. */
const validOpenPeriod = {
  id: PERIOD_ID,
  organizationId: ORG_ID,
  periodFrom: '2026-01-01',
  periodTo: '2026-01-31',
  status: 'open' as const,
  closedAt: null,
  closedBy: null,
};

/** Période comptable clôturée couvrant janvier 2026. */
const validClosedPeriod = {
  ...validOpenPeriod,
  status: 'closed' as const,
  closedAt: new Date('2026-02-01T00:00:00Z'),
  closedBy: USER_ID,
};

interface Harness {
  users: { findById: ReturnType<typeof vi.fn> };
  entries: {
    findById: ReturnType<typeof vi.fn>;
    markValidated: ReturnType<typeof vi.fn>;
  };
  periods: { findOverlapping: ReturnType<typeof vi.fn> };
  generateFromEntry: { execute: ReturnType<typeof vi.fn> };
  runner: { run: ReturnType<typeof vi.fn> };
  auditQuery: ReturnType<typeof vi.fn>;
  useCase: ValidateEntryUseCase;
}

function createHarness(): Harness {
  const users = { findById: vi.fn() };
  const entries = { findById: vi.fn(), markValidated: vi.fn() };
  const periods = { findOverlapping: vi.fn() };
  const generateFromEntry = {
    execute: vi.fn().mockResolvedValue(makeValidatedRow()),
  };
  const auditQuery = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: auditQuery })),
  };
  const useCase = new ValidateEntryUseCase(
    users as never,
    entries as never,
    periods as never,
    runner as never,
    generateFromEntry as never,
  );
  return {
    users,
    entries,
    periods,
    generateFromEntry,
    runner,
    auditQuery,
    useCase,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('ValidateEntryUseCase', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // validation ctx
  // ──────────────────────────────────────────────────────────────────────

  describe('validation ctx', () => {
    it('userId null → 500', async () => {
      await expect(
        h.useCase.execute(makeCtx({ userId: null }), ENTRY_ID),
      ).rejects.toThrow('ValidateEntryUseCase : userId manquant');
    });

    it('organizationId null → 500', async () => {
      await expect(
        h.useCase.execute(
          makeCtx({ organizationId: null, organizationIds: [] }),
          ENTRY_ID,
        ),
      ).rejects.toThrow('ValidateEntryUseCase : organizationId manquant');
    });

    it('ne fait aucun lookup si ctx invalide', async () => {
      await expect(
        h.useCase.execute(makeCtx({ userId: null }), ENTRY_ID),
      ).rejects.toThrow();
      expect(h.users.findById).not.toHaveBeenCalled();
      expect(h.entries.findById).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // user
  // ──────────────────────────────────────────────────────────────────────

  describe('utilisateur', () => {
    it('user introuvable → 404 users.not_found', async () => {
      h.users.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, ENTRY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_found' }),
      });
    });

    it.each([
      ['pending_verification'],
      ['locked'],
      ['disabled'],
      ['anonymized'],
    ])('user status=%s → 400 users.not_active', async (status) => {
      h.users.findById.mockResolvedValue({ ...validUser, status });

      await expect(h.useCase.execute(ctx, ENTRY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // entry — existence + statut
  // ──────────────────────────────────────────────────────────────────────

  describe('écriture', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('introuvable → 404 accounting_entries.not_found', async () => {
      h.entries.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, ENTRY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.not_found',
        }),
      });
    });

    it.each([['validated'], ['corrected'], ['cancelled']])(
      'statut=%s (non-draft) → 409 accounting_entries.not_draft',
      async (status) => {
        h.entries.findById.mockResolvedValue(makeOverviewRow({ status }));

        await expect(h.useCase.execute(ctx, ENTRY_ID)).rejects.toMatchObject({
          response: expect.objectContaining({
            code: 'accounting_entries.not_draft',
          }),
        });

        // Aucune vérification période ni markValidated tentée
        expect(h.periods.findOverlapping).not.toHaveBeenCalled();
        expect(h.entries.markValidated).not.toHaveBeenCalled();
      },
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // période
  // ──────────────────────────────────────────────────────────────────────

  describe('période comptable', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.entries.findById.mockResolvedValue(makeOverviewRow());
    });

    it('aucune période → 409 accounting_periods.no_period_for_date', async () => {
      h.periods.findOverlapping.mockResolvedValue([]);

      await expect(h.useCase.execute(ctx, ENTRY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_periods.no_period_for_date',
        }),
      });
      expect(h.entries.markValidated).not.toHaveBeenCalled();
    });

    it('période clôturée → 409 accounting_periods.closed', async () => {
      h.periods.findOverlapping.mockResolvedValue([validClosedPeriod]);

      await expect(h.useCase.execute(ctx, ENTRY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_periods.closed',
        }),
      });
      expect(h.entries.markValidated).not.toHaveBeenCalled();
    });

    it('findOverlapping appelé avec [entryDate, entryDate] + bon org', async () => {
      h.periods.findOverlapping.mockResolvedValue([validOpenPeriod]);

      await h.useCase.execute(ctx, ENTRY_ID);

      expect(h.periods.findOverlapping).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        '2026-01-15',
        '2026-01-15',
      );
    });

    it('au moins une période OPEN parmi plusieurs → passe au posting ledger', async () => {
      h.periods.findOverlapping.mockResolvedValue([
        validClosedPeriod,
        validOpenPeriod,
      ]);

      const result = await h.useCase.execute(ctx, ENTRY_ID);

      expect(h.generateFromEntry.execute).toHaveBeenCalledWith(ctx, {
        accountingEntryId: ENTRY_ID,
      });
      expect(result.status).toBe('validated');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // posting ledger
  // ──────────────────────────────────────────────────────────────────────

  describe('posting ledger', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.entries.findById.mockResolvedValue(makeOverviewRow());
      h.periods.findOverlapping.mockResolvedValue([validOpenPeriod]);
    });

    it('poste l’écriture et ne passe jamais par la validation historique', async () => {
      await h.useCase.execute(ctx, ENTRY_ID);

      expect(h.generateFromEntry.execute).toHaveBeenCalledWith(ctx, {
        accountingEntryId: ENTRY_ID,
      });
      expect(h.entries.markValidated).not.toHaveBeenCalled();
    });

    it('utilise la row atomiquement postée par le grand livre quand un plan est affecté', async () => {
      const postedEntry = makeValidatedRow({
        journalEntryId: '66666666-6666-4666-8666-666666666666',
      });
      h.generateFromEntry.execute.mockResolvedValue(postedEntry);

      const result = await h.useCase.execute(ctx, ENTRY_ID);

      expect(h.generateFromEntry.execute).toHaveBeenCalledWith(ctx, {
        accountingEntryId: ENTRY_ID,
      });
      expect(h.entries.markValidated).not.toHaveBeenCalled();
      expect(result.journalEntryId).toBe(postedEntry.journalEntryId);
    });

    it('un posting sans row retournée → 409 accounting_entries.not_draft', async () => {
      h.generateFromEntry.execute.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, ENTRY_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.not_draft',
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
      h.periods.findOverlapping.mockResolvedValue([validOpenPeriod]);
      h.generateFromEntry.execute.mockResolvedValue(makeValidatedRow());
    });

    it('INSERT audit_events action accounting.entry_validated', async () => {
      await h.useCase.execute(ctx, ENTRY_ID);

      expect(h.runner.run).toHaveBeenCalledTimes(1);
      expect(h.auditQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = h.auditQuery.mock.calls[0];
      expect(sql).toContain('INSERT INTO audit_events');
      expect(sql).toContain('accounting.entry_validated');
      expect(sql).toContain('accounting_entry');
      expect(params[1]).toBe(ORG_ID); // organization_id
      expect(params[2]).toBe(ENTRY_ID); // object_id
    });

    it('metadata JSONB contient entryNumber, amount, validatedBy, previousStatus', async () => {
      await h.useCase.execute(ctx, ENTRY_ID);

      const [, params] = h.auditQuery.mock.calls[0];
      const metadata = JSON.parse(params[5] as string);
      expect(metadata).toMatchObject({
        entryNumber: 'TRX-2026-0042',
        amount: '150000.00',
        currency: 'XAF',
        amountBase: '150000.00',
        validatedBy: USER_ID,
        previousStatus: 'draft',
      });
    });

    it('échec d’audit → warning, validation OK (row retournée)', async () => {
      h.auditQuery.mockRejectedValueOnce(new Error('audit table locked'));

      const result = await h.useCase.execute(ctx, ENTRY_ID);

      expect(result.id).toBe(ENTRY_ID);
      expect(result.status).toBe('validated');
      expect(h.generateFromEntry.execute).toHaveBeenCalledTimes(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // response mapping
  // ──────────────────────────────────────────────────────────────────────

  describe('response mapping', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.entries.findById.mockResolvedValue(makeOverviewRow());
      h.periods.findOverlapping.mockResolvedValue([validOpenPeriod]);
      h.generateFromEntry.execute.mockResolvedValue(makeValidatedRow());
    });

    it('validatedAt converti en ISO 8601, status = validated', async () => {
      const result = await h.useCase.execute(ctx, ENTRY_ID);

      expect(result.status).toBe('validated');
      expect(result.validatedAt).toBe('2026-01-16T10:00:00.000Z');
      expect(result.validatedBy).toBe(USER_ID);
    });

    it('hasDocument / receiptMissing absents (mutation = row de table)', async () => {
      const result = await h.useCase.execute(ctx, ENTRY_ID);

      expect(result.hasDocument).toBeUndefined();
      expect(result.receiptMissing).toBeUndefined();
    });

    it('tous les champs renseignés (mapping complet)', async () => {
      const result = await h.useCase.execute(ctx, ENTRY_ID);

      expect(result).toMatchObject({
        id: ENTRY_ID,
        organizationId: ORG_ID,
        entryNumber: 'TRX-2026-0042',
        kind: 'expense',
        status: 'validated',
        createdBy: USER_ID,
        validatedBy: USER_ID,
        rowVersion: 2,
      });
    });
  });
});
