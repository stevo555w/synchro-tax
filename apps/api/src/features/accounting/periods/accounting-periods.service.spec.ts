/**
 * Rôle : Tests unitaires du `AccountingPeriodsService`.
 *
 * Périmètre :
 *   - Pass-through repo pour `findById`, `list`
 *   - 404 sur `findById`
 *   - `create` — pré-check overlap (409), `organizationId` déduit de
 *     `ctx` (500 si absent), passthrough repo en cas de succès
 *   - Mapping row → DTO (Date → ISO, `closedAt` nullable)
 *   - Aucun throw sur `list` (page vide valide)
 *
 * Dépend de :
 *   - `./accounting-periods.service.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import {
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AccountingPeriodsRow } from './accounting-periods.repository';
import { AccountingPeriodsService } from './accounting-periods.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const PERIOD_ID = '33333333-3333-4333-8333-333333333333';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set([
      'accounting.read',
      'accounting.write',
      'accounting.close_period',
    ]),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeRow(
  overrides: Partial<AccountingPeriodsRow> = {},
): AccountingPeriodsRow {
  return {
    id: PERIOD_ID,
    organizationId: ORG_ID,
    periodFrom: '2026-01-01',
    periodTo: '2026-01-31',
    status: 'open',
    closedAt: null,
    closedBy: null,
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    findOverlapping: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  service: AccountingPeriodsService;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    list: vi.fn(),
    findOverlapping: vi.fn(),
    create: vi.fn(),
  };
  const service = new AccountingPeriodsService(repo as never);
  return { repo, service };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccountingPeriodsService', () => {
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
    it('happy path : DTO mappé (closedAt null)', async () => {
      h.repo.findById.mockResolvedValue(makeRow());

      const result = await h.service.findById(ctx, PERIOD_ID);

      expect(h.repo.findById).toHaveBeenCalledWith(ctx, PERIOD_ID);
      expect(result).toEqual({
        id: PERIOD_ID,
        organizationId: ORG_ID,
        periodFrom: '2026-01-01',
        periodTo: '2026-01-31',
        status: 'open',
        closedAt: null,
        closedBy: null,
      });
    });

    it('happy path : closedAt converti en ISO 8601', async () => {
      h.repo.findById.mockResolvedValue(
        makeRow({
          status: 'closed',
          closedAt: new Date('2026-02-01T08:00:00Z'),
          closedBy: USER_ID,
        }),
      );

      const result = await h.service.findById(ctx, PERIOD_ID);

      expect(result.status).toBe('closed');
      expect(result.closedAt).toBe('2026-02-01T08:00:00.000Z');
      expect(result.closedBy).toBe(USER_ID);
    });

    it('404 si introuvable', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, PERIOD_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code accounting_periods.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(h.service.findById(ctx, PERIOD_ID)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_periods.not_found',
        }),
      });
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

    it('filtre status passé tel quel', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(ctx, { limit: 100, status: 'open' });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        status: 'open',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const validInput = {
      periodFrom: '2026-01-01',
      periodTo: '2026-01-31',
    };

    it('happy path : findOverlapping vide → repo.create appelé', async () => {
      h.repo.findOverlapping.mockResolvedValue([]);
      h.repo.create.mockResolvedValue(makeRow());

      const result = await h.service.create(ctx, validInput);

      expect(h.repo.findOverlapping).toHaveBeenCalledWith(
        ctx,
        ORG_ID,
        '2026-01-01',
        '2026-01-31',
      );
      expect(h.repo.create).toHaveBeenCalledWith(ctx, ORG_ID, validInput);
      expect(result.status).toBe('open');
    });

    it('409 accounting_periods.overlapping si chevauchement', async () => {
      h.repo.findOverlapping.mockResolvedValue([
        makeRow({ id: 'existing-period' }),
      ]);

      await expect(h.service.create(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'accounting_periods.overlapping',
        }),
      });

      expect(h.repo.create).not.toHaveBeenCalled();
    });

    it('409 : message détaille le nombre de périodes chevauchées', async () => {
      h.repo.findOverlapping.mockResolvedValue([
        makeRow({ id: 'p1' }),
        makeRow({ id: 'p2' }),
      ]);

      try {
        await h.service.create(ctx, validInput);
        expect.fail('should have thrown');
      } catch (err) {
        const resp = (err as ConflictException).getResponse() as {
          detail: string;
        };
        expect(resp.detail).toContain('2 période(s) existante(s)');
      }
    });

    it('500 si ctx.organizationId absent (findOverlapping non appelé)', async () => {
      await expect(
        h.service.create(
          makeCtx({ organizationId: null, organizationIds: [] }),
          validInput,
        ),
      ).rejects.toThrow(InternalServerErrorException);

      expect(h.repo.findOverlapping).not.toHaveBeenCalled();
      expect(h.repo.create).not.toHaveBeenCalled();
    });
  });
});
