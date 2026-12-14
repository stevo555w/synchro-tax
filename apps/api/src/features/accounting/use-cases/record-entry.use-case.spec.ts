/**
 * Rôle : Tests unitaires du `RecordEntryUseCase`.
 *
 * Stratégie :
 *   - Instanciation directe avec 7 collaborateurs mockés.
 *   - Le `TenantContextRunner` exécute immédiatement le callback avec
 *     un helper `q.query` mocké (même pattern qu'`AssignPlatformRoleUseCase`).
 *   - `ConvertAmountUseCase.execute` est mocké avec la vraie forme
 *     `ConvertAmountResponse` (`rate` + `converted`, pas `exchangeRate`).
 *     La logique FX interne du module reference n'est PAS testée ici.
 *
 * ⚠️ **`CreateAccountingEntryDto.amount` est un `string`** pour
 *    préserver la précision NUMERIC(18,2) jusqu'à la persistance.
 *
 * ⚠️ **`exchangeRateId: null` en V1** — `ConvertAmountResponse` ne
 *    remonte pas l'id du taux utilisé (cf. dette technique JSDoc du
 *    use-case). Testé explicitement.
 *
 * Couverture exhaustive :
 *   - **validation ctx** : userId null → 500, organizationId null → 500
 *   - **user** : not found → 404, not active → 400, toutes les
 *     variantes non-active
 *   - **org** : not found → 404, closed → 409
 *   - **category** : not found → 404, kind mismatch → 400
 *   - **conversion** :
 *     - même devise (currency omis) → rate=1, converted=amount
 *     - devise explicite = org.baseCurrency → même branche
 *     - devise différente → rate + converted propagés à create,
 *       exchangeRateId reste null
 *     - `ConvertAmountUseCase` throw NotFoundException → propagée
 *   - **numérotation** :
 *     - format `TRX-YYYY-NNNN` (padding 4)
 *     - année = entryDate (backdating accepté)
 *     - séquence key = `entry_number`
 *   - **create** :
 *     - happy path : `create` appelé avec
 *       `CreatePreparedAccountingEntryInput` complet
 *     - `amount` est persisté sans conversion flottante
 *     - status `draft` hardcodé
 *   - **audit** :
 *     - happy : INSERT audit_events action `accounting.entry_created`
 *     - échec d'audit → warning loggé, création OK
 *   - **response mapping** :
 *     - dates converties en ISO 8601
 *     - `hasDocument` / `receiptMissing` absents (undefined)
 *   - **propagation create** : 23505 / 23503 propagées
 *
 * Total : **29 tests**.
 *
 * Dépend de :
 *   - `./record-entry.use-case.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine :
 *   - `0002_identity`, `0003_organizations_access`, `0004_accounting`
 */

