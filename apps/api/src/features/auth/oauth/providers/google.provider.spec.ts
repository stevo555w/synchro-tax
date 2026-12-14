/**
 * Rôle : Tests unitaires de `GoogleOAuthProvider`. Vérifie :
 *   - `isEnabled` — clientId + clientSecret requis
 *   - `getAuthorizationUrl` — params OIDC (access_type, prompt)
 *   - `exchangeCode` — POST form-urlencoded, validation défensive
 *     (access_token / id_token / expires_in), propagation 502
 *   - `fetchProfile` — décodage id_token, normalisation email_verified,
 *     validation sub, picture HTTPS-only
 *   - `email_verified` — bool `true`, bool `false`, string `"true"`,
 *     string `"false"`, absent
 *
 * Stratégie : instanciation directe + mock global `fetch`.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/oauth/providers/google.provider.ts`
 *   - `apps/api/src/features/auth/oauth/providers/base.provider.ts`
 *
 * Ressources DB touchées : AUCUNE (fetch mocké).
 *
 * Migrations d'origine : 0002_identity (whitelist provider).
 */

import { BadGatewayException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../../../../config/configuration';
import { GoogleOAuthProvider } from './google.provider';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const BASE_CONFIG = {
  clientId: 'test-google-client-id.apps.googleusercontent.com',
  clientSecret: 'GOCSPX-test-secret',
  redirectUri: 'https://api.test/v1/auth/oauth/google/callback',
  scopes: ['openid', 'email', 'profile'] as const,
  authorizeEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
  userinfoEndpoint: 'https://openidconnect.googleapis.com/v1/userinfo',
};

function makeConfig(
  overrides: Partial<typeof BASE_CONFIG> = {},
): typeof BASE_CONFIG {
  return { ...BASE_CONFIG, ...overrides };
}

function makeProvider(config = makeConfig()): GoogleOAuthProvider {
  const mockConfigService = {
    get: vi.fn().mockReturnValue(config),
  } as unknown as ConfigService<AppConfiguration, true>;
  return new GoogleOAuthProvider(mockConfigService);
}

/** Construit un id_token OIDC factice (signature ignorée). */
function makeIdToken(claims: Record<string, unknown>): string {
  const header = Buffer.from('{"alg":"RS256","typ":"JWT"}').toString(
    'base64url',
  );
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${header}.${payload}.sig`;
}

function makeOkResponse(json: unknown): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => json,
    text: async () => '',
  } as unknown as Response;
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('GoogleOAuthProvider', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // isEnabled
  // ══════════════════════════════════════════════════════════════════════════

  describe('isEnabled', () => {
    it('true si clientId + clientSecret', () => {
      expect(makeProvider().isEnabled()).toBe(true);
    });

    it('false si clientId absent', () => {
      expect(
        makeProvider(makeConfig({ clientId: undefined })).isEnabled(),
      ).toBe(false);
    });

    it('false si clientSecret absent', () => {
      expect(
        makeProvider(makeConfig({ clientSecret: undefined })).isEnabled(),
      ).toBe(false);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // getAuthorizationUrl
  // ══════════════════════════════════════════════════════════════════════════

  describe('getAuthorizationUrl', () => {
    it('construit l’URL Google avec params OIDC', () => {
      const url = makeProvider().getAuthorizationUrl('state-abc');
      const parsed = new URL(url);

      expect(parsed.origin).toBe('https://accounts.google.com');
      expect(parsed.pathname).toBe('/o/oauth2/v2/auth');
      expect(parsed.searchParams.get('client_id')).toBe(BASE_CONFIG.clientId);
      expect(parsed.searchParams.get('redirect_uri')).toBe(
        BASE_CONFIG.redirectUri,
      );
      expect(parsed.searchParams.get('response_type')).toBe('code');
      expect(parsed.searchParams.get('scope')).toBe('openid email profile');
      expect(parsed.searchParams.get('state')).toBe('state-abc');
    });

    it('inclut access_type=online (pas de refresh token)', () => {
      const parsed = new URL(makeProvider().getAuthorizationUrl('s'));
      expect(parsed.searchParams.get('access_type')).toBe('online');
    });

    it('inclut prompt=select_account (sélecteur de compte)', () => {
      const parsed = new URL(makeProvider().getAuthorizationUrl('s'));
      expect(parsed.searchParams.get('prompt')).toBe('select_account');
    });

    it('inclut include_granted_scopes=true (incrémental auth V2)', () => {
      const parsed = new URL(makeProvider().getAuthorizationUrl('s'));
      expect(parsed.searchParams.get('include_granted_scopes')).toBe('true');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // exchangeCode
  // ══════════════════════════════════════════════════════════════════════════

  describe('exchangeCode', () => {
    it('envoie POST form-urlencoded et retourne les tokens normalisés', async () => {
      const idToken = makeIdToken({ sub: 'user-1' });
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          access_token: 'AT-google',
          id_token: idToken,
          expires_in: 3599,
          token_type: 'Bearer',
          scope: 'openid email profile',
        }),
      );

      const tokens = await makeProvider().exchangeCode('auth-code');

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://oauth2.googleapis.com/token');
      expect(init.method).toBe('POST');
      const body = new URLSearchParams(init.body as string);
      expect(body.get('code')).toBe('auth-code');
      expect(body.get('client_id')).toBe(BASE_CONFIG.clientId);
      expect(body.get('client_secret')).toBe(BASE_CONFIG.clientSecret);
      expect(body.get('redirect_uri')).toBe(BASE_CONFIG.redirectUri);
      expect(body.get('grant_type')).toBe('authorization_code');

      expect(tokens.accessToken).toBe('AT-google');
      expect(tokens.idToken).toBe(idToken);
      expect(tokens.expiresIn).toBe(3599);
      expect(tokens.tokenType).toBe('Bearer');
      expect(tokens.scope).toBe('openid email profile');
      expect(tokens.refreshToken).toBeUndefined();
    });

    it('propage refresh_token si présent', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          access_token: 'AT',
          id_token: makeIdToken({}),
          refresh_token: 'RT',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
      );
      const tokens = await makeProvider().exchangeCode('code');
      expect(tokens.refreshToken).toBe('RT');
    });

    it('throw 502 si access_token absent', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({ id_token: makeIdToken({}) }),
      );
      try {
        await makeProvider().exchangeCode('code');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.exchange_failed',
        });
      }
    });

    it('throw 502 si id_token absent', async () => {
      fetchMock.mockResolvedValueOnce(makeOkResponse({ access_token: 'AT' }));
      try {
        await makeProvider().exchangeCode('code');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.exchange_failed',
        });
      }
    });

    it('throw 502 si expires_in invalide (0)', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          access_token: 'AT',
          id_token: makeIdToken({}),
          expires_in: 0,
        }),
      );
      await expect(makeProvider().exchangeCode('code')).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('throw 502 si expires_in invalide (NaN)', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          access_token: 'AT',
          id_token: makeIdToken({}),
          expires_in: 'not-a-number',
        }),
      );
      await expect(makeProvider().exchangeCode('code')).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('throw 502 sur HTTP 4xx (invalid_grant)', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: async () => ({}),
        text: async () => 'invalid_grant',
      } as unknown as Response);
      try {
        await makeProvider().exchangeCode('code');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.exchange_failed',
        });
      }
    });

    it('throw 502 sur réseau (fetch reject)', async () => {
      fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
      await expect(makeProvider().exchangeCode('code')).rejects.toThrow(
        BadGatewayException,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // fetchProfile
  // ══════════════════════════════════════════════════════════════════════════

  describe('fetchProfile', () => {
    it('extrait le profil depuis id_token', async () => {
      const idToken = makeIdToken({
        sub: 'google-user-123',
        email: 'amina@example.com',
        email_verified: true,
        name: 'Amina Fotso',
        picture: 'https://lh3.googleusercontent.com/a/xxx',
      });
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        idToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      });

      expect(profile).toEqual({
        subject: 'google-user-123',
        email: 'amina@example.com',
        emailVerified: true,
        displayName: 'Amina Fotso',
        avatarUrl: 'https://lh3.googleusercontent.com/a/xxx',
      });
    });

    it('normalise email_verified=string "true" → true', async () => {
      const idToken = makeIdToken({
        sub: 'u1',
        email_verified: 'true',
      });
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        idToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.emailVerified).toBe(true);
    });

    it('normalise email_verified=string "false" → false', async () => {
      const idToken = makeIdToken({
        sub: 'u1',
        email_verified: 'false',
      });
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        idToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.emailVerified).toBe(false);
    });

    it('email_verified absent → emailVerified false', async () => {
      const idToken = makeIdToken({ sub: 'u1' });
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        idToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.emailVerified).toBe(false);
    });

    it('email absent → email null (rare mais possible)', async () => {
      const idToken = makeIdToken({ sub: 'u1' });
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        idToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.email).toBeNull();
      expect(profile.displayName).toBeNull();
      expect(profile.avatarUrl).toBeNull();
    });

    it('picture non-HTTPS → avatarUrl null', async () => {
      const idToken = makeIdToken({
        sub: 'u1',
        picture: 'http://insecure.example.com/x.jpg',
      });
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        idToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.avatarUrl).toBeNull();
    });

    it('throw 502 si idToken absent', async () => {
      try {
        await makeProvider().fetchProfile({
          accessToken: 'AT',
          expiresIn: 3600,
          tokenType: 'Bearer',
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.userinfo_failed',
        });
      }
    });

    it('throw 502 si sub absent', async () => {
      const idToken = makeIdToken({ email: 'a@b.c' });
      try {
        await makeProvider().fetchProfile({
          accessToken: 'AT',
          idToken,
          expiresIn: 3600,
          tokenType: 'Bearer',
        });
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.userinfo_failed',
        });
      }
    });

    it('ignore options.userParam (Google n’en a pas)', async () => {
      const idToken = makeIdToken({ sub: 'u1', name: 'From JWT' });
      const profile = await makeProvider().fetchProfile(
        { accessToken: 'AT', idToken, expiresIn: 3600, tokenType: 'Bearer' },
        { userParam: '{"name":{"firstName":"X"}}' },
      );
      expect(profile.displayName).toBe('From JWT');
    });
  });
});
