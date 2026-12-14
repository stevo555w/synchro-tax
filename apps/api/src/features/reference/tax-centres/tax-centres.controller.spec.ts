/**
 * Rôle : Tests unitaires du `TaxCentresController`.
 *
 * ⚠️ **Périmètre strict** — 6 méthodes exposées. `findByAuthorityAndCode`
 *    n'est PAS exposée HTTP (méthode interne pour seed scripts) — le
 *    harness du service inclut la méthode (car elle existe), mais les
 *    tests vérifient qu'aucun handler du contrôleur ne l'appelle.
 *
 * ⚠️ **Ordre des routes** — `authority/:authorityId` AVANT `:id`.
 *
 * Dépend de :
 *   - `./tax-centres.controller.ts`
 *   - `./tax-centres.service.ts` (type)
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
import {
  FindTaxCentresByAuthorityQuerySchema,
  type TaxCentreResponse,
} from './tax-centres.dto';
import { TaxCentresController } from './tax-centres.controller';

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

const AUTHORITY_CM_DGI = '11111111-1111-4111-8111-111111111111';
const CENTRE_CGE_DGI = '33333333-3333-4333-8333-333333333333';

function makeTaxCentreResponse(
  overrides: Partial<TaxCentreResponse> = {},
): TaxCentreResponse {
  return {
    id: CENTRE_CGE_DGI,
    authorityId: AUTHORITY_CM_DGI,
    code: 'cge_douala',
    name: 'Centre des Grandes Entreprises de Douala',
    category: 'CGE',
    city: 'Douala',
    isActive: true,
    ...overrides,
  };
}

interface Harness {
  svc: {
    findById: ReturnType<typeof vi.fn>;
    findByAuthorityAndCode: ReturnType<typeof vi.fn>;
    findByAuthority: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  controller: TaxCentresController;
}

function createHarness(): Harness {
  const svc = {
    findById: vi.fn(),
    findByAuthorityAndCode: vi.fn(),
    findByAuthority: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  };
  const controller = new TaxCentresController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('TaxCentresController', () => {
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
        items: [makeTaxCentreResponse()],
        count: 1,
      };
      h.svc.list.mockResolvedValue(expected);

      const result = await h.controller.list(ctx, { limit: 200 });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, { limit: 200 });
      expect(result).toBe(expected);
    });

    it('items vide → { items: [], count: 0 }', async () => {
      h.svc.list.mockResolvedValue({ items: [], count: 0 });

      const result = await h.controller.list(ctx, { limit: 200 });
      expect(result).toEqual({ items: [], count: 0 });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /authority/:authorityId — findByAuthority
  // ──────────────────────────────────────────────────────────────────────

  describe('findByAuthority', () => {
    it('valide les filtres et applique la limite par défaut', () => {
      expect(
        FindTaxCentresByAuthorityQuerySchema.parse({ q: ' Douala ' }),
      ).toEqual({ limit: 50, q: 'Douala' });
      expect(
        FindTaxCentresByAuthorityQuerySchema.parse({
          limit: '25',
          cursor: 'cge_bafoussam',
        }),
      ).toEqual({ limit: 25, cursor: 'cge_bafoussam' });
      expect(() =>
        FindTaxCentresByAuthorityQuerySchema.parse({ limit: '201' }),
      ).toThrow();
    });

    it('pass-through : appelle svc.findByAuthority(ctx, authorityId)', async () => {
      const expected = {
        items: [makeTaxCentreResponse()],
        nextCursor: 'cge_douala',
      };
      h.svc.findByAuthority.mockResolvedValue(expected);

      const result = await h.controller.findByAuthority(ctx, AUTHORITY_CM_DGI);

      expect(h.svc.findByAuthority).toHaveBeenCalledWith(
        ctx,
        AUTHORITY_CM_DGI,
        { limit: 50 },
      );
      expect(result).toBe(expected);
    });

    it('transmet q, limit et cursor au service', async () => {
      h.svc.findByAuthority.mockResolvedValue({
        items: [],
        nextCursor: null,
      });

      await h.controller.findByAuthority(ctx, AUTHORITY_CM_DGI, {
        q: 'douala',
        limit: 20,
        cursor: 'cge_bafoussam',
      });

      expect(h.svc.findByAuthority).toHaveBeenCalledWith(
        ctx,
        AUTHORITY_CM_DGI,
        {
          q: 'douala',
          limit: 20,
          cursor: 'cge_bafoussam',
        },
      );
    });

    it('page vide OK (pas de 404)', async () => {
      h.svc.findByAuthority.mockResolvedValue({
        items: [],
        nextCursor: null,
      });

      const result = await h.controller.findByAuthority(ctx, AUTHORITY_CM_DGI);
      expect(result).toEqual({ items: [], nextCursor: null });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:id — findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('pass-through : appelle svc.findById(ctx, id)', async () => {
      const expected = makeTaxCentreResponse();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, CENTRE_CGE_DGI);

      expect(h.svc.findById).toHaveBeenCalledWith(ctx, CENTRE_CGE_DGI);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (id inconnu)', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Centre introuvable'),
      );

      await expect(h.controller.findById(ctx, CENTRE_CGE_DGI)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('pass-through : appelle svc.create(ctx, body)', async () => {
      const expected = makeTaxCentreResponse();
      h.svc.create.mockResolvedValue(expected);

      const body = {
        authorityId: AUTHORITY_CM_DGI,
        code: 'cge_douala',
        name: 'CGE Douala',
        isActive: true,
      };

      const result = await h.controller.create(ctx, body);

      expect(h.svc.create).toHaveBeenCalledWith(ctx, body);
      expect(result).toBe(expected);
    });

    it('propage ConflictException (couple (authorityId, code) existant)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException('Centre déjà existant'),
      );

      await expect(
        h.controller.create(ctx, {
          authorityId: AUTHORITY_CM_DGI,
          code: 'cge_douala',
          name: 'Doublon',
          isActive: true,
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
        TaxCentresController.prototype.create,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:id — update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('pass-through : appelle svc.update(ctx, id, body)', async () => {
      const expected = makeTaxCentreResponse({ name: 'CGE Douala (MAJ)' });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, CENTRE_CGE_DGI, {
        name: 'CGE Douala (MAJ)',
      });

      expect(h.svc.update).toHaveBeenCalledWith(ctx, CENTRE_CGE_DGI, {
        name: 'CGE Douala (MAJ)',
      });
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (id inconnu)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Centre introuvable'),
      );

      await expect(
        h.controller.update(ctx, CENTRE_CGE_DGI, { name: 'Test' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage isActive toggle via soft-disable', async () => {
      const expected = makeTaxCentreResponse({ isActive: false });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, CENTRE_CGE_DGI, {
        isActive: false,
      });

      expect(result.isActive).toBe(false);
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        TaxCentresController.prototype.update,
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

      const result = await h.controller.delete(ctx, CENTRE_CGE_DGI);

      expect(h.svc.delete).toHaveBeenCalledWith(ctx, CENTRE_CGE_DGI);
      expect(result).toBeUndefined();
    });

    it('propage NotFoundException (id inconnu)', async () => {
      h.svc.delete.mockRejectedValue(
        new NotFoundException('Centre introuvable'),
      );

      await expect(h.controller.delete(ctx, CENTRE_CGE_DGI)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (centre référencé)', async () => {
      h.svc.delete.mockRejectedValue(new ConflictException('Centre référencé'));

      await expect(h.controller.delete(ctx, CENTRE_CGE_DGI)).rejects.toThrow(
        ConflictException,
      );
    });

    it('décoré avec @UseGuards(PlatformRoleGuard)', () => {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        TaxCentresController.prototype.delete,
      );
      expect(guards).toContain(PlatformRoleGuard);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — findByAuthorityAndCode non exposée HTTP
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — findByAuthorityAndCode non exposée HTTP', () => {
    it('aucun handler du contrôleur n’appelle findByAuthorityAndCode', async () => {
      // Stubs pour tous les appels du contrôleur
      h.svc.list.mockResolvedValue({ items: [], count: 0 });
      h.svc.findByAuthority.mockResolvedValue([]);
      h.svc.findById.mockResolvedValue(makeTaxCentreResponse());
      h.svc.create.mockResolvedValue(makeTaxCentreResponse());
      h.svc.update.mockResolvedValue(makeTaxCentreResponse());
      h.svc.delete.mockResolvedValue(undefined);

      // Exercice complet de l'API
      await h.controller.list(ctx, { limit: 200 });
      await h.controller.findByAuthority(ctx, AUTHORITY_CM_DGI);
      await h.controller.findById(ctx, CENTRE_CGE_DGI);
      await h.controller.create(ctx, {
        authorityId: AUTHORITY_CM_DGI,
        code: 'cge_douala',
        name: 'CGE',
        isActive: true,
      });
      await h.controller.update(ctx, CENTRE_CGE_DGI, { name: 'X' });
      await h.controller.delete(ctx, CENTRE_CGE_DGI);

      // findByAuthorityAndCode n'est JAMAIS appelée par le contrôleur
      expect(h.svc.findByAuthorityAndCode).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it('harness n’expose PAS de méthode findByCode global', () => {
      expect((h.svc as Record<string, unknown>).findByCode).toBeUndefined();
    });

    it('harness n’expose PAS de méthode softClose', () => {
      expect((h.svc as Record<string, unknown>).softClose).toBeUndefined();
    });
  });
});
