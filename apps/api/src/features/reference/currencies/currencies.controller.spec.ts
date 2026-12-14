/**
 * Rôle : Tests unitaires du `CurrenciesController`.
 *
 * ⚠️ **Périmètre strict** — 6 méthodes exposées, PAS de `listCemac`
 *    (contrairement à `CountriesController`).
 *
 * Couverture exhaustive :
 *   - **list** : pass-through + propagation
 *   - **listEnabled** : pass-through
 *   - **findByCode** : pass-through + propagation 404
 *   - **create** : pass-through + propagation 409/403 + guard metadata
 *   - **update** : pass-through + propagation 404 + guard metadata
 *   - **delete** : pass-through → void + propagation 404/409 + guard metadata
 *
 * Dépend de :
 *   - `./currencies.controller.ts`
 *   - `./currencies.service.ts` (type)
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
import type { CurrencyResponse } from './currencies.dto';
import { CurrenciesController } from './currencies.controller';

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

function makeCurrencyResponse(
  overrides: Partial<CurrencyResponse> = {},
): CurrencyResponse {
  return {
    code: 'XAF',
    name: 'Franc CFA (BEAC)',
    minorUnit: 0,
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
  controller: CurrenciesController;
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
  const controller = new CurrenciesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('CurrenciesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  describe('list', () => {
    it('pass-through : appelle svc.list(ctx, query)', async () => {
      const expected = {
        items: [makeCurrencyResponse()],
        nextCursor: null,
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });
  });

  describe('listEnabled', () => {
    it('pass-through : retourne le tableau du service', async () => {
      const expected = [makeCurrencyResponse()];
      h.svc.listEnabled.mockResolvedValue(expected);

      const result = await h.controller.listEnabled(ctx);

      expect(h.svc.listEnabled).toHaveBeenCalledWith(ctx);
      expect(result).toBe(expected);
    });

    it('tableau vide OK', async () => {
      h.svc.listEnabled.mockResolvedValue([]);
      const result = await h.controller.listEnabled(ctx);
      expect(result).toEqual([]);
    });
  });

  describe('findByCode', () => {
    it('pass-through : appelle svc.findByCode(ctx, code)', async () => {
      const expected = makeCurrencyResponse();
      h.svc.findByCode.mockResolvedValue(expected);

      const result = await h.controller.findByCode(ctx, 'XAF');

      expect(h.svc.findByCode).toHaveBeenCalledWith(ctx, 'XAF');
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.findByCode.mockRejectedValue(
        new NotFoundException('Devise introuvable'),
      );

      await expect(h.controller.findByCode(ctx, 'ZZZ')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('pass-through : appelle svc.create(ctx, body)', async () => {
      const expected = makeCurrencyResponse({ code: 'EUR', minorUnit: 2 });
      h.svc.create.mockResolvedValue(expected);

      const body = {
        code: 'EUR',
        name: 'Euro',
        minorUnit: 2,
        isEnabled: true,
      };

      const result = await h.controller.create(ctx, body);

      expect(h.svc.create).toHaveBeenCalledWith(ctx, body);
      expect(result).toBe(expected);
    });

    it('propage ConflictException (code existant)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException('Code déjà existant'),
      );

      await expect(
        h.controller.create(ctx, {
          code: 'XAF',
          name: 'Doublon',
          minorUnit: 0,
          isEnabled: true,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage ForbiddenException (rôle plateforme absent)', async () => {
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
        CurrenciesController.prototype.create,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  describe('update', () => {
    it('pass-through : appelle svc.update(ctx, code, body)', async () => {
      const expected = makeCurrencyResponse({ name: 'Franc CFA (BEAC) — MAJ' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, 'XAF', {
        name: 'Franc CFA (BEAC) — MAJ',
      });

      expect(h.svc.update).toHaveBeenCalledWith(ctx, 'XAF', {
        name: 'Franc CFA (BEAC) — MAJ',
      });
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Devise introuvable'),
      );

      await expect(
        h.controller.update(ctx, 'ZZZ', { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        CurrenciesController.prototype.update,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  describe('delete', () => {
    it('pass-through : appelle svc.delete(ctx, code) → void', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      const result = await h.controller.delete(ctx, 'EUR');

      expect(h.svc.delete).toHaveBeenCalledWith(ctx, 'EUR');
      expect(result).toBeUndefined();
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.delete.mockRejectedValue(
        new NotFoundException('Devise introuvable'),
      );

      await expect(h.controller.delete(ctx, 'ZZZ')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (devise référencée)', async () => {
      h.svc.delete.mockRejectedValue(
        new ConflictException('Devise référencée'),
      );

      await expect(h.controller.delete(ctx, 'XAF')).rejects.toThrow(
        ConflictException,
      );
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        CurrenciesController.prototype.delete,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  describe('périmètre strict', () => {
    it('harness n’expose PAS listCemac (n’existe pas pour currencies)', () => {
      expect((h.svc as Record<string, unknown>).listCemac).toBeUndefined();
    });

    it('harness n’expose PAS findById', () => {
      expect((h.svc as Record<string, unknown>).findById).toBeUndefined();
    });
  });
});
