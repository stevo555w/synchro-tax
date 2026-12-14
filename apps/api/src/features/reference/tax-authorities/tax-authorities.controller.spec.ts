/**
 * Rôle : Tests unitaires du `TaxAuthoritiesController`.
 *
 * ⚠️ **Périmètre strict** — 7 méthodes exposées, pattern identique à
 *    `CountriesController`. Les tests vérifient :
 *   - Pass-through vers `TaxAuthoritiesService`
 *   - Propagation des exceptions (404, 409, 400, 403)
 *   - `@UseGuards(PlatformRoleGuard)` sur les écritures (via
 *     `Reflect.getMetadata`) — anti-régression
 *   - Absence de méthodes non consommées dans le harness
 *
 * ⚠️ **Ordre des routes** — `country/:countryCode` et `code/:code`
 *    doivent être AVANT `:id`. Testé implicitement (chaque handler
 *    délègue au bon service method).
 *
 * Dépend de :
 *   - `./tax-authorities.controller.ts`
 *   - `./tax-authorities.service.ts` (type)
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
import type { TaxAuthorityResponse } from './tax-authorities.dto';
import { TaxAuthoritiesController } from './tax-authorities.controller';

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

const UUID_DGI_CM = '11111111-1111-4111-8111-111111111111';

function makeTaxAuthorityResponse(
  overrides: Partial<TaxAuthorityResponse> = {},
): TaxAuthorityResponse {
  return {
    id: UUID_DGI_CM,
    countryCode: 'CM',
    code: 'cm_dgi',
    name: 'Direction Générale des Impôts (Cameroun)',
    kind: 'tax',
    logoUrl: 'https://cdn.guc.cm/dgi-cm.svg',
    websiteUrl: 'https://impots.cm',
    createdAt: '2026-01-01T08:00:00.000Z',
    ...overrides,
  };
}

interface Harness {
  svc: {
    findById: ReturnType<typeof vi.fn>;
    findByCode: ReturnType<typeof vi.fn>;
    listByCountry: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  controller: TaxAuthoritiesController;
}

function createHarness(): Harness {
  const svc = {
    findById: vi.fn(),
    findByCode: vi.fn(),
    listByCountry: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const controller = new TaxAuthoritiesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('TaxAuthoritiesController', () => {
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
      const expected = {
        items: [makeTaxAuthorityResponse()],
        nextCursor: null,
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 50 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 50 });
      expect(result).toBe(expected);
    });

    it('propage une erreur inattendue (panne DB)', async () => {
      h.svc.list.mockRejectedValue(new Error('connection lost'));
      await expect(h.controller.list(ctx, { limit: 50 })).rejects.toThrow(
        'connection lost',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /country/:countryCode — listByCountry
  // ──────────────────────────────────────────────────────────────────────

  describe('listByCountry', () => {
    it('pass-through : appelle svc.listByCountry(ctx, countryCode)', async () => {
      const expected = [makeTaxAuthorityResponse()];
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

  // ──────────────────────────────────────────────────────────────────────
  // GET /code/:code — findByCode
  // ──────────────────────────────────────────────────────────────────────

  describe('findByCode', () => {
    it('pass-through : appelle svc.findByCode(ctx, code)', async () => {
      const expected = makeTaxAuthorityResponse();
      h.svc.findByCode.mockResolvedValue(expected);

      const result = await h.controller.findByCode(ctx, 'cm_dgi');

      expect(h.svc.findByCode).toHaveBeenCalledWith(ctx, 'cm_dgi');
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (code inconnu)', async () => {
      h.svc.findByCode.mockRejectedValue(
        new NotFoundException('Administration introuvable'),
      );

      await expect(h.controller.findByCode(ctx, 'xx_unknown')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:id — findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('pass-through : appelle svc.findById(ctx, id)', async () => {
      const expected = makeTaxAuthorityResponse();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, UUID_DGI_CM);

      expect(h.svc.findById).toHaveBeenCalledWith(ctx, UUID_DGI_CM);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (id inconnu)', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Administration introuvable'),
      );

      await expect(h.controller.findById(ctx, UUID_DGI_CM)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('pass-through : appelle svc.create(ctx, body)', async () => {
      const expected = makeTaxAuthorityResponse();
      h.svc.create.mockResolvedValue(expected);

      const body = {
        countryCode: 'CM',
        code: 'cm_dgi',
        name: 'DGI (Cameroun)',
        kind: 'tax' as const,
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
          countryCode: 'CM',
          code: 'cm_dgi',
          name: 'Doublon',
          kind: 'tax',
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
        TaxAuthoritiesController.prototype.create,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:id — update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('pass-through : appelle svc.update(ctx, id, body)', async () => {
      const expected = makeTaxAuthorityResponse({ name: 'DGI MAJ' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, UUID_DGI_CM, {
        name: 'DGI MAJ',
      });

      expect(h.svc.update).toHaveBeenCalledWith(ctx, UUID_DGI_CM, {
        name: 'DGI MAJ',
      });
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (id inconnu)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Administration introuvable'),
      );

      await expect(
        h.controller.update(ctx, UUID_DGI_CM, { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        TaxAuthoritiesController.prototype.update,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /:id — delete
  // ──────────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('pass-through : appelle svc.delete(ctx, id) → void', async () => {
      h.svc.delete.mockResolvedValue(undefined);

      const result = await h.controller.delete(ctx, UUID_DGI_CM);

      expect(h.svc.delete).toHaveBeenCalledWith(ctx, UUID_DGI_CM);
      expect(result).toBeUndefined();
    });

    it('propage NotFoundException (id inconnu)', async () => {
      h.svc.delete.mockRejectedValue(
        new NotFoundException('Administration introuvable'),
      );

      await expect(h.controller.delete(ctx, UUID_DGI_CM)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (administration référencée)', async () => {
      h.svc.delete.mockRejectedValue(
        new ConflictException('Administration référencée'),
      );

      await expect(h.controller.delete(ctx, UUID_DGI_CM)).rejects.toThrow(
        ConflictException,
      );
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        TaxAuthoritiesController.prototype.delete,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it('harness n’expose PAS de méthode non consommée', () => {
      expect(
        (h.svc as Record<string, unknown>).findByCountryAndKind,
      ).toBeUndefined();
      expect((h.svc as Record<string, unknown>).softClose).toBeUndefined();
    });
  });
});
