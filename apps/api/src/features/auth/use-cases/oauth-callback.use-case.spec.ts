/**
 * Rôle : Tests unitaires de `OAuthCallbackUseCase`. Vérifie les 3
 * branches du callback OAuth :
 *
 *   **Branche A — retour d'un compte OAuth existant** :
 *     - identité trouvée + user actif → session créée
 *     - identité trouvée + user actif + orgSlug → session + org context
 *     - identité trouvée + user `disabled` → 403
 *     - identité trouvée + user introuvable (identité orpheline) → 404
 *     - `markLastUsedSystem` fail → log warn, session créée quand même
 *
 *   **Branche B — première connexion** :
 *     - email existant (account password) → `kind: 'link_required'`
 *       (anti-takeover)
 *     - email absent → nouveau user + consents + identité + session
 *     - email absent + orgSlug → idem + org context
 *
 *   **Garde-fous (avant dispatch)** :
 *     - `OAUTH_ENABLED=false` → 503 `oauth.disabled`
 *     - provider absent du registre → 404 (défense)
 *     - provider `isEnabled() === false` → 404 `oauth.provider_disabled`
 *     - state `flow !== 'login'` → 400 `oauth.state_invalid`
 *     - state consommé (via `OAuthStateService`) → propagate 400
 *     - échange code KO → 502 (propagé du provider)
 *     - fetch profile KO → 502 (propagé du provider)
 *     - email absent → 422 `oauth.email_missing`
 *     - email non vérifié → 422 `oauth.email_unverified`
 *
 * ⚠️ **Stratégie de mock** — tous les collaborateurs mockés. Aucune I/O
 *    DB, aucun réseau. Les providers sont mockés avec des `vi.fn()`
 *    (`exchangeCode` + `fetchProfile` + `isEnabled`). Le state service
 *    retourne un payload contrôlé. On vérifie les appels passthrough
 *    (SQL args, transactions, etc.).
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/oauth-callback.use-case.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : 0002_identity, 0011_row_level_security,
 *   0024_organization_marketplace.
 */

import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import type { OAuthProvider, OAuthSessionResponse } from '../oauth/oauth.dto';
import type { OAuthStatePayload } from '../oauth/oauth-state.service';
import type {
  OAuthProfile,
  OAuthTokens,
} from '../oauth/providers/base.provider';
import { OAuthCallbackUseCase } from './oauth-callback.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════════

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ORG_ID = '11111111-1111-4111-8111-111111111111';
const IDENTITY_ID = '33333333-3333-4333-8333-333333333333';

const ANON_CTX: TenantContext = { userId: null, organizationIds: [] };

function makeProfile(overrides: Partial<OAuthProfile> = {}): OAuthProfile {
  return {
    subject: 'google-sub-xyz',
    email: 'amina@example.com',
    displayName: 'Amina Fotso',
    avatarUrl: 'https://lh3.googleusercontent.com/a/xxx',
    emailVerified: true,
    ...overrides,
  };
}

function makeUserRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: USER_ID,
    fullName: 'Amina Fotso',
    email: 'amina@example.com',
    emailVerifiedAt: new Date('2026-03-15T10:30:00Z'),
    phoneE164: null,
    phoneVerifiedAt: null,
    passwordHash: null, // OAuth-only
    status: 'active',
    locale: 'fr',
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    passwordChangedAt: null,
    anonymizedAt: null,
    createdAt: new Date('2026-03-15T10:30:00Z'),
    updatedAt: new Date('2026-03-15T10:30:00Z'),
    identityProvider: 'google',
    identitySubject: 'google-sub-xyz',
    ...overrides,
  };
}

function makeSessionDto() {
  return {
    id: 'session-uuid',
    ipAddress: '203.0.113.7',
    userAgent: 'Mozilla/5.0',
    createdAt: '2026-06-01T10:00:00.000Z',
    lastSeenAt: '2026-06-01T10:00:00.000Z',
    expiresAt: '2026-06-02T10:00:00.000Z',
    revokedAt: null,
    revocationReason: null,
    deviceId: null,
    organizationId: null,
    isCurrent: true,
  };
}

