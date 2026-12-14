/**
 * Rôle : Tests unitaires du `BusinessPartiesController`.
 *
 * Périmètre :
 *   - Pass-through service pour les 5 routes
 *   - Propagation d'exceptions (404, 409, 403)
 *   - Metadata `@RequirePermission` sur les 5 méthodes :
 *       * GET /, GET /:id → PARTIES_READ
 *       * POST /, PATCH /:id, DELETE /:id → PARTIES_WRITE
 *   - Absence de `@UseGuards` local (guards globaux)
 *   - Absence de `@Public()`
 *   - `DELETE /:id` renvoie 204 (No Content) — vérifié via `@HttpCode`
 *
 * Dépend de :
 *   - `./business-parties.controller.ts`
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
  BusinessPartyResponse,
  CreateBusinessPartyDto,
  UpdateBusinessPartyDto,
} from './business-parties.dto';
import { BusinessPartiesController } from './business-parties.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const PARTY_ID = '33333333-3333-4333-8333-333333333333';

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: USER_ID,
    organizationId: ORG_ID,
    organizationIds: [ORG_ID],
    permissions: new Set(['parties.read', 'parties.write']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makePartyResponse(
  overrides: Partial<BusinessPartyResponse> = {},
): BusinessPartyResponse {
  return {
    id: PARTY_ID,
    organizationId: ORG_ID,
    name: 'Atelier Nguemo Couture',
    isCustomer: true,
    isSupplier: false,
    phone: '+237612345678',
    email: 'contact@atelier-nguemo.cm',
    city: 'Douala',
    address: '12 rue de la Réunification',
    logoUrl: null,
    taxIdentifier: 'P012345678912M',
    taxIdentifierScheme: 'cm_niu',
    countryCode: 'CM',
    notes: null,
    userId: null,
    signupSource: 'manual',
    invitedBy: null,
    signupAt: null,
    createdAt: '2026-01-15T08:00:00.000Z',
    updatedAt: '2026-01-15T08:00:00.000Z',
    archivedAt: null,
    rowVersion: 1,
    ...overrides,
  };
}

interface Harness {
  svc: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    archive: ReturnType<typeof vi.fn>;
  };
  controller: BusinessPartiesController;
}

function createHarness(): Harness {
  const svc = {
    findById: vi.fn(),
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    archive: vi.fn(),
  };
  const controller = new BusinessPartiesController(svc as never);
  return { svc, controller };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('BusinessPartiesController', () => {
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
        items: [makePartyResponse()],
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
        isCustomer: true,
        includeArchived: true,
        q: 'nguemo',
        countryCode: 'CM',
      });

      expect(h.svc.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        isCustomer: true,
        includeArchived: true,
        q: 'nguemo',
        countryCode: 'CM',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:id — findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('pass-through : svc.findById(ctx, id)', async () => {
      const expected = makePartyResponse();
      h.svc.findById.mockResolvedValue(expected);

      const result = await h.controller.findById(ctx, PARTY_ID);

      expect(h.svc.findById).toHaveBeenCalledWith(ctx, PARTY_ID);
      expect(result).toBe(expected);
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.findById.mockRejectedValue(
        new NotFoundException('Tiers introuvable'),
      );

      await expect(h.controller.findById(ctx, PARTY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const body: CreateBusinessPartyDto = {
      name: 'Nouveau Client',
      isCustomer: true,
      isSupplier: false,
      phone: '+237612345678',
      email: 'new@client.cm',
      countryCode: 'CM',
    };

    it('pass-through : svc.create(ctx, body)', async () => {
      const expected = makePartyResponse({
        name: 'Nouveau Client',
        signupSource: 'manual',
        userId: null,
      });
      h.svc.create.mockResolvedValue(expected);

      const result = await h.controller.create(ctx, body);

      expect(h.svc.create).toHaveBeenCalledWith(ctx, body);
      expect(result.signupSource).toBe('manual');
      expect(result.userId).toBeNull();
    });

    it('propage ConflictException (409 — FK invalide)', async () => {
      h.svc.create.mockRejectedValue(
        new ConflictException('country_code not found'),
      );

      await expect(h.controller.create(ctx, body)).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage ForbiddenException (403 — permission absente)', async () => {
      h.svc.create.mockRejectedValue(
        new ForbiddenException('parties.write absente'),
      );

      await expect(h.controller.create(ctx, body)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:id — update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    const body: UpdateBusinessPartyDto = {
      name: 'Nom mis à jour',
      rowVersion: 1,
    };

    it('pass-through : svc.update(ctx, id, body)', async () => {
      const expected = makePartyResponse({
        name: 'Nom mis à jour',
        rowVersion: 2,
      });
      h.svc.update.mockResolvedValue(expected);

      const result = await h.controller.update(ctx, PARTY_ID, body);

      expect(h.svc.update).toHaveBeenCalledWith(ctx, PARTY_ID, body);
      expect(result.rowVersion).toBe(2);
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.update.mockRejectedValue(
        new NotFoundException('Tiers introuvable'),
      );

      await expect(h.controller.update(ctx, PARTY_ID, body)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (409 — version périmée)', async () => {
      h.svc.update.mockRejectedValue(
        new ConflictException('business_parties.version_conflict'),
      );

      await expect(h.controller.update(ctx, PARTY_ID, body)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /:id — archive
  // ──────────────────────────────────────────────────────────────────────

  describe('archive', () => {
    it('pass-through : svc.archive(ctx, id) → void', async () => {
      h.svc.archive.mockResolvedValue(undefined);

      const result = await h.controller.archive(ctx, PARTY_ID);

      expect(h.svc.archive).toHaveBeenCalledWith(ctx, PARTY_ID);
      expect(result).toBeUndefined();
    });

    it('propage NotFoundException (404)', async () => {
      h.svc.archive.mockRejectedValue(
        new NotFoundException('Tiers introuvable'),
      );

      await expect(h.controller.archive(ctx, PARTY_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (409 — déjà archivé)', async () => {
      h.svc.archive.mockRejectedValue(
        new ConflictException('business_parties.already_archived'),
      );

      await expect(h.controller.archive(ctx, PARTY_ID)).rejects.toThrow(
        ConflictException,
      );
    });

    it('route DELETE = @HttpCode(204) — vérifie la metadata', () => {
      // @HttpCode(HttpStatus.NO_CONTENT) sur la méthode archive
      const httpCode = Reflect.getMetadata(
        '__httpCode__', // clé posée par @HttpCode
        BusinessPartiesController.prototype.archive,
      );
      expect(httpCode).toBe(204);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — metadata de garde
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — metadata', () => {
    it('list : PARTIES_READ', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        BusinessPartiesController.prototype.list,
      );
      expect(perm).toContain('parties.read');
    });

    it('findById : PARTIES_READ', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        BusinessPartiesController.prototype.findById,
      );
      expect(perm).toContain('parties.read');
    });

    it('create : PARTIES_WRITE', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        BusinessPartiesController.prototype.create,
      );
      expect(perm).toContain('parties.write');
    });

    it('update : PARTIES_WRITE', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        BusinessPartiesController.prototype.update,
      );
      expect(perm).toContain('parties.write');
    });

    it('archive : PARTIES_WRITE', () => {
      const perm = Reflect.getMetadata(
        'permissions',
        BusinessPartiesController.prototype.archive,
      );
      expect(perm).toContain('parties.write');
    });

    it('aucune méthode n’a de @UseGuards local (guards globaux)', () => {
      const methods = [
        'list',
        'findById',
        'create',
        'update',
        'archive',
      ] as const;
      for (const m of methods) {
        const guards = Reflect.getMetadata(
          'guards',
          BusinessPartiesController.prototype[m],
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
        'archive',
      ] as const;
      for (const m of methods) {
        const isPublic = Reflect.getMetadata(
          'isPublic',
          BusinessPartiesController.prototype[m],
        );
        expect(isPublic).toBeUndefined();
      }
    });
  });
});
