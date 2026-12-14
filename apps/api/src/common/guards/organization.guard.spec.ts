/**
 * Rôle : Tests unitaires du `OrganizationGuard`. Vérifie la résolution
 * du `:organizationId` du path, l'appartenance active, et
 * l'enrichissement du contexte multi-org.
 *
 * Couverture exhaustive :
 *   - `@Public()` bypass
 *   - `ctx.userId` null → 401
 *   - Pas de `:organizationId` dans le path → no-op (laisse passer)
 *   - User sans memberships → 404
 *   - User pas membre de l'org cible → 404
 *   - Happy path : pose `organizationId`, `membershipId`,
 *     `organizationIds` (toutes les orgs du user)
 *   - Filtre SQL : `status = 'active'` (jamais suspended/revoked)
 *
 * Dépend de :
 *   - `./organization.guard.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  ExecutionContext,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContextRunner } from '../../database/tenant-context';
import { getOrInitContext } from '../decorators/current-context.decorator';
import { OrganizationGuard } from './organization.guard';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  ANY_PERMISSION_METADATA_KEY,
  PERMISSION_METADATA_KEY,
} from '../decorators/require-permission.decorator';

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface MembershipRow {
  membership_id: string;
  organization_id: string;
}

function makeMembershipRow(
  overrides: Partial<MembershipRow> = {},
): MembershipRow {
  return {
    membership_id: 'm-uuid',
    organization_id: 'org-uuid',
    ...overrides,
  };
}

interface RunnerHarness {
  runner: { run: ReturnType<typeof vi.fn> };
  queries: Array<{ sql: string; params: unknown[] }>;
  respondWith: (...responses: unknown[][]) => void;
}

function createRunnerHarness(): RunnerHarness {
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const queue: unknown[][] = [];
  const runner = {
    run: vi.fn(async (_ctx: unknown, fn: (q: unknown) => unknown) => {
      const q = {
        query: vi.fn(async (sql: string, params: unknown[] = []) => {
          queries.push({ sql, params });
          const rows = queue.shift() ?? [];
          return { rows, rowCount: rows.length };
        }),
      };
      return fn(q);
    }),
  };
  return {
    runner,
    queries,
    respondWith: (...responses) => {
      for (const rows of responses) queue.push(rows);
    },
  };
}

function makeContext(opts: {
  userId?: string | null;
  params?: Record<string, string>;
  isPublic?: boolean;
}): ExecutionContext {
  const req = {
    params: opts.params ?? {},
    method: 'GET',
    headers: { 'x-correlation-id': 'corr-uuid' },
  };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('OrganizationGuard', () => {
  let harness: RunnerHarness;
  let guard: OrganizationGuard;
  let reflector: { getAllAndOverride: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    harness = createRunnerHarness();
    reflector = { getAllAndOverride: vi.fn() };
    guard = new OrganizationGuard(
      harness.runner as unknown as TenantContextRunner,
      reflector as never,
    );
  });

  describe('lecture plateforme cross-organisation', () => {
    it('autorise le guard org uniquement pour un GET avec permission plateforme déclarée', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === ANY_PERMISSION_METADATA_KEY) {
          return ['members.manage', 'platform.manage_users'];
        }
        return undefined;
      });
      harness.respondWith([]);
      const ctxObj = {
        userId: 'platform-user',
        organizationIds: [],
        organizationId: null,
        permissions: new Set<string>(),
        user: null,
        sessionId: 'session-uuid',
        membershipId: null,
        correlationId: 'corr',
        rateLimitPolicy: null,
      };

      const context = makeContextWithContext(
        ctxObj,
        { organizationId: 'org-target' },
        'GET',
      );
      await expect(guard.canActivate(context)).resolves.toBe(true);
      const request = context.switchToHttp().getRequest() as {
        contextForTest: Record<string, unknown>;
      };
      expect(request.contextForTest.organizationId).toBe('org-target');
      expect(request.contextForTest.membershipId).toBeNull();
      expect(request.contextForTest.organizationIds).toEqual(['org-target']);
    });

    it('ne contourne pas l’appartenance pour une mutation plateforme', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === PERMISSION_METADATA_KEY) {
          return ['platform.manage_users'];
        }
        return undefined;
      });
      harness.respondWith([]);

      await expect(
        guard.canActivate(
          makeContextWithContext(
            {
              userId: 'platform-user',
              organizationIds: [],
              organizationId: null,
              permissions: new Set<string>(),
              user: null,
              sessionId: 'session-uuid',
              membershipId: null,
              correlationId: 'corr',
              rateLimitPolicy: null,
            },
            { organizationId: 'org-target' },
            'POST',
          ),
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Bypass et prérequis
  // ──────────────────────────────────────────────────────────────────────

  describe('@Public() bypass', () => {
    it('retourne true sans toucher au runner', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === IS_PUBLIC_KEY ? true : undefined,
      );

      const result = await guard.canActivate(
        makeContext({ params: { organizationId: 'x' } }),
      );

      expect(result).toBe(true);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });
  });

  describe('prérequis SessionGuard', () => {
    it('401 si ctx.userId null (SessionGuard manquant)', async () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);

      // On simule un contexte où userId n'a pas été posé — le guard
      // appelle getOrInitContext(req), qui initialise userId à null.
      await expect(
        guard.canActivate(
          makeContext({ params: { organizationId: 'org-uuid' } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // No-op (pas de :organizationId)
  // ──────────────────────────────────────────────────────────────────────

  describe('no-op sans :organizationId', () => {
    it('retourne true sans requête DB', async () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      // On simule userId déjà posé
      const ctx = makeContext({ params: {} });
      const request = ctx.switchToHttp().getRequest() as { context?: unknown };
      // Simule le contexte partagé posé par SessionGuard
      const ctxObj = {
        userId: 'user-uuid',
        organizationIds: [],
        organizationId: null,
        permissions: new Set<string>(),
        user: null,
        sessionId: 'session-uuid',
        membershipId: null,
        correlationId: 'corr',
        rateLimitPolicy: null,
      };
      // Injecte via le decorator getOrInitContext
      // → plus simple : on teste directement avec un contexte déjà posé
      // via makeContext enrichi
      const richCtx = makeContextWithContext(ctxObj);

      const result = await guard.canActivate(richCtx);

      expect(result).toBe(true);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });

    it('valide l’organisation de session pour une permission organisationnelle', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === PERMISSION_METADATA_KEY ? ['accounting.read'] : undefined,
      );
      harness.respondWith([makeMembershipRow()]);
      const richCtx = makeContextWithContext({
        userId: 'user-uuid',
        organizationIds: [],
        organizationId: 'org-uuid',
        permissions: new Set<string>(),
        user: null,
        sessionId: 'session-uuid',
        membershipId: null,
        correlationId: 'corr',
        rateLimitPolicy: null,
      });

      await expect(guard.canActivate(richCtx)).resolves.toBe(true);

      const request = richCtx.switchToHttp().getRequest() as {
        contextForTest: Record<string, unknown>;
      };
      expect(request.contextForTest.organizationId).toBe('org-uuid');
      expect(request.contextForTest.membershipId).toBe('m-uuid');
      expect(request.contextForTest.organizationIds).toEqual(['org-uuid']);
    });

    it('ne traite pas une session liée à une organisation comme une permission plateforme', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === PERMISSION_METADATA_KEY
          ? ['platform.manage_references']
          : undefined,
      );
      const richCtx = makeContextWithContext({
        userId: 'platform-user',
        organizationIds: [],
        organizationId: 'org-uuid',
        permissions: new Set<string>(),
        user: null,
        sessionId: 'session-uuid',
        membershipId: null,
        correlationId: 'corr',
        rateLimitPolicy: null,
      });

      await expect(guard.canActivate(richCtx)).resolves.toBe(true);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Échecs
  // ──────────────────────────────────────────────────────────────────────

  describe('échecs', () => {
    let richCtx: ExecutionContext;

    beforeEach(() => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      richCtx = makeContextWithContext({
        userId: 'user-uuid',
        organizationIds: [],
        organizationId: null,
        permissions: new Set<string>(),
        user: null,
        sessionId: 'session-uuid',
        membershipId: null,
        correlationId: 'corr',
        rateLimitPolicy: null,
      });
    });

    it('404 si user sans memberships', async () => {
      harness.respondWith([]); // aucune membership

      const ctxWithPath = makeContextWithContext(
        {
          userId: 'user-uuid',
          organizationIds: [],
          organizationId: null,
          permissions: new Set<string>(),
          user: null,
          sessionId: 'session-uuid',
          membershipId: null,
          correlationId: 'corr',
          rateLimitPolicy: null,
        },
        { organizationId: 'org-target' },
      );

      await expect(guard.canActivate(ctxWithPath)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("404 si user pas membre de l'org cible", async () => {
      harness.respondWith([
        makeMembershipRow({ organization_id: 'other-org' }),
      ]);

      const ctxWithPath = makeContextWithContext(
        {
          userId: 'user-uuid',
          organizationIds: [],
          organizationId: null,
          permissions: new Set<string>(),
          user: null,
          sessionId: 'session-uuid',
          membershipId: null,
          correlationId: 'corr',
          rateLimitPolicy: null,
        },
        { organizationId: 'org-target' },
      );

      await expect(guard.canActivate(ctxWithPath)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('SQL filtre status=active', async () => {
      harness.respondWith([]);
      const ctxWithPath = makeContextWithContext(
        {
          userId: 'user-uuid',
          organizationIds: [],
          organizationId: null,
          permissions: new Set<string>(),
          user: null,
          sessionId: 'session-uuid',
          membershipId: null,
          correlationId: 'corr',
          rateLimitPolicy: null,
        },
        { organizationId: 'org-target' },
      );
      await guard.canActivate(ctxWithPath).catch(() => undefined);

      expect(harness.queries[0].sql).toContain("status = 'active'");
      expect(harness.queries[0].params).toEqual(['user-uuid']);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path', () => {
    it('pose organizationId, membershipId, organizationIds', async () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      harness.respondWith([
        makeMembershipRow({ membership_id: 'm-a', organization_id: 'org-a' }),
        makeMembershipRow({ membership_id: 'm-b', organization_id: 'org-b' }),
      ]);

      const ctxObj = {
        userId: 'user-uuid',
        organizationIds: [],
        organizationId: null,
        permissions: new Set<string>(),
        user: null,
        sessionId: 'session-uuid',
        membershipId: null,
        correlationId: 'corr',
        rateLimitPolicy: null,
      };
      const ctx = makeContextWithContext(ctxObj, { organizationId: 'org-a' });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      const request = ctx.switchToHttp().getRequest() as {
        contextForTest: Record<string, unknown>;
      };
      expect(request.contextForTest.organizationId).toBe('org-a');
      expect(request.contextForTest.membershipId).toBe('m-a');
      expect(request.contextForTest.organizationIds).toEqual([
        'org-a',
        'org-b',
      ]);
    });
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// HELPER — context avec RequestContext pré-posé
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Construit un ExecutionContext dont `req.context` est déjà initialisé
 * (comme le ferait `getOrInitContext` au premier passage de SessionGuard).
 * On utilise ce helper pour simuler un guard qui s'exécute APRÈS
 * SessionGuard.
 */
function makeContextWithContext(
  ctxObj: Record<string, unknown>,
  params: Record<string, string> = {},
  method = 'GET',
): ExecutionContext {
  const req: Record<string, unknown> = {
    params,
    method,
    headers: { 'x-correlation-id': 'corr-uuid' },
  };
  const requestContext = getOrInitContext(req as unknown as Request);
  Object.assign(requestContext, ctxObj);
  req.contextForTest = requestContext;
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}
