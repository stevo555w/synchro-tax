/**
 * Rôle : Tests unitaires de `BaseOAuthProvider`. Vérifie :
 *   - `buildAuthorizationUrl` — URL standard, params OIDC, provider
 *     désactivé (clientId absent → 502 `oauth.provider_disabled`)
 *   - `postForm` — POST form-urlencoded, headers, abort signal,
 *     propagation 4xx/5xx (502 `oauth.exchange_failed`)
 *   - `getJson` — GET, headers custom, propagation code stable
 *   - `decodeJwtPayload` — JWT 3 segments, base64url, JSON invalide,
 *     payload non-objet
 *   - `base64url` — remplacement `+`→`-`, `/`→`_`, padding supprimé
 *   - réseau — `safeFetch` convertit les erreurs de `fetch` en 502
 *
 * Stratégie : `TestProvider` (sous-classe concrète) expose les méthodes
 * `protected` et `protected static` via des wrappers publics. `fetch` est
 * mocké via `vi.stubGlobal` pour éviter toute I/O réseau.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/oauth/providers/base.provider.ts`
 *
 * Ressources DB touchées : AUCUNE (fetch mocké).
 *
 * Migrations d'origine : 0002_identity (whitelist provider).
 */

import { BadGatewayException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BaseOAuthProvider,
  type OAuthProfile,
  type OAuthProviderRuntimeConfig,
  type OAuthTokens,
} from './base.provider';

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

function makeConfig(
  overrides: Partial<OAuthProviderRuntimeConfig> = {},
): OAuthProviderRuntimeConfig {
  return {
    clientId: 'test-client-id',
    clientSecret: 'test-client-secret',
    redirectUri: 'https://example.com/cb',
    scopes: ['openid', 'email'],
    authorizeEndpoint: 'https://example.com/authorize',
    tokenEndpoint: 'https://example.com/token',
    ...overrides,
  };
}

/**
 * Sous-classe concrète minimale — expose les helpers `protected` /
 * `protected static` via des wrappers publics.
 */
class TestProvider extends BaseOAuthProvider {
  constructor(config: OAuthProviderRuntimeConfig = makeConfig()) {
    super('google', config);
  }
  isEnabled(): boolean {
    return Boolean(this.config.clientId && this.config.clientSecret);
  }
  getAuthorizationUrl(state: string): string {
    return this.buildAuthorizationUrl(state);
  }
  async exchangeCode(): Promise<OAuthTokens> {
    throw new Error('non utilisé dans les tests base');
  }
  async fetchProfile(): Promise<OAuthProfile> {
    throw new Error('non utilisé dans les tests base');
  }

  // ── Wrappers publics pour tester les helpers protégés ──────────────
  public callBuildAuthorizationUrl(
    state: string,
    extra: Record<string, string> = {},
  ): string {
    return this.buildAuthorizationUrl(state, extra);
  }
  public callPostForm(
    url: string,
    body: Record<string, string>,
  ): Promise<unknown> {
    return this.postForm(url, body);
  }
  public callGetJson(
    url: string,
    code: 'oauth.exchange_failed' | 'oauth.userinfo_failed',
    headers?: Record<string, string>,
  ): Promise<unknown> {
    return this.getJson(url, code, headers);
  }
  public static callDecodeJwtPayload(jwt: string): Record<string, unknown> {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (BaseOAuthProvider as any).decodeJwtPayload(jwt) as Record<
      string,
      unknown
    >;
  }
  public static callBase64url(buf: Buffer): string {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return (BaseOAuthProvider as any).base64url(buf) as string;
  }
}

/** Construit une fausse `Response` (Web API) pour `fetch`. */
function makeOkResponse(json: unknown): Response {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => json,
    text: async () => '',
  } as unknown as Response;
}

