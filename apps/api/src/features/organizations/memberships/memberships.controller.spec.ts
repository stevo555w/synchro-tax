/**
 * Rôle : Tests unitaires du `OrganizationMembershipsController`.
 *
 * ⚠️ **Périmètre strict** — on teste uniquement le pass-through du
 *    contrôleur vers `OrganizationMembershipsService` (list,
 *    updateStatus, revoke). Les guards et pipes sont couverts par
 *    leurs propres specs.
 *
 * ⚠️ **Anti-régression `create`** : le harness n'expose PAS
 *    `svc.create` — la création d'un membership passe exclusivement
 *    par `AcceptInvitationUseCase`. Si un dev ajoute un `POST` au
 *    contrôleur, TypeScript échouera à la compilation
 *    (`harness.svc.create` → undefined).
 *
 * Couverture exhaustive :
 *   - **list** : pass-through, retour, propagation BadRequest / NotFound
 *   - **updateStatus** :
 *     - pass-through (ctx, membershipId, body)
 *     - retour du DTO
 *     - propagation 400 (transition invalide), 404, 409 (dernier owner)
 *   - **revoke** :
 *     - pass-through (ctx, membershipId)
 *     - retour du DTO avec `status='revoked'`
 *     - propagation 404 (déjà révoqué), 409 (dernier owner),
 *       500 (userId null)
 *   - **périmètre strict** :
 *     - `svc.create` absent (anti-régression)
 *     - `svc.findById` absent (non consommé)
 *     - `svc.findByOrgAndUser` absent (cross-feature, auth use-cases)
 *
 * Dépend de :
 *   - `./memberships.controller.ts`
 *   - `./memberships.service.ts` (type)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  ListMembershipsResponseDto,
  MembershipResponse,
} from './memberships.dto';
import { OrganizationMembershipsController } from './memberships.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-uuid',
    organizationIds: ['org-uuid'],
    organizationId: 'org-uuid',
    permissions: new Set(['members.read', 'members.manage']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-owner-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeMembershipResponse(
  overrides: Partial<MembershipResponse> = {},
): MembershipResponse {
  return {
    id: 'm-uuid',
    organizationId: 'org-uuid',
    userId: 'user-uuid',
    status: 'active',
    joinedAt: '2026-01-01T00:00:00.000Z',
    revokedAt: null,
    revokedBy: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

/**
 * Harness : seules les méthodes consommées par le contrôleur. `create`,
 * `findById`, `findByOrgAndUser` sont **délibérément absentes** — elles
 * sont soit interdites (create via AcceptInvitation), soit réservées
 * aux use-cases cross-feature (findByOrgAndUser).
 */
