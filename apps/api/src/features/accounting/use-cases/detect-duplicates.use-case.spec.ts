/**
 * Rôle : Tests unitaires du `DetectDuplicatesUseCase`.
 *
 * Couverture exhaustive :
 *   - **ctx** ×2 (userId, organizationId)
 *   - **user** ×2 (not found, not active)
 *   - **détection** ×6 :
 *     - aucune écriture → vide
 *     - 1 écriture seule → pas de groupe
 *     - 2 écritures identiques même jour → 1 groupe
 *     - 2 écritures identiques à 1 jour d'écart → 1 groupe
 *     - 2 écritures identiques à 2 jours → 0 groupe (hors ±1)
 *     - `kind` différent → pas de groupe
 *   - **minOccurrences** ×2 (default 2, custom 3)
 *   - **exclusion cancelled** (testé via le SQL)
 *   - **tri final** ×1 (clusters les plus gros d'abord)
 *
 * Total : **13 tests**.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DetectDuplicatesUseCase } from './detect-duplicates.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const PARTY_ID = '33333333-3333-4333-8333-333333333333';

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

interface RawRow {
  id: string;
  entryNumber: string;
  entryDate: string;
  amount: string;
  kind: 'income' | 'expense';
  currency: string;
  partyId: string | null;
  status: string;
  description: string;
}

function makeRow(overrides: Partial<RawRow> = {}): RawRow {
  return {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    entryNumber: 'TRX-2026-0042',
    entryDate: '2026-01-15',
    amount: '150000.00',
    kind: 'expense',
    currency: 'XAF',
    partyId: null,
    status: 'draft',
    description: 'Achat fournitures',
    ...overrides,
  };
}

const validQuery = {
  periodFrom: '2026-01-01',
  periodTo: '2026-01-31',
  minOccurrences: 2,
};

interface Harness {
  users: { findById: ReturnType<typeof vi.fn> };
  runner: { run: ReturnType<typeof vi.fn> };
  queryMock: ReturnType<typeof vi.fn>;
  useCase: DetectDuplicatesUseCase;
}

function createHarness(): Harness {
  const users = { findById: vi.fn() };
  const queryMock = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: queryMock })),
  };
  const useCase = new DetectDuplicatesUseCase(users as never, runner as never);
  return { users, runner, queryMock, useCase };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('DetectDuplicatesUseCase', () => {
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
      ).rejects.toThrow('DetectDuplicatesUseCase : userId manquant');
    });

    it('organizationId null → 500', async () => {
      await expect(
        h.useCase.execute(
          makeCtx({ organizationId: null, organizationIds: [] }),
          validQuery,
        ),
      ).rejects.toThrow('DetectDuplicatesUseCase : organizationId manquant');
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

  describe('détection', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('aucune écriture → vide', async () => {
      h.queryMock.mockResolvedValue({ rows: [] });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.groups).toEqual([]);
      expect(result.totalGroups).toBe(0);
      expect(result.totalEntries).toBe(0);
    });

    it('1 seule écriture → aucun groupe', async () => {
      h.queryMock.mockResolvedValue({
        rows: [makeRow()],
      });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.groups).toEqual([]);
    });

    it('2 écritures identiques même jour → 1 groupe', async () => {
      h.queryMock.mockResolvedValue({
        rows: [
          makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' }),
          makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002' }),
        ],
      });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.totalGroups).toBe(1);
      expect(result.groups[0].count).toBe(2);
      expect(result.totalEntries).toBe(2);
    });

    it("2 écritures identiques à 1 jour d'écart → 1 groupe", async () => {
      h.queryMock.mockResolvedValue({
        rows: [
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
            entryDate: '2026-01-15',
          }),
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
            entryDate: '2026-01-16',
          }),
        ],
      });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.totalGroups).toBe(1);
      expect(result.groups[0].count).toBe(2);
    });

    it('2 écritures identiques à 2 jours → 0 groupe (hors ±1)', async () => {
      h.queryMock.mockResolvedValue({
        rows: [
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
            entryDate: '2026-01-15',
          }),
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
            entryDate: '2026-01-17',
          }),
        ],
      });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.totalGroups).toBe(0);
    });

    it('kind différent → pas de groupe', async () => {
      h.queryMock.mockResolvedValue({
        rows: [
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
            kind: 'expense',
          }),
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
            kind: 'income',
          }),
        ],
      });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.totalGroups).toBe(0);
    });

    it('SQL exclut cancelled', async () => {
      h.queryMock.mockResolvedValue({ rows: [] });

      await h.useCase.execute(ctx, validQuery);

      const [sql] = h.queryMock.mock.calls[0];
      expect(sql).toContain(`status <> 'cancelled'::entry_status`);
    });
  });

  describe('minOccurrences', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it('default 2 → retourne les paires', async () => {
      h.queryMock.mockResolvedValue({
        rows: [
          makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' }),
          makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002' }),
        ],
      });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.totalGroups).toBe(1);
    });

    it('custom 3 → exclut les paires', async () => {
      h.queryMock.mockResolvedValue({
        rows: [
          makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' }),
          makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002' }),
        ],
      });

      const result = await h.useCase.execute(ctx, {
        ...validQuery,
        minOccurrences: 3,
      });

      expect(result.totalGroups).toBe(0);
    });

    it('custom 3 → inclut les triplets', async () => {
      h.queryMock.mockResolvedValue({
        rows: [
          makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001' }),
          makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002' }),
          makeRow({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003' }),
        ],
      });

      const result = await h.useCase.execute(ctx, {
        ...validQuery,
        minOccurrences: 3,
      });

      expect(result.totalGroups).toBe(1);
      expect(result.groups[0].count).toBe(3);
    });
  });

  describe('tri final', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(validUser);
    });

    it("clusters les plus gros d'abord", async () => {
      h.queryMock.mockResolvedValue({
        rows: [
          // Cluster de 2 (montant 100)
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000001',
            amount: '100.00',
            entryDate: '2026-01-10',
          }),
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000002',
            amount: '100.00',
            entryDate: '2026-01-11',
          }),
          // Cluster de 3 (montant 200)
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000003',
            amount: '200.00',
            entryDate: '2026-01-15',
          }),
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000004',
            amount: '200.00',
            entryDate: '2026-01-16',
          }),
          makeRow({
            id: 'aaaaaaaa-aaaa-4aaa-8aaa-000000000005',
            amount: '200.00',
            entryDate: '2026-01-17',
          }),
        ],
      });

      const result = await h.useCase.execute(ctx, validQuery);

      expect(result.totalGroups).toBe(2);
      // Le cluster de 3 d'abord (count plus grand)
      expect(result.groups[0].count).toBe(3);
      expect(result.groups[0].amount).toBe('200.00');
      // Puis le cluster de 2
      expect(result.groups[1].count).toBe(2);
      expect(result.groups[1].amount).toBe('100.00');
    });
  });
});
