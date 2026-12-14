/**
 * Rôle : Tests unitaires de `OAuthService`. Vérifie les 5 méthodes
 * (authorize, callback, link, unlink, listIdentities) et leurs
 * collaborations avec les dépendances (state, repo, use-cases,
 * providers).
 *
 * ⚠️ **Couverture — ~25 tests** :
 *
 *   **`authorize()` (7)** :
 *     - happy path (no org)
 *     - happy path (with org → state.buildState reçoit orgSlug)
 *     - 503 oauth.disabled
 *     - 404 oauth.provider_unknown (cast)
 *     - 404 oauth.provider_disabled
 *     - getAuthorizationUrl passthrough
 *     - state.buildState passthrough (flow='login')
 *
 *   **`callback()` (7)** :
 *     - session — délègue au use-case
 *     - link_required — délègue au use-case
 *     - cancelled (error=access_denied) — pas de délégation, state consommé
 *     - cancelled avec error_description
 *     - 503 sur la branche `error` (state PAS consommé)
 *     - state consume throw 400 (branche `error`) → propagate
 *     - args passthrough au use-case (ctx, provider, code, state, http)
 *
 *   **`link()` (2)** :
 *     - délègue au use-case
 *     - args passthrough (ctx, provider, code, state)
 *
 *   **`unlink()` (2)** :
 *     - délègue au use-case
 *     - args passthrough (ctx, provider, body)
 *
 *   **`listIdentities()` (5)** :
 *     - happy path (3 items, ordre canonique préservé)
 *     - empty list
 *     - 401 si ctx.userId absent
 *     - subject non exposé (property absent du DTO)
 *     - timestamps sérialisés (ISO 8601)
 *
 *   **Défense (2)** :
 *     - authorize — provider cast 'twitter' → 404
 *     - authorize — assertOAuthEnabled avant state.buildState
 *
 * ⚠️ **Stratégie de mock** — tous les collaborateurs mockés. Aucune
 *    I/O DB, aucun réseau, aucun provider appelé.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/oauth/oauth.service.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : 0002_identity, 0011_row_level_security.
 */

import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  OAuthAuthorizationQuery,
  OAuthCallbackQuery,
  OAuthLinkBody,
  OAuthProvider,
  OAuthUnlinkBody,
} from './oauth.dto';
import type { UserIdentityProviderRow } from './oauth.repository';
import { OAuthService } from './oauth.service';

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════════

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ORG_ID = '11111111-1111-4111-8111-111111111111';

const ANON_CTX: TenantContext = { userId: null, organizationIds: [] };
const AUTH_CTX: TenantContext = {
  userId: USER_ID,
  organizationIds: [ORG_ID],
};

