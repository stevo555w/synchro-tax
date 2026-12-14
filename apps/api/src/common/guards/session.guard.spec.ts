/**
 * Rôle : Tests unitaires du `SessionGuard`. Vérifie la lecture du
 * cookie httpOnly, la validation de session (existence / révocation /
 * expiration / statut utilisateur), et l'enrichissement du
 *    `RequestContext`. `@Public()` reste anonyme mais accepte une session
 *    valide de façon optionnelle pour enrichir les logs.
 *
 * ⚠️ **Stratégie** — `TenantContextRunner.run` est mocké avec une
 *    queue de réponses. Chaque `q.query(sql, params)` consomme une
 *    entrée de la queue et capture `{sql, params}` pour assertion. Le
 *    `SessionTokenService` est mocké (`verifyFormat` + `hash`) pour
 *    isoler le guard de la logique crypto (testée séparément dans
 *    `session-token.service.spec.ts`).
 *
 * ⚠️ **`touchLastSeen` est fire-and-forget** (`void …`) — un test
 *    vérifie qu'un échec de mise à jour n'empêche PAS l'authentification
 *    (best-effort). Un autre test vérifie que l'UPDATE est bien émis
 *    (via la queue de réponses — 2 queries attendues : lookup + touch).
 *
 * Couverture exhaustive :
 *   - `@Public()` anonyme sans cookie et enrichissement avec cookie valide
 *   - Cookie absent → 401
 *   - Format invalide (`verifyFormat` false) → 401
 *   - Session introuvable → 401
 *   - Session révoquée → 401
 *   - Session expirée → 401
 *   - Utilisateur non `active` (locked/disabled/pending) → 401
 *   - Happy path : pose `userId`, `sessionId`, `user`, `organizationId`
 *   - `last_seen_at` : UPDATE émis, intervalle 5 min dans le SQL
 *   - `last_seen_at` échec : best-effort (auth réussit quand même)
 *
 * Dépend de :
 *   - `./session.guard.ts`
 *   - `../decorators/current-context.decorator.ts` (types)
 *   - `../decorators/public.decorator.ts` (`IS_PUBLIC_KEY`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : `0002_identity`
 */

import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContextRunner } from '../../database/tenant-context';
import { SessionTokenService } from '../../auth/session-token.service';
import { getOrInitContext } from '../decorators/current-context.decorator';
import {
  ALLOW_EXPIRED_SESSION_REFRESH_KEY,
  SESSION_REFRESH_GRACE_SECONDS,
} from '../../auth/session-policy';
import { SessionGuard } from './session.guard';
import {
  IS_PUBLIC_KEY,
  SKIP_OPTIONAL_SESSION_KEY,
} from '../decorators/public.decorator';

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

/** Cookie name utilisé par le guard (à injecter via ConfigService mocké). */
const COOKIE_NAME = 'guc_session';
/** Hash de session (résultat de `sessionToken.hash(rawToken)`). */
const FAKE_HASH = 'a'.repeat(64);
/** Token brut fictif. */
const FAKE_TOKEN =
  'guc_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa_bbbbbbbbbbbbbbbbbbbbbb';

/** Ligne retournée par la jointure `user_sessions JOIN users`. */
interface SessionRow {
  session_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  organization_id: string | null;
  user_id: string;
  full_name: string;
  email: string | null;
  phone_e164: string | null;
  locale: string;
  status: string;
  avatar_url: string | null;
}

function makeSessionRow(overrides: Partial<SessionRow> = {}): SessionRow {
  return {
    session_id: 'session-uuid',
    expires_at: new Date(Date.now() + 24 * 3600 * 1000),
    revoked_at: null,
    organization_id: 'org-uuid',
    user_id: 'user-uuid',
    full_name: 'Amina Fotso',
    email: 'amina@example.cm',
    phone_e164: null,
    locale: 'fr',
    status: 'active',
    avatar_url: 'https://cdn/x.png',
    ...overrides,
  };
}

