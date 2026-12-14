/**
 * Rôle : Tests unitaires du `IdentifierSchemesController`.
 *
 * ⚠️ **Périmètre strict** — 6 méthodes exposées. Pattern identique à
 *    `CountriesController` mais avec `listByCountry` au lieu de
 *    `listCemac` + `listEnabled`.
 *
 * ⚠️ **`listByCountry` retourne uniquement les schémas NATIONAUX** —
 *    test anti-régression sémantique (les schémas globaux sont
 *    exclus par le repo, pas par le contrôleur — le test vérifie
 *    juste la délégation).
 *
 * Couverture exhaustive :
 *   - **list** : pass-through
 *   - **listByCountry** : pass-through + tableau vide OK
 *   - **findByCode** : pass-through + propagation 404
 *   - **create** : pass-through + propagation 409/403 + guard metadata
 *   - **update** : pass-through + propagation 404 + guard metadata
 *   - **delete** : pass-through → void + propagation 404/409 + guard metadata
 *
 * Dépend de :
 *   - `./identifier-schemes.controller.ts`
 *   - `./identifier-schemes.service.ts` (type)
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
import type { IdentifierSchemeResponse } from './identifier-schemes.dto';
import { IdentifierSchemesController } from './identifier-schemes.controller';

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

function makeIdentifierSchemeResponse(
  overrides: Partial<IdentifierSchemeResponse> = {},
): IdentifierSchemeResponse {
  return {
    code: 'cm_niu',
    countryCode: 'CM',
    authorityId: null,
    logoUrl: null,
    authority: null,
    kind: 'tax_id',
    label: 'Numéro d’Identifiant Unique (NIU)',
    exampleValue: 'M000000000000X',
    formatRegex: '^[A-Z]\\d{12}[A-Z]$',
    formatConfirmed: true,
    isEnabled: true,
    ...overrides,
  };
}

interface Harness {
  svc: {
    findByCode: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    listByCountry: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  controller: IdentifierSchemesController;
}

function createHarness(): Harness {
  const svc = {
    findByCode: vi.fn(),
    list: vi.fn(),
    listByCountry: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const controller = new IdentifierSchemesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('IdentifierSchemesController', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  describe('list', () => {
    it('pass-through : appelle svc.list(ctx, query)', async () => {
      const expected = {
        items: [makeIdentifierSchemeResponse()],
        nextCursor: null,
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });
  });

  describe('listByCountry', () => {
    it('pass-through : appelle svc.listByCountry(ctx, countryCode)', async () => {
      const expected = [makeIdentifierSchemeResponse()];
      h.svc.listByCountry.mockResolvedValue(expected);

      const result = await h.controller.listByCountry(ctx, 'CM');

      expect(h.svc.listByCountry).toHaveBeenCalledWith(ctx, 'CM');
      expect(result).toBe(expected);
    });

    it('tableau vide OK (config error côté admin, pas 404)', async () => {
      h.svc.listByCountry.mockResolvedValue([]);

      const result = await h.controller.listByCountry(ctx, 'XX');
      expect(result).toEqual([]);
    });
  });

  describe('findByCode', () => {
    it('pass-through : appelle svc.findByCode(ctx, code)', async () => {
      const expected = makeIdentifierSchemeResponse();
      h.svc.findByCode.mockResolvedValue(expected);

      const result = await h.controller.findByCode(ctx, 'cm_niu');

      expect(h.svc.findByCode).toHaveBeenCalledWith(ctx, 'cm_niu');
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.findByCode.mockRejectedValue(
        new NotFoundException('Schéma introuvable'),
      );

      await expect(h.controller.findByCode(ctx, 'xx_unknown')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('pass-through : appelle svc.create(ctx, body)', async () => {
      const expected = makeIdentifierSchemeResponse();
      h.svc.create.mockResolvedValue(expected);

      const body = {
        code: 'cm_niu',
        countryCode: 'CM',
        kind: 'tax_id' as const,
        label: 'NIU',
        formatRegex: '^[A-Z]\\d{12}[A-Z]$',
        formatConfirmed: true,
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
          code: 'cm_niu',
          countryCode: 'CM',
          kind: 'tax_id',
          label: 'Doublon',
          formatConfirmed: false,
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
        IdentifierSchemesController.prototype.create,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  describe('update', () => {
    it('pass-through : appelle svc.update(ctx, code, body)', async () => {
      const expected = makeIdentifierSchemeResponse({ label: 'NIU (MAJ)' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, 'cm_niu', {
        label: 'NIU (MAJ)',
      });

      expect(h.svc.update).toHaveBeenCalledWith(ctx, 'cm_niu', {
        label: 'NIU (MAJ)',
      });
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Schéma introuvable'),
      );

      await expect(
        h.controller.update(ctx, 'xx_unknown', { label: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        IdentifierSchemesController.prototype.update,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  describe('delete', () => {
    it('pass-through : appelle svc.delete(ctx, code) → void', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      const result = await h.controller.delete(ctx, 'cm_niu');

      expect(h.svc.delete).toHaveBeenCalledWith(ctx, 'cm_niu');
      expect(result).toBeUndefined();
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.delete.mockRejectedValue(
        new NotFoundException('Schéma introuvable'),
      );

      await expect(h.controller.delete(ctx, 'xx_unknown')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (schéma référencé)', async () => {
      h.svc.delete.mockRejectedValue(new ConflictException('Schéma référencé'));

      await expect(h.controller.delete(ctx, 'cm_niu')).rejects.toThrow(
        ConflictException,
      );
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        IdentifierSchemesController.prototype.delete,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  describe('périmètre strict', () => {
    it('harness n’expose PAS de méthode findById', () => {
      expect((h.svc as Record<string, unknown>).findById).toBeUndefined();
    });

    it('harness n’expose PAS de méthode softClose', () => {
      expect((h.svc as Record<string, unknown>).softClose).toBeUndefined();
    });
  });
});
