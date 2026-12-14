/**
 * Rôle : Tests unitaires du `PlatformRoleGuard`. Vérifie la présence
 * d'au moins un rôle plateforme actif et l'audit des refus.
 *
 * Couverture exhaustive :
 *   - `ctx.userId` null → 401
 *   - Aucun rôle actif → 403 + audit
 *   - Au moins un rôle actif → true
 *   - SQL filtre revoked_at IS NULL, scope_kind='platform', is_system=TRUE
 *   - Plusieurs rôles → true (au moins un suffit)
 *   - Audit inséré sur refus
 *   - Audit échoue → 403 quand même (best-effort)
 *
 * Dépend de :
 *   - `./platform-role.guard.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContextRunner } from '../../database/tenant-context';
import { PlatformRoleGuard } from './platform-role.guard';

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

function makeContext(userId: string | null): ExecutionContext {
  const req = {
    context: {
      userId,
      organizationIds: [],
      organizationId: null,
      permissions: new Set<string>(),
      user: null,
      sessionId: null,
      membershipId: null,
      correlationId: 'corr-uuid',
      rateLimitPolicy: null,
    },
    ip: '203.0.113.7',
    method: 'GET',
    originalUrl: '/v1/platform/test',
  };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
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

// ══════════════════════════════════════════════════════════════════════════════
// TESTS
// ══════════════════════════════════════════════════════════════════════════════

describe('PlatformRoleGuard', () => {
  let harness: RunnerHarness;
  let guard: PlatformRoleGuard;

  beforeEach(() => {
    harness = createRunnerHarness();
    guard = new PlatformRoleGuard(
      harness.runner as unknown as TenantContextRunner,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // Prérequis
  // ──────────────────────────────────────────────────────────────────────

  describe('prérequis SessionGuard', () => {
    it('401 si userId null', async () => {
      await expect(guard.canActivate(makeContext(null))).rejects.toThrow(
        UnauthorizedException,
      );
      expect(harness.runner.run).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Refus
  // ──────────────────────────────────────────────────────────────────────

  describe('refus', () => {
    it('403 si aucun rôle actif', async () => {
      harness.respondWith([]);
      harness.respondWith([]); // audit

      await expect(guard.canActivate(makeContext('user-uuid'))).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('SQL filtre revoked_at IS NULL, scope_kind=platform, is_system=TRUE', async () => {
      harness.respondWith([]);
      harness.respondWith([]);
      await guard.canActivate(makeContext('user-uuid')).catch(() => undefined);

      const lookup = harness.queries[0];
      expect(lookup.sql).toContain('platform_role_assignments');
      expect(lookup.sql).toContain('revoked_at IS NULL');
      expect(lookup.sql).toContain("scope_kind = 'platform'");
      expect(lookup.sql).toContain('is_system = TRUE');
    });

    it('audit inséré sur refus (action=platform.access_denied)', async () => {
      harness.respondWith([]);
      harness.respondWith([]);
      await guard.canActivate(makeContext('user-uuid')).catch(() => undefined);

      const insert = harness.queries.find((q) =>
        q.sql.includes('INSERT INTO audit_events'),
      );
      expect(insert).toBeDefined();
      expect(insert!.sql).toContain('platform.access_denied');
    });

    it('audit échoue → 403 quand même (best-effort)', async () => {
      harness.respondWith([]);
      harness.rejectNext(new Error('DB down'));

      await expect(guard.canActivate(makeContext('user-uuid'))).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path', () => {
    it('retourne true si au moins un rôle actif', async () => {
      harness.respondWith([
        { assignment_id: 'pra-uuid', role_code: 'platform_admin' },
      ]);

      const result = await guard.canActivate(makeContext('user-uuid'));

      expect(result).toBe(true);
    });

    it('retourne true avec plusieurs rôles', async () => {
      harness.respondWith([
        { assignment_id: 'pra-1', role_code: 'platform_admin' },
        { assignment_id: 'pra-2', role_code: 'support_agent' },
      ]);

      const result = await guard.canActivate(makeContext('user-uuid'));

      expect(result).toBe(true);
    });
  });
});
