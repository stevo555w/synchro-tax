/**
 * Rôle : Tests unitaires du `PlatformRoleAssignmentsController`.
 *
 * Périmètre :
 *   - Pass-through service (list, findById, revoke) + use-case (create)
 *   - Propagation d'exceptions (404, 409)
 *   - **`PlatformRoleGuard` sur les 4 routes** (lecture ET écriture —
 *     c'est le seul module d'access-control où la lecture est protégée)
 *   - `@RequirePermission` sur POST/DELETE (documentaire)
 *   - Absence de `@RequirePermission` sur GET (lecture plateforme)
 *
 * Dépend de :
 *   - `./grants.controller.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import type { PlatformRoleAssignmentResponse } from './grants.dto';
import { PlatformRoleAssignmentsController } from './grants.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.manage_users']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

const ASSIGNMENT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ROLE_ID = '33333333-3333-4333-8333-333333333333';

function makeResponse(
  overrides: Partial<PlatformRoleAssignmentResponse> = {},
): PlatformRoleAssignmentResponse {
  return {
    id: ASSIGNMENT_ID,
    userId: USER_ID,
    roleId: ROLE_ID,
    reason: 'Support technique — astreinte semaine 12',
    grantedBy: 'admin-platform-uuid',
    grantedAt: '2026-01-15T08:00:00.000Z',
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  };
}

interface Harness {
  svc: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
  useCase: { execute: ReturnType<typeof vi.fn> };
  controller: PlatformRoleAssignmentsController;
}

function createHarness(): Harness {
  const svc = {
    findById: vi.fn(),
    list: vi.fn(),
    revoke: vi.fn(),
  };
  const useCase = { execute: vi.fn() };
  const controller = new PlatformRoleAssignmentsController(
    svc as never,
    useCase as never,
  );
  return { svc, useCase, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('PlatformRoleAssignmentsController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('pass-through : svc.list(ctx, query)', async () => {
      const expected = { items: [makeResponse()], nextCursor: null };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });

    it('décoré @UseGuards(PlatformRoleGuard) — même en lecture', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        PlatformRoleAssignmentsController.prototype.list,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('pass-through', async () => {
      const expected = makeResponse();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, ASSIGNMENT_ID);

      expect(h.svc.findById).toHaveBeenCalledWith(ctx, ASSIGNMENT_ID);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Assignation introuvable'),
      );

      await expect(h.controller.findById(ctx, ASSIGNMENT_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('décoré @UseGuards(PlatformRoleGuard) — même en lecture', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        PlatformRoleAssignmentsController.prototype.findById,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create — délégué au use-case
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('délègue à AssignPlatformRoleUseCase.execute (pas au service)', async () => {
      const expected = makeResponse();
      h.useCase.execute.mockResolvedValue(expected);

      const body = {
        userId: USER_ID,
        roleId: ROLE_ID,
        reason: 'Support technique — astreinte semaine 12',
      };
      const result = await h.controller.create(ctx, body);

      expect(h.useCase.execute).toHaveBeenCalledWith(ctx, body);
      expect(result).toBe(expected);
    });

    it('propage 400 (user non-actif ou rôle org-scoped)', async () => {
      const badRequest = new Error('User not active');
      h.useCase.execute.mockRejectedValue(badRequest);

      await expect(
        h.controller.create(ctx, {
          userId: USER_ID,
          roleId: ROLE_ID,
          reason: 'Motif valide',
        }),
      ).rejects.toThrow('User not active');
    });

    it('propage 404 (user ou rôle introuvable)', async () => {
      h.useCase.execute.mockRejectedValue(
        new NotFoundException('User introuvable'),
      );

      await expect(
        h.controller.create(ctx, {
          userId: USER_ID,
          roleId: ROLE_ID,
          reason: 'Motif valide',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('décoré @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        PlatformRoleAssignmentsController.prototype.create,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // revoke — DELETE avec 200 + row
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke', () => {
    it('pass-through : svc.revoke(ctx, id, body)', async () => {
      const expected = makeResponse({
        revokedAt: '2026-02-01T10:00:00.000Z',
        revokedBy: 'admin-platform-uuid',
      });
      h.svc.revoke.mockResolvedValue(expected);

      const result = await h.controller.revoke(ctx, ASSIGNMENT_ID, {
        reason: 'Fin de mission',
      });

      expect(h.svc.revoke).toHaveBeenCalledWith(ctx, ASSIGNMENT_ID, {
        reason: 'Fin de mission',
      });
      expect(result.revokedAt).toBe('2026-02-01T10:00:00.000Z');
    });

    it('propage 404 (introuvable)', async () => {
      h.svc.revoke.mockRejectedValue(
        new NotFoundException('Assignation introuvable'),
      );

      await expect(
        h.controller.revoke(ctx, ASSIGNMENT_ID, { reason: 'X' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage 409 (déjà révoquée)', async () => {
      h.svc.revoke.mockRejectedValue(new ConflictException('Déjà révoquée'));

      await expect(
        h.controller.revoke(ctx, ASSIGNMENT_ID, { reason: 'X' }),
      ).rejects.toThrow(ConflictException);
    });

    it('décoré @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        PlatformRoleAssignmentsController.prototype.revoke,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Guards et metadata sur toutes les routes
  // ──────────────────────────────────────────────────────────────────────

  describe('guards et metadata', () => {
    it('les 4 routes portent @UseGuards(PlatformRoleGuard)', () => {
      const methods = ['list', 'findById', 'create', 'revoke'] as const;
      for (const method of methods) {
        const guards = Reflect.getMetadata(
          GUARDS_METADATA,
          PlatformRoleAssignmentsController.prototype[method],
        );
        expect(guards).toContain(PlatformRoleGuard);
      }
    });

    it('les GET (list, findById) ne portent PAS de @RequirePermission (lecture plateforme)', () => {
      // La lecture est protégée par PlatformRoleGuard, pas par une
      // permission fine (cohérent avec platform/users GET).
      const listMeta = Reflect.getMetadata(
        'permissions',
        PlatformRoleAssignmentsController.prototype.list,
      );
      const findMeta = Reflect.getMetadata(
        'permissions',
        PlatformRoleAssignmentsController.prototype.findById,
      );
      expect(listMeta).toBeUndefined();
      expect(findMeta).toBeUndefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Ordre des routes (list AVANT :id)
  // ──────────────────────────────────────────────────────────────────────

  describe('ordre des routes', () => {
    it('list est défini AVANT findById (sinon GET /:id matcherait GET /)', () => {
      const methods = Object.getOwnPropertyNames(
        PlatformRoleAssignmentsController.prototype,
      );
      const listIdx = methods.indexOf('list');
      const findByIdIdx = methods.indexOf('findById');

      expect(listIdx).toBeGreaterThan(-1);
      expect(findByIdIdx).toBeGreaterThan(-1);
      expect(listIdx).toBeLessThan(findByIdIdx);
    });
  });
});
