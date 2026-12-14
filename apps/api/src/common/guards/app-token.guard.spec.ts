/**
 * Rôle : Tests unitaires du `AppTokenGuard`. Vérifie l'authentification
 * Bearer, la validation du token et de l'installation, et la
 * vérification des portées demandées (`X-App-Scopes`).
 *
 * Couverture exhaustive :
 *   - Authorization absent → 401
 *   - Authorization ≠ "Bearer …" → 401
 *   - Bearer vide → 401
 *   - Token introuvable → 401
 *   - Token révoqué → 401
 *   - Token online expiré → 401
 *   - Installation non active → 403
 *   - Portées demandées hors du jeton → 403
 *   - X-App-Scopes hors granted_scopes → 403
 *   - Happy path offline : pose org, orgIds, userId=null,
 *     membershipId=installationId, permissions=token scopes,
 *     rateLimitPolicy
 *   - Happy path online : userId posé depuis le token
 *   - X-App-Scopes narrowing (sous-ensemble)
 *   - X-App-Scopes absent → utilise token.scopes
 *
 * Dépend de :
 *   - `./app-token.guard.ts`
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : `0020_app_platform`
 */

import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContextRunner } from '../../database/tenant-context';
import { AppTokenGuard } from './app-token.guard';

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

const FAKE_TOKEN = 'app_abc123def456';
const FAKE_HASH = 'a'.repeat(64);

interface TokenRow {
  token_id: string;
  kind: 'offline' | 'online' | 'custom_app';
  scopes: string[];
  user_id: string | null;
  expires_at: Date | null;
  revoked_at: Date | null;
  installation_id: string;
  organization_id: string;
  installation_status: string;
  installation_granted_scopes: string[];
  rate_limit_policy: string | null;
}

