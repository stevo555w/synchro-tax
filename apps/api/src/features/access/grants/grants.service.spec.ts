/**
 * Rôle : Tests unitaires du `PlatformRoleAssignmentsService`.
 *
 * Périmètre :
 *   - `findById` : pass-through + 404
 *   - `list` : pass-through `{ items, nextCursor }` + vide OK
 *   - `revoke` : happy, 404, 409 already-revoked (pre-check), 409
 *     already-revoked (race), audit best-effort, `ctx.userId` requis
 *   - Anti-régression : le service n'expose PAS de `create`
 *     (délégué au use-case `AssignPlatformRoleUseCase`)
 *
 * Dépend de :
 *   - `./grants.service.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mock).
 */

import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  PlatformRoleAssignmentListRow,
  PlatformRoleAssignmentsRow,
} from './grants.repository';
import { PlatformRoleAssignmentsService } from './grants.service';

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

const ASSIGNMENT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const ROLE_ID = '33333333-3333-4333-8333-333333333333';
const ADMIN_ID = '55555555-5555-4555-8555-555555555555';

function makeActiveRow(
  overrides: Partial<PlatformRoleAssignmentsRow> = {},
): PlatformRoleAssignmentsRow {
  return {
    id: ASSIGNMENT_ID,
    userId: USER_ID,
    roleId: ROLE_ID,
    reason: 'Support technique — astreinte semaine 12',
    grantedBy: ADMIN_ID,
    grantedAt: new Date('2026-01-15T08:00:00Z'),
    revokedAt: null,
    revokedBy: null,
    ...overrides,
  };
}

function makeRevokedRow(
  overrides: Partial<PlatformRoleAssignmentsRow> = {},
): PlatformRoleAssignmentsRow {
  return makeActiveRow({
    revokedAt: new Date('2026-02-01T10:00:00Z'),
    revokedBy: ADMIN_ID,
    ...overrides,
  });
}

function makeListRow(
  overrides: Partial<PlatformRoleAssignmentListRow> = {},
): PlatformRoleAssignmentListRow {
  return {
    ...makeActiveRow(),
    userFullName: 'Amina Nguema',
    userEmail: 'amina@example.cm',
    roleCode: 'platform.admin',
    roleLabel: 'Administrateur GUC',
    grantedByFullName: 'Admin GUC',
    revokedByFullName: null,
    ...overrides,
  };
}

interface Harness {
  repo: {
    findById: ReturnType<typeof vi.fn>;
    list: ReturnType<typeof vi.fn>;
    revoke: ReturnType<typeof vi.fn>;
  };
  runner: { run: ReturnType<typeof vi.fn> };
  service: PlatformRoleAssignmentsService;
  auditQuery: ReturnType<typeof vi.fn>;
}

