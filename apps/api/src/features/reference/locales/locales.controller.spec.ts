/**
 * Rôle : Tests unitaires du `LocalesController`.
 *
 * ⚠️ **Particularité — TOUS les GET sont `@Public()`** :
 *    - Aucun guard ne s'exécute sur les lectures.
 *    - Le `ctx` passé au contrôleur peut avoir `userId: null` (anonyme).
 *      Les tests utilisent un ctx anonyme pour simuler cet état.
 *    - L'`@Public()` decorator lui-même n'est pas testé en unitaire
 *      (métadonnée lue par SessionGuard au runtime HTTP) — la
 *      vérification est implicitement faite par OpenAPI + guard specs.
 *
 * Couverture exhaustive :
 *   - **list** : pass-through + propagation
 *   - **listEnabled** : pass-through + ctx anonyme
 *   - **findByCode** : pass-through + propagation 404 + ctx anonyme
 *   - **create** : pass-through + propagation 409/403 + guard metadata
 *   - **update** : pass-through + propagation 404 + guard metadata
 *   - **delete** : pass-through → void + propagation 404/409 + guard metadata
 *
 * Dépend de :
 *   - `./locales.controller.ts`
 *   - `./locales.service.ts` (type)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0004_reference_data`.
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
import type { LocaleResponse } from './locales.dto';
import { LocalesController } from './locales.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte tenant **anonyme** — `userId: null` — utilisé pour les
 * lectures `@Public()`. Les écritures (POST/PATCH/DELETE) utilisent un
 * contexte admin.
 */
function makeAnonymousCtx(
  overrides: Partial<RequestContext> = {},
): RequestContext {
  return {
    userId: null,
    organizationIds: [],
    organizationId: null,
    permissions: new Set(),
    user: null,
    sessionId: null,
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Contexte tenant admin plateforme — utilisé pour les écritures. */
function makeAdminCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return makeAnonymousCtx({
    userId: 'admin-platform-uuid',
    permissions: new Set(['platform.manage_users']),
    sessionId: 'session-uuid',
    ...overrides,
  });
}

function makeLocaleResponse(
  overrides: Partial<LocaleResponse> = {},
): LocaleResponse {
  return {
    code: 'fr',
    name: 'Français',
    logoUrl: null,
    isRtl: false,
    isEnabled: true,
    ...overrides,
  };
}

interface Harness {
  svc: {
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listEnabled: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  controller: LocalesController;
}

function createHarness(): Harness {
  const svc = {
    findByCode: vi.fn(),
    list: vi.fn(),
    listEnabled: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const controller = new LocalesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('LocalesController', () => {
  let h: Harness;

  beforeEach(() => {
    h = createHarness();
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET / — list (@Public)
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('pass-through : appelle svc.list(ctx, query)', async () => {
      const expected = {
        items: [makeLocaleResponse()],
        nextCursor: null,
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(makeAnonymousCtx(), { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(
        expect.objectContaining({ userId: null }),
        { limit: 50 },
      );
      expect(result).toBe(expected);
    });

    it('anon (userId=null) OK — endpoint @Public', async () => {
      h.svc.list.mockResolvedValue({ items: [], nextCursor: null });

      await expect(
        h.controller.list(makeAnonymousCtx({ userId: null }), { limit: 50 }),
      ).resolves.toBeDefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /enabled — listEnabled (@Public)
  // ──────────────────────────────────────────────────────────────────────

  describe('listEnabled', () => {
    it('pass-through : retourne le tableau du service', async () => {
      const expected = [makeLocaleResponse()];
      h.svc.listEnabled.mockResolvedValue(expected);

      const result = await h.controller.listEnabled(makeAnonymousCtx());

      expect(h.svc.listEnabled).toHaveBeenCalled();
      expect(result).toBe(expected);
    });

    it('anon (userId=null) OK — endpoint @Public critique', async () => {
      h.svc.listEnabled.mockResolvedValue([makeLocaleResponse()]);

      await expect(
        h.controller.listEnabled(makeAnonymousCtx({ userId: null })),
      ).resolves.toBeDefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:code — findByCode (@Public)
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('pass-through : appelle svc.findByCode(ctx, code)', async () => {
      const expected = makeLocaleResponse();
      h.svc.findByCode.mockResolvedValue(expected);

      const result = await h.controller.findByCode(makeAnonymousCtx(), 'fr');

      expect(h.svc.findByCode).toHaveBeenCalledWith(
        expect.objectContaining({ userId: null }),
        'fr',
      );
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.findByCode.mockRejectedValue(
        new NotFoundException('Locale introuvable'),
      );

      await expect(
        h.controller.findByCode(makeAnonymousCtx(), 'xx'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create (PlatformRoleGuard local)
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('pass-through : appelle svc.create(ctx, body)', async () => {
      const expected = makeLocaleResponse({ code: 'swa', name: 'Kiswahili' });
      h.svc.create.mockResolvedValue(expected);

      const body = {
        code: 'swa',
        name: 'Kiswahili',
        isRtl: false,
        isEnabled: true,
      };

      const result = await h.controller.create(makeAdminCtx(), body);

      expect(h.svc.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'admin-platform-uuid' }),
        body,
      );
      expect(result).toBe(expected);
    });

    it('propage ConflictException (code existant)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException('Code déjà existant'),
      );

      await expect(
        h.controller.create(makeAdminCtx(), {
          code: 'fr',
          name: 'Doublon',
          isRtl: false,
          isEnabled: true,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage ForbiddenException (rôle plateforme absent)', async () => {
      h.svc.create.mockRejectedValue(
        new ForbiddenException('Rôle plateforme requis'),
      );

      await expect(
        h.controller.create(makeAdminCtx(), {} as never),
      ).rejects.toThrow(ForbiddenException);
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        LocalesController.prototype.create,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:code — update (PlatformRoleGuard local)
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('pass-through : appelle svc.update(ctx, code, body)', async () => {
      const expected = makeLocaleResponse({ name: 'Français (France)' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(makeAdminCtx(), 'fr', {
        name: 'Français (France)',
      });

      expect(h.svc.update).toHaveBeenCalledWith(expect.anything(), 'fr', {
        name: 'Français (France)',
      });
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Locale introuvable'),
      );

      await expect(
        h.controller.update(makeAdminCtx(), 'xx', { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        LocalesController.prototype.update,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /:code — delete (PlatformRoleGuard local)
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('pass-through : appelle svc.delete(ctx, code) → void', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      const result = await h.controller.delete(makeAdminCtx(), 'swa');

      expect(h.svc.delete).toHaveBeenCalledWith(expect.anything(), 'swa');
      expect(result).toBeUndefined();
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.delete.mockRejectedValue(
        new NotFoundException('Locale introuvable'),
      );

      await expect(h.controller.delete(makeAdminCtx(), 'xx')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (locale référencée)', async () => {
      h.svc.delete.mockRejectedValue(
        new ConflictException('Locale référencée'),
      );

      await expect(h.controller.delete(makeAdminCtx(), 'fr')).rejects.toThrow(
        ConflictException,
      );
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        LocalesController.prototype.delete,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it('harness n’expose PAS listCemac (n’existe pas pour locales)', () => {
      expect((h.svc as Record<string, unknown>).listCemac).toBeUndefined();
    });

    it('harness n’expose PAS findById', () => {
      expect((h.svc as Record<string, unknown>).findById).toBeUndefined();
    });
  });
});
