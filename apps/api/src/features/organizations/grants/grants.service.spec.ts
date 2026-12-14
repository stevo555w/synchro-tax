/**
 * Rôle : Tests unitaires de `AccessGrantsService`. Le
 * `AccessGrantsRepository` est mocké via `vi.fn()` — aucune connexion
 * DB, aucun réseau.
 *
 * ⚠️ **Périmètre strict — pas de `revoke`** : la révocation a été
 *    déplacée vers `RevokeAccessUseCase` (audit trail via
 *    `AuditInterceptor`). Ce service n'expose QUE `list` et `create`.
 *    La couverture de `revoke` vit dans
 *    `revoke-access.use-case.spec.ts`.
 *
 * ⚠️ **Anti-régression `revoke`** : le harness n'expose **PAS**
 *    `svc.revoke` — un dev qui tenterait d'utiliser `svc.revoke` aurait
 *    une erreur TS (méthode absente de `AccessGrantsService`).
 *
 * Couverture exhaustive :
 *   - **list** :
 *     - `requireOrgId` throws 500 si `organizationId` null
 *     - happy path : passe `(ctx, orgId, query)` au repo, mappe les
 *       rows en DTO, propage `nextCursor`
 *     - pagination : `nextCursor` null quand dernière page
 *     - vide : `items=[]`, `nextCursor=null`
 *   - **create** :
 *     - `requireOrgId` throws 500 si `organizationId` null
 *     - 500 si `userId` null (SessionGuard manquant)
 *     - **404** si `findActiveRoleInOrg` retourne null (rôle
 *       introuvable OU custom d'une autre org) — code
 *       `roles.not_found_or_wrong_scope`
 *     - **400** si `scopeKind='platform'` — code
 *       `grants.platform_role_forbidden`, `findActiveRoleInOrg`
 *       **appelé** avant le check
 *     - **400** si `periodTo < periodFrom` — code
 *       `grants.invalid_period`, **pas d'appel** à `repo.create`
 *     - **happy path minimal** : rôle org-scoped, sans période/validité
 *       → `repo.create` appelé avec `periodFrom=null`,
 *       `periodTo=null`, `validUntil=null`, `grantedBy=ctx.userId`
 *     - **happy path complet** : période + `validUntil` → `validUntil`
 *       converti en `Date` object (le repo attend `Date | null`)
 *     - `membershipId` transmis en 2ᵉ argument (path param, pas dans
 *       le DTO)
 *     - mappe correctement `AccessGrantsRow` → `AccessGrantResponse`
 *       (`validUntil`, `grantedAt`, `revokedAt` en ISO 8601)
 *
 * Dépend de :
 *   - `apps/api/src/features/organizations/access-grants/access-grants.service.ts`
 *   - `apps/api/src/features/organizations/access-grants/access-grants.repository.ts`
 *     (type seulement)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  BadRequestException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { AccessGrantsService } from './grants.service';
import type { AccessGrantsRow } from './grants.repository';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contexte tenant complet (org-scoped). Les tests qui veulent déclencher
 * `requireOrgId` ou la garde `userId` surchargent le champ concerné à
 * `null`.
 */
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

/** Row `access_grants` minimale. */
function makeGrantRow(
  overrides: Partial<AccessGrantsRow> = {},
): AccessGrantsRow {
  return {
    id: 'grant-uuid',
    membershipId: 'membership-cible-uuid',
    roleId: 'role-uuid',
    status: 'active',
    periodFrom: null,
    periodTo: null,
    validUntil: null,
    grantedBy: 'admin-uuid',
    grantedAt: new Date('2026-06-15T12:00:00Z'),
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  };
}

/**
 * Harness : `AccessGrantsRepository` mocké avec **uniquement** les
 * méthodes consommées par le service (`listByOrganization`, `create`,
 * `findActiveRoleInOrg`).
 *
 * ⚠️ `revoke` est **délibérément absent** — la révocation vit dans
 *    `RevokeAccessUseCase`. Un dev qui tenterait d'appeler
 *    `harness.repo.revoke` aurait une erreur TS.
 */
interface Harness {
  repo: {
    listByOrganization: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    findActiveRoleInOrg: ReturnType<typeof vi.fn>;
  };
}