function createHarness(): Harness {
  const repo = {
    findById: vi.fn(),
    list: vi.fn(),
    revoke: vi.fn(),
  };
  const auditQuery = vi.fn().mockResolvedValue({ rows: [] });
  const runner = {
    run: vi.fn(async (_ctx, cb) => cb({ query: auditQuery })),
  };
  const service = new PlatformRoleAssignmentsService(
    repo as never,
    runner as never,
  );
  return { repo, runner, service, auditQuery };
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('PlatformRoleAssignmentsService', () => {
  let h: Harness;
  let ctx: RequestContext;

  beforeEach(() => {
    h = createHarness();
    ctx = makeCtx();
  });

  // ──────────────────────────────────────────────────────────────────────
  // findById
  // ──────────────────────────────────────────────────────────────────────

  describe('findById', () => {
    it('happy path : DTO mappé (dates → ISO)', async () => {
      h.repo.findById.mockResolvedValue(makeActiveRow());

      const result = await h.service.findById(ctx, ASSIGNMENT_ID);

      expect(h.repo.findById).toHaveBeenCalledWith(ctx, ASSIGNMENT_ID);
      expect(result).toEqual({
        id: ASSIGNMENT_ID,
        userId: USER_ID,
        roleId: ROLE_ID,
        reason: 'Support technique — astreinte semaine 12',
        grantedBy: ADMIN_ID,
        grantedAt: '2026-01-15T08:00:00.000Z',
        revokedAt: null,
        revokedBy: null,
      });
    });

    it('404 si introuvable', async () => {
      h.repo.findById.mockResolvedValue(null);
      await expect(h.service.findById(ctx, ASSIGNMENT_ID)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('404 avec code platform_role_assignments.not_found', async () => {
      h.repo.findById.mockResolvedValue(null);
      await expect(
        h.service.findById(ctx, ASSIGNMENT_ID),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'platform_role_assignments.not_found',
        }),
      });
    });

    it('retourne une ligne révoquée (revokedAt/revokedBy ISO/préservés)', async () => {
      h.repo.findById.mockResolvedValue(makeRevokedRow());

      const result = await h.service.findById(ctx, ASSIGNMENT_ID);

      expect(result.revokedAt).toBe('2026-02-01T10:00:00.000Z');
      expect(result.revokedBy).toBe(ADMIN_ID);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // list
  // ──────────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('happy path : { items, nextCursor } mappé', async () => {
      h.repo.list.mockResolvedValue({
        rows: [
          makeListRow(),
          makeListRow({
            ...makeRevokedRow(),
            revokedByFullName: 'Admin GUC',
          }),
        ],
        nextCursor: 'cursor-opaque',
      });

      const result = await h.service.list(ctx, { limit: 50 });

      expect(result.items).toHaveLength(2);
      expect(result.nextCursor).toBe('cursor-opaque');
      expect(result.items[0]).toMatchObject({
        userFullName: 'Amina Nguema',
        roleLabel: 'Administrateur GUC',
        grantedByFullName: 'Admin GUC',
      });
    });

    it('vide → { items: [], nextCursor: null }', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });
      const result = await h.service.list(ctx, { limit: 50 });
      expect(result).toEqual({ items: [], nextCursor: null });
    });

    it('filtres passés tels quels au repo', async () => {
      h.repo.list.mockResolvedValue({ rows: [], nextCursor: null });

      await h.service.list(ctx, {
        limit: 100,
        userId: USER_ID,
        roleId: ROLE_ID,
        isActive: true,
        cursor: 'abc',
        q: 'Amina',
      });

      expect(h.repo.list).toHaveBeenCalledWith(ctx, {
        limit: 100,
        userId: USER_ID,
        roleId: ROLE_ID,
        isActive: true,
        cursor: 'abc',
        q: 'Amina',
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // revoke — happy path
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke — happy path', () => {
    it('révoque + retourne la row (dates ISO)', async () => {
      h.repo.findById.mockResolvedValue(makeActiveRow());
      h.repo.revoke.mockResolvedValue(makeRevokedRow());

      const result = await h.service.revoke(ctx, ASSIGNMENT_ID, {
        reason: 'Fin de mission',
      });

      expect(h.repo.findById).toHaveBeenCalledWith(ctx, ASSIGNMENT_ID);
      expect(h.repo.revoke).toHaveBeenCalledWith(
        ctx,
        ASSIGNMENT_ID,
        ctx.userId,
        'Fin de mission',
      );
      expect(result.revokedAt).toBe('2026-02-01T10:00:00.000Z');
      expect(result.revokedBy).toBe(ADMIN_ID);
    });

    it('`ctx.userId` est bien passé comme `revokedBy` (jamais le client)', async () => {
      h.repo.findById.mockResolvedValue(makeActiveRow());
      h.repo.revoke.mockResolvedValue(makeRevokedRow());

      await h.service.revoke(ctx, ASSIGNMENT_ID, { reason: 'Fin de mission' });

      const [, , revokedByArg] = h.repo.revoke.mock.calls[0];
      expect(revokedByArg).toBe('admin-platform-uuid');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // revoke — 404
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke — 404', () => {
    it('404 si introuvable (repo.revoke jamais appelé)', async () => {
      h.repo.findById.mockResolvedValue(null);

      await expect(
        h.service.revoke(ctx, ASSIGNMENT_ID, { reason: 'Fin de mission' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'platform_role_assignments.not_found',
        }),
      });
      expect(h.repo.revoke).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // revoke — 409 already revoked (pre-check)
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke — 409 already revoked (pre-check)', () => {
    it('409 si la row est déjà révoquée (avant le repo.revoke)', async () => {
      h.repo.findById.mockResolvedValue(makeRevokedRow());

      await expect(
        h.service.revoke(ctx, ASSIGNMENT_ID, { reason: 'Fin de mission' }),
      ).rejects.toThrow(ConflictException);

      // Le UPDATE n'est jamais tenté
      expect(h.repo.revoke).not.toHaveBeenCalled();
    });

    it('code platform_role_assignments.already_revoked', async () => {
      h.repo.findById.mockResolvedValue(makeRevokedRow());

      await expect(
        h.service.revoke(ctx, ASSIGNMENT_ID, { reason: 'X' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'platform_role_assignments.already_revoked',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // revoke — 409 race (revoke retourne null)
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke — 409 race', () => {
    it('409 si repo.revoke retourne null (course entre findById et UPDATE)', async () => {
      h.repo.findById.mockResolvedValue(makeActiveRow());
      h.repo.revoke.mockResolvedValue(null);

      await expect(
        h.service.revoke(ctx, ASSIGNMENT_ID, { reason: 'X' }),
      ).rejects.toThrow(ConflictException);
    });

    it('message identique au cas already-revoked (anti-fingerprinting race)', async () => {
      h.repo.findById.mockResolvedValue(makeActiveRow());
      h.repo.revoke.mockResolvedValue(null);

      await expect(
        h.service.revoke(ctx, ASSIGNMENT_ID, { reason: 'X' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'platform_role_assignments.already_revoked',
        }),
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // revoke — audit best-effort
  // ──────────────────────────────────────────────────────────────────────

  describe('revoke — audit best-effort', () => {
    it('INSERT audit_events avec action access.platform_role.revoked', async () => {
      h.repo.findById.mockResolvedValue(makeActiveRow());
      h.repo.revoke.mockResolvedValue(makeRevokedRow());

      await h.service.revoke(ctx, ASSIGNMENT_ID, { reason: 'Fin de mission' });

      expect(h.runner.run).toHaveBeenCalledTimes(1);
      expect(h.auditQuery).toHaveBeenCalledTimes(1);
      const [sql, params] = h.auditQuery.mock.calls[0];
      expect(sql).toContain('INSERT INTO audit_events');
      expect(sql).toContain('access.platform_role.revoked');
      expect(sql).toContain('platform_role_assignment');
      // L'object_id est l'assignmentId
      expect(params[1]).toBe(ASSIGNMENT_ID);
      // reason propagé
      expect(params[2]).toBe('Fin de mission');
    });

    it('metadata JSONB contient assignmentId, userId, roleId', async () => {
      h.repo.findById.mockResolvedValue(makeActiveRow());
      h.repo.revoke.mockResolvedValue(makeRevokedRow());

      await h.service.revoke(ctx, ASSIGNMENT_ID, { reason: 'Fin de mission' });

      const [, params] = h.auditQuery.mock.calls[0];
      const metadata = JSON.parse(params[4] as string);
      expect(metadata).toMatchObject({
        assignmentId: ASSIGNMENT_ID,
        userId: USER_ID,
        roleId: ROLE_ID,
        reason: 'Fin de mission',
      });
    });

    it('échec d’audit → warning, pas de throw (révocation déjà commit)', async () => {
      h.repo.findById.mockResolvedValue(makeActiveRow());
      h.repo.revoke.mockResolvedValue(makeRevokedRow());
      // Simule un échec d'audit
      h.auditQuery.mockRejectedValueOnce(new Error('audit table locked'));

      // Ne doit PAS throw — la révocation a réussi
      const result = await h.service.revoke(ctx, ASSIGNMENT_ID, {
        reason: 'Fin de mission',
      });

      expect(result.revokedAt).toBe('2026-02-01T10:00:00.000Z');
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Anti-régression — le service n'a PAS de `create`
  // ──────────────────────────────────────────────────────────────────────

  describe('anti-régression — pas de `create` dans le service', () => {
    it('le service n’expose PAS de méthode create (délégué à AssignPlatformRoleUseCase)', () => {
      // La création est orchestrée par le use-case (Vague 4), pas par
      // le service. Un `create` ici dupliquerait la validation
      // user/role/revoke-active.
      expect(
        (h.service as unknown as Record<string, unknown>).create,
      ).toBeUndefined();
    });

    it('le service n’expose PAS de méthode delete (révocation = revoke)', () => {
      expect(
        (h.service as unknown as Record<string, unknown>).delete,
      ).toBeUndefined();
    });

    it('le service n’expose PAS de méthode unrevoke (révocation terminale)', () => {
      expect(
        (h.service as unknown as Record<string, unknown>).unrevoke,
      ).toBeUndefined();
    });

    it('les 3 méthodes publiques sont findById, list, revoke', () => {
      expect(typeof h.service.findById).toBe('function');
      expect(typeof h.service.list).toBe('function');
      expect(typeof h.service.revoke).toBe('function');
    });
  });
});