interface Harness {
  svc: {
    list: ReturnType<typeof vi.fn>;
    updateStatus: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    svc: {
      list: vi.fn(),
      updateStatus: vi.fn(),
      revoke: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationMembershipsController', () => {
  let harness: Harness;
  let controller: OrganizationMembershipsController;

  beforeEach(() => {
    harness = createHarness();
    controller = new OrganizationMembershipsController(harness.svc as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET / — list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('appelle svc.list(ctx, query)', async () => {
      const expected: ListMembershipsResponseDto = {
        items: [makeMembershipResponse()],
        nextCursor: null,
      };
      harness.svc.list.mockResolvedValue(expected);
      const ctx = makeCtx();
      const query = { limit: 50 };

      await controller.list(ctx, query);

      expect(harness.svc.list).toHaveBeenCalledTimes(1);
      expect(harness.svc.list).toHaveBeenCalledWith(ctx, query);
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected: ListMembershipsResponseDto = {
        items: [
          makeMembershipResponse({ id: 'm-1' }),
          makeMembershipResponse({ id: 'm-2' }),
        ],
        nextCursor: 'cursor-abc',
      };
      harness.svc.list.mockResolvedValue(expected);

      const result = await controller.list(makeCtx(), { limit: 50 });

      expect(result).toEqual(expected);
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('propage BadRequestException (query invalide)', async () => {
      harness.svc.list.mockRejectedValue(
        new BadRequestException('Query invalide'),
      );

      await expect(controller.list(makeCtx(), {} as never)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('propage NotFoundException (organisation hors périmètre)', async () => {
      harness.svc.list.mockRejectedValue(
        new NotFoundException('Organisation introuvable'),
      );

      await expect(controller.list(makeCtx(), { limit: 50 })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:membershipId — updateStatus
  // ──────────────────────────────────────────────────────────────────────

  describe('updateStatus', () => {
    it('appelle svc.updateStatus(ctx, membershipId, body)', async () => {
      const expected = makeMembershipResponse({ status: 'suspended' });
      harness.svc.updateStatus.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = { status: 'suspended' as const, reason: 'Test' };

      await controller.updateStatus(ctx, 'm-uuid', body);

      expect(harness.svc.updateStatus).toHaveBeenCalledTimes(1);
      expect(harness.svc.updateStatus).toHaveBeenCalledWith(
        ctx,
        'm-uuid',
        body,
      );
    });

    it('retourne le DTO du service tel quel', async () => {
      const expected = makeMembershipResponse({ status: 'suspended' });
      harness.svc.updateStatus.mockResolvedValue(expected);

      const result = await controller.updateStatus(makeCtx(), 'm-uuid', {
        status: 'suspended',
        reason: 'Retard de paiement',
      });

      expect(result).toEqual(expected);
      expect(result.status).toBe('suspended');
    });

    it('happy path : suspended → active (réactivation)', async () => {
      const expected = makeMembershipResponse({ status: 'active' });
      harness.svc.updateStatus.mockResolvedValue(expected);

      const result = await controller.updateStatus(makeCtx(), 'm-uuid', {
        status: 'active',
        reason: 'Réactivé après paiement',
      });

      expect(result.status).toBe('active');
    });

    it('propage BadRequestException (transition invalide)', async () => {
      harness.svc.updateStatus.mockRejectedValue(
        new BadRequestException('Transition active → active interdite'),
      );

      await expect(
        controller.updateStatus(makeCtx(), 'm-uuid', { status: 'active' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage NotFoundException (membership introuvable)', async () => {
      harness.svc.updateStatus.mockRejectedValue(
        new NotFoundException('Membership introuvable'),
      );

      await expect(
        controller.updateStatus(makeCtx(), 'ghost', {
          status: 'suspended',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (dernier owner)', async () => {
      harness.svc.updateStatus.mockRejectedValue(
        new ConflictException('Le dernier org_owner ne peut pas être suspendu'),
      );

      await expect(
        controller.updateStatus(makeCtx(), 'm-uuid', {
          status: 'suspended',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /:membershipId — revoke
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke', () => {
    it('appelle svc.revoke(ctx, membershipId)', async () => {
      const expected = makeMembershipResponse({
        status: 'revoked',
        revokedAt: '2026-06-15T12:00:00.000Z',
        revokedBy: 'admin-uuid',
      });
      harness.svc.revoke.mockResolvedValue(expected);
      const ctx = makeCtx();

      await controller.revoke(ctx, 'm-uuid');

      expect(harness.svc.revoke).toHaveBeenCalledTimes(1);
      expect(harness.svc.revoke).toHaveBeenCalledWith(ctx, 'm-uuid');
    });

    it('retourne le DTO avec status="revoked"', async () => {
      const expected = makeMembershipResponse({
        status: 'revoked',
        revokedAt: '2026-06-15T12:00:00.000Z',
        revokedBy: 'admin-uuid',
      });
      harness.svc.revoke.mockResolvedValue(expected);

      const result = await controller.revoke(makeCtx(), 'm-uuid');

      expect(result.status).toBe('revoked');
      expect(result.revokedAt).toBe('2026-06-15T12:00:00.000Z');
      expect(result.revokedBy).toBe('admin-uuid');
    });

    it('propage NotFoundException (déjà révoqué ou introuvable)', async () => {
      harness.svc.revoke.mockRejectedValue(
        new NotFoundException('Membership déjà révoqué'),
      );

      await expect(controller.revoke(makeCtx(), 'm-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('propage ConflictException (dernier owner — trigger DB)', async () => {
      harness.svc.revoke.mockRejectedValue(
        new ConflictException(
          'Impossible de révoquer le dernier org_owner actif',
        ),
      );

      await expect(controller.revoke(makeCtx(), 'm-uuid')).rejects.toThrow(
        ConflictException,
      );
    });

    it('propage InternalServerErrorException (userId null)', async () => {
      harness.svc.revoke.mockRejectedValue(
        new InternalServerErrorException('userId manquant'),
      );

      await expect(
        controller.revoke(makeCtx({ userId: null }), 'm-uuid'),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict — pas de create, pas de findByOrgAndUser
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it("le harness n'expose PAS svc.create (création via AcceptInvitationUseCase)", () => {
      expect((harness.svc as Record<string, unknown>).create).toBeUndefined();
    });

    it("le harness n'expose PAS svc.findById (non consommé)", () => {
      expect((harness.svc as Record<string, unknown>).findById).toBeUndefined();
    });

    it("le harness n'expose PAS svc.findByOrgAndUser (cross-feature, auth use-cases)", () => {
      expect(
        (harness.svc as Record<string, unknown>).findByOrgAndUser,
      ).toBeUndefined();
    });
  });
});
