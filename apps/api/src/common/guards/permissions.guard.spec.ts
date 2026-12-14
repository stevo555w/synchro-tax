/**
 * Rôle : Tests unitaires du `PermissionsGuard`. Vérifie la lecture de
 * `@RequirePermission(...)`, la résolution via
 * `v_user_effective_permissions`, et l'audit des refus.
 *
 * ⚠️ Une permission organisationnelle sans contexte d'appartenance est
 *    refusée. Les routes self-service ne doivent pas déclarer ces permissions.
 *
 * Couverture exhaustive :
 *   - `@Public()` bypass
 *   - Pas de métadonnée `@RequirePermission` → no-op
 *   - Métadonnée présente sans contexte d'organisation → 403
 *   - Métadonnée présente sans utilisateur → 403
 *   - Toutes les permissions accordées → true
 *   - Permission manquante → 403
 *   - `v_user_effective_permissions` vide → 403
 *   - Audit inséré en cas de refus (action=`access.denied`)
 *   - Audit échoue → 403 quand même (best-effort)
 *
 * Dépend de :
 *   - `./permissions.guard.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : `0009_platform`
 */

import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContextRunner } from '../../database/tenant-context';
import { getOrInitContext } from '../decorators/current-context.decorator';
import { PermissionsGuard } from './permissions.guard';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import {
  ANY_PERMISSION_METADATA_KEY,
  PERMISSION_METADATA_KEY as PERM_KEY,
} from '../decorators/require-permission.decorator';

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface RequestContextLike {
  userId: string | null;
  organizationIds: string[];
  organizationId: string | null;
  permissions: Set<string>;
  user: null;
  sessionId: string | null;
  membershipId: string | null;
  correlationId: string;
  rateLimitPolicy: null;
}

function makeRequestContext(
  overrides: Partial<RequestContextLike> = {},
): RequestContextLike {
  return {
    userId: 'user-uuid',
    organizationIds: ['org-uuid'],
    organizationId: 'org-uuid',
    permissions: new Set<string>(),
    user: null,
    sessionId: 'session-uuid',
    membershipId: 'm-uuid',
    correlationId: 'corr-uuid',
    rateLimitPolicy: null,
    ...overrides,
  };
}

interface RunnerHarness {
  runner: { run: ReturnType<typeof vi.fn> };
  queries: Array<{ sql: string; params: unknown[] }>;
  respondWith: (...responses: unknown[][]) => void;
  rejectNext: (err: Error) => void;
}

function createRunnerHarness(): RunnerHarness {
  const queries: Array<{ sql: string; params: unknown[] }> = [];
  const queue: Array<
    { kind: 'rows'; rows: unknown[] } | { kind: 'throw'; err: Error }
  > = [];
  const runner = {
    run: vi.fn(async (_ctx: unknown, fn: (q: unknown) => unknown) => {
      const q = {
        query: vi.fn(async (sql: string, params: unknown[] = []) => {
          queries.push({ sql, params });
          const next = queue.shift();
          if (!next) return { rows: [], rowCount: 0 };
          if (next.kind === 'throw') throw next.err;
          return { rows: next.rows, rowCount: next.rows.length };
        }),
      };
      return fn(q);
    }),
  };
  return {
    runner,
    queries,
    respondWith: (...responses) => {
      for (const rows of responses) queue.push({ kind: 'rows', rows });
    },
    rejectNext: (err) => {
      queue.push({ kind: 'throw', err });
    },
  };
}