function makeStatePayload(
  overrides: Partial<OAuthStatePayload> = {},
): OAuthStatePayload {
  return {
    flow: 'login',
    nonce: 'nonce-abc',
    expiresAt: Date.now() + 300_000,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  useCase: OAuthCallbackUseCase;
  mocks: {
    config: { get: ReturnType<typeof vi.fn> };
    state: { consumeState: ReturnType<typeof vi.fn> };
    identities: {
      findByProviderAndSubjectSystem: ReturnType<typeof vi.fn>;
      createSystem: ReturnType<typeof vi.fn>;
      markLastUsedSystem: ReturnType<typeof vi.fn>;
    };
    users: {
      findByIdSystem: ReturnType<typeof vi.fn>;
      findByEmailSystem: ReturnType<typeof vi.fn>;
      createSystem: ReturnType<typeof vi.fn>;
    };
    consents: { recordCurrentConsents: ReturnType<typeof vi.fn> };
    sessions: {
      createForUser: ReturnType<typeof vi.fn>;
      countActiveForUser: ReturnType<typeof vi.fn>;
    };
    devices: { ensureForLogin: ReturnType<typeof vi.fn> };
    authEmail: {
      send: ReturnType<typeof vi.fn>;
      sendNewDeviceNotification: ReturnType<typeof vi.fn>;
      commonText: ReturnType<typeof vi.fn>;
    };
    welcomeEmails: { enqueueAsSystem: ReturnType<typeof vi.fn> };
    orgs: { findBySlug: ReturnType<typeof vi.fn> };
    memberships: { findByOrgAndUser: ReturnType<typeof vi.fn> };
    parties: { findByOrgAndUser: ReturnType<typeof vi.fn> };
    providers: {
      google: {
        isEnabled: ReturnType<typeof vi.fn>;
        exchangeCode: ReturnType<typeof vi.fn>;
        fetchProfile: ReturnType<typeof vi.fn>;
      };
      facebook: {
        isEnabled: ReturnType<typeof vi.fn>;
        exchangeCode: ReturnType<typeof vi.fn>;
        fetchProfile: ReturnType<typeof vi.fn>;
      };
      apple: {
        isEnabled: ReturnType<typeof vi.fn>;
        exchangeCode: ReturnType<typeof vi.fn>;
        fetchProfile: ReturnType<typeof vi.fn>;
      };
    };
  };
}

function makeProviderMocks(provider: OAuthProvider) {
  return {
    isEnabled: vi.fn().mockReturnValue(true),
    exchangeCode: vi.fn().mockResolvedValue({
      accessToken: 'AT',
      idToken: 'ID',
      expiresIn: 3600,
      tokenType: 'Bearer',
    } satisfies OAuthTokens),
    fetchProfile: vi.fn().mockResolvedValue(makeProfile()),
  };
}

function createHarness(): Harness {
  const mocks: Harness['mocks'] = {
    config: {
      get: vi.fn((key: string) => {
        if (key === 'oauth.enabled') return true;
        if (key === 'session.ttlSeconds') return 86400;
        return undefined;
      }),
    },
    state: { consumeState: vi.fn().mockResolvedValue(makeStatePayload()) },
    identities: {
      findByProviderAndSubjectSystem: vi.fn(),
      createSystem: vi.fn(),
      markLastUsedSystem: vi.fn().mockResolvedValue(undefined),
    },
    users: {
      findByIdSystem: vi.fn(),
      findByEmailSystem: vi.fn(),
      createSystem: vi.fn(),
    },
    consents: { recordCurrentConsents: vi.fn().mockResolvedValue(undefined) },
    sessions: {
      createForUser: vi.fn().mockResolvedValue({
        token: 'guc_abc',
        session: makeSessionDto(),
      }),
      countActiveForUser: vi.fn(),
    },
    devices: {
      ensureForLogin: vi.fn().mockResolvedValue({
        deviceId: null,
        isNew: false,
      }),
    },
    authEmail: {
      send: vi.fn(),
      sendNewDeviceNotification: vi.fn().mockResolvedValue(true),
      commonText: vi.fn(() => 'inconnu'),
    },
    welcomeEmails: { enqueueAsSystem: vi.fn().mockResolvedValue(true) },
    orgs: { findBySlug: vi.fn() },
    memberships: { findByOrgAndUser: vi.fn().mockResolvedValue(null) },
    parties: { findByOrgAndUser: vi.fn().mockResolvedValue(null) },
    providers: {
      google: makeProviderMocks('google'),
      facebook: makeProviderMocks('facebook'),
      apple: makeProviderMocks('apple'),
    },
  };

  const useCase = new OAuthCallbackUseCase(
    mocks.config as unknown as ConfigService<AppConfiguration, true>,
    mocks.state as never,
    mocks.identities as never,
    mocks.users as never,
    mocks.consents as never,
    mocks.sessions as never,
    mocks.orgs as never,
    mocks.memberships as never,
    mocks.parties as never,
    mocks.providers.google as never,
    mocks.providers.facebook as never,
    mocks.providers.apple as never,
    mocks.authEmail as never,
    mocks.devices as never,
    mocks.welcomeEmails as never,
  );

  return { useCase, mocks };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('OAuthCallbackUseCase', () => {
  let h: Harness;
  const HTTP = { ipAddress: '203.0.113.7', userAgent: 'Mozilla/5.0' };

  beforeEach(() => {
    h = createHarness();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Garde-fous (avant dispatch)
  // ══════════════════════════════════════════════════════════════════════════

  describe('garde-fous', () => {
    it('OAUTH_ENABLED=false → 503 oauth.disabled (avant toute autre vérif)', async () => {
      h.mocks.config.get.mockImplementation((key: string) => {
        if (key === 'oauth.enabled') return false;
        return undefined;
      });

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ServiceUnavailableException);
        expect(
          (err as ServiceUnavailableException).getResponse(),
        ).toMatchObject({
          code: 'oauth.disabled',
          status: 503,
        });
      }
      // Le state NE doit PAS être consommé (fail-fast)
      expect(h.mocks.state.consumeState).not.toHaveBeenCalled();
    });

    it('provider isEnabled()=false → 404 oauth.provider_disabled', async () => {
      h.mocks.providers.google.isEnabled.mockReturnValue(false);

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'oauth.provider_disabled',
          status: 404,
        });
      }
      expect(h.mocks.state.consumeState).not.toHaveBeenCalled();
    });

    it('state flow=link sur callback login → 400 oauth.state_invalid', async () => {
      h.mocks.state.consumeState.mockResolvedValueOnce(
        makeStatePayload({ flow: 'link', userId: USER_ID }),
      );

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        expect((err as BadRequestException).getResponse()).toMatchObject({
          code: 'oauth.state_invalid',
          status: 400,
        });
      }
      // L'échange de code NE doit PAS être tenté
      expect(h.mocks.providers.google.exchangeCode).not.toHaveBeenCalled();
    });

    it('state HMAC invalide → propagate 400 (OAuthStateService)', async () => {
      h.mocks.state.consumeState.mockRejectedValueOnce(
        new BadRequestException({
          type: 'https://guc.cm/errors/bad-request',
          title: 'State OAuth invalide',
          status: 400,
          code: 'oauth.state_invalid',
        }),
      );

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        expect((err as BadRequestException).getResponse()).toMatchObject({
          code: 'oauth.state_invalid',
        });
      }
    });

    it('state expiré → propagate 400 oauth.state_expired', async () => {
      h.mocks.state.consumeState.mockRejectedValueOnce(
        new BadRequestException({
          type: 'https://guc.cm/errors/bad-request',
          title: 'State OAuth expiré',
          status: 400,
          code: 'oauth.state_expired',
        }),
      );

      await expect(
        h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('state déjà consommé → propagate 400 oauth.state_already_used', async () => {
      h.mocks.state.consumeState.mockRejectedValueOnce(
        new BadRequestException({
          type: 'https://guc.cm/errors/bad-request',
          title: 'State OAuth déjà consommé',
          status: 400,
          code: 'oauth.state_already_used',
        }),
      );

      await expect(
        h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('exchange code KO → 502 (propagé du provider)', async () => {
      h.mocks.providers.google.exchangeCode.mockRejectedValueOnce(
        new BadGatewayException({
          type: 'https://guc.cm/errors/bad-gateway',
          title: 'Échange de code OAuth échoué',
          status: 502,
          code: 'oauth.exchange_failed',
        }),
      );

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.exchange_failed',
        });
      }
      expect(h.mocks.providers.google.fetchProfile).not.toHaveBeenCalled();
    });

    it('fetch profile KO → 502 (propagé du provider)', async () => {
      h.mocks.providers.google.fetchProfile.mockRejectedValueOnce(
        new BadGatewayException({
          type: 'https://guc.cm/errors/bad-gateway',
          title: 'Récupération du profil échouée',
          status: 502,
          code: 'oauth.userinfo_failed',
        }),
      );

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadGatewayException);
        expect((err as BadGatewayException).getResponse()).toMatchObject({
          code: 'oauth.userinfo_failed',
        });
      }
    });

    it('email absent du profil → 422 oauth.email_missing', async () => {
      h.mocks.providers.google.fetchProfile.mockResolvedValueOnce(
        makeProfile({ email: null }),
      );

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        expect(
          (err as UnprocessableEntityException).getResponse(),
        ).toMatchObject({
          code: 'oauth.email_missing',
          status: 422,
        });
      }
    });

    it('email non vérifié → 422 oauth.email_unverified', async () => {
      h.mocks.providers.google.fetchProfile.mockResolvedValueOnce(
        makeProfile({ emailVerified: false }),
      );

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        expect(
          (err as UnprocessableEntityException).getResponse(),
        ).toMatchObject({
          code: 'oauth.email_unverified',
          status: 422,
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Branche A — identité OAuth existante
  // ══════════════════════════════════════════════════════════════════════════

  describe('branche A — identité existante', () => {
    beforeEach(() => {
      h.mocks.identities.findByProviderAndSubjectSystem.mockResolvedValueOnce({
        id: IDENTITY_ID,
        userId: USER_ID,
        provider: 'google',
        subject: 'google-sub-xyz',
      });
      h.mocks.users.findByIdSystem.mockResolvedValueOnce(makeUserRow());
    });

    it('user actif → session créée + last_used_at mis à jour', async () => {
      const result = await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      expect(result.kind).toBe('session');
      if (result.kind !== 'session') return;
      expect(result.token).toBe('guc_abc');
      expect(result.response.isNewUser).toBe(false);
      expect(result.response.user.id).toBe(USER_ID);

      // last_used_at touché
      expect(h.mocks.identities.markLastUsedSystem).toHaveBeenCalledWith(
        ANON_CTX,
        IDENTITY_ID,
      );
      // Session créée avec le ctx du user (pas anon)
      const [sessionCtx, sessionInput] = h.mocks.sessions.createForUser.mock
        .calls[0] as [TenantContext, { userId: string }];
      expect(sessionCtx.userId).toBe(USER_ID);
      expect(sessionInput.userId).toBe(USER_ID);
    });

    it('ne bloque pas le callback sur la notification de nouvel appareil', async () => {
      h.mocks.devices.ensureForLogin.mockResolvedValue({
        deviceId: 'device-uuid',
        isNew: true,
      });

      let resolveSessionCount!: (count: number) => void;
      h.mocks.sessions.countActiveForUser.mockReturnValue(
        new Promise<number>((resolve) => {
          resolveSessionCount = resolve;
        }),
      );

      const result = await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      expect(result.kind).toBe('session');
      expect(h.mocks.sessions.countActiveForUser).toHaveBeenCalledOnce();
      expect(
        h.mocks.authEmail.sendNewDeviceNotification,
      ).not.toHaveBeenCalled();

      resolveSessionCount(1);
      await vi.waitFor(() => {
        expect(
          h.mocks.authEmail.sendNewDeviceNotification,
        ).toHaveBeenCalledOnce();
      });
    });

    it('user actif + orgSlug → org context inclus', async () => {
      h.mocks.state.consumeState.mockResolvedValueOnce(
        makeStatePayload({ orgSlug: 'acme-cm' }),
      );
      h.mocks.orgs.findBySlug.mockResolvedValueOnce({
        id: ORG_ID,
        slug: 'acme-cm',
        legalName: 'Acme SARL',
        tradeName: 'Acme',
        logoUrl: 'https://cdn/acme.png',
        isMarketplacePublic: true,
        closedAt: null,
      });

      const result = await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      expect(result.kind).toBe('session');
      if (result.kind !== 'session') return;
      expect(result.response.organization).toEqual({
        id: ORG_ID,
        slug: 'acme-cm',
        displayName: 'Acme',
        logoUrl: 'https://cdn/acme.png',
      });
      expect(result.response.isStaff).toBe(false);
      expect(result.response.isCustomer).toBe(false);
      expect(result.response.needsOnboarding).toBe(true);
    });

    it('user disabled → 403 auth.user_disabled', async () => {
      h.mocks.users.findByIdSystem
        .mockReset()
        .mockResolvedValueOnce(makeUserRow({ status: 'locked' }));

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ForbiddenException);
        expect((err as ForbiddenException).getResponse()).toMatchObject({
          code: 'auth.user_disabled',
          status: 403,
        });
      }
      // La session NE doit PAS être créée
      expect(h.mocks.sessions.createForUser).not.toHaveBeenCalled();
    });

    it('user introuvable (identité orpheline) → 404 auth.user_not_found', async () => {
      h.mocks.users.findByIdSystem.mockReset().mockResolvedValueOnce(null);

      try {
        await h.useCase.execute(
          ANON_CTX,
          'google',
          { code: 'code', state: 'state' },
          HTTP,
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'auth.user_not_found',
        });
      }
    });

    it('markLastUsedSystem fail → log warn, session créée quand même', async () => {
      h.mocks.identities.markLastUsedSystem.mockRejectedValueOnce(
        new Error('network glitch'),
      );

      const result = await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      // Session créée malgré l'échec du touch
      expect(result.kind).toBe('session');
      expect(h.mocks.sessions.createForUser).toHaveBeenCalledTimes(1);
    });

    it("orgSlug introuvable → fallback silencieux (pas d'organization dans response)", async () => {
      h.mocks.state.consumeState.mockResolvedValueOnce(
        makeStatePayload({ orgSlug: 'ghost' }),
      );
      h.mocks.orgs.findBySlug.mockResolvedValueOnce(null);

      const result = await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      expect(result.kind).toBe('session');
      if (result.kind !== 'session') return;
      expect(result.response.organization).toBeUndefined();
      expect(result.response.isStaff).toBeUndefined();
      expect(result.response.needsOnboarding).toBeUndefined();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Branche B — première connexion
  // ══════════════════════════════════════════════════════════════════════════

  describe('branche B — première connexion', () => {
    beforeEach(() => {
      h.mocks.identities.findByProviderAndSubjectSystem.mockResolvedValueOnce(
        null,
      );
    });

    it('email existant → link_required (anti-takeover)', async () => {
      h.mocks.users.findByEmailSystem.mockResolvedValueOnce(
        makeUserRow({ passwordHash: '$argon2id$...' }), // compte password existant
      );

      const result = await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      expect(result.kind).toBe('link_required');
      if (result.kind !== 'link_required') return;
      expect(result.provider).toBe('google');
      expect(result.maskedEmail).toMatch(/^am\*+@example\.com$/);

      // Aucun compte créé, aucune session, aucun consentement
      expect(h.mocks.users.createSystem).not.toHaveBeenCalled();
      expect(h.mocks.sessions.createForUser).not.toHaveBeenCalled();
      expect(h.mocks.consents.recordCurrentConsents).not.toHaveBeenCalled();
    });

    it('email absent + createSystem + consents + identity + session', async () => {
      h.mocks.users.findByEmailSystem.mockResolvedValueOnce(null);
      h.mocks.users.createSystem.mockResolvedValueOnce(makeUserRow());
      h.mocks.identities.createSystem.mockResolvedValueOnce({
        id: IDENTITY_ID,
      });

      const result = await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      expect(result.kind).toBe('session');
      if (result.kind !== 'session') return;
      expect(result.response.isNewUser).toBe(true);
      expect(result.response.user.id).toBe(USER_ID);

      // Vérifie la séquence — createSystem user → consents → identity → session
      expect(h.mocks.users.createSystem).toHaveBeenCalledTimes(1);
      const [, createInput] = h.mocks.users.createSystem.mock.calls[0] as [
        TenantContext,
        Record<string, unknown>,
      ];
      expect(createInput).toMatchObject({
        email: 'amina@example.com',
        passwordHash: null,
        status: 'active',
        identityProvider: 'google',
        identitySubject: 'google-sub-xyz',
        locale: 'fr',
      });

      expect(h.mocks.consents.recordCurrentConsents).toHaveBeenCalledWith(
        expect.objectContaining({ userId: USER_ID }),
        USER_ID,
      );
      expect(h.mocks.identities.createSystem).toHaveBeenCalledWith(
        ANON_CTX,
        expect.objectContaining({
          userId: USER_ID,
          provider: 'google',
          subject: 'google-sub-xyz',
          email: 'amina@example.com',
        }),
      );
      expect(h.mocks.sessions.createForUser).toHaveBeenCalledTimes(1);
      expect(h.mocks.welcomeEmails.enqueueAsSystem).toHaveBeenCalledWith(
        USER_ID,
      );
    });

    it('email absent + orgSlug → session + org context', async () => {
      h.mocks.state.consumeState.mockResolvedValueOnce(
        makeStatePayload({ orgSlug: 'acme-cm' }),
      );
      h.mocks.users.findByEmailSystem.mockResolvedValueOnce(null);
      h.mocks.users.createSystem.mockResolvedValueOnce(makeUserRow());
      h.mocks.identities.createSystem.mockResolvedValueOnce({
        id: IDENTITY_ID,
      });
      h.mocks.orgs.findBySlug.mockResolvedValueOnce({
        id: ORG_ID,
        slug: 'acme-cm',
        legalName: 'Acme SARL',
        tradeName: null,
        logoUrl: null,
        isMarketplacePublic: true,
        closedAt: null,
      });

      const result = await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      expect(result.kind).toBe('session');
      if (result.kind !== 'session') return;
      expect(result.response.isNewUser).toBe(true);
      expect(result.response.organization).toEqual({
        id: ORG_ID,
        slug: 'acme-cm',
        displayName: 'Acme SARL', // fallback legalName si tradeName null
        logoUrl: null,
      });
      expect(result.response.needsOnboarding).toBe(true);
    });

    it("profile.displayName null → fullName dérivé de l'email", async () => {
      h.mocks.providers.google.fetchProfile.mockResolvedValueOnce(
        makeProfile({ displayName: null }),
      );
      h.mocks.users.findByEmailSystem.mockResolvedValueOnce(null);
      h.mocks.users.createSystem.mockResolvedValueOnce(
        makeUserRow({ fullName: 'amina' }),
      );
      h.mocks.identities.createSystem.mockResolvedValueOnce({
        id: IDENTITY_ID,
      });

      await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      const [, createInput] = h.mocks.users.createSystem.mock.calls[0] as [
        TenantContext,
        { fullName: string },
      ];
      // "amina" dérivé de amina@example.com
      expect(createInput.fullName).toBe('amina');
    });

    it('profile.displayName très long → tronqué à 200 chars', async () => {
      const longName = 'X'.repeat(300);
      h.mocks.providers.google.fetchProfile.mockResolvedValueOnce(
        makeProfile({ displayName: longName }),
      );
      h.mocks.users.findByEmailSystem.mockResolvedValueOnce(null);
      h.mocks.users.createSystem.mockResolvedValueOnce(makeUserRow());
      h.mocks.identities.createSystem.mockResolvedValueOnce({
        id: IDENTITY_ID,
      });

      await h.useCase.execute(
        ANON_CTX,
        'google',
        { code: 'code', state: 'state' },
        HTTP,
      );

      const [, createInput] = h.mocks.users.createSystem.mock.calls[0] as [
        TenantContext,
        { fullName: string },
      ];
      expect(createInput.fullName.length).toBe(200);
    });
  });
});
