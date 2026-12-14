/**
 * Rôle : Tests unitaires de `AppleOAuthProvider`. Vérifie :
 *   - Constructeur — parse la clé privée PEM PKCS#8 (fail-fast si
 *     malformée)
 *   - `isEnabled` — clientId + teamId + keyId + privateKey présents
 *   - `getAuthorizationUrl` — `response_mode=query`
 *   - `exchangeCode` — signe un `client_secret` JWT ES256 valide,
 *     validation défensive (access_token, id_token, expires_in)
 *   - `fetchProfile` — décodage id_token, normalisation `email_verified`
 *     (string Apple), merge `displayName` depuis `options.userParam`
 *     (premier consentement), parse tolérant JSON invalide
 *   - cas limites : userParam absent / malformé / name vide, email
 *     relais @privaterelay, privateKey absente (exchangeCode refusé)
 *
 * Stratégie : instanciation directe + mock global `fetch` +
 * génération de clé EC P-256 réelle (`generateKeyPairSync`).
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/oauth/providers/apple.provider.ts`
 *   - `apps/api/src/features/auth/oauth/providers/base.provider.ts`
 *
 * Ressources DB touchées : AUCUNE (fetch mocké).
 *
 * Migrations d'origine : 0002_identity (whitelist provider).
 */

