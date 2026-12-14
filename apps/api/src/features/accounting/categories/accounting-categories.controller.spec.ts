/**
 * Rôle : Tests unitaires du `AccountingCategoriesController`.
 *
 * Périmètre :
 *   - Pass-through service pour les 5 routes
 *   - Propagation d'exceptions (404, 409, 403)
 *   - Metadata `@RequirePermission` sur les 5 méthodes
 *   - Absence de `@UseGuards` local (guards globaux Session +
 *     Organization + Permissions appliqués via `APP_GUARD`)
 *   - Absence de `@Public()` (toutes routes exigent une session)
 *   - Ordre des routes (statiques avant dynamiques — N/A ici, aucune
 *     route statique)
 *
 * Dépend de :
 *   - `./accounting-categories.controller.ts`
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
import { PERMISSION_METADATA_KEY } from '../../../common/decorators/require-permission.decorator';
import type { AccountingCategoryResponse } from './accounting-categories.dto';
import { AccountingCategoriesController } from './accounting-categories.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const CATEGORY_ID = '33333333-3333-4333-8333-333333333333';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['accounting.read', 'accounting.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeCategoryResponse(
  overrides: Partial<AccountingCategoryResponse> = {},
): AccountingCategoryResponse {
  return {
    id: CATEGORY_ID,
    organizationId: ORG_ID,
    isSystem: false,
    kind: 'expense',
    code: 'supplies_office',
    label: 'Fournitures bureau',
    defaultAccountNumber: null,
    accountClass: null,
    description: null,
    counterpartyAccountNumber: null,
    ledgerKind: null,
    isActive: true,
    createdAt: '2026-01-15T08:00:00.000Z',
    ...overrides,
  };
}

interface Harness {
  svc: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  controller: AccountingCategoriesController;
}

function createHarness(): Harness {
  const svc = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const controller = new AccountingCategoriesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccountingCategoriesController', () => {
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
        items: [makeCategoryResponse()],
        nextCursor: null,
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });

    it('filtres passés tels quels', async () => {
      h.svc.list.mockResolvedValue({ items: [], nextCursor: null });

      await h.controller.list(ctx, {
        limit: 100,
        kind: 'income',
        isActive: true,
        scopeKind: 'organization',
        accountClass: 4,
        ledgerKind: 'asset',
        q: 'salaire',
      });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        kind: 'income',
        isActive: true,
        scopeKind: 'organization',
        accountClass: 4,
        ledgerKind: 'asset',
        q: 'salaire',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:id — findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('pass-through : svc.findById(ctx, id)', async () => {
      const expected = makeCategoryResponse();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, CATEGORY_ID);

      expect(h.svc.findById).toHaveBeenCalledWith(ctx, CATEGORY_ID);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Catégorie introuvable'),
      );

      await expect(h.controller.findById(ctx, CATEGORY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('pass-through : svc.create(ctx, body)', async () => {
      const expected = makeCategoryResponse({ code: 'reports.read' });
      h.svc.create.mockResolvedValue(expected);

      const body = {
        kind: 'expense' as const,
        code: 'reports_read',
        label: 'Consulter les rapports',
        isActive: true,
      };
      const result = await h.controller.create(ctx, body);

      expect(h.svc.create).toHaveBeenCalledWith(ctx, body);
      expect(result).toBe(expected);
    });

    it('propage ConflictException (409 — code existant)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException('Code déjà existant'),
      );

      await expect(
        h.controller.create(ctx, {
          kind: 'expense',
          code: 'supplies_office',
          label: 'Doublon',
          isActive: true,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage ForbiddenException (403 — permission absente)', async () => {
      h.svc.create.mockRejectedValue(
        new ForbiddenException('Permission accounting.write absente'),
      );

      await expect(h.controller.create(ctx, {} as never)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:id — update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('pass-through : svc.update(ctx, id, body)', async () => {
      const expected = makeCategoryResponse({ label: 'Nouveau' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, CATEGORY_ID, {
        label: 'Nouveau',
      });

      expect(h.svc.update).toHaveBeenCalledWith(ctx, CATEGORY_ID, {
        label: 'Nouveau',
      });
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Catégorie introuvable'),
      );

      await expect(
        h.controller.update(ctx, CATEGORY_ID, { label: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /:id — delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('pass-through : svc.delete(ctx, id) → void', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      const result = await h.controller.delete(ctx, CATEGORY_ID);

      expect(h.svc.delete).toHaveBeenCalledWith(ctx, CATEGORY_ID);
      expect(result).toBeUndefined();
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.delete.mockRejectedValue(
        new NotFoundException('Catégorie introuvable'),
      );

      await expect(h.controller.delete(ctx, CATEGORY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (409 — catégorie référencée)', async () => {
      h.svc.delete.mockRejectedValue(
        new ConflictException('Catégorie référencée'),
      );

      await expect(h.controller.delete(ctx, CATEGORY_ID)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — metadata de garde
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — metadata', () => {
    it('list : @RequirePermission(ACCOUNTING_READ)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        AccountingCategoriesController.prototype.list,
      );
      expect(perm).toContain('accounting.read');
    });

    it('findById : @RequirePermission(ACCOUNTING_READ)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        AccountingCategoriesController.prototype.findById,
      );
      expect(perm).toContain('accounting.read');
    });

    it('create : @RequirePermission(ACCOUNTING_WRITE)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        AccountingCategoriesController.prototype.create,
      );
      expect(perm).toContain('accounting.write');
    });

    it('update : @RequirePermission(ACCOUNTING_WRITE)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        AccountingCategoriesController.prototype.update,
      );
      expect(perm).toContain('accounting.write');
    });

    it('delete : @RequirePermission(ACCOUNTING_WRITE)', () => {
      const perm = Reflect.getMetadata(
        PERMISSION_METADATA_KEY,
        AccountingCategoriesController.prototype.delete,
      );
      expect(perm).toContain('accounting.write');
    });

    it('aucune méthode n’a de @UseGuards local (guards globaux)', () => {
      const methods = [
        'list',
        'findById',
        'create',
        'update',
        'delete',
      ] as const;
      for (const m of methods) {
        const guards = Reflect.getMetadata(
          'guards', // GUARDS_METADATA
          AccountingCategoriesController.prototype[m],
        );
        expect(guards).toBeUndefined();
      }
    });

    it('aucune méthode n’est @Public()', () => {
      const methods = [
        'list',
        'findById',
        'create',
        'update',
        'delete',
      ] as const;
      for (const m of methods) {
        const isPublic = Reflect.getMetadata(
          'isPublic',
          AccountingCategoriesController.prototype[m],
        );
        expect(isPublic).toBeUndefined();
      }
    });
  });
});
