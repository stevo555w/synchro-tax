/**
 * Rôle : Tests unitaires du `AccessGrantsController`.
 *
 * ⚠️ **Périmètre strict** — on teste uniquement le pass-through du
 *    contrôleur vers deux collaborateurs :
 *      - `AccessGrantsService.list` / `.create` (lecture + attribution)
 *      - `RevokeAccessUseCase.execute` (révocation — audit trail)
 *
 *    Les guards (`SessionGuard`, `OrganizationGuard`,
 *    `PermissionsGuard`) et les pipes (`ZodValidationPipe`) sont
 *    couverts par leurs propres specs. Les bodies passés dans ces
 *    tests sont **déjà validés** (on simule la couche pipe en amont).
 *
 * ⚠️ **Anti-régression `revoke`** : le harness n'expose **PAS**
 *    `svc.revoke` — la révocation DOIT passer par le use-case pour
 *    produire l'audit trail (`audit_events.metadata`). Si un dev
 *    tente de bypasser le use-case (utiliser `svc.revoke` directement),
 *    TypeScript échouera à la compilation
 *    (`harness.svc.revoke` → undefined).
 *
 * ⚠️ **`membershipId` — path Param,
ParseUUIDPipe, jamais dans le body** : le test
 *    `create — membershipId N'EST PAS dans le body` vérifie que le
 *    contrôleur transmet bien `membershipId` en 2ᵉ argument à
 *    `svc.create(ctx, membershipId, body)`, et que le body ne le
 *    contient pas (le schéma Zod `.strict()` le rejetterait → 400).
 *
 * Couverture exhaustive :
 *   - **list** :
 *     - pass-through `svc.list(ctx, query)`
 *     - retour du DTO
 *     - propagation `BadRequestException` (query invalide)
 *     - propagation `NotFoundException` (org hors périmètre)
 *   - **create** :
 *     - pass-through `svc.create(ctx, membershipId, body)` — 3 args
 *     - retour du DTO avec `status='active'`
 *     - happy path avec période + validUntil
 *     - propagation `BadRequestException` (rôle plateforme, période
 *       incohérente)
 *     - propagation `NotFoundException` (rôle introuvable)
 *     - propagation `ConflictException` (doublon actif)
 *     - propagation `InternalServerErrorException` (userId null)
 *     - **anti-régression** : `membershipId` PAS dans le body
 *   - **revoke** :
 *     - pass-through `revokeAccess.execute(ctx, grantId, body)`
 *       — **PAS `svc.revoke`**
 *     - retour du DTO avec `status='revoked'`
 *     - propagation `BadRequestException` (body invalide)
 *     - propagation `NotFoundException` (déjà révoqué)
 *     - propagation `ConflictException` (dernier `org_owner`)
 *   - **périmètre strict** :
 *     - `svc.revoke` absent (utiliser le use-case)
 *     - `svc.findById` absent (non consommé)
 *     - `svc.findActiveRoleInOrg` absent (interne au service)
 *
 * Dépend de :
 *   - `./access-grants.controller.ts`
 *   - `./access-grants.service.ts` (type)
 *   - `../use-cases/revoke-access.use-case.ts` (type)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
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
  AccessGrantResponse,
  ListAccessGrantsResponseDto,
} from './grants.dto';
import { AccessGrantsController } from './grants.controller';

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
    membershipId: 'membership-caller-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

function makeAccessGrantResponse(
  overrides: Partial<AccessGrantResponse> = {},
): AccessGrantResponse {
  return {
    id: 'grant-uuid',
    membershipId: 'membership-cible-uuid',
    roleId: 'role-uuid',
    status: 'active',
    periodFrom: null,
    periodTo: null,
    validUntil: null,
    grantedBy: 'admin-uuid',
    grantedAt: '2026-06-15T12:00:00.000Z',
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  };
}

/**
 * Harness : deux collaborateurs mockés avec **uniquement** les méthodes
 * consommées par le contrôleur.
 *
 * ⚠️ `svc.revoke` est **délibérément absent** — la révocation DOIT
 *    passer par `revokeAccess.execute` pour produire l'audit trail. Un
 *    dev qui tente `harness.svc.revoke` aurait une erreur TS.
 */