import { BadGatewayException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { generateKeyPairSync } from 'node:crypto';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import type { AppConfiguration } from '../../../../config/configuration';
import { AppleOAuthProvider } from './apple.provider';

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Clé EC P-256 PEM PKCS#8 — générée UNE FOIS pour toute la suite.
 * Sert à valider la signature ES256 du `client_secret` JWT.
 */
let validPem: string;

beforeAll(() => {
  const { privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  validPem = privateKey;
});

const BASE_CONFIG = {
  clientId: 'com.guc.web',
  redirectUri: 'https://api.test/v1/auth/oauth/apple/callback',
  scopes: ['openid', 'email', 'name'] as const,
  authorizeEndpoint: 'https://appleid.apple.com/auth/authorize',
  tokenEndpoint: 'https://appleid.apple.com/auth/token',
  teamId: 'TEST_TEAM_ID',
  keyId: 'TEST_KEY_ID',
  privateKey: '', // rempli dans makeConfig
};

function makeConfig(
  overrides: Partial<typeof BASE_CONFIG> = {},
): typeof BASE_CONFIG {
  return { ...BASE_CONFIG, privateKey: validPem, ...overrides };
}

function makeProvider(config = makeConfig()): AppleOAuthProvider {
  const mockConfigService = {
    get: vi.fn().mockReturnValue(config),
  } as unknown as ConfigService<AppConfiguration, true>;
  return new AppleOAuthProvider(mockConfigService);
}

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

describe('AppleOAuthProvider', () => {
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
  // Constructeur — fail-fast sur clé invalide
  // ══════════════════════════════════════════════════════════════════════════

  describe('constructeur', () => {
    it('parse correctement une clé PKCS#8 EC P-256 valide', () => {
      expect(() => makeProvider()).not.toThrow();
    });

    it('throw au boot si la clé privée est malformée (format invalide)', () => {
      const badConfig = makeConfig({
        privateKey: 'not-a-valid-pem-at-all',
      });
      const mockConfigService = {
        get: vi.fn().mockReturnValue(badConfig),
      } as unknown as ConfigService<AppConfiguration, true>;
      expect(() => new AppleOAuthProvider(mockConfigService)).toThrow(
        /Clé privée Apple invalide/,
      );
    });

    it('n’échoue PAS si la clé est absente (provider désactivé)', () => {
      const configNoKey = makeConfig({ privateKey: undefined });
      const mockConfigService = {
        get: vi.fn().mockReturnValue(configNoKey),
      } as unknown as ConfigService<AppConfiguration, true>;
      expect(() => new AppleOAuthProvider(mockConfigService)).not.toThrow();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // isEnabled
  // ══════════════════════════════════════════════════════════════════════════

  describe('isEnabled', () => {
    it('true si les 4 conditions sont remplies (clientId + teamId + keyId + privateKey)', () => {
      expect(makeProvider().isEnabled()).toBe(true);
    });

    it('false si clientId absent', () => {
      expect(
        makeProvider(makeConfig({ clientId: undefined })).isEnabled(),
      ).toBe(false);
    });

    it('false si teamId absent', () => {
      expect(makeProvider(makeConfig({ teamId: undefined })).isEnabled()).toBe(
        false,
      );
    });

    it('false si keyId absent', () => {
      expect(makeProvider(makeConfig({ keyId: undefined })).isEnabled()).toBe(
        false,
      );
    });

    it('false si privateKey absente (mais ne throw pas au boot)', () => {
      expect(
        makeProvider(makeConfig({ privateKey: undefined })).isEnabled(),
      ).toBe(false);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // getAuthorizationUrl
  // ══════════════════════════════════════════════════════════════════════════

  describe('getAuthorizationUrl', () => {
    it('inclut response_mode=query (specifique Apple)', () => {
      const url = makeProvider().getAuthorizationUrl('state-apple');
      const parsed = new URL(url);

      expect(parsed.origin).toBe('https://appleid.apple.com');
      expect(parsed.pathname).toBe('/auth/authorize');
      expect(parsed.searchParams.get('client_id')).toBe(BASE_CONFIG.clientId);
      expect(parsed.searchParams.get('redirect_uri')).toBe(
        BASE_CONFIG.redirectUri,
      );
      expect(parsed.searchParams.get('response_type')).toBe('code');
      expect(parsed.searchParams.get('response_mode')).toBe('query');
      expect(parsed.searchParams.get('scope')).toBe('openid email name');
      expect(parsed.searchParams.get('state')).toBe('state-apple');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // exchangeCode
  // ══════════════════════════════════════════════════════════════════════════

  describe('exchangeCode', () => {
    it('signe un client_secret JWT ES256 valide (header + payload)', async () => {
      const idToken = makeIdToken({ sub: 'apple-sub' });
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          access_token: 'AT-apple',
          id_token: idToken,
          expires_in: 3600,
          token_type: 'Bearer',
        }),
      );

      await makeProvider().exchangeCode('apple-code');

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      const body = new URLSearchParams(init.body as string);
      const clientSecret = body.get('client_secret')!;
      const parts = clientSecret.split('.');
      expect(parts).toHaveLength(3);

      // Header
      const header = JSON.parse(
        Buffer.from(parts[0], 'base64url').toString('utf-8'),
      );
      expect(header).toEqual({ alg: 'ES256', kid: 'TEST_KEY_ID' });

      // Payload
      const payload = JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf-8'),
      );
      expect(payload.iss).toBe('TEST_TEAM_ID');
      expect(payload.aud).toBe('https://appleid.apple.com');
      expect(payload.sub).toBe('com.guc.web');
      expect(payload.exp - payload.iat).toBe(300); // 5 min
      expect(payload.iat).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
    });

    it('envoie POST form-urlencoded avec grant_type=authorization_code', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          access_token: 'AT',
          id_token: makeIdToken({ sub: 's' }),
          expires_in: 3600,
          token_type: 'Bearer',
        }),
      );

      await makeProvider().exchangeCode('apple-code');

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://appleid.apple.com/auth/token');
      expect(init.method).toBe('POST');
      const body = new URLSearchParams(init.body as string);
      expect(body.get('client_id')).toBe('com.guc.web');
      expect(body.get('code')).toBe('apple-code');
      expect(body.get('grant_type')).toBe('authorization_code');
      expect(body.get('redirect_uri')).toBe(BASE_CONFIG.redirectUri);
      expect(body.get('client_secret')).toBeTruthy();
    });

    it('retourne les tokens normalisés', async () => {
      const idToken = makeIdToken({ sub: 's' });
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          access_token: 'AT',
          id_token: idToken,
          refresh_token: 'RT-apple',
          expires_in: 3600,
          token_type: 'Bearer',
        }),
      );
      const tokens = await makeProvider().exchangeCode('c');
      expect(tokens.accessToken).toBe('AT');
      expect(tokens.idToken).toBe(idToken);
      expect(tokens.refreshToken).toBe('RT-apple');
      expect(tokens.expiresIn).toBe(3600);
      expect(tokens.tokenType).toBe('Bearer');
    });

    it('throw 502 si privateKey absente (provider désactivé)', async () => {
      const provider = makeProvider(makeConfig({ privateKey: undefined }));
      try {
        await provider.exchangeCode('code');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.provider_disabled',
        });
      }
    });

    it('throw 502 si access_token absent', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({ id_token: makeIdToken({ sub: 's' }) }),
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

    it('throw 502 si expires_in invalide', async () => {
      fetchMock.mockResolvedValueOnce(
        makeOkResponse({
          access_token: 'AT',
          id_token: makeIdToken({ sub: 's' }),
          expires_in: -1,
        }),
      );
      await expect(makeProvider().exchangeCode('c')).rejects.toThrow(
        BadGatewayException,
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // fetchProfile
  // ══════════════════════════════════════════════════════════════════════════

  describe('fetchProfile', () => {
    it('extrait le profil depuis id_token (email relais privaterelay)', async () => {
      const idToken = makeIdToken({
        sub: 'apple-sub-xyz',
        email: 'abc123@privaterelay.appleid.com',
        email_verified: 'true',
        is_private_email: 'true',
      });
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        idToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.subject).toBe('apple-sub-xyz');
      expect(profile.email).toBe('abc123@privaterelay.appleid.com');
      expect(profile.emailVerified).toBe(true);
      expect(profile.avatarUrl).toBeNull(); // Apple ne fournit pas
      expect(profile.displayName).toBeNull(); // userParam absent
    });

    it('merge displayName depuis options.userParam (premier login)', async () => {
      const idToken = makeIdToken({ sub: 's' });
      const profile = await makeProvider().fetchProfile(
        { accessToken: 'AT', idToken, expiresIn: 3600, tokenType: 'Bearer' },
        {
          userParam: JSON.stringify({
            name: { firstName: 'Amina', lastName: 'Fotso' },
          }),
        },
      );
      expect(profile.displayName).toBe('Amina Fotso');
    });

    it('userParam avec name vide → displayName null', async () => {
      const idToken = makeIdToken({ sub: 's' });
      const profile = await makeProvider().fetchProfile(
        { accessToken: 'AT', idToken, expiresIn: 3600, tokenType: 'Bearer' },
        {
          userParam: JSON.stringify({ name: { firstName: '', lastName: '' } }),
        },
      );
      expect(profile.displayName).toBeNull();
    });

    it('userParam malformé JSON → displayName null (silencieux)', async () => {
      const idToken = makeIdToken({ sub: 's' });
      const profile = await makeProvider().fetchProfile(
        { accessToken: 'AT', idToken, expiresIn: 3600, tokenType: 'Bearer' },
        { userParam: '{invalid json' },
      );
      expect(profile.displayName).toBeNull();
    });

    it('userParam avec seulement firstName → displayName = firstName', async () => {
      const idToken = makeIdToken({ sub: 's' });
      const profile = await makeProvider().fetchProfile(
        { accessToken: 'AT', idToken, expiresIn: 3600, tokenType: 'Bearer' },
        { userParam: JSON.stringify({ name: { firstName: 'Amina' } }) },
      );
      expect(profile.displayName).toBe('Amina');
    });

    it('normalise email_verified=string "true" → true', async () => {
      const idToken = makeIdToken({ sub: 's', email_verified: 'true' });
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        idToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.emailVerified).toBe(true);
    });

    it('normalise email_verified=string "false" → false', async () => {
      const idToken = makeIdToken({ sub: 's', email_verified: 'false' });
      const profile = await makeProvider().fetchProfile({
        accessToken: 'AT',
        idToken,
        expiresIn: 3600,
        tokenType: 'Bearer',
      });
      expect(profile.emailVerified).toBe(false);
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
  });
});