interface RunnerHarness {
  runner: {
    run: ReturnType<typeof vi.fn>;
  };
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

/** ExecutionContext factice. */
function makeContext(opts: {
  cookies?: Record<string, string>;
  isPublic?: boolean;
}): ExecutionContext {
  const req = {
    cookies: opts.cookies ?? {},
    headers: { 'user-agent': 'test' },
    ip: '203.0.113.7',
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

describe('SessionGuard', () => {
  let harness: RunnerHarness;
  let guard: SessionGuard;
  let reflector: { getAllAndOverride: ReturnType<typeof vi.fn> };
  let config: { get: ReturnType<typeof vi.fn> };
  let tokenSvc: {
    verifyFormat: ReturnType<typeof vi.fn>;
    hash: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    harness = createRunnerHarness();
    reflector = { getAllAndOverride: vi.fn() };
    config = {
      get: vi.fn((key: string) => {
        if (key === 'session.cookieName') return COOKIE_NAME;
        return undefined;
      }),
    };
    tokenSvc = {
      verifyFormat: vi.fn(),
      hash: vi.fn().mockReturnValue(FAKE_HASH),
    };
    guard = new SessionGuard(
      harness.runner as unknown as TenantContextRunner,
      config as never,
      reflector as never,
      tokenSvc as unknown as SessionTokenService,
    );
  });

  // ──────────────────────────────────────────────────────────────────────
  // Session optionnelle sur @Public()
  // ──────────────────────────────────────────────────────────────────────

  describe('@Public() bypass', () => {
    it('retourne true sans toucher au cookie ni au runner', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === IS_PUBLIC_KEY ? true : undefined,
      );

      const result = await guard.canActivate(makeContext({}));

      expect(result).toBe(true);
      expect(harness.runner.run).not.toHaveBeenCalled();
      expect(tokenSvc.verifyFormat).not.toHaveBeenCalled();
    });

    it('enrichit le contexte si le cookie contient une session valide', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === IS_PUBLIC_KEY ? true : undefined,
      );
      tokenSvc.verifyFormat.mockReturnValue(true);
      harness.respondWith([makeSessionRow()], []);
      const executionContext = makeContext({
        cookies: { [COOKIE_NAME]: FAKE_TOKEN },
      });

      await expect(guard.canActivate(executionContext)).resolves.toBe(true);

      const req = executionContext.switchToHttp().getRequest<Request>();
      expect(getOrInitContext(req).userId).toBe('user-uuid');
      expect(harness.runner.run).toHaveBeenCalled();
    });

    it('ignore un cookie invalide sans refuser une route publique', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === IS_PUBLIC_KEY ? true : undefined,
      );
      tokenSvc.verifyFormat.mockReturnValue(false);

      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: 'garbage' } }),
        ),
      ).resolves.toBe(true);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });

    it('continue en mode anonyme si la lookup optionnelle échoue', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === IS_PUBLIC_KEY ? true : undefined,
      );
      tokenSvc.verifyFormat.mockReturnValue(true);
      harness.rejectNext(new Error('database unavailable'));

      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).resolves.toBe(true);
    });

    it('ignore complètement le cookie sur une route publique marquée sans session', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === IS_PUBLIC_KEY || key === SKIP_OPTIONAL_SESSION_KEY
          ? true
          : undefined,
      );

      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).resolves.toBe(true);
      expect(tokenSvc.verifyFormat).not.toHaveBeenCalled();
      expect(harness.runner.run).not.toHaveBeenCalled();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Cookie absent ou invalide
  // ──────────────────────────────────────────────────────────────────────

  describe('cookie', () => {
    it('401 si cookie absent', async () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      tokenSvc.verifyFormat.mockReturnValue(false);

      await expect(guard.canActivate(makeContext({}))).rejects.toThrow(
        UnauthorizedException,
      );
      expect(harness.runner.run).not.toHaveBeenCalled();
    });

    it('401 si cookie présent mais format invalide', async () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      tokenSvc.verifyFormat.mockReturnValue(false);

      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: 'garbage' } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(harness.runner.run).not.toHaveBeenCalled();
    });

    it('transmet le cookie à verifyFormat', async () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      tokenSvc.verifyFormat.mockReturnValue(false);

      await guard
        .canActivate(makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }))
        .catch(() => undefined);

      expect(tokenSvc.verifyFormat).toHaveBeenCalledWith(FAKE_TOKEN);
    });

    it('hash le token avant lookup', async () => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      tokenSvc.verifyFormat.mockReturnValue(true);
      harness.respondWith([]); // session introuvable
      await guard
        .canActivate(makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }))
        .catch(() => undefined);

      expect(tokenSvc.hash).toHaveBeenCalledWith(FAKE_TOKEN);
      expect(harness.queries[0].params).toEqual([FAKE_HASH]);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Session invalide (404/expirée/révoquée)
  // ──────────────────────────────────────────────────────────────────────

  describe('session invalide', () => {
    beforeEach(() => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      tokenSvc.verifyFormat.mockReturnValue(true);
    });

    it('401 si session introuvable', async () => {
      harness.respondWith([]);
      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('401 si session révoquée', async () => {
      harness.respondWith([
        makeSessionRow({ revoked_at: new Date('2026-06-01') }),
      ]);
      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('401 si session expirée', async () => {
      harness.respondWith([
        makeSessionRow({ expires_at: new Date('2020-01-01') }),
      ]);
      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('autorise une session expirée dans la fenêtre de grâce sur le refresh', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === ALLOW_EXPIRED_SESSION_REFRESH_KEY ? true : undefined,
      );
      harness.respondWith([
        makeSessionRow({ expires_at: new Date(Date.now() - 60 * 60 * 1000) }),
      ]);

      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).resolves.toBe(true);
    });

    it('refuse une session révoquée même dans la fenêtre de grâce', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === ALLOW_EXPIRED_SESSION_REFRESH_KEY ? true : undefined,
      );
      harness.respondWith([
        makeSessionRow({
          expires_at: new Date(Date.now() - 60 * 60 * 1000),
          revoked_at: new Date(Date.now() - 30 * 60 * 1000),
        }),
      ]);

      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('refuse une session expirée au-delà de la fenêtre de grâce', async () => {
      reflector.getAllAndOverride.mockImplementation((key: string) =>
        key === ALLOW_EXPIRED_SESSION_REFRESH_KEY ? true : undefined,
      );
      harness.respondWith([
        makeSessionRow({
          expires_at: new Date(
            Date.now() - (SESSION_REFRESH_GRACE_SECONDS + 1) * 1000,
          ),
        }),
      ]);

      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('401 si user status=locked', async () => {
      harness.respondWith([makeSessionRow({ status: 'locked' })]);
      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('401 si user status=disabled', async () => {
      harness.respondWith([makeSessionRow({ status: 'disabled' })]);
      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('401 si user status=pending_verification', async () => {
      harness.respondWith([makeSessionRow({ status: 'pending_verification' })]);
      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('401 si user status=anonymized', async () => {
      harness.respondWith([makeSessionRow({ status: 'anonymized' })]);
      await expect(
        guard.canActivate(
          makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
        ),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // Happy path
  // ──────────────────────────────────────────────────────────────────────

  describe('happy path', () => {
    beforeEach(() => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      tokenSvc.verifyFormat.mockReturnValue(true);
    });

    it('retourne true et pose ctx.userId / sessionId / organizationId', async () => {
      harness.respondWith([makeSessionRow()]);
      const ctx = makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } });

      const result = await guard.canActivate(ctx);

      expect(result).toBe(true);
      const requestContext = getOrInitContext(
        ctx.switchToHttp().getRequest<Request>(),
      );
      expect(requestContext.userId).toBe('user-uuid');
      expect(requestContext.sessionId).toBe('session-uuid');
      expect(requestContext.organizationId).toBe('org-uuid');
    });

    it('pose ctx.user avec les champs exposables (sans secret)', async () => {
      harness.respondWith([makeSessionRow()]);
      const ctx = makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } });
      await guard.canActivate(ctx);

      const user = getOrInitContext(ctx.switchToHttp().getRequest<Request>())
        .user as Record<string, unknown>;
      expect(user).toBeDefined();
      expect(user.id).toBe('user-uuid');
      expect(user.email).toBe('amina@example.cm');
      expect(user.fullName).toBe('Amina Fotso');
      expect(user.avatarUrl).toBe('https://cdn/x.png');
      // Aucun secret exposé
      expect(user).not.toHaveProperty('passwordHash');
      expect(user).not.toHaveProperty('password_hash');
      expect(user).not.toHaveProperty('token_hash');
    });

    it('organizationId = null si session générique', async () => {
      harness.respondWith([makeSessionRow({ organization_id: null })]);
      const ctx = makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } });
      await guard.canActivate(ctx);

      const requestContext = getOrInitContext(
        ctx.switchToHttp().getRequest<Request>(),
      );
      expect(requestContext.organizationId).toBeNull();
    });
  });

  // ──────────────────────────────────────────────────────────────────────
  // last_seen_at — best-effort
  // ──────────────────────────────────────────────────────────────────────

  describe('last_seen_at', () => {
    beforeEach(() => {
      reflector.getAllAndOverride.mockReturnValue(undefined);
      tokenSvc.verifyFormat.mockReturnValue(true);
    });

    it('émet un UPDATE avec throttle 5 minutes', async () => {
      harness.respondWith([makeSessionRow()], []); // lookup + touch
      await guard.canActivate(
        makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
      );

      // Attendre le fire-and-forget
      await new Promise((r) => setImmediate(r));

      const touchQuery = harness.queries.find((q) =>
        q.sql.includes('UPDATE user_sessions'),
      );
      expect(touchQuery).toBeDefined();
      expect(touchQuery!.sql).toContain('last_seen_at < now() - interval');
      expect(touchQuery!.params).toEqual(['session-uuid']);
    });

    it('ne lance pas plusieurs transactions last_seen_at pour la même session', async () => {
      harness.respondWith([makeSessionRow()], [], [makeSessionRow()]); // lookup + touch + lookup; le second touch doit être ignoré

      await guard.canActivate(
        makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
      );
      await guard.canActivate(
        makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
      );

      expect(
        harness.queries.filter((query) =>
          query.sql.includes('UPDATE user_sessions'),
        ),
      ).toHaveLength(1);
    });

    it("échec de l'UPDATE → auth réussit quand même (best-effort)", async () => {
      harness.respondWith([makeSessionRow()]);
      harness.rejectNext(new Error('DB down'));

      const result = await guard.canActivate(
        makeContext({ cookies: { [COOKIE_NAME]: FAKE_TOKEN } }),
      );
      await new Promise((r) => setImmediate(r));

      expect(result).toBe(true); // ← l'auth n'a PAS été bloquée
    });
  });
});