import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RecordEntryUseCase } from './record-entry.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';
const ENTRY_ID = '44444444-4444-4444-8444-444444444444';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['accounting.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/**
 * `amount` reste une chaîne décimale afin d'éviter une perte de
 * précision avant la persistance NUMERIC(18,2).
 */
const validInput = {
  kind: 'expense' as const,
  entryDate: '2026-01-15',
  amount: '150000.00',
  currency: 'XAF' as const,
  categoryId: CATEGORY_ID,
  description: 'Achat fournitures bureau',
  paymentMethod: 'mobile_money' as const,
  partyId: null,
  financialAccountId: null,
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

const validCategory = {
  id: CATEGORY_ID,
  organizationId: ORG_ID,
  kind: 'expense' as const,
  code: 'supplies_office',
  label: 'Fournitures bureau',
  isActive: true,
  createdAt: new Date('2026-01-01T08:00:00Z'),
};

/**
 * `amount` et `amountBase` sont des strings — la DB les cast `::text`
 * (NUMERIC(18,2) → '150000.00'). Le mock reproduit cette forme.
 */
const validRow = {
  id: ENTRY_ID,
  organizationId: ORG_ID,
  entryNumber: 'TRX-2026-0042',
  kind: 'expense' as const,
  entryDate: '2026-01-15',
  amount: '150000.00',
  currency: 'XAF',
  categoryId: CATEGORY_ID,
  description: 'Achat fournitures bureau',
  paymentMethod: 'mobile_money' as const,
  partyId: null,
  status: 'draft' as const,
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
};

/**
 * Mock de `ConvertAmountResponse` — forme EXACTE du DTO reference :
 * `rate` (pas `exchangeRate`), `converted` (pas `amount` pour le
 * résultat), pas d'`exchangeRateId`.
 */
function makeSameCurrencyConversion(amount: number) {
  return {
    amount, // écho (number)
    from: 'XAF',
    to: 'XAF',
    rate: '1', // même devise
    rateDate: '2026-01-15',
    converted: amount.toFixed(0), // XAF minor_unit=0
    rateSource: null,
    isFixed: true,
  };
}

function makeEurToXafConversion(amount: number) {
  // 150000 EUR × 655.957 = 98,393,550 XAF
  const converted = (amount * 655.957).toFixed(0);
  return {
    amount,
    from: 'EUR',
    to: 'XAF',
    rate: '655.9570000000',
    rateDate: '2026-01-15',
    converted,
    rateSource: 'fixed_parity' as const,
    isFixed: true,
  };
}

interface Harness {
  users: { findById: ReturnType<typeof vi.fn> };
  orgs: { findById: ReturnType<typeof vi.fn> };
  categories: { findById: ReturnType<typeof vi.fn> };
  sequences: { nextValue: ReturnType<typeof vi.fn> };
  entries: { create: ReturnType<typeof vi.fn> };
  convertAmount: { execute: ReturnType<typeof vi.fn> };
  runner: { run: ReturnType<typeof vi.fn> };
  auditQuery: ReturnType<typeof vi.fn>;
  useCase: RecordEntryUseCase;
}

function createHarness(): Harness {
  const users = { findById: vi.fn() };
  const orgs = { findById: vi.fn() };
  const categories = { findById: vi.fn() };
  const sequences = { nextValue: vi.fn() };
  const entries = { create: vi.fn() };
  const convertAmount = { execute: vi.fn() };
  const auditQuery = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: auditQuery })),
  };
  const useCase = new RecordEntryUseCase(
    users as never,
    orgs as never,
    categories as never,
    sequences as never,
    entries as never,
    convertAmount as never,
    runner as never,
  );
  return {
    users,
    orgs,
    categories,
    sequences,
    entries,
    convertAmount,
    runner,
    auditQuery,
    useCase,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('RecordEntryUseCase', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Validation ctx
  // ──────────────────────────────────────────────────────────────────────

  describe('validation ctx', () => {
    it('userId null → 500 InternalServerErrorException', async () => {
      await expect(
        h.useCase.execute(makeCtx({ userId: null }), validInput),
      ).rejects.toThrow('RecordEntryUseCase : userId manquant');
    });

    it('organizationId null → 500', async () => {
      await expect(
        h.useCase.execute(
          makeCtx({ organizationId: null, organizationIds: [] }),
          validInput,
        ),
      ).rejects.toThrow('RecordEntryUseCase : organizationId manquant');
    });

    it('ne fait aucun lookup si ctx invalide', async () => {
      await expect(
        h.useCase.execute(makeCtx({ userId: null }), validInput),
      ).rejects.toThrow();
      expect(h.users.findById).not.toHaveBeenCalled();
      expect(h.orgs.findById).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Utilisateur
  // ──────────────────────────────────────────────────────────────────────

  describe('utilisateur', () => {
    it('user introuvable → 404 users.not_found', async () => {
      h.users.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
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

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Organisation
  // ──────────────────────────────────────────────────────────────────────

  describe('organisation', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('org introuvable → 404 organizations.not_found', async () => {
      h.orgs.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'organizations.not_found',
        }),
      });
    });

    it('org clôturée → 409 organizations.closed', async () => {
      h.orgs.findById.mockResolvedValue({
        ...validOrg,
        closedAt: new Date('2026-02-01T00:00:00Z'),
      });

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'organizations.closed' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Catégorie
  // ──────────────────────────────────────────────────────────────────────

  describe('catégorie', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
    });

    it('catégorie introuvable → 404 accounting_categories.not_found', async () => {
      h.categories.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_categories.not_found',
        }),
      });
    });

    it('kind mismatch (income vs expense) → 400', async () => {
      h.categories.findById.mockResolvedValue({
        ...validCategory,
        kind: 'income',
      });

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_entries.category_kind_mismatch',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Conversion FX
  // ──────────────────────────────────────────────────────────────────────

  describe('conversion FX', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
      h.categories.findById.mockResolvedValue(validCategory);
      h.sequences.nextValue.mockResolvedValue('42');
      h.entries.create.mockResolvedValue(validRow);
    });

    it('currency omis → utilise org.baseCurrency, ConvertAmountUseCase appelé', async () => {
      h.convertAmount.execute.mockResolvedValue(
        makeSameCurrencyConversion(150000),
      );

      await h.useCase.execute(ctx, {
        ...validInput,
        currency: undefined,
      });

      expect(h.convertAmount.execute).toHaveBeenCalledWith(ctx, {
        amount: 150000,
        from: 'XAF',
        to: 'XAF',
        date: '2026-01-15',
      });
    });

    it('currency = org.baseCurrency → même branche (rate=1)', async () => {
      h.convertAmount.execute.mockResolvedValue(
        makeSameCurrencyConversion(150000),
      );

      await h.useCase.execute(ctx, validInput);

      expect(h.convertAmount.execute).toHaveBeenCalledWith(ctx, {
        amount: 150000,
        from: 'XAF',
        to: 'XAF',
        date: '2026-01-15',
      });
    });

    it('devise différente → rate + converted propagés à create (exchangeRateId null en V1)', async () => {
      h.convertAmount.execute.mockResolvedValue(makeEurToXafConversion(150000));
      h.entries.create.mockResolvedValue({
        ...validRow,
        currency: 'EUR',
        amount: '150000.00',
        amountBase: '98393550.00',
        exchangeRate: '655.9570000000',
      });

      await h.useCase.execute(ctx, {
        ...validInput,
        currency: 'EUR',
      });

      expect(h.convertAmount.execute).toHaveBeenCalledWith(ctx, {
        amount: 150000,
        from: 'EUR',
        to: 'XAF',
        date: '2026-01-15',
      });

      const [, , input] = h.entries.create.mock.calls[0];
      expect(input.exchangeRate).toBe('655.9570000000'); // conversion.rate
      expect(input.amountBase).toBe(98393550); // Number(conversion.converted)
      expect(input.exchangeRateId).toBeNull(); // non fourni par la réponse
      expect(input.currency).toBe('EUR');
    });

    it('ConvertAmountUseCase throw NotFoundException → propagée', async () => {
      h.convertAmount.execute.mockRejectedValue(
        new NotFoundException({
          code: 'reference.exchange_rate_not_found',
          status: 404,
        }),
      );

      await expect(
        h.useCase.execute(ctx, { ...validInput, currency: 'EUR' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'reference.exchange_rate_not_found',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Numérotation
  // ──────────────────────────────────────────────────────────────────────

  describe('numérotation', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
      h.categories.findById.mockResolvedValue(validCategory);
      h.convertAmount.execute.mockResolvedValue(
        makeSameCurrencyConversion(150000),
      );
      h.entries.create.mockResolvedValue(validRow);
    });

    it('format TRX-YYYY-NNNN (padding 4)', async () => {
      h.sequences.nextValue.mockResolvedValue('42');

      await h.useCase.execute(ctx, validInput);

      const [, , input] = h.entries.create.mock.calls[0];
      expect(input.entryNumber).toBe('TRX-2026-0042');
    });

    it('padding sur petites valeurs (1 → 0001)', async () => {
      h.sequences.nextValue.mockResolvedValue('1');

      await h.useCase.execute(ctx, validInput);

      const [, , input] = h.entries.create.mock.calls[0];
      expect(input.entryNumber).toBe('TRX-2026-0001');
    });

    it('année = entryDate (backdating accepté)', async () => {
      h.sequences.nextValue.mockResolvedValue('7');

      await h.useCase.execute(ctx, {
        ...validInput,
        entryDate: '2025-12-31',
      });

      expect(h.sequences.nextValue).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        'entry_number',
        2025,
      );
      const [, , input] = h.entries.create.mock.calls[0];
      expect(input.entryNumber).toBe('TRX-2025-0007');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Create (happy path complet)
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
      h.categories.findById.mockResolvedValue(validCategory);
      h.sequences.nextValue.mockResolvedValue('42');
      h.convertAmount.execute.mockResolvedValue(
        makeSameCurrencyConversion(150000),
      );
      h.entries.create.mockResolvedValue(validRow);
    });

    it('appelle create avec le montant décimal exact', async () => {
      await h.useCase.execute(ctx, {
        ...validInput,
        partyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        financialAccountId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      });

      expect(h.entries.create).toHaveBeenCalledWith(ctx, ORG_ID, {
        entryNumber: 'TRX-2026-0042',
        createdBy: USER_ID,
        kind: 'expense',
        entryDate: '2026-01-15',
        amount: '150000.00',
        currency: 'XAF',
        categoryId: CATEGORY_ID,
        description: 'Achat fournitures bureau',
        paymentMethod: 'mobile_money',
        partyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        exchangeRate: '1', // ← conversion.rate
        amountBase: 150000, // ← Number(conversion.converted) (XAF = 0 dec)
        exchangeRateId: null, // ← non fourni (V1)
        financialAccountId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      });
    });

    it('partyId / financialAccountId null → passés null (pas undefined)', async () => {
      await h.useCase.execute(ctx, validInput);

      const [, , input] = h.entries.create.mock.calls[0];
      expect(input.partyId).toBeNull();
      expect(input.financialAccountId).toBeNull();
    });

    it('propagation 23505 (entryNumber collision)', async () => {
      h.entries.create.mockRejectedValue(
        Object.assign(new Error('duplicate'), { code: '23505' }),
      );

      await expect(h.useCase.execute(ctx, validInput)).rejects.toThrow(
        'duplicate',
      );
    });

    it('propagation 23503 (partyId cross-org)', async () => {
      h.entries.create.mockRejectedValue(
        Object.assign(new Error('fk violation'), { code: '23503' }),
      );

      await expect(
        h.useCase.execute(ctx, {
          ...validInput,
          partyId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        }),
      ).rejects.toThrow('fk violation');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Audit
  // ──────────────────────────────────────────────────────────────────────

  describe('audit', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
      h.categories.findById.mockResolvedValue(validCategory);
      h.sequences.nextValue.mockResolvedValue('42');
      h.convertAmount.execute.mockResolvedValue(
        makeSameCurrencyConversion(150000),
      );
      h.entries.create.mockResolvedValue(validRow);
    });

    it('INSERT audit_events avec action accounting.entry_created', async () => {
      await h.useCase.execute(ctx, validInput);

      expect(h.runner.run).toHaveBeenCalledTimes(1);
      expect(h.auditQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = h.auditQuery.mock.calls[0];
      expect(sql).toContain('INSERT INTO audit_events');
      expect(sql).toContain('accounting.entry_created');
      expect(sql).toContain('accounting_entry');
      expect(params[1]).toBe(ORG_ID);
      expect(params[2]).toBe(ENTRY_ID);
    });

    it('metadata JSONB contient entryNumber, kind, montants', async () => {
      await h.useCase.execute(ctx, validInput);

      const [, params] = h.auditQuery.mock.calls[0];
      const metadata = JSON.parse(params[5] as string);
      expect(metadata).toMatchObject({
        entryNumber: 'TRX-2026-0042',
        kind: 'expense',
        amount: '150000.00',
        currency: 'XAF',
        amountBase: '150000.00',
      });
    });

    it('échec d’audit → warning, création OK (retourne la row)', async () => {
      h.auditQuery.mockRejectedValueOnce(new Error('audit table locked'));

      const result = await h.useCase.execute(ctx, validInput);

      expect(result.id).toBe(ENTRY_ID);
      expect(h.entries.create).toHaveBeenCalledTimes(1);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Response mapping
  // ──────────────────────────────────────────────────────────────────────

  describe('response mapping', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
      h.orgs.findById.mockResolvedValue(validOrg);
      h.categories.findById.mockResolvedValue(validCategory);
      h.sequences.nextValue.mockResolvedValue('42');
      h.convertAmount.execute.mockResolvedValue(
        makeSameCurrencyConversion(150000),
      );
      h.entries.create.mockResolvedValue(validRow);
    });

    it('conversion Date → ISO 8601 sur tous les champs', async () => {
      const result = await h.useCase.execute(ctx, validInput);

      expect(result.createdAt).toBe('2026-01-15T08:00:00.000Z');
      expect(result.updatedAt).toBe('2026-01-15T08:00:00.000Z');
      expect(result.validatedAt).toBeNull();
      expect(result.cancelledAt).toBeNull();
    });

    it('hasDocument / receiptMissing absents (undefined)', async () => {
      const result = await h.useCase.execute(ctx, validInput);

      expect(result.hasDocument).toBeUndefined();
      expect(result.receiptMissing).toBeUndefined();
    });

    it('status draft + tous les champs renseignés', async () => {
      const result = await h.useCase.execute(ctx, validInput);

      expect(result).toMatchObject({
        id: ENTRY_ID,
        organizationId: ORG_ID,
        entryNumber: 'TRX-2026-0042',
        kind: 'expense',
        status: 'draft',
        createdBy: USER_ID,
        rowVersion: 1,
      });
    });
  });
});
