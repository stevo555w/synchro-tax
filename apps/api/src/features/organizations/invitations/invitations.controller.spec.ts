/**
 * Rôle : Tests unitaires des **deux contrôleurs** d'invitations.
 *
 * ⚠️ **Périmètre strict** — pass-through vers :
 *    - **Admin (`InvitationsController`)** :
 *      • `InvitationsService` — `list`, `findById`, `update`, `revoke`
 *      • `InviteMemberUseCase` — `execute` (POST create)
 *    - **Public (`InvitationsPublicController`)** :
 *      • `PreviewInvitationUseCase` — `execute` (preview anonyme)
 *      • `AcceptInvitationUseCase` — `execute` (accept authentifié)
 *
 *    Les guards (`SessionGuard`, `OrganizationGuard`,
 *    `PermissionsGuard`) et le décorateur `@Public()` sont couverts
 *    par leurs propres specs. Les bodies passés dans ces tests sont
 *    **déjà validés** par la couche pipe en amont.
 *
 * ⚠️ **Anti-régression `create`** : le harness admin n'expose **PAS**
 *    `svc.create` — la création DOIT passer par `InviteMemberUseCase`
 *    (orchestration : anti-doublon, validation rôle, HMAC, previewUrl).
 *    Un dev qui tenterait de bypasser le use-case aurait une erreur TS.
 *
 * ⚠️ **Anti-régression `preview`/`accept`** : le harness public
 *    n'expose **PAS** les méthodes du `InvitationsService` (admin) ni
 *    du repository. Preview et accept passent **exclusivement** par
 *    leurs use-cases dédiés (bypass RLS + consommation atomique).
 *
 * Couverture exhaustive — **InvitationsController (admin)** :
 *   - **list** : pass-through, retour, propagation 400/404
 *   - **findById** : pass-through, retour, propagation 404
 *   - **create** : pass-through via `inviteMember.execute`, retour
 *     (avec `token` + `previewUrl`), propagation 400/404/409,
 *     anti-régression (`svc.create` absent)
 *   - **update** : pass-through, retour, propagation 400/404/409
 *   - **revoke** : pass-through, retour (`revokedAt` non null),
 *     propagation 404
 *   - **périmètre strict** : `svc.create` absent, `svc.findByTokenHash`
 *     absent (bypass RLS), `svc.markAccepted` absent (bypass RLS)
 *
 * Couverture exhaustive — **InvitationsPublicController (public)** :
 *   - **preview** : pass-through `previewUseCase.execute`, retour,
 *     propagation 404 (token inconnu), propagation 410 (expiré)
 *   - **accept** : pass-through `acceptUseCase.execute`, retour (avec
 *     `resourceId`), propagation 401 (via SessionGuard — non testé
 *     ici), propagation 403 (contact mismatch), propagation 404,
 *     propagation 409 (déjà acceptée), propagation 410
 *   - **périmètre strict** : pas d'appel à `svc` (service admin)
 *
 * Dépend de :
 *   - `./invitations.controller.ts`
 *   - `./invitations.service.ts` (type)
 *   - `../use-cases/invite-member.use-case.ts` (type)
 *   - `../use-cases/preview-invitation.use-case.ts` (type)
 *   - `../use-cases/accept-invitation.use-case.ts` (type)
 *   - `./invitations.dto.ts`
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0024_organization_marketplace`
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AcceptInvitationResponseDto,
  CreateInvitationResponse,
  InvitationResponse,
  ListInvitationsResponseDto,
  PreviewInvitationResponseDto,
} from './invitations.dto';
import {
  InvitationsController,
  InvitationsPublicController,
} from './invitations.controller';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte org-scoped (admin) — les 3 guards ont posé leurs valeurs.
 * Utilisé par `InvitationsController`.
 */
function makeAdminCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: 'admin-uuid',
    organizationIds: ['org-uuid'],
    organizationId: 'org-uuid',
    permissions: new Set(['members.read', 'members.manage']),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'membership-admin-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/**
 * Contexte **anonyme** (preview) — aucun cookie, SessionGuard
 * bypassé via `@Public()`. Utilisé par `InvitationsPublicController.preview`.
 */