function createHarness(): Harness {
  return {
    repo: {
      listByOrganization: vi.fn(),
      create: vi.fn(),
      findActiveRoleInOrg: vi.fn(),
    },
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AccessGrantsService', () => {
  let harness: Harness;
  let service: AccessGrantsService;

  beforeEach(() => {
    harness = createHarness();
    service = new AccessGrantsService(harness.repo as never);
  });

  // ──────────────────────────────────────────────────────────────────────
  // list — lecture paginée
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('requireOrgId : throws InternalServerErrorException si organizationId null', async () => {
      await expect(
        service.list(makeCtx({ organizationId: null }), { limit: 50 }),
      ).rejects.toThrow(InternalServerErrorException);
      expect(harness.repo.listByOrganization).not.toHaveBeenCalled();
    });

    it('appelle repo.listByOrganization(ctx, orgId, query)', async () => {
      harness.repo.listByOrganization.mockResolvedValue({
        rows: [makeGrantRow()],
        nextCursor: null,
      });
      const ctx = makeCtx();
      const query = { limit: 50 };

      await service.list(ctx, query);

      expect(harness.repo.listByOrganization).toHaveBeenCalledTimes(1);
      expect(harness.repo.listByOrganization).toHaveBeenCalledWith(
        ctx,
        'org-uuid',
        query,
      );
    });

    it('mappe les rows en DTO (dates Date → ISO 8601)', async () => {
      harness.repo.listByOrganization.mockResolvedValue({
        rows: [makeGrantRow()],
        nextCursor: null,
      });

      const result = await service.list(makeCtx(), { limit: 50 });

      expect(result.items).toHaveLength(1);
      expect(result.items[0].grantedAt).toBe('2026-06-15T12:00:00.000Z');
      expect(result.items[0].validUntil).toBeNull();
      expect(result.items[0].revokedAt).toBeNull();
      expect(result.items[0].revokedBy).toBeNull();
    });

    it('propage nextCursor tel quel', async () => {
      harness.repo.listByOrganization.mockResolvedValue({
        rows: [makeGrantRow()],
        nextCursor: 'cursor-abc',
      });

      const result = await service.list(makeCtx(), { limit: 50 });

      expect(result.nextCursor).toBe('cursor-abc');
    });

    it('vide → items=[] nextCursor=null', async () => {
      harness.repo.listByOrganization.mockResolvedValue({
        rows: [],
        nextCursor: null,
      });

      const result = await service.list(makeCtx(), { limit: 50 });

      expect(result.items).toEqual([]);
      expect(result.nextCursor).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // create — attribution
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    it('requireOrgId : throws 500 si organizationId null', async () => {
      await expect(
        service.create(makeCtx({ organizationId: null }), 'm-uuid', {
          roleId: 'role-uuid',
        }),
      ).rejects.toThrow(InternalServerErrorException);
      expect(harness.repo.findActiveRoleInOrg).not.toHaveBeenCalled();
    });

    it('500 si userId null (SessionGuard manquant)', async () => {
      await expect(
        service.create(makeCtx({ userId: null }), 'm-uuid', {
          roleId: 'role-uuid',
        }),
      ).rejects.toThrow(InternalServerErrorException);
      expect(harness.repo.findActiveRoleInOrg).not.toHaveBeenCalled();
    });

    it('404 si findActiveRoleInOrg retourne null (rôle introuvable ou autre org)', async () => {
      harness.repo.findActiveRoleInOrg.mockResolvedValue(null);

      await expect(
        service.create(makeCtx(), 'm-uuid', { roleId: 'ghost-role-uuid' }),
      ).rejects.toThrow(NotFoundException);
      expect(harness.repo.create).not.toHaveBeenCalled();
    });

    it('404 avec code roles.not_found_or_wrong_scope', async () => {
      harness.repo.findActiveRoleInOrg.mockResolvedValue(null);

      await expect(
        service.create(makeCtx(), 'm-uuid', { roleId: 'ghost-role-uuid' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'roles.not_found_or_wrong_scope',
        }),
      });
    });

    it('400 si scopeKind="platform" (rôle plateforme interdit)', async () => {
      harness.repo.findActiveRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'platform_admin',
        scopeKind: 'platform',
      });

      await expect(
        service.create(makeCtx(), 'm-uuid', { roleId: 'role-uuid' }),
      ).rejects.toThrow(BadRequestException);
      // Le check plateforme a lieu AVANT repo.create
      expect(harness.repo.create).not.toHaveBeenCalled();
    });

    it('400 avec code grants.platform_role_forbidden', async () => {
      harness.repo.findActiveRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'platform_admin',
        scopeKind: 'platform',
      });

      await expect(
        service.create(makeCtx(), 'm-uuid', { roleId: 'role-uuid' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'grants.platform_role_forbidden',
        }),
      });
    });

    it('400 si periodTo < periodFrom (défense après Zod)', async () => {
      harness.repo.findActiveRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });

      await expect(
        service.create(makeCtx(), 'm-uuid', {
          roleId: 'role-uuid',
          periodFrom: '2026-12-31',
          periodTo: '2026-01-01',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(harness.repo.create).not.toHaveBeenCalled();
    });

    it('400 avec code grants.invalid_period', async () => {
      harness.repo.findActiveRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });

      await expect(
        service.create(makeCtx(), 'm-uuid', {
          roleId: 'role-uuid',
          periodFrom: '2026-12-31',
          periodTo: '2026-01-01',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'grants.invalid_period',
        }),
      });
    });

    it('happy path minimal : sans période ni validUntil', async () => {
      harness.repo.findActiveRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });
      harness.repo.create.mockResolvedValue(makeGrantRow());

      const result = await service.create(makeCtx(), 'membership-cible-uuid', {
        roleId: 'role-uuid',
      });

      // Vérif args repo.create
      expect(harness.repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org-uuid' }),
        {
          membershipId: 'membership-cible-uuid',
          roleId: 'role-uuid',
          periodFrom: null,
          periodTo: null,
          validUntil: null,
          grantedBy: 'admin-uuid', // ← ctx.userId
        },
      );

      // Vérif DTO retourné
      expect(result.status).toBe('active');
      expect(result.membershipId).toBe('membership-cible-uuid');
      expect(result.grantedBy).toBe('admin-uuid');
    });

    it('happy path complet : période + validUntil converti en Date', async () => {
      harness.repo.findActiveRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });
      harness.repo.create.mockResolvedValue(
        makeGrantRow({
          periodFrom: '2026-01-01',
          periodTo: '2026-12-31',
          validUntil: new Date('2026-06-30T23:59:59Z'),
        }),
      );

      await service.create(makeCtx(), 'membership-cible-uuid', {
        roleId: 'role-uuid',
        periodFrom: '2026-01-01',
        periodTo: '2026-12-31',
        validUntil: '2026-06-30T23:59:59.000Z',
      });

      // Vérif conversion : string ISO → Date object
      const callArgs = harness.repo.create.mock.calls[0][1];
      expect(callArgs.periodFrom).toBe('2026-01-01');
      expect(callArgs.periodTo).toBe('2026-12-31');
      expect(callArgs.validUntil).toBeInstanceOf(Date);
      expect(callArgs.validUntil.toISOString()).toBe(
        '2026-06-30T23:59:59.000Z',
      );
    });

    it('`membershipId` transmis en 2ᵉ arg du service (path param, pas dans le DTO)', async () => {
      harness.repo.findActiveRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });
      harness.repo.create.mockResolvedValue(makeGrantRow());

      await service.create(makeCtx(), 'specific-membership-uuid', {
        roleId: 'role-uuid',
      });

      // Le membershipId passé au repo vient du 2ᵉ arg du service (path),
      // pas du DTO.
      const callArgs = harness.repo.create.mock.calls[0][1];
      expect(callArgs.membershipId).toBe('specific-membership-uuid');
    });

    it('mappe correctement `revokedAt` non null (edge case)', async () => {
      // Cas défensif : le repo ne devrait jamais retourner `revokedAt`
      // non null après un `create` (le grant est `active`), mais on
      // teste le mapping ISO.
      harness.repo.findActiveRoleInOrg.mockResolvedValue({
        id: 'role-uuid',
        code: 'accountant',
        scopeKind: 'organization',
      });
      harness.repo.create.mockResolvedValue(
        makeGrantRow({
          status: 'revoked',
          revokedAt: new Date('2026-06-15T14:00:00Z'),
          revokedBy: 'admin-uuid',
        }),
      );

      const result = await service.create(makeCtx(), 'm-uuid', {
        roleId: 'role-uuid',
      });

      expect(result.revokedAt).toBe('2026-06-15T14:00:00.000Z');
      expect(result.revokedBy).toBe('admin-uuid');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Périmètre strict — révocation déplacée vers le use-case
  // ──────────────────────────────────────────────────────────────────────

  describe('périmètre strict', () => {
    it("le harness n'expose PAS repo.revoke (révocation via RevokeAccessUseCase)", () => {
      expect((harness.repo as Record<string, unknown>).revoke).toBeUndefined();
    });

    it("le service n'expose PAS de méthode revoke (déplacée vers le use-case)", () => {
      expect(
        (service as unknown as Record<string, unknown>).revoke,
      ).toBeUndefined();
    });

    it("le harness n'expose PAS repo.findById (non consommé)", () => {
      expect(
        (harness.repo as Record<string, unknown>).findById,
      ).toBeUndefined();
    });
  });
});
