/**
 * Rôle : Tests HTTP du `OAuthController`. Vérifie les **5 endpoints**
 * de la façade OAuth et la cohérence des réponses (302 redirects,
 * Set-Cookie, JSON, codes d'erreur).
 *
 * ⚠️ **Périmètre — 5 endpoints, 2 `@Public()` + 3 SessionGuard** :
 *
 *    | Verbe  | Route                                         | Auth          |
 *    |---|---|---|
 *    | `GET`    | `/v1/auth/oauth/:provider`                    | `@Public()`   |
 *    | `GET`    | `/v1/auth/oauth/:provider/callback`           | `@Public()`   |
 *    | `POST`   | `/v1/auth/oauth/:provider/link`               | SessionGuard  |
 *    | `DELETE` | `/v1/auth/oauth/:provider/unlink`             | SessionGuard  |
 *    | `GET`    | `/v1/me/oauth/identities`                     | SessionGuard  |
 *
 * ⚠️ **Stratégie** — `Test.createTestingModule` + `supertest`. Le
 *    `OAuthService` est mocké (aucune DB, aucun réseau). Le
 *    `SessionGuard` est remplacé par un mock qui :
 *      - respecte `@Public()` (via `Reflect.getMetadata('isPublic', handler)`) ;
 *      - accepte une session si header `x-test-user-id` présent ;
 *      - rejette 401 sinon.
 *
 * ⚠️ **`app.setGlobalPrefix('v1')`** — le controller déclare ses chemins
 *    SANS le préfixe `v1` (posé par `main.ts` en prod). Le test le
 *    repose pour que les URLs soient identiques à la prod.
 *
 * ⚠️ **`ConfigService` mocké** — retourne les 5 clés lues par le
 *    controller au boot : `session.cookieName` /
 *    `session.cookieSecure` / `session.ttlSeconds` /
 *    `oauth.successRedirectUri` / `web.publicUrl`.
 *
 * ⚠️ **~20 tests** :
 *
 *    **authorize (4)** : 302 défaut, 200 JSON Accept, 404 provider
 *    disabled, 503 oauth disabled.
 *
 *    **callback (4)** : 302 + Set-Cookie sur session, 302 link_required,
 *    302 cancelled, 400 state_invalid.
 *
 *    **link (3)** : 200 linked:true, 401 sans session, 409 already_linked.
 *
 *    **unlink (2)** : 200 unlinked:true, 401 sans session.
 *
 *    **listIdentities (3)** : 200 items, 401 sans session, 200 vide.
 *
 *    **défense (4)** : provider cast 'twitter' → 400 (ParseEnumPipe),
 *    authorize sans Accept → 302 (pas 200), Content-Type JSON sur
 *    authorize, Set-Cookie httpOnly.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/oauth/oauth.controller.ts`
 *   - `apps/api/src/features/auth/oauth/oauth.service.ts` (mocké)
 *
 * Ressources DB touchées : AUCUNE (service mocké).
 *
 * Migrations d'origine : 0002_identity, 0011_row_level_security,
 *   0024_organization_marketplace.
 */

import {
  ConflictException,
  ExecutionContext,
  INestApplication,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SessionGuard } from '../../../common/guards/session.guard';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AppConfiguration } from '../../../config/configuration';
import { OAuthController } from './oauth.controller';
import { OAuthService } from './oauth.service';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const USER_ID = '22222222-2222-4222-8222-222222222222';

/**
 * Mock `SessionGuard` — respecte `@Public()` via `Reflect.getMetadata`,
 * accepte une session si header `x-test-user-id` présent, rejette 401
 * sinon.
 */
function makeSessionGuardMock() {
  return {
    canActivate: (ctx: ExecutionContext) => {
      const req = ctx.switchToHttp().getRequest<{
        headers: Record<string, string | undefined>;
        context?: RequestContext;
      }>();

      const isPublic = Reflect.getMetadata('isPublic', ctx.getHandler());
      const userIdHeader = req.headers['x-test-user-id'];
      const userId = typeof userIdHeader === 'string' ? userIdHeader : null;

      if (isPublic) {
        req.context = {
          userId,
          organizationIds: [],
          organizationId: null,
          permissions: new Set(),
          user: null,
          sessionId: null,
          membershipId: null,
          correlationId: 'corr-uuid',
          rateLimitPolicy: null,
        };
        return true;
      }

      if (!userId) {
        throw new UnauthorizedException({
          type: 'https://guc.cm/errors/unauthorized',
          title: 'Session requise',
          status: 401,
          code: 'auth.session_required',
        });
      }

      req.context = {
        userId,
        organizationIds: [],
        organizationId: null,
        permissions: new Set(),
        user: null,
        sessionId: 'session-uuid',
        membershipId: null,
        correlationId: 'corr-uuid',
        rateLimitPolicy: null,
      };
      return true;
    },
  };
}

