/**
 * Rôle : Tests unitaires du `PermissionsController`.
 *
 * Périmètre :
 *   - Pass-through service pour les 6 routes
 *   - Propagation d'exceptions (404, 409, 403)
 *   - Metadata `@UseGuards(PlatformRoleGuard)` sur les écritures
 *   - Metadata `@RequirePermission` sur les écritures (documentaire)
 *   - Route ordering : `catalog` statique AVANT `:code` dynamique
 *     (vérifié par la position des méthodes dans la classe)
 *
 * Dépend de :
 *   - `./permissions.controller.ts`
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
import type { PermissionResponse } from './permissions.dto';
import { PermissionsController } from './permissions.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-platform-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(['platform.manage_references']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makePermissionResponse(
  overrides: Partial<PermissionResponse> = {},
): PermissionResponse {
  return {
    code: 'organization.read',
    scopeKind: 'organization',
    description: 'Consulter le profil de l’organisation',
    ...overrides,
  };
}

interface Harness {
  svc: {
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listAll: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  controller: PermissionsController;
}

function createHarness(): Harness {
  const svc = {
    findByCode: vi.fn(),
    list: vi.fn(),
    listAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const controller = new PermissionsController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('PermissionsController', () => {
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
    it('pass-through : appelle svc.list(ctx, query)', async () => {
      const expected = { items: [makePermissionResponse()], nextCursor: null };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });

    it('filtres passés tels quels', async () => {
      h.svc.list.mockResolvedValue({ items: [], nextCursor: null });

      await h.controller.list(ctx, {
        limit: 100,
        scopeKind: 'platform',
        q: 'manage',
      });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        scopeKind: 'platform',
        q: 'manage',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /catalog — catalog
  // ──────────────────────────────────────────────────────────────────────

  describe('catalog', () => {
    it('pass-through : appelle svc.listAll(ctx)', async () => {
      const expected = [
        makePermissionResponse(),
        makePermissionResponse({ code: 'members.manage' }),
      ];
      h.svc.listAll.mockResolvedValue(expected);

      const result = await h.controller.catalog(ctx);

      expect(h.svc.listAll).toHaveBeenCalledWith(ctx);
      expect(result).toBe(expected);
    });

    it('vide OK (théoriquement impossible mais accepté)', async () => {
      h.svc.listAll.mockResolvedValue([]);
      const result = await h.controller.catalog(ctx);
      expect(result).toEqual([]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:code — findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('pass-through : appelle svc.findByCode(ctx, code)', async () => {
      const expected = makePermissionResponse();
      h.svc.findByCode.mockResolvedValue(expected);

      const result = await h.controller.findByCode(ctx, 'organization.read');

      expect(h.svc.findByCode).toHaveBeenCalledWith(ctx, 'organization.read');
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.findByCode.mockRejectedValue(
        new NotFoundException('Permission introuvable'),
      );

      await expect(
        h.controller.findByCode(ctx, 'unknown.permission'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('pass-through : appelle svc.create(ctx, body)', async () => {
      const expected = makePermissionResponse({ code: 'reports.read' });
      h.svc.create.mockResolvedValue(expected);

      const body = {
        code: 'reports.read',
        scopeKind: 'organization' as const,
        description: 'Consulter les rapports',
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
          code: 'organization.read',
          scopeKind: 'organization',
          description: 'Doublon',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage ForbiddenException (403 — pas de rôle plateforme)', async () => {
      h.svc.create.mockRejectedValue(
        new ForbiddenException('Rôle plateforme requis'),
      );

      await expect(h.controller.create(ctx, {} as never)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        PermissionsController.prototype.create,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });

    it('décoré avec @RequirePermission (documentaire)', () => {
      // Vérifie la présence de la métadonnée — no-op runtime sur les
      // routes plateforme (voir JSDoc contrôleur).
      const metadata = Reflect.getMetadata(
        'permissions', // clé de PERMISSION_METADATA_KEY
        PermissionsController.prototype.create,
      );
      // On ne teste pas la valeur exacte (le nom de la clé peut
      // évoluer) — juste que la métadonnée est posée.
      expect(metadata).toBeDefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:code — update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('pass-through : appelle svc.update(ctx, code, body)', async () => {
      const expected = makePermissionResponse({
        description: 'Nouvelle description',
      });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, 'organization.read', {
        description: 'Nouvelle description',
      });

      expect(h.svc.update).toHaveBeenCalledWith(ctx, 'organization.read', {
        description: 'Nouvelle description',
      });
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Permission introuvable'),
      );

      await expect(
        h.controller.update(ctx, 'unknown.permission', {
          description: 'X',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        PermissionsController.prototype.update,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /:code — delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('pass-through : appelle svc.delete(ctx, code) → void', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      const result = await h.controller.delete(ctx, 'reports.read');

      expect(h.svc.delete).toHaveBeenCalledWith(ctx, 'reports.read');
      expect(result).toBeUndefined();
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.delete.mockRejectedValue(
        new NotFoundException('Permission introuvable'),
      );

      await expect(
        h.controller.delete(ctx, 'unknown.permission'),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (409 — permission référencée)', async () => {
      h.svc.delete.mockRejectedValue(
        new ConflictException('Permission référencée'),
      );

      await expect(
        h.controller.delete(ctx, 'organization.read'),
      ).rejects.toThrow(ConflictException);
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        PermissionsController.prototype.delete,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Ordre des routes (catalog AVANT :code)
  // ──────────────────────────────────────────────────────────────────────

  describe('ordre des routes', () => {
    it('catalog est défini AVANT findByCode (sinon :code matcherait catalog)', () => {
      // On accède aux méthodes du prototype dans l'ordre de définition
      const methods = Object.getOwnPropertyNames(
        PermissionsController.prototype,
      );
      const catalogIdx = methods.indexOf('catalog');
      const findByCodeIdx = methods.indexOf('findByCode');

      expect(catalogIdx).toBeGreaterThan(-1);
      expect(findByCodeIdx).toBeGreaterThan(-1);
      // catalog AVANT findByCode
      expect(catalogIdx).toBeLessThan(findByCodeIdx);
    });
  });
});
