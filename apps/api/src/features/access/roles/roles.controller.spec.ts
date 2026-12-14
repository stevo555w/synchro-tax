/**
 * Rôle : Tests unitaires du `RolesController`.
 *
 * Périmètre :
 *   - Pass-through service pour les 8 routes
 *   - Propagation d'exceptions (404, 409, 403)
 *   - Metadata `@UseGuards(PlatformRoleGuard)` sur les écritures
 *   - Ordre des routes statiques AVANT `:id`
 *
 * Dépend de :
 *   - `./roles.controller.ts`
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
import type { RoleResponse } from './roles.dto';
import { RolesController } from './roles.controller';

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

const ROLE_ID = '33333333-3333-4333-8333-333333333333';
const ORG_ID = '11111111-1111-4111-8111-111111111111';

function makeRoleResponse(overrides: Partial<RoleResponse> = {}): RoleResponse {
  return {
    id: ROLE_ID,
    code: 'org_owner',
    label: 'Propriétaire',
    scopeKind: 'organization',
    organizationId: null,
    isSystem: true,
    createdAt: '2026-01-01T08:00:00.000Z',
    ...overrides,
  };
}

interface Harness {
  svc: {
    findById: ReturnType<typeof vi.fn>;
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listSystem: ReturnType<typeof vi.fn>;
    listByRole: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    createSystem: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    setPermissions: ReturnType<typeof vi.fn>;
  };
  controller: RolesController;
}

function createHarness(): Harness {
  const svc = {
    findById: vi.fn(),
    findByCode: vi.fn(),
    list: vi.fn(),
    listSystem: vi.fn(),
    listByRole: vi.fn(),
    create: vi.fn(),
    createSystem: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    setPermissions: vi.fn(),
  };
  const controller = new RolesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('RolesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  describe('listByRole', () => {
    it('transmet le contexte et le roleId au service', async () => {
      const expected = { roleId: ROLE_ID, permissionCodes: ['members.manage'] };
      h.svc.listByRole.mockResolvedValue(expected);

      await expect(h.controller.listByRole(ctx, ROLE_ID)).resolves.toBe(
        expected,
      );
      expect(h.svc.listByRole).toHaveBeenCalledWith(ctx, ROLE_ID);
    });

    it('propage les erreurs de lecture du rôle', async () => {
      h.svc.listByRole.mockRejectedValue(new NotFoundException());

      await expect(h.controller.listByRole(ctx, ROLE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('reste une route de lecture sans garde local', () => {
      expect(
        Reflect.getMetadata(
          GUARDS_METADATA,
          RolesController.prototype.listByRole,
        ),
      ).toBeUndefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('pass-through : svc.list(ctx, query)', async () => {
      const expected = { items: [makeRoleResponse()], nextCursor: null };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // listSystem
  // ──────────────────────────────────────────────────────────────────────

  describe('listSystem', () => {
    it('pass-through : svc.listSystem(ctx)', async () => {
      const expected = [makeRoleResponse()];
      h.svc.listSystem.mockResolvedValue(expected);

      const result = await h.controller.listSystem(ctx);

      expect(h.svc.listSystem).toHaveBeenCalledWith(ctx);
      expect(result).toBe(expected);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('pass-through', async () => {
      const expected = makeRoleResponse();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, ROLE_ID);

      expect(h.svc.findById).toHaveBeenCalledWith(ctx, ROLE_ID);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Rôle introuvable'),
      );

      await expect(h.controller.findById(ctx, ROLE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('pass-through', async () => {
      const expected = makeRoleResponse({ code: 'new_builtin' });
      h.svc.createSystem.mockResolvedValue(expected);

      const body = {
        code: 'new_builtin',
        label: 'Nouveau',
        scopeKind: 'platform' as const,
        organizationId: null,
        isSystem: true,
      };
      const result = await h.controller.create(ctx, body);

      expect(h.svc.createSystem).toHaveBeenCalledWith(ctx, body);
      expect(result).toBe(expected);
    });

    it('propage ConflictException (code existant)', async () => {
      h.svc.createSystem.mockRejectedValue(
        new ConflictException('Code existant'),
      );

      await expect(
        h.controller.create(ctx, {
          code: 'org_owner',
          label: 'Doublon',
          scopeKind: 'platform',
          organizationId: null,
          isSystem: true,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage ForbiddenException (pas de rôle plateforme)', async () => {
      h.svc.createSystem.mockRejectedValue(new ForbiddenException('403'));

      await expect(h.controller.create(ctx, {} as never)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('décoré @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        RolesController.prototype.create,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('pass-through', async () => {
      const expected = makeRoleResponse({ label: 'Nouveau' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, ROLE_ID, {
        label: 'Nouveau',
      });

      expect(h.svc.update).toHaveBeenCalledWith(ctx, ROLE_ID, {
        label: 'Nouveau',
      });
      expect(result).toBe(expected);
    });

    it('met à jour le libellé d’un rôle système', async () => {
      const expected = makeRoleResponse({ label: 'Nouveau libellé' });
      h.svc.update.mockResolvedValue(expected);

      await expect(
        h.controller.update(ctx, ROLE_ID, { label: 'Nouveau libellé' }),
      ).resolves.toBe(expected);
      expect(h.svc.update).toHaveBeenCalledWith(ctx, ROLE_ID, {
        label: 'Nouveau libellé',
      });
    });

    it('décoré @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        RolesController.prototype.update,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('pass-through : void', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      const result = await h.controller.delete(ctx, ROLE_ID);

      expect(h.svc.delete).toHaveBeenCalledWith(ctx, ROLE_ID);
      expect(result).toBeUndefined();
    });

    it('propage 409 (rôle système)', async () => {
      h.svc.delete.mockRejectedValue(
        new ConflictException('Rôle système immuable'),
      );

      await expect(h.controller.delete(ctx, ROLE_ID)).rejects.toThrow(
        ConflictException,
      );
    });

    it('décoré @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        RolesController.prototype.delete,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // setPermissions
  // ──────────────────────────────────────────────────────────────────────

  describe('setPermissions', () => {
    it('pass-through : svc.setPermissions', async () => {
      const expected = {
        roleId: ROLE_ID,
        permissionCodes: ['accounting.read', 'organization.read'],
      };
      h.svc.setPermissions.mockResolvedValue(expected);

      const result = await h.controller.setPermissions(ctx, ROLE_ID, {
        permissionCodes: ['organization.read', 'accounting.read'],
      });

      expect(h.svc.setPermissions).toHaveBeenCalledWith(ctx, ROLE_ID, {
        permissionCodes: ['organization.read', 'accounting.read'],
      });
      expect(result).toBe(expected);
    });

    it('remplace les permissions d’un rôle système', async () => {
      const expected = {
        roleId: ROLE_ID,
        permissionCodes: ['organization.read'],
      };
      h.svc.setPermissions.mockResolvedValue(expected);

      await expect(
        h.controller.setPermissions(ctx, ROLE_ID, {
          permissionCodes: ['organization.read'],
        }),
      ).resolves.toBe(expected);
      expect(h.svc.setPermissions).toHaveBeenCalledWith(ctx, ROLE_ID, {
        permissionCodes: ['organization.read'],
      });
    });

    it('décoré @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        RolesController.prototype.setPermissions,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Ordre des routes
  // ──────────────────────────────────────────────────────────────────────

  describe('ordre des routes', () => {
    it('routes statiques et associations déclarées AVANT findById', () => {
      const methods = Object.getOwnPropertyNames(RolesController.prototype);
      const listSystemIdx = methods.indexOf('listSystem');
      const listByRoleIdx = methods.indexOf('listByRole');
      const findByIdIdx = methods.indexOf('findById');

      expect(listSystemIdx).toBeGreaterThan(-1);
      expect(listByRoleIdx).toBeGreaterThan(-1);
      expect(findByIdIdx).toBeGreaterThan(-1);
      // Les routes les plus spécifiques AVANT le segment dynamique
      expect(listSystemIdx).toBeLessThan(findByIdIdx);
      expect(listByRoleIdx).toBeLessThan(findByIdIdx);
    });
  });
});