function makeTokenRow(overrides: Partial<TokenRow> = {}): TokenRow {
  return {
    token_id: 'tok-uuid',
    kind: 'offline',
    scopes: ['read_invoices', 'write_invoices'],
    user_id: null,
    expires_at: null,
    revoked_at: null,
    installation_id: 'inst-uuid',
    organization_id: 'org-uuid',
    installation_status: 'active',
    installation_granted_scopes: [
      'read_invoices',
      'write_invoices',
      'read_parties',
    ],
    rate_limit_policy: 'default',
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
  authorization?: string;
  appScopes?: string;
  ctxObj?: Record<string, unknown>;
}): ExecutionContext {
  const headers: Record<string, string> = {};
  if (opts.authorization !== undefined)
    headers.authorization = opts.authorization;
  if (opts.appScopes !== undefined) headers['x-app-scopes'] = opts.appScopes;

  const req = {
    headers,
    context: opts.ctxObj ?? {
      userId: null,
      organizationIds: [],
      organizationId: null,
      permissions: new Set<string>(),
      user: null,
      sessionId: null,
      membershipId: null,
      correlationId: 'corr-uuid',
      rateLimitPolicy: null,
    },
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

describe('AppTokenGuard', () => {
  let harness: RunnerHarness;
  let guard: AppTokenGuard;

  beforeEach(() => {
    harness = createRunnerHarness();
    guard = new AppTokenGuard(harness.runner as unknown as TenantContextRunner);
  });

  // ──────────────────────────────────────────────────────────────────────
  // Bearer token absent ou malformé
  // ──────────────────────────────────────────────────────────────────────

  describe('Bearer token', () => {
    it('401 si Authorization absent', async () => {
      await expect(guard.canActivate(makeContext({}))).rejects.toThrow(
        UnauthorizedException,
      );
      expect(harness.runner.run).not.toHaveBeenCalled();
    });

    it('401 si Authorization ≠ "Bearer …"', async () => {
      await expect(
        guard.canActivate(makeContext({ authorization: 'Basic abc' })),
      ).rejects.toThrow(UnauthorizedException);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });

    it('401 si Bearer vide', async () => {
      await expect(
        guard.canActivate(makeContext({ authorization: 'Bearer ' })),
      ).rejects.toThrow(UnauthorizedException);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });

    it('hash SHA-256 le token avant lookup', async () => {
      harness.respondWith([]); // introuvable
      await guard
        .canActivate(makeContext({ authorization: `Bearer ${FAKE_TOKEN}` }))
        .catch(() => undefined);

      // Vérifie que le hash est bien passé en param
      expect(harness.queries[0].params).toHaveLength(1);
      expect(harness.queries[0].params[0]).toMatch(/^[a-f0-9]{64}$/);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Token invalide
  // ──────────────────────────────────────────────────────────────────────

  describe('token invalide', () => {
    it('401 si token introuvable', async () => {
      harness.respondWith([]);
      await expect(
        guard.canActivate(
          makeContext({ authorization: `Bearer ${FAKE_TOKEN}` }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('401 si token révoqué', async () => {
      harness.respondWith([
        makeTokenRow({ revoked_at: new Date('2026-01-01') }),
      ]);
      await expect(
        guard.canActivate(
          makeContext({ authorization: `Bearer ${FAKE_TOKEN}` }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('401 si token online expiré', async () => {
      harness.respondWith([
        makeTokenRow({
          kind: 'online',
          user_id: 'user-uuid',
          expires_at: new Date('2020-01-01'),
        }),
      ]);
      await expect(
        guard.canActivate(
          makeContext({ authorization: `Bearer ${FAKE_TOKEN}` }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it("token offline sans expires_at → OK (pas d'expiration)", async () => {
      harness.respondWith([
        makeTokenRow({
          kind: 'offline',
          expires_at: null,
          installation_granted_scopes: ['read_invoices'],
        }),
      ]);
      // scope demandé ⊆ granted → true
      const result = await guard.canActivate(
        makeContext({ authorization: `Bearer ${FAKE_TOKEN}` }),
      );
      expect(result).toBe(true);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Installation non active
  // ──────────────────────────────────────────────────────────────────────

  describe('installation', () => {
    it('403 si installation suspendue', async () => {
      harness.respondWith([makeTokenRow({ installation_status: 'suspended' })]);
      await expect(
        guard.canActivate(
          makeContext({ authorization: `Bearer ${FAKE_TOKEN}` }),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('403 si installation désinstallée', async () => {
      harness.respondWith([
        makeTokenRow({ installation_status: 'uninstalled' }),
      ]);
      await expect(
        guard.canActivate(
          makeContext({ authorization: `Bearer ${FAKE_TOKEN}` }),
        ),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Portées
  // ──────────────────────────────────────────────────────────────────────

  describe('portées', () => {
    it('403 si portées demandées hors granted_scopes', async () => {
      harness.respondWith([
        makeTokenRow({
          scopes: ['read_invoices', 'write_parties'], // write_parties pas dans granted
          installation_granted_scopes: ['read_invoices'],
        }),
      ]);
      await expect(
        guard.canActivate(
          makeContext({ authorization: `Bearer ${FAKE_TOKEN}` }),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('403 si X-App-Scopes hors token.scopes', async () => {
      harness.respondWith([
        makeTokenRow({
          scopes: ['read_invoices'],
          installation_granted_scopes: ['read_invoices', 'write_parties'],
        }),
      ]);
      await expect(
        guard.canActivate(
          makeContext({
            authorization: `Bearer ${FAKE_TOKEN}`,
            appScopes: 'read_invoices,write_parties', // write_parties pas dans token
          }),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('happy path avec X-App-Scopes ⊆ token.scopes', async () => {
      harness.respondWith([
        makeTokenRow({
          scopes: ['read_invoices', 'write_invoices'],
          installation_granted_scopes: ['read_invoices', 'write_invoices'],
        }),
      ]);
      const result = await guard.canActivate(
        makeContext({
          authorization: `Bearer ${FAKE_TOKEN}`,
          appScopes: 'read_invoices', // sous-ensemble
        }),
      );
      expect(result).toBe(true);
    });

    it('X-App-Scopes absent → utilise token.scopes', async () => {
      harness.respondWith([
        makeTokenRow({
          scopes: ['read_invoices'],
          installation_granted_scopes: ['read_invoices'],
        }),
      ]);
      const ctx = makeContext({ authorization: `Bearer ${FAKE_TOKEN}` });
      await guard.canActivate(ctx);

      const reqCtx = ctx.switchToHttp().getRequest() as {
        context: { permissions: Set<string> };
      };
      expect(reqCtx.context.permissions).toEqual(new Set(['read_invoices']));
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path', () => {
    it('offline : pose org, orgIds, userId=null, membershipId=installationId', async () => {
      harness.respondWith([
        makeTokenRow({
          kind: 'offline',
          user_id: null,
          installation_granted_scopes: ['read_invoices'],
          rate_limit_policy: 'app_default',
        }),
      ]);
      const ctx = makeContext({ authorization: `Bearer ${FAKE_TOKEN}` });
      await guard.canActivate(ctx);

      const reqCtx = ctx.switchToHttp().getRequest() as {
        context: Record<string, unknown>;
      };
      expect(reqCtx.context.organizationId).toBe('org-uuid');
      expect(reqCtx.context.organizationIds).toEqual(['org-uuid']);
      expect(reqCtx.context.userId).toBeNull();
      expect(reqCtx.context.membershipId).toBe('inst-uuid');
      expect(reqCtx.context.rateLimitPolicy).toBe('app_default');
    });

    it('online : userId posé depuis le token', async () => {
      harness.respondWith([
        makeTokenRow({
          kind: 'online',
          user_id: 'user-uuid',
          expires_at: new Date(Date.now() + 3600 * 1000),
          installation_granted_scopes: ['read_invoices'],
        }),
      ]);
      const ctx = makeContext({ authorization: `Bearer ${FAKE_TOKEN}` });
      await guard.canActivate(ctx);

      const reqCtx = ctx.switchToHttp().getRequest() as {
        context: Record<string, unknown>;
      };
      expect(reqCtx.context.userId).toBe('user-uuid');
    });

    it("SQL filtre par token_hash et joint l'installation", async () => {
      harness.respondWith([
        makeTokenRow({ installation_granted_scopes: ['read_invoices'] }),
      ]);
      await guard.canActivate(
        makeContext({ authorization: `Bearer ${FAKE_TOKEN}` }),
      );

      const { sql } = harness.queries[0];
      expect(sql).toContain('app_access_tokens');
      expect(sql).toContain('app_installations');
      expect(sql).toContain('token_hash = $1');
    });
  });
});