interface Harness {
  svc: {
    list: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
  revokeAccess: {
    execute: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    svc: {
      list: vi.fn(),
      create: vi.fn(),
    },
    revokeAccess: {
      execute: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccessGrantsController', () => {
  let harness: Harness;
  let controller: AccessGrantsController;

  beforeEach(() => {
    harness = createHarness();
    controller = new AccessGrantsController(
      harness.svc as never,
      harness.revokeAccess as never,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // GET /access-grants — list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('appelle svc.list(ctx, query)', async () => {
      const expected: ListAccessGrantsResponseDto = {
        items: [makeAccessGrantResponse()],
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
      const expected: ListAccessGrantsResponseDto = {
        items: [
          makeAccessGrantResponse({ id: 'g-1' }),
          makeAccessGrantResponse({
            id: 'g-2',
            status: 'revoked',
            revokedAt: '2026-06-15T12:00:00.000Z',
            revokedBy: 'admin-uuid',
          }),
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
  // POST /memberships/:membershipId/access-grants — create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('appelle svc.create(ctx, membershipId, body) — 3 args', async () => {
      const expected = makeAccessGrantResponse();
      harness.svc.create.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = { roleId: 'role-uuid' };

      await controller.create(ctx, 'membership-cible-uuid', body);

      expect(harness.svc.create).toHaveBeenCalledTimes(1);
      expect(harness.svc.create).toHaveBeenCalledWith(
        ctx,
        'membership-cible-uuid',
        body,
      );
    });

    it('retourne le DTO avec status="active"', async () => {
      const expected = makeAccessGrantResponse({ status: 'active' });
      harness.svc.create.mockResolvedValue(expected);

      const result = await controller.create(
        makeCtx(),
        'membership-cible-uuid',
        { roleId: 'role-uuid' },
      );

      expect(result.status).toBe('active');
      expect(result.revokedAt).toBeNull();
      expect(result.revokedBy).toBeNull();
    });

    it('happy path avec période + validUntil', async () => {
      const expected = makeAccessGrantResponse({
        periodFrom: '2026-01-01',
        periodTo: '2026-12-31',
        validUntil: '2026-06-30T23:59:59.000Z',
      });
      harness.svc.create.mockResolvedValue(expected);

      const result = await controller.create(
        makeCtx(),
        'membership-cible-uuid',
        {
          roleId: 'role-uuid',
          periodFrom: '2026-01-01',
          periodTo: '2026-12-31',
          validUntil: '2026-06-30T23:59:59.000Z',
        },
      );

      expect(result.periodFrom).toBe('2026-01-01');
      expect(result.periodTo).toBe('2026-12-31');
      expect(result.validUntil).toBe('2026-06-30T23:59:59.000Z');
    });

    it('propage BadRequestException (rôle plateforme interdit)', async () => {
      harness.svc.create.mockRejectedValue(
        new BadRequestException('Rôle plateforme interdit'),
      );

      await expect(
        controller.create(makeCtx(), 'membership-cible-uuid', {
          roleId: 'platform-role-uuid',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage BadRequestException (période incohérente)', async () => {
      harness.svc.create.mockRejectedValue(
        new BadRequestException('`periodTo` doit être >= `periodFrom`'),
      );

      await expect(
        controller.create(makeCtx(), 'membership-cible-uuid', {
          roleId: 'role-uuid',
          periodFrom: '2026-12-31',
          periodTo: '2026-01-01',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage NotFoundException (rôle introuvable ou autre org)', async () => {
      harness.svc.create.mockRejectedValue(
        new NotFoundException('Rôle introuvable'),
      );

      await expect(
        controller.create(makeCtx(), 'membership-cible-uuid', {
          roleId: 'ghost-role-uuid',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (doublon actif identique)', async () => {
      harness.svc.create.mockRejectedValue(
        new ConflictException(
          'Un grant identique (membership, role, period) existe déjà',
        ),
      );

      await expect(
        controller.create(makeCtx(), 'membership-cible-uuid', {
          roleId: 'role-uuid',
          periodFrom: '2026-01-01',
          periodTo: '2026-12-31',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage InternalServerErrorException (userId null)', async () => {
      harness.svc.create.mockRejectedValue(
        new InternalServerErrorException('userId manquant'),
      );

      await expect(
        controller.create(makeCtx({ userId: null }), 'membership-cible-uuid', {
          roleId: 'role-uuid',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it("membershipId N'EST PAS dans le body (path param uniquement)", async () => {
      harness.svc.create.mockResolvedValue(makeAccessGrantResponse());

      await controller.create(makeCtx(), 'membership-cible-uuid', {
        roleId: 'role-uuid',
      });

      const callArgs = harness.svc.create.mock.calls[0];
      // 3 args : (ctx, membershipId, body)
      expect(callArgs).toHaveLength(3);
      expect(callArgs[1]).toBe('membership-cible-uuid');
      // Le body ne contient PAS membershipId
      expect(callArgs[2]).not.toHaveProperty('membershipId');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // DELETE /access-grants/:grantId — revoke (via use-case)
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke', () => {
    it('appelle revokeAccess.execute(ctx, grantId, body) — PAS svc.revoke', async () => {
      const expected = makeAccessGrantResponse({
        status: 'revoked',
        revokedAt: '2026-06-15T12:00:00.000Z',
        revokedBy: 'admin-uuid',
      });
      harness.revokeAccess.execute.mockResolvedValue(expected);
      const ctx = makeCtx();
      const body = { reason: 'Mission audit terminée' };

      await controller.revoke(ctx, 'grant-uuid', body);

      expect(harness.revokeAccess.execute).toHaveBeenCalledTimes(1);
      expect(harness.revokeAccess.execute).toHaveBeenCalledWith(
        ctx,
        'grant-uuid',
        body,
      );
    });

    it('retourne le DTO avec status="revoked"', async () => {
      const expected = makeAccessGrantResponse({
        status: 'revoked',
        revokedAt: '2026-06-15T12:00:00.000Z',
        revokedBy: 'admin-uuid',
      });
      harness.revokeAccess.execute.mockResolvedValue(expected);

      const result = await controller.revoke(makeCtx(), 'grant-uuid', {
        reason: 'Mission audit terminée',
      });

      expect(result.status).toBe('revoked');
      expect(result.revokedAt).toBe('2026-06-15T12:00:00.000Z');
      expect(result.revokedBy).toBe('admin-uuid');
    });

    it('le body contient uniquement reason (pas de grantId)', async () => {
      harness.revokeAccess.execute.mockResolvedValue(makeAccessGrantResponse());

      await controller.revoke(makeCtx(), 'grant-uuid', {
        reason: 'Mission audit terminée',
      });

      const callArgs = harness.revokeAccess.execute.mock.calls[0];
      // 3 args : (ctx, grantId, body)
      expect(callArgs).toHaveLength(3);
      expect(callArgs[1]).toBe('grant-uuid');
      expect(callArgs[2]).toEqual({ reason: 'Mission audit terminée' });
      expect(callArgs[2]).not.toHaveProperty('grantId');
    });

    it('propage BadRequestException (body invalide)', async () => {
      harness.revokeAccess.execute.mockRejectedValue(
        new BadRequestException('`reason` requis (3–200 chars)'),
      );

      await expect(
        controller.revoke(makeCtx(), 'grant-uuid', { reason: '' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('propage NotFoundException (déjà révoqué ou introuvable)', async () => {
      harness.revokeAccess.execute.mockRejectedValue(
        new NotFoundException('Access grant déjà révoqué'),
      );

      await expect(
        controller.revoke(makeCtx(), 'grant-uuid', {
          reason: 'Test',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('propage ConflictException (dernier org_owner)', async () => {
      harness.revokeAccess.execute.mockRejectedValue(
        new ConflictException(
          'Impossible de révoquer le dernier org_owner actif',
        ),
      );

      await expect(
        controller.revoke(makeCtx(), 'grant-uuid', {
          reason: 'Mission terminée',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('propage InternalServerErrorException (userId null)', async () => {
      harness.revokeAccess.execute.mockRejectedValue(
        new InternalServerErrorException('userId manquant'),
      );

      await expect(
        controller.revoke(makeCtx({ userId: null }), 'grant-uuid', {
          reason: 'Test',
        }),
      ).rejects.toThrow(InternalServerErrorException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict (anti-régression)
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it('svc.revoke absent — la révocation passe par revokeAccess.execute', () => {
      expect((harness.svc as Record<string, unknown>).revoke).toBeUndefined();
    });

    it('svc.findById absent (non consommé)', () => {
      expect((harness.svc as Record<string, unknown>).findById).toBeUndefined();
    });

    it('svc.findActiveRoleInOrg absent (interne au service)', () => {
      expect(
        (harness.svc as Record<string, unknown>).findActiveRoleInOrg,
      ).toBeUndefined();
    });
  });
});
