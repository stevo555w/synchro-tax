/**
 * Rôle : Tests unitaires de `FacebookOAuthProvider`. Vérifie :
 *   - `isEnabled` — clientId + clientSecret requis
 *   - `getAuthorizationUrl` — pas de paramètre spécifique Facebook
 *   - `exchangeCode` — GET query, `{ error }` en 200 OK détecté,
 *     validation défensive (access_token, expires_in)
 *   - `fetchProfile` — `/me?fields=…`, email conditionnel,
 *     `emailVerified = email !== null`, picture imbriquée filtrée
 *     sur `is_silhouette`
 *   - cas limites : email absent → emailVerified false, picture
 *     non-HTTPS, picture.data manquant, id absent
 *
 * Stratégie : instanciation directe + mock global `fetch`.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/oauth/providers/facebook.provider.ts`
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
import { FacebookOAuthProvider } from './facebook.provider';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

const BASE_CONFIG = {
  clientId: '1234567890123456',
  clientSecret: 'test-facebook-app-secret',
  redirectUri: 'https://api.test/v1/auth/oauth/facebook/callback',
  scopes: ['email', 'public_profile'] as const,
  authorizeEndpoint: 'https://www.facebook.com/v22.0/dialog/oauth',
  tokenEndpoint: 'https://graph.facebook.com/v22.0/oauth/access_token',
  userinfoEndpoint: 'https://graph.facebook.com/v22.0/me',
  userinfoFields: ['id', 'name', 'email', 'picture'] as const,
};

function makeConfig(
  overrides: Partial<typeof BASE_CONFIG> = {},
): typeof BASE_CONFIG {
  return { ...BASE_CONFIG, ...overrides };
}

function makeProvider(config = makeConfig()): FacebookOAuthProvider {
  const mockConfigService = {
    get: vi.fn().mockReturnValue(config),
  } as unknown as ConfigService<AppConfiguration, true>;
  return new FacebookOAuthProvider(mockConfigService);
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

describe('FacebookOAuthProvider', () => {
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
    it('construit l’URL Facebook avec params standard (pas d’extra)', () => {
      const url = makeProvider().getAuthorizationUrl('state-fb');
      const parsed = new URL(url);

      expect(parsed.origin).toBe('https://www.facebook.com');
      expect(parsed.pathname).toBe('/v22.0/dialog/oauth');
      expect(parsed.searchParams.get('client_id')).toBe(BASE_CONFIG.clientId);
      expect(parsed.searchParams.get('redirect_uri')).toBe(
        BASE_CONFIG.redirectUri,
      );
      expect(parsed.searchParams.get('response_type')).toBe('code');
      expect(parsed.searchParams.get('scope')).toBe('email public_profile');
      expect(parsed.searchParams.get('state')).toBe('state-fb');
      // Pas d'access_type ni prompt (spécifiques Google)
      expect(parsed.searchParams.has('access_type')).toBe(false);
      expect(parsed.searchParams.has('prompt')).toBe(false);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // exchangeCode
  // ══════════════════════════════════════════════════════════════════════════

  describe('exchangeCode', () => {
    it('envoie GET query et retourne les tokens normalisés (SANS idToken)', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          access_token: 'AT-facebook',
          expires_in: 5184000,
          token_type: 'bearer',
        }),
      );

      const tokens = await makeProvider().exchangeCode('fb-code');

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toContain(
        'https://graph.facebook.com/v22.0/oauth/access_token?',
      );
      expect(init.method).toBe('GET');
      const parsedUrl = new URL(url);
      expect(parsedUrl.searchParams.get('client_id')).toBe(
        BASE_CONFIG.clientId,
      );
      expect(parsedUrl.searchParams.get('client_secret')).toBe(
        BASE_CONFIG.clientSecret,
      );
      expect(parsedUrl.searchParams.get('code')).toBe('fb-code');
      expect(parsedUrl.searchParams.get('redirect_uri')).toBe(
        BASE_CONFIG.redirectUri,
      );

      expect(tokens.accessToken).toBe('AT-facebook');
      expect(tokens.expiresIn).toBe(5184000);
      expect(tokens.tokenType).toBe('bearer');
      expect(tokens.idToken).toBeUndefined();
    });

    it('détecte { error } renvoyé en 200 OK (quirk Graph API)', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          error: {
            message: 'Invalid verification code format.',
            type: 'OAuthException',
            code: 100,
          },
        }),
      );
      try {
        await makeProvider().exchangeCode('bad-code');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.exchange_failed',
        });
        expect(
          ((err as BadGatewayException).getResponse() as { detail: string })
            .detail,
        ).toContain('OAuthException');
      }
    });

    it('throw 502 si access_token absent', async () => {
      fetchMock.mockResolvedValueOnce(makeOkResponse({ expires_in: 3600 }));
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

    it('throw 502 si expires_in invalide', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({ access_token: 'AT', expires_in: 'NaN' }),
      );
      await expect(makeProvider().exchangeCode('code')).rejects.toThrow(
        BadGatewayException,
      );
    });

    it('throw 502 sur HTTP 4xx', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 400,
        statusText: 'Bad Request',
        json: async () => ({}),
        text: async () => 'error',
      } as unknown as Response);
      await expect(makeProvider().exchangeCode('code')).rejects.toThrow(
        BadGatewayException,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // fetchProfile
  // ══════════════════════════════════════════════════════════════════════════

  describe('fetchProfile', () => {
    it('extrait le profil complet depuis /me', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          id: 'fb-user-999',
          name: 'Amina Fotso',
          email: 'amina@example.com',
          picture: {
            data: {
              url: 'https://platform-lookaside.fbsbx.com/x.jpg',
              width: 200,
              height: 200,
              is_silhouette: false,
            },
          },
        }),
      );

      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        expiresIn: 3600,
        tokenType: 'Bearer',
      });

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(init.method).toBe('GET');
      const parsedUrl = new URL(url);
      expect(parsedUrl.pathname).toBe('/v22.0/me');
      expect(parsedUrl.searchParams.get('fields')).toBe(
        'id,name,email,picture',
      );
      expect(parsedUrl.searchParams.get('access_token')).toBe('AT');

      expect(profile.subject).toBe('fb-user-999');
      expect(profile.email).toBe('amina@example.com');
      expect(profile.displayName).toBe('Amina Fotso');
      expect(profile.avatarUrl).toBe(
        'https://platform-lookaside.fbsbx.com/x.jpg',
      );
      expect(profile.emailVerified).toBe(true);
    });

    it('email absent → email null + emailVerified false', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({ id: 'fb-u', name: 'X' }),
      );
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.email).toBeNull();
      expect(profile.emailVerified).toBe(false);
    });

    it('picture.is_silhouette=true → avatarUrl null', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          id: 'fb-u',
          picture: {
            data: { url: 'https://example.com/x.jpg', is_silhouette: true },
          },
        }),
      );
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.avatarUrl).toBeNull();
    });

    it('picture.data.url non-HTTPS → avatarUrl null', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          id: 'fb-u',
          picture: {
            data: { url: 'http://insecure/x.jpg', is_silhouette: false },
          },
        }),
      );
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.avatarUrl).toBeNull();
    });

    it('picture.data absent → avatarUrl null (pas d’erreur)', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({ id: 'fb-u', picture: {} }),
      );
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.avatarUrl).toBeNull();
    });

    it('id absent → throw 502 oauth.userinfo_failed', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({ name: 'X', email: 'a@b.c' }),
      );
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

    it('throw 502 sur HTTP 4xx', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        json: async () => ({}),
        text: async () => 'invalid_token',
      } as unknown as Response);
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

    it('ignore options.userParam (Facebook n’en a pas)', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({ id: 'fb-u', name: 'Real Name' }),
      );
      const profile = await makeProvider().fetchProfile(
        { accessToken: 'AT', expiresIn: 3600, tokenType: 'Bearer' },
        { userParam: '{"name":{"firstName":"Ignored"}}' },
      );
      expect(profile.displayName).toBe('Real Name');
    });
  });
});