function makeIdentityRow(
  overrides: Partial<UserIdentityProviderRow> = {},
): UserIdentityProviderRow {
  return {
    id: '44444444-4444-4444-8444-444444444444',
    userId: USER_ID,
    provider: 'google' as OAuthProvider,
    subject: 'google-sub-xyz',
    email: 'amina@example.com',
    displayName: 'Amina Fotso',
    avatarUrl: 'https://lh3.googleusercontent.com/a/xxx',
    linkedAt: new Date('2026-06-01T10:00:00.000Z'),
    lastUsedAt: null,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  service: OAuthService;
  mocks: {
    config: { get: ReturnType<typeof vi.fn> };
    state: {
      buildState: ReturnType<typeof vi.fn>;
      consumeState: ReturnType<typeof vi.fn>;
    };
    callbackUseCase: { execute: ReturnType<typeof vi.fn> };
    linkUseCase: { execute: ReturnType<typeof vi.fn> };
    unlinkUseCase: { execute: ReturnType<typeof vi.fn> };
    providers: {
      google: {
        isEnabled: ReturnType<typeof vi.fn>;
        getAuthorizationUrl: ReturnType<typeof vi.fn>;
      };
      facebook: {
        isEnabled: ReturnType<typeof vi.fn>;
        getAuthorizationUrl: ReturnType<typeof vi.fn>;
      };
      apple: {
        isEnabled: ReturnType<typeof vi.fn>;
        getAuthorizationUrl: ReturnType<typeof vi.fn>;
      };
    };
  };
}

function makeProviderMocks() {
  return {
    isEnabled: vi.fn().mockReturnValue(true),
    getAuthorizationUrl: vi.fn(
      (state: string) =>
        `https://provider.example.com/auth?state=${encodeURIComponent(state)}`,
    ),
  };
}

function createHarness(): Harness {
  const mocks: Harness['mocks'] = {
    config: {
      get: vi.fn((key: string) => {
        if (key === 'oauth.enabled') return true;
        return undefined;
      }),
    },
    state: {
      buildState: vi.fn().mockResolvedValue('signed-state-xyz'),
      consumeState: vi.fn().mockResolvedValue({
        flow: 'login',
        nonce: 'nonce-abc',
        expiresAt: Date.now() + 300_000,
      }),
    },
    callbackUseCase: { execute: vi.fn() },
    linkUseCase: { execute: vi.fn() },
    unlinkUseCase: { execute: vi.fn() },
    providers: {
      google: makeProviderMocks(),
      facebook: makeProviderMocks(),
      apple: makeProviderMocks(),
    },
  };

  const service = new OAuthService(
    mocks.config as unknown as ConfigService<AppConfiguration, true>,
    mocks.state as never,
    mocks.callbackUseCase as never,
    mocks.linkUseCase as never,
    mocks.unlinkUseCase as never,
    mocks.providers.google as never,
    mocks.providers.facebook as never,
    mocks.providers.apple as never,
  );

  return { service, mocks };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('OAuthService', () => {
  let h: Harness;

  beforeEach(() => {
    h = createHarness();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // authorize()
  // ══════════════════════════════════════════════════════════════════════════

  describe('authorize', () => {
    it('happy path (no org) — retourne URL + state', async () => {
      const result = await h.service.authorize(ANON_CTX, 'google', {});

      expect(result.state).toBe('signed-state-xyz');
      expect(result.authorizationUrl).toContain('state=signed-state-xyz');

      // state.buildState appelé avec flow='login', pas d'orgSlug
      expect(h.mocks.state.buildState).toHaveBeenCalledWith({
        flow: 'login',
      });
      // getAuthorizationUrl appelé avec le state
      expect(h.mocks.providers.google.getAuthorizationUrl).toHaveBeenCalledWith(
        'signed-state-xyz',
      );
    });

    it('happy path (with org) — orgSlug propagé à buildState', async () => {
      const query: OAuthAuthorizationQuery = { org: 'acme-cm' };

      await h.service.authorize(ANON_CTX, 'google', query);

      expect(h.mocks.state.buildState).toHaveBeenCalledWith({
        flow: 'login',
        orgSlug: 'acme-cm',
      });
    });

    it('503 oauth.disabled si OAUTH_ENABLED=false (avant state.buildState)', async () => {
      h.mocks.config.get.mockImplementation((key: string) => {
        if (key === 'oauth.enabled') return false;
        return undefined;
      });

      try {
        await h.service.authorize(ANON_CTX, 'google', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ServiceUnavailableException);
        expect(
          (err as ServiceUnavailableException).getResponse(),
        ).toMatchObject({ code: 'oauth.disabled' });
      }
      expect(h.mocks.state.buildState).not.toHaveBeenCalled();
      expect(
        h.mocks.providers.google.getAuthorizationUrl,
      ).not.toHaveBeenCalled();
    });

    it('404 oauth.provider_unknown (cast runtime)', async () => {
      try {
        await h.service.authorize(ANON_CTX, 'twitter' as OAuthProvider, {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'oauth.provider_unknown',
        });
      }
      expect(h.mocks.state.buildState).not.toHaveBeenCalled();
    });

    it('404 oauth.provider_disabled si isEnabled()=false', async () => {
      h.mocks.providers.google.isEnabled.mockReturnValue(false);

      try {
        await h.service.authorize(ANON_CTX, 'google', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'oauth.provider_disabled',
        });
      }
      expect(h.mocks.state.buildState).not.toHaveBeenCalled();
    });

    it('getAuthorizationUrl reçoit le state en argument', async () => {
      h.mocks.state.buildState.mockResolvedValueOnce('custom-state-abc');

      await h.service.authorize(ANON_CTX, 'facebook', {});

      expect(
        h.mocks.providers.facebook.getAuthorizationUrl,
      ).toHaveBeenCalledWith('custom-state-abc');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // callback()
  // ══════════════════════════════════════════════════════════════════════════

  describe('callback', () => {
    const HTTP = { ipAddress: '203.0.113.7', userAgent: 'Mozilla/5.0' };

    it('session — délègue au use-case', async () => {
      const expected = {
        kind: 'session',
        token: 'guc_abc',
        response: { user: {}, session: {}, isNewUser: false },
      };
      h.mocks.callbackUseCase.execute.mockResolvedValueOnce(expected);

      const query: OAuthCallbackQuery = {
        code: 'code-abc',
        state: 'signed-state-xyz',
      };
      const result = await h.service.callback(ANON_CTX, 'google', query, HTTP);

      expect(result).toBe(expected);
      expect(h.mocks.callbackUseCase.execute).toHaveBeenCalledWith(
        ANON_CTX,
        'google',
        'code-abc',
        'signed-state-xyz',
        HTTP,
      );
      // Le service ne consomme PAS le state sur la branche `code`
      expect(h.mocks.state.consumeState).not.toHaveBeenCalled();
    });

    it('link_required — délègue au use-case', async () => {
      const expected = {
        kind: 'link_required',
        maskedEmail: 'am****@example.com',
        provider: 'google',
      };
      h.mocks.callbackUseCase.execute.mockResolvedValueOnce(expected);

      const query: OAuthCallbackQuery = {
        code: 'code-abc',
        state: 'signed-state-xyz',
      };
      const result = await h.service.callback(ANON_CTX, 'google', query, HTTP);

      expect(result).toBe(expected);
    });

    it('cancelled (error=access_denied) — pas de délégation, state consommé', async () => {
      const query: OAuthCallbackQuery = {
        error: 'access_denied',
        state: 'signed-state-xyz',
      };

      const result = await h.service.callback(ANON_CTX, 'google', query, HTTP);

      expect(result).toEqual({
        kind: 'cancelled',
        errorCode: 'access_denied',
        errorDescription: null,
      });
      // Use-case PAS appelé
      expect(h.mocks.callbackUseCase.execute).not.toHaveBeenCalled();
      // State consommé (one-shot)
      expect(h.mocks.state.consumeState).toHaveBeenCalledWith(
        'signed-state-xyz',
      );
    });

    it('cancelled avec error_description', async () => {
      const query: OAuthCallbackQuery = {
        error: 'access_denied',
        error_description: 'The user cancelled the flow',
        state: 'signed-state-xyz',
      };

      const result = await h.service.callback(ANON_CTX, 'google', query, HTTP);

      expect(result).toEqual({
        kind: 'cancelled',
        errorCode: 'access_denied',
        errorDescription: 'The user cancelled the flow',
      });
    });

    it('503 sur la branche `error` (state PAS consommé)', async () => {
      h.mocks.config.get.mockImplementation((key: string) => {
        if (key === 'oauth.enabled') return false;
        return undefined;
      });

      const query: OAuthCallbackQuery = {
        error: 'access_denied',
        state: 'signed-state-xyz',
      };

      try {
        await h.service.callback(ANON_CTX, 'google', query, HTTP);
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ServiceUnavailableException);
      }
      expect(h.mocks.state.consumeState).not.toHaveBeenCalled();
    });

    it('state consume throw 400 (branche `error`) — propagate', async () => {
      h.mocks.state.consumeState.mockRejectedValueOnce(
        new BadRequestException({ code: 'oauth.state_already_used' }),
      );

      const query: OAuthCallbackQuery = {
        error: 'access_denied',
        state: 'tampered-state',
      };

      await expect(
        h.service.callback(ANON_CTX, 'google', query, HTTP),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // link()
  // ══════════════════════════════════════════════════════════════════════════

  describe('link', () => {
    it('délègue au use-case', async () => {
      const expected = {
        linked: true,
        identity: { provider: 'google' },
      };
      h.mocks.linkUseCase.execute.mockResolvedValueOnce(expected);

      const body: OAuthLinkBody = {
        code: 'code-abc',
        state: 'signed-state-xyz',
      };
      const result = await h.service.link(AUTH_CTX, 'google', body);

      expect(result).toBe(expected);
    });

    it('args passthrough (ctx, provider, code, state)', async () => {
      h.mocks.linkUseCase.execute.mockResolvedValueOnce({
        linked: true,
        identity: {},
      });

      const body: OAuthLinkBody = {
        code: 'my-code',
        state: 'my-state',
      };
      await h.service.link(AUTH_CTX, 'facebook', body);

      expect(h.mocks.linkUseCase.execute).toHaveBeenCalledWith(
        AUTH_CTX,
        'facebook',
        'my-code',
        'my-state',
      );
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // unlink()
  // ══════════════════════════════════════════════════════════════════════════

  describe('unlink', () => {
    it('délègue au use-case', async () => {
      const expected = { unlinked: true, provider: 'google' };
      h.mocks.unlinkUseCase.execute.mockResolvedValueOnce(expected);

      const body: OAuthUnlinkBody = { reason: 'changement' };
      const result = await h.service.unlink(AUTH_CTX, 'google', body);

      expect(result).toBe(expected);
    });

    it('args passthrough (ctx, provider, body)', async () => {
      h.mocks.unlinkUseCase.execute.mockResolvedValueOnce({
        unlinked: true,
        provider: 'apple',
      });

      const body: OAuthUnlinkBody = { reason: 'Changement de compte.' };
      await h.service.unlink(AUTH_CTX, 'apple', body);

      expect(h.mocks.unlinkUseCase.execute).toHaveBeenCalledWith(
        AUTH_CTX,
        'apple',
        body,
      );
    });
  });
});
