/**
 * Rôle : Tests unitaires du `AccountingPeriodsController`.
 *
 * Périmètre :
 *   - Pass-through service (list, findById, create)
 *   - Pass-through use-case (close)
 *   - Propagation d'exceptions (404, 409, 403)
 *   - Metadata `@RequirePermission` sur les 4 méthodes :
 *       * GET /, GET /:id → ACCOUNTING_READ
 *       * POST / → ACCOUNTING_WRITE
 *       * POST /:id/close → ACCOUNTING_CLOSE_PERIOD
 *   - Absence de `@UseGuards` local (guards globaux)
 *   - Absence de `@Public()`
 *
 * Dépend de :
 *   - `./accounting-periods.controller.ts`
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
  AccountingPeriodResponse,
  CreateAccountingPeriodDto,
} from './accounting-periods.dto';
import { AccountingPeriodsController } from './accounting-periods.controller';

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

function makePeriodResponse(
  overrides: Partial<AccountingPeriodResponse> = {},
): AccountingPeriodResponse {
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
  svc: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  closePeriod: { execute: ReturnType<typeof vi.fn> };
  controller: AccountingPeriodsController;
}

function createHarness(): Harness {
  const svc = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
  };
  const closePeriod = { execute: vi.fn() };
  const controller = new AccountingPeriodsController(
    svc as never,
    closePeriod as never,
  );
  return { svc, closePeriod, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccountingPeriodsController', () => {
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
      const expected = {
        items: [makePeriodResponse()],
        nextCursor: null,
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });

    it('filtre status passé tel quel', async () => {
      h.svc.list.mockResolvedValue({ items: [], nextCursor: null });

      await h.controller.list(ctx, { limit: 100, status: 'open' });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        status: 'open',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:id — findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('pass-through : svc.findById(ctx, id)', async () => {
      const expected = makePeriodResponse();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, PERIOD_ID);

      expect(h.svc.findById).toHaveBeenCalledWith(ctx, PERIOD_ID);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Période introuvable'),
      );

      await expect(h.controller.findById(ctx, PERIOD_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const body: CreateAccountingPeriodDto = {
      periodFrom: '2026-01-01',
      periodTo: '2026-01-31',
    };

    it('pass-through : svc.create(ctx, body)', async () => {
      const expected = makePeriodResponse();
      h.svc.create.mockResolvedValue(expected);

      const result = await h.controller.create(ctx, body);

      expect(h.svc.create).toHaveBeenCalledWith(ctx, body);
      expect(result).toBe(expected);
    });

    it('propage ConflictException (409 — chevauchement)', async () => {
      h.svc.create.mockRejectedValue(new ConflictException('overlapping'));

      await expect(h.controller.create(ctx, body)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage ForbiddenException (403 — permission absente)', async () => {
      h.svc.create.mockRejectedValue(
        new ForbiddenException('accounting.write absente'),
      );

      await expect(h.controller.create(ctx, body)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST /:id/close — close
  // ──────────────────────────────────────────────────────────────────────

  describe('close', () => {
    it('pass-through : closePeriod.execute(ctx, id)', async () => {
      const expected = makePeriodResponse({
        status: 'closed',
        closedAt: '2026-02-01T08:00:00.000Z',
        closedBy: USER_ID,
      });
      h.closePeriod.execute.mockResolvedValue(expected);

      const result = await h.controller.close(ctx, PERIOD_ID);

      expect(h.closePeriod.execute).toHaveBeenCalledWith(ctx, PERIOD_ID);
      expect(result.status).toBe('closed');
    });

    it('propage ConflictException (409 — drafts dans la plage)', async () => {
      h.closePeriod.execute.mockRejectedValue(
        new ConflictException('has_draft_entries'),
      );

      await expect(h.controller.close(ctx, PERIOD_ID)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage ConflictException (409 — déjà clôturée)', async () => {
      h.closePeriod.execute.mockRejectedValue(
        new ConflictException('already_closed'),
      );

      await expect(h.controller.close(ctx, PERIOD_ID)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage NotFoundException (404)', async () => {
      h.closePeriod.execute.mockRejectedValue(
        new NotFoundException('Période introuvable'),
      );

      await expect(h.controller.close(ctx, PERIOD_ID)).rejects.toThrow(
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
        AccountingPeriodsController.prototype.list,
      );
      expect(perm).toContain('accounting.read');
    });

    it('findById : ACCOUNTING_READ', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingPeriodsController.prototype.findById,
      );
      expect(perm).toContain('accounting.read');
    });

    it('create : ACCOUNTING_WRITE', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingPeriodsController.prototype.create,
      );
      expect(perm).toContain('accounting.write');
    });

    it('close : ACCOUNTING_CLOSE_PERIOD', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        AccountingPeriodsController.prototype.close,
      );
      expect(perm).toContain('accounting.close_period');
    });

    it('aucune méthode n’a de @UseGuards local (guards globaux)', () => {
      const methods = ['list', 'findById', 'create', 'close'] as const;
      for (const m of methods) {
        const guards = Reflect.getMetadata(
          'guards',
          AccountingPeriodsController.prototype[m],
        );
        expect(guards).toBeUndefined();
      }
    });

    it('aucune méthode n’est @Public()', () => {
      const methods = ['list', 'findById', 'create', 'close'] as const;
      for (const m of methods) {
        const isPublic = Reflect.getMetadata(
          'isPublic',
          AccountingPeriodsController.prototype[m],
        );
        expect(isPublic).toBeUndefined();
      }
    });
  });
});