function makeErrorResponse(status: number, text: string): Response {
  return {
    ok: false,
    status,
    statusText: 'Error',
    json: async () => ({}),
    text: async () => text,
  } as unknown as Response;
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('BaseOAuthProvider', () => {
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
  // buildAuthorizationUrl
  // ══════════════════════════════════════════════════════════════════════════

  describe('buildAuthorizationUrl', () => {
    it('construit une URL avec tous les params OAuth standard', () => {
      const provider = new TestProvider();
      const url = provider.getAuthorizationUrl('state-xyz');
      const parsed = new URL(url);

      expect(parsed.origin).toBe('https://example.com');
      expect(parsed.pathname).toBe('/authorize');
      expect(parsed.searchParams.get('client_id')).toBe('test-client-id');
      expect(parsed.searchParams.get('redirect_uri')).toBe(
        'https://example.com/cb',
      );
      expect(parsed.searchParams.get('response_type')).toBe('code');
      expect(parsed.searchParams.get('scope')).toBe('openid email');
      expect(parsed.searchParams.get('state')).toBe('state-xyz');
    });

    it('encode correctement le state (base64url : ., -, _)', () => {
      const provider = new TestProvider();
      const state = 'eyJhbGciOiJIUzI1NiJ9.abc-123_def.xyz';
      const url = provider.getAuthorizationUrl(state);
      // URLSearchParams encode les caractères spéciaux — le state
      // doit être récupérable tel quel après parsing.
      expect(new URL(url).searchParams.get('state')).toBe(state);
    });

    it('merge les extraParams (ex. prompt=select_account Google)', () => {
      const provider = new TestProvider();
      const url = provider.callBuildAuthorizationUrl('state-1', {
        access_type: 'online',
        prompt: 'select_account',
      });
      const parsed = new URL(url);

      expect(parsed.searchParams.get('access_type')).toBe('online');
      expect(parsed.searchParams.get('prompt')).toBe('select_account');
      // Les params standard restent présents
      expect(parsed.searchParams.get('client_id')).toBe('test-client-id');
    });

    it('throw 502 oauth.provider_disabled si clientId absent', () => {
      const provider = new TestProvider(makeConfig({ clientId: undefined }));
      try {
        provider.getAuthorizationUrl('state-1');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.provider_disabled',
          status: 502,
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // postForm
  // ══════════════════════════════════════════════════════════════════════════

  describe('postForm', () => {
    it('envoie POST form-urlencoded avec headers corrects + abort signal', async () => {
      fetchMock.mockResolvedValueOnce(makeOkResponse({ ok: 1 }));
      const provider = new TestProvider();

      await provider.callPostForm('https://example.com/token', {
        a: '1',
        b: '2',
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://example.com/token');
      expect(init.method).toBe('POST');
      const headers = init.headers as Record<string, string>;
      expect(headers['Content-Type']).toBe('application/x-www-form-urlencoded');
      expect(headers['Accept']).toBe('application/json');
      expect(init.body).toBe('a=1&b=2');
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('retourne le JSON parsé', async () => {
      fetchMock.mockResolvedValueOnce(makeOkResponse({ foo: 'bar' }));
      const provider = new TestProvider();

      const result = await provider.callPostForm('https://example.com/x', {});

      expect(result).toEqual({ foo: 'bar' });
    });

    it('throw 502 oauth.exchange_failed sur HTTP 4xx', async () => {
      fetchMock.mockResolvedValueOnce(makeErrorResponse(400, 'invalid_grant'));
      const provider = new TestProvider();

      try {
        await provider.callPostForm('https://example.com/x', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.exchange_failed',
          status: 502,
        });
        // Le detail contient le body tronqué (max 200 chars)
        expect(
          ((err as BadGatewayException).getResponse() as { detail: string })
            .detail,
        ).toContain('invalid_grant');
      }
    });

    it('throw 502 oauth.exchange_failed sur réseau (fetch reject)', async () => {
      fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
      const provider = new TestProvider();

      try {
        await provider.callPostForm('https://example.com/x', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.exchange_failed',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // getJson
  // ══════════════════════════════════════════════════════════════════════════

  describe('getJson', () => {
    it('envoie GET avec Accept: application/json', async () => {
      fetchMock.mockResolvedValueOnce(makeOkResponse({ ok: 1 }));
      const provider = new TestProvider();

      await provider.callGetJson(
        'https://example.com/x',
        'oauth.userinfo_failed',
      );

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://example.com/x');
      expect(init.method).toBe('GET');
      const headers = init.headers as Record<string, string>;
      expect(headers['Accept']).toBe('application/json');
      expect(init.signal).toBeInstanceOf(AbortSignal);
    });

    it('merge les headers custom (Authorization)', async () => {
      fetchMock.mockResolvedValueOnce(makeOkResponse({}));
      const provider = new TestProvider();

      await provider.callGetJson(
        'https://example.com/x',
        'oauth.userinfo_failed',
        { Authorization: 'Bearer abc' },
      );

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      const headers = init.headers as Record<string, string>;
      expect(headers['Accept']).toBe('application/json');
      expect(headers['Authorization']).toBe('Bearer abc');
    });

    it('throw oauth.userinfo_failed sur HTTP 4xx', async () => {
      fetchMock.mockResolvedValueOnce(makeErrorResponse(401, 'unauthorized'));
      const provider = new TestProvider();

      try {
        await provider.callGetJson(
          'https://example.com/x',
          'oauth.userinfo_failed',
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.userinfo_failed',
          status: 502,
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // decodeJwtPayload (protected static)
  // ══════════════════════════════════════════════════════════════════════════

  describe('decodeJwtPayload', () => {
    it('décode un JWT bien formé (3 segments base64url)', () => {
      const payload = { sub: 'user-1', email: 'a@b.c' };
      const jwt = [
        Buffer.from('{"alg":"RS256"}').toString('base64url'),
        Buffer.from(JSON.stringify(payload)).toString('base64url'),
        'sig',
      ].join('.');

      const result = TestProvider.callDecodeJwtPayload(jwt);
      expect(result).toEqual(payload);
    });

    it('throw 502 oauth.userinfo_failed si JWT n’a pas 3 segments', () => {
      try {
        TestProvider.callDecodeJwtPayload('not.a.valid.jwt.with.5.segments');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.userinfo_failed',
        });
      }
    });

    it('throw 502 oauth.userinfo_failed si payload JSON invalide', () => {
      const jwt = [
        Buffer.from('{}').toString('base64url'),
        Buffer.from('not-json').toString('base64url'),
        'sig',
      ].join('.');
      try {
        TestProvider.callDecodeJwtPayload(jwt);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.userinfo_failed',
        });
      }
    });

    it('throw 502 oauth.userinfo_failed si payload n’est pas un objet', () => {
      const jwt = [
        Buffer.from('{}').toString('base64url'),
        Buffer.from('"just-a-string"').toString('base64url'),
        'sig',
      ].join('.');
      try {
        TestProvider.callDecodeJwtPayload(jwt);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // base64url (protected static)
  // ══════════════════════════════════════════════════════════════════════════

  describe('base64url', () => {
    it('remplace + → -, / → _, et supprime le padding', () => {
      // 0xFB 0xFF produit ++ en base64 (2 plus)
      const buf = Buffer.from([0xfb, 0xff]);
      const encoded = TestProvider.callBase64url(buf);
      expect(encoded).not.toContain('+');
      expect(encoded).not.toContain('/');
      expect(encoded).not.toContain('=');
      // Un décodage base64url redonne le buffer d'origine
      expect(Buffer.from(encoded, 'base64url').equals(buf)).toBe(true);
    });

    it('produit du base64url valide pour un JSON arbitraire', () => {
      const buf = Buffer.from('{"a":1,"b":"x/y+z"}', 'utf-8');
      const encoded = TestProvider.callBase64url(buf);
      expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(Buffer.from(encoded, 'base64url').toString('utf-8')).toBe(
        '{"a":1,"b":"x/y+z"}',
      );
    });
  });
});