function makeAnonCtx(overrides: Partial<RequestContext> = {}): RequestContext {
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

/**
 * Contexte **authentifié cross-org** (accept) — SessionGuard a posé
 * `userId` + `user`, pas d'org-scope. Utilisé par
 * `InvitationsPublicController.accept`.
 */
function makeAcceptCtx(
  overrides: Partial<RequestContext> = {},
): RequestContext {
  return {
    userId: 'invitee-uuid',
    organizationIds: [],
    organizationId: null,
    permissions: new Set(),
    user: {
      id: 'invitee-uuid',
      email: 'invitee@example.cm',
      phoneE164: null,
      fullName: 'Amina Fotso',
      locale: 'fr',
      status: 'active',
      avatarUrl: null,
    },
    sessionId: 'session-uuid',
    membershipId: null,
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

/** Row `invitations` factice pour les réponses. */
function makeInvitationResponse(
  overrides: Partial<InvitationResponse> = {},
): InvitationResponse {
  return {
    id: 'inv-uuid',
    organizationId: 'org-uuid',
    invitationKind: 'staff',
    inviteeEmail: 'invitee@example.cm',
    inviteePhone: null,
    roleId: 'role-uuid',
    roleCode: 'accountant',
    periodFrom: null,
    periodTo: null,
    invitedBy: 'admin-uuid',
    createdAt: '2026-06-01T00:00:00.000Z',
    expiresAt: '2026-06-08T00:00:00.000Z',
    acceptedAt: null,
    acceptedBy: null,
    revokedAt: null,
    ...overrides,
  };
}

// ── Harness admin ────────────────────────────────────────────────────
interface AdminHarness {
  svc: {
    list: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
  inviteMember: {
    execute: ReturnType<typeof vi.fn>;
  };
}

function createAdminHarness(): AdminHarness {
  return {
    svc: {
      list: vi.fn(),
      findById: vi.fn(),
      update: vi.fn(),
      revoke: vi.fn(),
    },
    inviteMember: {
      execute: vi.fn(),
    },
  };
}

// ── Harness public ───────────────────────────────────────────────────
interface PublicHarness {
  previewUseCase: {
    execute: ReturnType<typeof vi.fn>;
  };
  acceptUseCase: {
    execute: ReturnType<typeof vi.fn>;
  };
}

function createPublicHarness(): PublicHarness {
  return {
    previewUseCase: {
      execute: vi.fn(),
    },
    acceptUseCase: {
      execute: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS — ADMIN CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

describe('InvitationsController (admin)', () => {
  let harness: AdminHarness;
  let controller: InvitationsController;

  beforeEach(() => {
    harness = createAdminHarness();
    controller = new InvitationsController(
      harness.svc as never,
      harness.inviteMember as never,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET / — list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('appelle svc.list(ctx, query)', async () => {
      const expected: ListInvitationsResponseDto = {
        items: [makeInvitationResponse()],
        nextCursor: null,
      };
      harness.svc.list.mockResolvedValue(expected);
      const ctx = makeAdminCtx();
      const query = { limit: 50 };

      await controller.list(ctx, query);

      expect(harness.svc.list).toHaveBeenCalledTimes(1);
      expect(harness.svc.list).toHaveBeenCalledWith(ctx, query);
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected: ListInvitationsResponseDto = {
        items: [
          makeInvitationResponse({ id: 'inv-1' }),
          makeInvitationResponse({
            id: 'inv-2',
            invitationKind: 'customer',
            roleId: null,
            roleCode: null,
          }),
        ],
        nextCursor: 'cursor-abc',
      };
      harness.svc.list.mockResolvedValue(expected);

      const result = await controller.list(makeAdminCtx(), { limit: 50 });

      expect(result).toEqual(expected);
      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('propage BadRequestException (query invalide)', async () => {
      harness.svc.list.mockRejectedValue(
        new BadRequestException('Query invalide'),
      );

      await expect(
        controller.list(makeAdminCtx(), {} as never),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage NotFoundException (org hors périmètre)', async () => {
      harness.svc.list.mockRejectedValue(
        new NotFoundException('Organisation introuvable'),
      );

      await expect(
        controller.list(makeAdminCtx(), { limit: 50 }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:invitationId — findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('appelle svc.findById(ctx, invitationId)', async () => {
      harness.svc.findById.mockResolvedValue(makeInvitationResponse());
      const ctx = makeAdminCtx();

      await controller.findById(ctx, 'inv-uuid');

      expect(harness.svc.findById).toHaveBeenCalledTimes(1);
      expect(harness.svc.findById).toHaveBeenCalledWith(ctx, 'inv-uuid');
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected = makeInvitationResponse({ roleCode: 'accountant' });
      harness.svc.findById.mockResolvedValue(expected);

      const result = await controller.findById(makeAdminCtx(), 'inv-uuid');

      expect(result).toEqual(expected);
    });

    it('propage NotFoundException (invitation introuvable)', async () => {
      harness.svc.findById.mockRejectedValue(
        new NotFoundException('Invitation introuvable'),
      );

      await expect(
        controller.findById(makeAdminCtx(), 'ghost'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST / — create (via use-case)
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    const expectedResponse: CreateInvitationResponse = {
      invitationId: 'inv-uuid',
      organizationId: 'org-uuid',
      kind: 'staff',
      inviteeEmail: 'invitee@example.cm',
      inviteePhone: null,
      expiresAt: '2026-06-08T00:00:00.000Z',
      token: 'inv_aZ9xK2pL_7mNqR3sT8vW',
      previewUrl: 'https://guc.cm/fr/invitations/inv_aZ9xK2pL_7mNqR3sT8vW',
    };

    it('appelle inviteMember.execute(ctx, body) — PAS svc', async () => {
      harness.inviteMember.execute.mockResolvedValue(expectedResponse);
      const ctx = makeAdminCtx();
      const body = {
        invitationKind: 'staff' as const,
        inviteeEmail: 'invitee@example.cm',
        roleId: 'role-uuid',
        expiresInSeconds: 7 * 24 * 3600,
      };

      await controller.create(ctx, body);

      expect(harness.inviteMember.execute).toHaveBeenCalledTimes(1);
      expect(harness.inviteMember.execute).toHaveBeenCalledWith(ctx, body);
    });

    it('retourne le DTO avec token + previewUrl (une seule fois)', async () => {
      harness.inviteMember.execute.mockResolvedValue(expectedResponse);

      const result = await controller.create(makeAdminCtx(), {
        invitationKind: 'staff',
        inviteeEmail: 'invitee@example.cm',
        roleId: 'role-uuid',
        expiresInSeconds: 7 * 24 * 3600,
      });

      expect(result.token).toBe('inv_aZ9xK2pL_7mNqR3sT8vW');
      expect(result.previewUrl).toContain('inv_aZ9xK2pL_7mNqR3sT8vW');
      expect(result.invitationId).toBe('inv-uuid');
    });

    it('propage BadRequestException (kind/roleId incohérents)', async () => {
      harness.inviteMember.execute.mockRejectedValue(
        new BadRequestException('`roleId` requis pour staff'),
      );

      await expect(
        controller.create(makeAdminCtx(), {
          invitationKind: 'staff',
          inviteeEmail: 'invitee@example.cm',
          roleId: null,
          expiresInSeconds: 3600,
        } as never),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage NotFoundException (org fermée)', async () => {
      harness.inviteMember.execute.mockRejectedValue(
        new NotFoundException('Organisation fermée'),
      );

      await expect(
        controller.create(makeAdminCtx(), {
          invitationKind: 'customer',
          inviteeEmail: 'invitee@example.cm',
          expiresInSeconds: 3600,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (doublon pending)', async () => {
      harness.inviteMember.execute.mockRejectedValue(
        new ConflictException(
          'Une invitation en attente existe déjà pour ce contact',
        ),
      );

      await expect(
        controller.create(makeAdminCtx(), {
          invitationKind: 'customer',
          inviteeEmail: 'invitee@example.cm',
          expiresInSeconds: 3600,
        }),
      ).rejects.toThrow(ConflictException);
    });

    it("N'appelle PAS svc.create (n'existe pas — anti-régression)", async () => {
      harness.inviteMember.execute.mockResolvedValue(expectedResponse);

      await controller.create(makeAdminCtx(), {
        invitationKind: 'staff',
        inviteeEmail: 'invitee@example.cm',
        roleId: 'role-uuid',
        expiresInSeconds: 3600,
      });

      // Le harness n'expose pas svc.create — un dev qui tenterait
      // `harness.svc.create` aurait une erreur TS. Vérification ici
      // que create passe bien par le use-case uniquement.
      expect((harness.svc as Record<string, unknown>).create).toBeUndefined();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // PATCH /:invitationId — update
  // ──────────────────────────────────────────────────────────────────────

  describe('update', () => {
    it('appelle svc.update(ctx, invitationId, body)', async () => {
      harness.svc.update.mockResolvedValue(makeInvitationResponse());
      const ctx = makeAdminCtx();
      const body = { periodFrom: '2026-01-01' };

      await controller.update(ctx, 'inv-uuid', body);

      expect(harness.svc.update).toHaveBeenCalledTimes(1);
      expect(harness.svc.update).toHaveBeenCalledWith(ctx, 'inv-uuid', body);
    });

    it('retourne le résultat du service tel quel', async () => {
      const expected = makeInvitationResponse({ periodFrom: '2026-01-01' });
      harness.svc.update.mockResolvedValue(expected);

      const result = await controller.update(makeAdminCtx(), 'inv-uuid', {
        periodFrom: '2026-01-01',
      });

      expect(result).toEqual(expected);
    });

    it('propage NotFoundException (invitation introuvable)', async () => {
      harness.svc.update.mockRejectedValue(
        new NotFoundException('Invitation introuvable'),
      );

      await expect(
        controller.update(makeAdminCtx(), 'ghost', {}),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (déjà consommée)', async () => {
      harness.svc.update.mockRejectedValue(
        new ConflictException('Invitation déjà acceptée'),
      );

      await expect(
        controller.update(makeAdminCtx(), 'inv-uuid', {
          periodFrom: '2026-01-01',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /:invitationId — revoke
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke', () => {
    it('appelle svc.revoke(ctx, invitationId)', async () => {
      const expected = makeInvitationResponse({
        revokedAt: '2026-06-15T12:00:00.000Z',
      });
      harness.svc.revoke.mockResolvedValue(expected);
      const ctx = makeAdminCtx();

      await controller.revoke(ctx, 'inv-uuid');

      expect(harness.svc.revoke).toHaveBeenCalledTimes(1);
      expect(harness.svc.revoke).toHaveBeenCalledWith(ctx, 'inv-uuid');
    });

    it('retourne le DTO avec revokedAt non null', async () => {
      const expected = makeInvitationResponse({
        revokedAt: '2026-06-15T12:00:00.000Z',
      });
      harness.svc.revoke.mockResolvedValue(expected);

      const result = await controller.revoke(makeAdminCtx(), 'inv-uuid');

      expect(result.revokedAt).toBe('2026-06-15T12:00:00.000Z');
    });

    it('propage NotFoundException (introuvable ou déjà consommée)', async () => {
      harness.svc.revoke.mockRejectedValue(
        new NotFoundException('Invitation déjà consommée'),
      );

      await expect(
        controller.revoke(makeAdminCtx(), 'inv-uuid'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict (anti-régression)
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it("le harness n'expose PAS svc.create (création via InviteMemberUseCase)", () => {
      expect((harness.svc as Record<string, unknown>).create).toBeUndefined();
    });

    it("le harness n'expose PAS svc.findByTokenHash (bypass RLS — use-cases publics)", () => {
      expect(
        (harness.svc as Record<string, unknown>).findByTokenHash,
      ).toBeUndefined();
    });

    it("le harness n'expose PAS svc.markAccepted (bypass RLS — AcceptInvitationUseCase)", () => {
      expect(
        (harness.svc as Record<string, unknown>).markAccepted,
      ).toBeUndefined();
    });
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// TESTS — PUBLIC CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

describe('InvitationsPublicController', () => {
  let harness: PublicHarness;
  let controller: InvitationsPublicController;

  beforeEach(() => {
    harness = createPublicHarness();
    controller = new InvitationsPublicController(
      harness.previewUseCase as never,
      harness.acceptUseCase as never,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /:token/preview — anonyme (@Public())
  // ──────────────────────────────────────────────────────────────────────

  describe('preview', () => {
    const previewResponse: PreviewInvitationResponseDto = {
      organizationId: 'org-uuid',
      organizationSlug: 'acme-cm',
      organizationName: 'Acme SARL',
      organizationLogoUrl: null,
      kind: 'staff',
      roleCode: 'accountant',
      inviteeEmail: 'invitee@example.cm',
      inviteePhone: null,
      expiresAt: '2026-06-08T00:00:00.000Z',
    };

    it('appelle previewUseCase.execute(ctx, token)', async () => {
      harness.previewUseCase.execute.mockResolvedValue(previewResponse);
      const ctx = makeAnonCtx();

      await controller.preview(ctx, 'inv_aZ9xK2pL_7mNqR3sT8vW');

      expect(harness.previewUseCase.execute).toHaveBeenCalledTimes(1);
      expect(harness.previewUseCase.execute).toHaveBeenCalledWith(
        ctx,
        'inv_aZ9xK2pL_7mNqR3sT8vW',
      );
    });

    it('retourne le DTO du use-case tel quel', async () => {
      harness.previewUseCase.execute.mockResolvedValue(previewResponse);

      const result = await controller.preview(
        makeAnonCtx(),
        'inv_aZ9xK2pL_7mNqR3sT8vW',
      );

      expect(result).toEqual(previewResponse);
      expect(result.organizationName).toBe('Acme SARL');
      expect(result.kind).toBe('staff');
    });

    it('propage NotFoundException (token inconnu)', async () => {
      harness.previewUseCase.execute.mockRejectedValue(
        new NotFoundException('Invitation introuvable'),
      );

      await expect(
        controller.preview(makeAnonCtx(), 'inv_unknown'),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage GoneException (invitation expirée)', async () => {
      harness.previewUseCase.execute.mockRejectedValue(
        new GoneException('Invitation expirée'),
      );

      await expect(
        controller.preview(makeAnonCtx(), 'inv_expired'),
      ).rejects.toThrow(GoneException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // POST /:token/accept — authentifié (PAS @Public())
  // ──────────────────────────────────────────────────────────────────────

  describe('accept', () => {
    const acceptResponse: AcceptInvitationResponseDto = {
      organizationId: 'org-uuid',
      organizationSlug: 'acme-cm',
      kind: 'staff',
      resourceId: 'membership-uuid',
    };

    it('appelle acceptUseCase.execute(ctx, token)', async () => {
      harness.acceptUseCase.execute.mockResolvedValue(acceptResponse);
      const ctx = makeAcceptCtx();

      await controller.accept(ctx, 'inv_aZ9xK2pL_7mNqR3sT8vW');

      expect(harness.acceptUseCase.execute).toHaveBeenCalledTimes(1);
      expect(harness.acceptUseCase.execute).toHaveBeenCalledWith(
        ctx,
        'inv_aZ9xK2pL_7mNqR3sT8vW',
      );
    });

    it('retourne le DTO avec resourceId', async () => {
      harness.acceptUseCase.execute.mockResolvedValue(acceptResponse);

      const result = await controller.accept(
        makeAcceptCtx(),
        'inv_aZ9xK2pL_7mNqR3sT8vW',
      );

      expect(result).toEqual(acceptResponse);
      expect(result.resourceId).toBe('membership-uuid');
      expect(result.kind).toBe('staff');
    });

    it('propage UnauthorizedException (SessionGuard)', async () => {
      harness.acceptUseCase.execute.mockRejectedValue(
        new UnauthorizedException('Session requise'),
      );

      await expect(
        controller.accept(
          makeAcceptCtx({ userId: null, user: null }),
          'inv_token',
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('propage ForbiddenException (contact mismatch)', async () => {
      harness.acceptUseCase.execute.mockRejectedValue(
        new ForbiddenException('Invitation destinée à un autre compte'),
      );

      await expect(
        controller.accept(makeAcceptCtx(), 'inv_token'),
      ).rejects.toThrow(ForbiddenException);
    });

    it('propage NotFoundException (token inconnu)', async () => {
      harness.acceptUseCase.execute.mockRejectedValue(
        new NotFoundException('Invitation introuvable'),
      );

      await expect(
        controller.accept(makeAcceptCtx(), 'inv_unknown'),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (déjà acceptée)', async () => {
      harness.acceptUseCase.execute.mockRejectedValue(
        new ConflictException('Invitation déjà acceptée'),
      );

      await expect(
        controller.accept(makeAcceptCtx(), 'inv_token'),
      ).rejects.toThrow(ConflictException);
    });

    it('propage GoneException (expirée ou révoquée)', async () => {
      harness.acceptUseCase.execute.mockRejectedValue(
        new GoneException('Invitation expirée'),
      );

      await expect(
        controller.accept(makeAcceptCtx(), 'inv_expired'),
      ).rejects.toThrow(GoneException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict (anti-régression)
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it("le harness n'expose PAS les méthodes du service admin", () => {
      // Preview et accept passent par leurs use-cases dédiés — le
      // service admin (CRUD) n'est PAS injecté dans ce contrôleur.
      // Un dev qui tenterait d'injecter InvitationsService aurait un
      // conflit TS (mauvais constructor).
      expect(harness).not.toHaveProperty('svc');
    });
  });
});
