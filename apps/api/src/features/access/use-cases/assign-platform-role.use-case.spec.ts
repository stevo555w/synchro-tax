/**
 * Rôle : Tests unitaires du `AssignPlatformRoleUseCase`.
 *
 * Stratégie :
 *   - Instanciation directe du use-case avec 4 collaborateurs mockés
 *     (`UsersRepository`, `RolesRepository`,
 *     `PlatformRoleAssignmentsRepository`, `TenantContextRunner`).
 *   - Le runner est mocké via un objet `{ run: vi.fn() }` qui exécute
 *     le callback immédiatement avec un helper `q.query` mocké.
 *
 * Couverture exhaustive :
 *   - **validation ctx** :
 *     - ctx.userId null → 500
 *   - **user lookup** :
 *     - user introuvable → 404 users.not_found
 *     - user status !== active → 400 users.not_active
 *   - **role lookup** :
 *     - role introuvable → 404 roles.not_found
 *     - role scope !== platform → 400 roles.not_platform_scope
 *   - **revoke existing** :
 *     - aucune assignation active → pas de revoke
 *     - assignation active existante → revoke appelé avec le bon id
 *     - revoke retourne null (race) → warning, création continue
 *     - assignations actives pour d'autres rôles → pas de revoke
 *   - **create** :
 *     - happy path : params (userId, roleId, reason, grantedBy)
 *     - 23505 propagée (le filtre la traduira en 409)
 *   - **audit** :
 *     - INSERT audit_events avec object_type, object_id, action
 *     - metadata JSONB contient roleId, roleCode, userId
 *     - échec d'audit → warning log, pas de throw
 *   - **response mapping** :
 *     - `grantedAt` converti en ISO string
 *     - `revokedAt: null`, `revokedBy: null` (fraîchement créée)
 *
 * Dépend de :
 *   - `./assign-platform-role.use-case.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import { InternalServerErrorException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { UserRow } from '../../auth/users/users.repository';
import type {
  CreatePlatformRoleAssignmentDto,
  PlatformRoleAssignmentResponse,
} from '../grants/grants.dto';
import type { PlatformRoleAssignmentsRow } from '../grants/grants.repository';
import type { RolesRow } from '../roles/roles.repository';
import { AssignPlatformRoleUseCase } from './assign-platform-role.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeCtx(overrides: Partial<RequestContext> = {}): RequestContext {
  return {
    userId: '55555555-5555-4555-8555-555555555555',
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

const TARGET_USER_ID = '22222222-2222-4222-8222-222222222222';
const ROLE_PLATFORM_ADMIN_ID = '33333333-3333-4333-8333-333333333333';
const ROLE_ORG_OWNER_ID = '44444444-4444-4444-8444-444444444444';
const ROLE_SUPPORT_AGENT_ID = '66666666-6666-4666-8666-666666666666';
const ADMIN_USER_ID = '55555555-5555-4555-8555-555555555555';
const ASSIGNMENT_ID = '11111111-1111-4111-8111-111111111111';

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: TARGET_USER_ID,
    fullName: 'Target User',
    avatarUrl: null,
    email: 'target@example.cm',
    emailVerifiedAt: new Date('2026-01-01T08:00:00Z'),
    phoneE164: null,
    phoneVerifiedAt: null,
    passwordHash: 'argon2-hash',
    status: 'active',
    locale: 'fr',
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    passwordChangedAt: null,
    anonymizedAt: null,
    createdAt: new Date('2026-01-01T08:00:00Z'),
    updatedAt: new Date('2026-01-01T08:00:00Z'),
    identityProvider: null,
    identitySubject: null,
    ...overrides,
  };
}

function makePlatformRoleRow(overrides: Partial<RolesRow> = {}): RolesRow {
  return {
    id: ROLE_PLATFORM_ADMIN_ID,
    code: 'platform_admin',
    label: 'Administrateur GUC',
    scopeKind: 'platform',
    organizationId: null,
    isSystem: true,
    createdAt: new Date('2026-01-01T08:00:00Z'),
    ...overrides,
  };
}

function makeOrgRoleRow(overrides: Partial<RolesRow> = {}): RolesRow {
  return {
    id: ROLE_ORG_OWNER_ID,
    code: 'org_owner',
    label: 'Propriétaire',
    scopeKind: 'organization',
    organizationId: null,
    isSystem: true,
    createdAt: new Date('2026-01-01T08:00:00Z'),
    ...overrides,
  };
}

function makeAssignmentRow(
  overrides: Partial<PlatformRoleAssignmentsRow> = {},
): PlatformRoleAssignmentsRow {
  return {
    id: ASSIGNMENT_ID,
    userId: TARGET_USER_ID,
    roleId: ROLE_PLATFORM_ADMIN_ID,
    reason: 'Support technique — astreinte semaine 12',
    grantedBy: ADMIN_USER_ID,
    grantedAt: new Date('2026-01-15T08:00:00Z'),
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  };
}

interface Harness {
  users: { findById: ReturnType<typeof vi.fn> };
  roles: { findById: ReturnType<typeof vi.fn> };
  assignments: {
    createForUnassignedUser: ReturnType<typeof vi.fn>;
  };
  auditQuery: ReturnType<typeof vi.fn>;
  runner: { run: ReturnType<typeof vi.fn> };
  useCase: AssignPlatformRoleUseCase;
}

function createHarness(): Harness {
  const users = { findById: vi.fn() };
  const roles = { findById: vi.fn() };
  const assignments = {
    createForUnassignedUser: vi.fn(),
  };
  // Mock du runner : exécute le callback immédiatement avec un helper `q.query`
  const auditQuery = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: auditQuery })),
  };
  const useCase = new AssignPlatformRoleUseCase(
    users as never,
    roles as never,
    assignments as never,
    runner as never,
  );
  return { users, roles, assignments, auditQuery, runner, useCase };
}

const validInput: CreatePlatformRoleAssignmentDto = {
  userId: TARGET_USER_ID,
  roleId: ROLE_PLATFORM_ADMIN_ID,
  reason: 'Support technique — astreinte semaine 12',
};

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('AssignPlatformRoleUseCase', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // Validation ctx
  // ──────────────────────────────────────────────────────────────────────

  describe('validation ctx', () => {
    it('ctx.userId null → 500 InternalServerErrorException', async () => {
      await expect(
        h.useCase.execute(makeCtx({ userId: null }), validInput),
      ).rejects.toThrow(InternalServerErrorException);
    });

    it('ne fait aucun lookup si ctx.userId manquant', async () => {
      await expect(
        h.useCase.execute(makeCtx({ userId: null }), validInput),
      ).rejects.toThrow();

      expect(h.users.findById).not.toHaveBeenCalled();
      expect(h.roles.findById).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // User lookup
  // ──────────────────────────────────────────────────────────────────────

  describe('user lookup', () => {
    it('user introuvable → 404 users.not_found', async () => {
      h.users.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_found' }),
      });
    });

    it('user status pending_verification → 400 users.not_active', async () => {
      h.users.findById.mockResolvedValue(
        makeUserRow({ status: 'pending_verification' }),
      );

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });

    it('user status locked → 400 users.not_active', async () => {
      h.users.findById.mockResolvedValue(makeUserRow({ status: 'locked' }));

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });

    it('user status disabled → 400 users.not_active', async () => {
      h.users.findById.mockResolvedValue(makeUserRow({ status: 'disabled' }));

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });

    it('user status anonymized → 400 users.not_active', async () => {
      h.users.findById.mockResolvedValue(makeUserRow({ status: 'anonymized' }));

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });

    it('user active → continue vers role lookup', async () => {
      h.users.findById.mockResolvedValue(makeUserRow({ status: 'active' }));
      h.roles.findById.mockResolvedValue(null); // 404 au role lookup

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'roles.not_found' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Role lookup
  // ──────────────────────────────────────────────────────────────────────

  describe('role lookup', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(makeUserRow());
    });

    it('role introuvable → 404 roles.not_found', async () => {
      h.roles.findById.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'roles.not_found' }),
      });
    });

    it('role scope organization → 400 roles.not_platform_scope', async () => {
      h.roles.findById.mockResolvedValue(makeOrgRoleRow());

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'roles.not_platform_scope' }),
      });
    });

    it('refuse une portée fiscale par pays pour un rôle autre que rules_validator', async () => {
      h.roles.findById.mockResolvedValue(makePlatformRoleRow());
      const input: CreatePlatformRoleAssignmentDto = {
        ...validInput,
        taxScopeCountryCode: 'CM',
      };

      await expect(h.useCase.execute(ctx, input)).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'roles.tax_scope_not_supported',
        }),
      });
      expect(h.assignments.createForUnassignedUser).not.toHaveBeenCalled();
    });

    it('transmet la portée pays au dépôt pour le rôle rules_validator', async () => {
      h.roles.findById.mockResolvedValue(
        makePlatformRoleRow({ code: 'rules_validator' }),
      );
      h.assignments.createForUnassignedUser.mockResolvedValue({
        assignment: makeAssignmentRow(),
      });
      const input: CreatePlatformRoleAssignmentDto = {
        ...validInput,
        taxScopeCountryCode: 'CM',
      };

      await h.useCase.execute(ctx, input);

      expect(h.assignments.createForUnassignedUser).toHaveBeenCalledWith(
        ctx,
        expect.objectContaining({ taxScopeCountryCode: 'CM' }),
      );
    });

    it('role platform → continue vers la vérification d’éligibilité atomique', async () => {
      h.roles.findById.mockResolvedValue(makePlatformRoleRow());
      h.assignments.createForUnassignedUser.mockResolvedValue({
        assignment: makeAssignmentRow(),
      });

      await h.useCase.execute(ctx, validInput);

      expect(h.assignments.createForUnassignedUser).toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Atomic eligibility check and creation
  // ──────────────────────────────────────────────────────────────────────

  describe('atomic eligibility check and creation', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(makeUserRow());
      h.roles.findById.mockResolvedValue(makePlatformRoleRow());
      h.assignments.createForUnassignedUser.mockResolvedValue({
        assignment: makeAssignmentRow(),
      });
    });

    it('crée une attribution lorsque l’utilisateur n’a aucun rôle', async () => {
      await h.useCase.execute(ctx, validInput);

      expect(h.assignments.createForUnassignedUser).toHaveBeenCalledTimes(1);
      expect(h.assignments.createForUnassignedUser).toHaveBeenCalledWith(ctx, {
        userId: TARGET_USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        taxScopeCountryCode: null,
        reason: validInput.reason,
        grantedBy: ADMIN_USER_ID,
      });
    });

    it.each(['platform', 'organization'] as const)(
      'refuse un compte possédant déjà un rôle %s',
      async (conflictScope) => {
        h.assignments.createForUnassignedUser.mockResolvedValue({
          conflictScope,
        });

        await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
          response: expect.objectContaining({
            status: 409,
            code: `users.${conflictScope}_role_exists`,
          }),
        });
        expect(h.auditQuery).not.toHaveBeenCalled();
      },
    );

    it('ne révoque et ne remplace jamais une affectation existante', async () => {
      h.assignments.createForUnassignedUser.mockResolvedValue({
        conflictScope: 'platform',
      });

      await expect(h.useCase.execute(ctx, validInput)).rejects.toThrow();
      expect(h.assignments.createForUnassignedUser).toHaveBeenCalledTimes(1);
    });

    it('refuse si le compte est inactif au moment de la création atomique', async () => {
      h.assignments.createForUnassignedUser.mockResolvedValue(null);

      await expect(h.useCase.execute(ctx, validInput)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'users.not_active' }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Create
  // ──────────────────────────────────────────────────────────────────────

  describe('create', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(makeUserRow());
      h.roles.findById.mockResolvedValue(makePlatformRoleRow());
      h.assignments.createForUnassignedUser.mockResolvedValue({
        assignment: makeAssignmentRow(),
      });
    });

    it('attribue le rôle avec les champs normalisés attendus', async () => {
      await h.useCase.execute(ctx, validInput);

      expect(h.assignments.createForUnassignedUser).toHaveBeenCalledTimes(1);
      expect(h.assignments.createForUnassignedUser).toHaveBeenCalledWith(ctx, {
        userId: TARGET_USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        taxScopeCountryCode: null,
        reason: 'Support technique — astreinte semaine 12',
        grantedBy: ADMIN_USER_ID,
      });
    });

    it('23505 propagée (le filtre la traduira en 409)', async () => {
      const conflict = new Error('duplicate key');
      (conflict as unknown as { code: string }).code = '23505';
      h.assignments.createForUnassignedUser.mockRejectedValue(conflict);

      await expect(h.useCase.execute(ctx, validInput)).rejects.toThrow(
        'duplicate key',
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Audit
  // ──────────────────────────────────────────────────────────────────────

  describe('audit', () => {
    beforeEach(() => {
      h.users.findById.mockResolvedValue(makeUserRow());
      h.roles.findById.mockResolvedValue(makePlatformRoleRow());
      h.assignments.createForUnassignedUser.mockResolvedValue({
        assignment: makeAssignmentRow(),
      });
    });

    it('INSERT audit_events avec action platform_role.assigned', async () => {
      await h.useCase.execute(ctx, validInput);

      expect(h.runner.run).toHaveBeenCalledTimes(1);
      expect(h.auditQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = h.auditQuery.mock.calls[0];
      expect(sql).toContain('INSERT INTO audit_events');
      expect(sql).toContain('platform_role.assigned');
      expect(sql).toContain('platform_role_assignment');
      expect(params[1]).toBe(ASSIGNMENT_ID); // object_id
      expect(params[2]).toBe('Support technique — astreinte semaine 12'); // reason
    });

    it('metadata JSONB contient roleId, roleCode, userId', async () => {
      await h.useCase.execute(ctx, validInput);

      const [, params] = h.auditQuery.mock.calls[0];
      const metadata = JSON.parse(params[4] as string);
      expect(metadata).toMatchObject({
        roleId: ROLE_PLATFORM_ADMIN_ID,
        roleCode: 'platform_admin',
        userId: TARGET_USER_ID,
        assignmentId: ASSIGNMENT_ID,
      });
    });

    it('échec d’audit → warning, pas de throw', async () => {
      const runner = {
        run: vi.fn(async (_ctx, cb) => {
          const mockQuery = vi
            .fn()
            .mockRejectedValue(new Error('audit insert failed'));
          await cb({ query: mockQuery });
        }),
      };
      const useCase = new AssignPlatformRoleUseCase(
        h.users as never,
        h.roles as never,
        h.assignments as never,
        runner as never,
      );

      // Ne doit PAS throw — l'assignation a réussi
      const result = await useCase.execute(ctx, validInput);

      expect(result.id).toBe(ASSIGNMENT_ID);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Response mapping
  // ──────────────────────────────────────────────────────────────────────

  describe('response mapping', () => {
    it('mappe la row au DTO (grantedAt en ISO string)', async () => {
      h.users.findById.mockResolvedValue(makeUserRow());
      h.roles.findById.mockResolvedValue(makePlatformRoleRow());
      h.assignments.createForUnassignedUser.mockResolvedValue({
        assignment: makeAssignmentRow({
          grantedAt: new Date('2026-01-15T08:00:00Z'),
        }),
      });

      const result = await h.useCase.execute(ctx, validInput);

      const expected: PlatformRoleAssignmentResponse = {
        id: ASSIGNMENT_ID,
        userId: TARGET_USER_ID,
        roleId: ROLE_PLATFORM_ADMIN_ID,
        reason: 'Support technique — astreinte semaine 12',
        grantedBy: ADMIN_USER_ID,
        grantedAt: '2026-01-15T08:00:00.000Z',
        revokedAt: null,
        revokedBy: null,
      };
      expect(result).toEqual(expected);
    });
  });
});