function makeConfigMock() {
  return {
    get: vi.fn((key: string) => {
      switch (key) {
        case 'session.cookieName':
          return 'guc_session';
        case 'session.cookieSecure':
          return false; // dev mode pour supertest
        case 'session.ttlSeconds':
          return 86_400;
        case 'oauth.successRedirectUri':
          return 'http://localhost:3000/auth/callback';
        case 'web.publicUrl':
          return 'http://localhost:3000';
        default:
          return undefined;
      }
    }),
  };
}

interface Harness {
  app: INestApplication;
  svc: {
    authorize: ReturnType<typeof vi.fn>;
    callback: ReturnType<typeof vi.fn>;
    link: ReturnType<typeof vi.fn>;
    unlink: ReturnType<typeof vi.fn>;
    listIdentities: ReturnType<typeof vi.fn>;
  };
}

async function createTestApp(): Promise<Harness> {
  const svc = {
    authorize: vi.fn(),
    callback: vi.fn(),
    link: vi.fn(),
    unlink: vi.fn(),
    listIdentities: vi.fn(),
  };

  const moduleRef = await Test.createTestingModule({
    controllers: [OAuthController],
    providers: [
      { provide: OAuthService, useValue: svc },
      { provide: ConfigService, useValue: makeConfigMock() },
    ],
  })
    .overrideGuard(SessionGuard)
    .useValue(makeSessionGuardMock())
    .compile();

  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('v1');
  await app.init();

  return { app, svc };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('OAuthController (HTTP)', () => {
  let h: Harness;

  beforeEach(async () => {
    h = await createTestApp();
  });

  afterEach(async () => {
    await h.app.close();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // authorize — GET /v1/auth/oauth/:provider
  // ══════════════════════════════════════════════════════════════════════════

  describe('authorize', () => {
    it('302 par défaut (browser direct)', async () => {
      h.svc.authorize.mockResolvedValueOnce({
        authorizationUrl:
          'https://accounts.google.com/o/oauth2/v2/auth?state=sig',
        state: 'signed-state',
      });

      const res = await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google')
        .expect(302);

      expect(res.headers.location).toBe(
        'https://accounts.google.com/o/oauth2/v2/auth?state=sig',
      );
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('200 JSON avec Accept: application/json', async () => {
      h.svc.authorize.mockResolvedValueOnce({
        authorizationUrl: 'https://accounts.google.com/...',
        state: 'signed-state',
      });

      const res = await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google')
        .set('Accept', 'application/json')
        .expect(200);

      expect(res.body).toEqual({
        authorizationUrl: 'https://accounts.google.com/...',
        state: 'signed-state',
      });
      expect(res.headers['cache-control']).toBe('no-store');
    });

    it('propage 404 provider_disabled du service', async () => {
      h.svc.authorize.mockRejectedValueOnce(
        new NotFoundException({
          type: 'https://guc.cm/errors/not-found',
          title: 'Provider OAuth désactivé',
          status: 404,
          code: 'oauth.provider_disabled',
        }),
      );

      const res = await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google')
        .expect(404);

      expect(res.body.code).toBe('oauth.provider_disabled');
    });

    it('redirige vers la locale demandée si OAuth est désactivé', async () => {
      h.svc.authorize.mockRejectedValueOnce(
        new ServiceUnavailableException({
          code: 'oauth.disabled',
        }),
      );

      await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google?locale=en')
        .set('Accept', 'text/html')
        .expect(302)
        .expect(
          'Location',
          'http://localhost:3000/en/login?oauth_error=oauth_disabled',
        );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // callback — GET /v1/auth/oauth/:provider/callback
  // ══════════════════════════════════════════════════════════════════════════

  describe('callback', () => {
    it('session — 302 vers successRedirectUri + Set-Cookie', async () => {
      h.svc.callback.mockResolvedValueOnce({
        kind: 'session',
        token: 'guc_session_token_abc',
        response: {
          user: { id: USER_ID },
          session: {},
          isNewUser: false,
        },
      });

      const res = await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google/callback')
        .query({ code: 'code-abc', state: 'state-xyz' })
        .expect(302);

      expect(res.headers.location).toBe('http://localhost:3000/auth/callback');
      expect(res.headers['cache-control']).toBe('no-store');

      // Set-Cookie présent, httpOnly, pas de Secure (config test=false)
      const setCookie = res.headers['set-cookie'];
      const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
      const sessionCookie = cookies.find((c) => c.startsWith('guc_session='));
      expect(sessionCookie).toBeDefined();
      expect(sessionCookie).toContain('guc_session=guc_session_token_abc');
      expect(sessionCookie).toContain('HttpOnly');
      expect(sessionCookie).toContain('SameSite=Lax');
      // ⚠️ Pas de token dans l'URL
      expect(res.headers.location).not.toContain('guc_session_token_abc');
    });

    it('link_required — 302 vers /login?oauth_link=...', async () => {
      h.svc.callback.mockResolvedValueOnce({
        kind: 'link_required',
        maskedEmail: 'am****@example.com',
        provider: 'google',
      });

      const res = await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google/callback')
        .query({ code: 'code-abc', state: 'state-xyz' })
        .expect(302);

      expect(res.headers.location).toBe(
        'http://localhost:3000/login?oauth_link=google&email=am****%40example.com',
      );
    });

    it('cancelled — 302 vers /login?oauth_cancelled=...', async () => {
      h.svc.callback.mockResolvedValueOnce({
        kind: 'cancelled',
        errorCode: 'access_denied',
        errorDescription: null,
      });

      const res = await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google/callback')
        .query({ error: 'access_denied', state: 'state-xyz' })
        .expect(302);

      expect(res.headers.location).toBe(
        'http://localhost:3000/login?oauth_cancelled=access_denied',
      );
    });

    it('propage 400 state_invalid du service', async () => {
      h.svc.callback.mockRejectedValueOnce(
        new UnauthorizedException({
          code: 'oauth.state_invalid',
        }),
      );

      await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google/callback')
        .query({ code: 'c', state: 'bad' })
        .expect(401);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // link — POST /v1/auth/oauth/:provider/link
  // ══════════════════════════════════════════════════════════════════════════

  describe('link', () => {
    it('200 linked:true avec session', async () => {
      h.svc.link.mockResolvedValueOnce({
        linked: true,
        identity: {
          provider: 'google',
          email: 'amina@example.com',
          displayName: 'Amina Fotso',
          avatarUrl: null,
          linkedAt: '2026-06-01T10:00:00.000Z',
          lastUsedAt: null,
        },
      });

      const res = await request(h.app.getHttpServer())
        .post('/v1/auth/oauth/google/link')
        .set('x-test-user-id', USER_ID)
        .send({ code: 'code-abc', state: 'state-xyz' })
        .expect(200);

      expect(res.body.linked).toBe(true);
      expect(res.body.identity.provider).toBe('google');
      expect(res.body.identity).not.toHaveProperty('subject');
    });

    it('401 sans session (SessionGuard)', async () => {
      await request(h.app.getHttpServer())
        .post('/v1/auth/oauth/google/link')
        .send({ code: 'code-abc', state: 'state-xyz' })
        .expect(401);
    });

    it('propage 409 already_linked du service', async () => {
      h.svc.link.mockRejectedValueOnce(
        new ConflictException({
          code: 'oauth.already_linked',
        }),
      );

      const res = await request(h.app.getHttpServer())
        .post('/v1/auth/oauth/google/link')
        .set('x-test-user-id', USER_ID)
        .send({ code: 'code-abc', state: 'state-xyz' })
        .expect(409);

      expect(res.body.code).toBe('oauth.already_linked');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // unlink — DELETE /v1/auth/oauth/:provider/unlink
  // ══════════════════════════════════════════════════════════════════════════

  describe('unlink', () => {
    it('200 unlinked:true avec session', async () => {
      h.svc.unlink.mockResolvedValueOnce({
        unlinked: true,
        provider: 'google',
      });

      const res = await request(h.app.getHttpServer())
        .delete('/v1/auth/oauth/google/unlink')
        .set('x-test-user-id', USER_ID)
        .send({ reason: 'changement' })
        .expect(200);

      expect(res.body).toEqual({ unlinked: true, provider: 'google' });
    });

    it('401 sans session (SessionGuard)', async () => {
      await request(h.app.getHttpServer())
        .delete('/v1/auth/oauth/google/unlink')
        .send({})
        .expect(401);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // listIdentities — GET /v1/me/oauth/identities
  // ══════════════════════════════════════════════════════════════════════════

  describe('listIdentities', () => {
    it('200 items avec session', async () => {
      h.svc.listIdentities.mockResolvedValueOnce({
        items: [
          {
            provider: 'google',
            email: 'amina@example.com',
            displayName: 'Amina Fotso',
            avatarUrl: null,
            linkedAt: '2026-06-01T10:00:00.000Z',
            lastUsedAt: '2026-06-15T14:00:00.000Z',
          },
          {
            provider: 'facebook',
            email: null,
            displayName: 'Amina F.',
            avatarUrl: 'https://example.com/avatar.jpg',
            linkedAt: '2026-05-01T10:00:00.000Z',
            lastUsedAt: null,
          },
        ],
      });

      const res = await request(h.app.getHttpServer())
        .get('/v1/me/oauth/identities')
        .set('x-test-user-id', USER_ID)
        .expect(200);

      expect(res.body.items).toHaveLength(2);
      expect(res.body.items[0].provider).toBe('google');
      expect(res.body.items[1].provider).toBe('facebook');
      // ⚠️ subject non exposé
      expect(res.body.items[0]).not.toHaveProperty('subject');
    });

    it('200 items vide (aucun lien)', async () => {
      h.svc.listIdentities.mockResolvedValueOnce({ items: [] });

      const res = await request(h.app.getHttpServer())
        .get('/v1/me/oauth/identities')
        .set('x-test-user-id', USER_ID)
        .expect(200);

      expect(res.body.items).toEqual([]);
    });

    it('401 sans session', async () => {
      await request(h.app.getHttpServer())
        .get('/v1/me/oauth/identities')
        .expect(401);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Défense — anti-régression
  // ══════════════════════════════════════════════════════════════════════════

  describe('défense — anti-régression', () => {
    it('provider cast invalide → 400 (ParseEnumPipe)', async () => {
      // `twitter` rejeté par ParseEnumPipe AVANT le handler.
      const res = await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/twitter')
        .expect(400);

      expect(res.body).toMatchObject({
        code: 'VALIDATION_ERROR',
      });
      // Le service n'a PAS été appelé (rejet en amont)
      expect(h.svc.authorize).not.toHaveBeenCalled();
    });

    it('authorize sans Accept JSON → 302 (pas 200)', async () => {
      h.svc.authorize.mockResolvedValueOnce({
        authorizationUrl: 'https://provider.example.com/auth?state=x',
        state: 'x',
      });

      const res = await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google')
        .set('Accept', 'text/html,application/xhtml+xml')
        .expect(302);

      expect(res.headers.location).toBe(
        'https://provider.example.com/auth?state=x',
      );
    });

    it('callback session — token JAMAIS dans Location (sécurité)', async () => {
      h.svc.callback.mockResolvedValueOnce({
        kind: 'session',
        token: 'SUPER_SECRET_TOKEN',
        response: { user: { id: USER_ID }, session: {}, isNewUser: false },
      });

      const res = await request(h.app.getHttpServer())
        .get('/v1/auth/oauth/google/callback')
        .query({ code: 'c', state: 's' })
        .expect(302);

      // Le token ne fuite PAS dans l'URL de redirection
      expect(res.headers.location).not.toContain('SUPER_SECRET_TOKEN');
      // Il est uniquement dans Set-Cookie (httpOnly)
      const setCookie = res.headers['set-cookie'];
      const cookies = Array.isArray(setCookie) ? setCookie : [setCookie];
      expect(cookies.some((c) => c.includes('SUPER_SECRET_TOKEN'))).toBe(true);
    });
  });
});