function makeContext(ctxObj: RequestContextLike): ExecutionContext {
  const req = {
    headers: { 'x-correlation-id': ctxObj.correlationId },
    ip: '203.0.113.7',
    method: 'GET',
    originalUrl: '/test',
  };
  Object.assign(getOrInitContext(req as unknown as Request), ctxObj);
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('PermissionsGuard', () => {
  let harness: RunnerHarness;
  let guard: PermissionsGuard;
  let reflector: { getAllAndOverride: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    harness = createRunnerHarness();
    reflector = { getAllAndOverride: vi.fn() };
    guard = new PermissionsGuard(
      reflector as never,
      harness.runner as unknown as TenantContextRunner,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // Bypass
  // ──────────────────────────────────────────────────────────────────────

  describe('@Public() bypass', () => {
    it('retourne true sans consulter la métadonnée', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === IS_PUBLIC_KEY ? true : undefined,
      );

      const result = await guard.canActivate(makeContext(makeRequestContext()));

      expect(result).toBe(true);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Pas de métadonnée
  // ──────────────────────────────────────────────────────────────────────

  describe('pas de @RequirePermission', () => {
    it('retourne true sans requête DB', async () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);

      const result = await guard.canActivate(makeContext(makeRequestContext()));

      expect(result).toBe(true);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });

    describe('@RequireAnyPermission', () => {
      beforeEach(() => {
        reflector.getAllAndOverride.mockImplementation((key: string) => {
          if (key === IS_PUBLIC_KEY) return false;
          if (key === ANY_PERMISSION_METADATA_KEY) {
            return ['members.manage', 'platform.manage_users'];
          }
          return undefined;
        });
      });

      it('autorise un membre avec la permission organisationnelle', async () => {
        harness.respondWith([{ permission_code: 'members.manage' }]);
        const requestContext = makeRequestContext();
        const context = makeContext(requestContext);

        await expect(guard.canActivate(context)).resolves.toBe(true);
        expect(harness.queries[0].sql).toContain(
          'v_user_effective_permissions',
        );
        expect(requestContext.permissions.has('members.manage')).toBe(false);
      });

      it('autorise un administrateur plateforme sans membership', async () => {
        harness.respondWith([{ permission_code: 'platform.manage_users' }]);

        await expect(
          guard.canActivate(
            makeContext(
              makeRequestContext({
                organizationId: 'target-org',
                membershipId: null,
              }),
            ),
          ),
        ).resolves.toBe(true);
        expect(harness.queries[0].sql).toContain('platform_role_assignments');
      });

      it('refuse et audite si aucune permission alternative n’est accordée', async () => {
        harness.respondWith([]);
        harness.respondWith([]);
        harness.respondWith([]);

        await expect(
          guard.canActivate(makeContext(makeRequestContext())),
        ).rejects.toThrow(ForbiddenException);
        expect(
          harness.queries.some((query) =>
            query.sql.includes('INSERT INTO audit_events'),
          ),
        ).toBe(true);
      });
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Scope
  // ──────────────────────────────────────────────────────────────────────

  describe('contexte de permission', () => {
    beforeEach(() => {
      reflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === IS_PUBLIC_KEY) return false;
        if (key === PERM_KEY) return ['organization.read'];
        return undefined;
      });
    });

    describe('permissions plateforme sans contexte organisation', () => {
      beforeEach(() => {
        reflector.getAllAndOverride.mockImplementation((key: string) => {
          if (key === IS_PUBLIC_KEY) return false;
          if (key === PERM_KEY) return ['platform.manage_users'];
          return undefined;
        });
      });

      it('résout le droit depuis les assignations plateforme actives', async () => {
        harness.respondWith([{ permission_code: 'platform.manage_users' }]);

        const result = await guard.canActivate(
          makeContext(
            makeRequestContext({ organizationId: null, membershipId: null }),
          ),
        );

        expect(result).toBe(true);
        expect(harness.queries[0].sql).toContain('platform_role_assignments');
        expect(harness.queries[0].sql).toContain('role_permissions');
        expect(harness.queries[0].sql).toContain("p.scope_kind = 'platform'");
      });

      it('refuse et audite une permission plateforme absente', async () => {
        harness.respondWith([]);
        harness.respondWith([]);

        await expect(
          guard.canActivate(
            makeContext(
              makeRequestContext({ organizationId: null, membershipId: null }),
            ),
          ),
        ).rejects.toThrow(ForbiddenException);

        expect(
          harness.queries.some((query) =>
            query.sql.includes('INSERT INTO audit_events'),
          ),
        ).toBe(true);
      });
    });

    it('refuse si membershipId=null', async () => {
      harness.respondWith([]);

      await expect(
        guard.canActivate(
          makeContext(makeRequestContext({ membershipId: null })),
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(harness.queries[0].sql).toContain('INSERT INTO audit_events');
    });

    it('refuse si organizationId=null', async () => {
      harness.respondWith([]);

      await expect(
        guard.canActivate(
          makeContext(makeRequestContext({ organizationId: null })),
        ),
      ).rejects.toThrow(ForbiddenException);
      expect(harness.queries[0].sql).toContain('INSERT INTO audit_events');
    });

    it('refuse si userId=null', async () => {
      await expect(
        guard.canActivate(makeContext(makeRequestContext({ userId: null }))),
      ).rejects.toThrow(ForbiddenException);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Vérification des permissions
  // ──────────────────────────────────────────────────────────────────────

  describe('vérification des permissions', () => {
    beforeEach(() => {
      reflector.getAllAndOverride.mockImplementation((key: string) => {
        if (key === IS_PUBLIC_KEY) return false;
        if (key === PERM_KEY) return ['organization.read', 'members.manage'];
        return undefined;
      });
    });

    it('retourne true si toutes les permissions sont accordées', async () => {
      harness.respondWith([
        { permission_code: 'organization.read' },
        { permission_code: 'members.manage' },
      ]);

      const result = await guard.canActivate(makeContext(makeRequestContext()));

      expect(result).toBe(true);
    });

    it('SQL filtre par user_id et organization_id', async () => {
      harness.respondWith([]);
      await guard
        .canActivate(makeContext(makeRequestContext()))
        .catch(() => undefined);

      expect(harness.queries[0].sql).toContain('v_user_effective_permissions');
      expect(harness.queries[0].params).toEqual(['user-uuid', 'org-uuid']);
    });

    it('403 si permission manquante', async () => {
      harness.respondWith([{ permission_code: 'organization.read' }]);
      // audit (INSERT) — best-effort, on ignore la réponse
      harness.respondWith([]);

      await expect(
        guard.canActivate(makeContext(makeRequestContext())),
      ).rejects.toThrow(ForbiddenException);
    });

    it('403 si v_user_effective_permissions vide', async () => {
      harness.respondWith([]);
      harness.respondWith([]);

      await expect(
        guard.canActivate(makeContext(makeRequestContext())),
      ).rejects.toThrow(ForbiddenException);
    });

    it('audit inséré sur refus (action=access.denied)', async () => {
      harness.respondWith([{ permission_code: 'organization.read' }]);
      harness.respondWith([]);

      await guard
        .canActivate(makeContext(makeRequestContext()))
        .catch(() => undefined);

      const insert = harness.queries.find((q) =>
        q.sql.includes('INSERT INTO audit_events'),
      );
      expect(insert).toBeDefined();
      expect(insert!.sql).toContain('access.denied');
    });

    it('audit échoue → 403 quand même (best-effort)', async () => {
      harness.respondWith([{ permission_code: 'organization.read' }]);
      harness.rejectNext(new Error('DB down'));

      await expect(
        guard.canActivate(makeContext(makeRequestContext())),
      ).rejects.toThrow(ForbiddenException);
    });

    it('duplicates dans granted → dédupliqués par Set', async () => {
      harness.respondWith([
        { permission_code: 'organization.read' },
        { permission_code: 'organization.read' }, // doublon
        { permission_code: 'members.manage' },
      ]);

      const result = await guard.canActivate(makeContext(makeRequestContext()));

      expect(result).toBe(true);
    });
  });
});
