/**
 * Rôle : Tests unitaires de `OAuthLinkUseCase`. Vérifie les garde-fous
 * (config, provider, session, state) et les 3 issues du link
 * (création, already_linked, identity_linked_elsewhere).
 *
 * ⚠️ **Couverture — 3 catégories** :
 *
 *   **Garde-fous (avant échange de code)** :
 *     - `ctx.userId === null` → 401 `auth.session_required`
 *     - `OAUTH_ENABLED=false` → 503 `oauth.disabled`
 *     - provider `isEnabled() === false` → 404 `oauth.provider_disabled`
 *     - state `flow === 'login'` → 400 `oauth.state_invalid`
 *     - state sans `userId` (bug câblage) → 400 `oauth.state_invalid`
 *     - state `userId !== ctx.userId` → 403 `oauth.state_user_mismatch`
 *     - state HMAC/Redis invalide → propagate 400
 *
 *   **Échange + profil** :
 *     - `exchangeCode` KO → 502 `oauth.exchange_failed`
 *     - `fetchProfile` KO → 502 `oauth.userinfo_failed`
 *     - profil email null (Facebook) → PAS un blocage (le link accepte)
 *     - profil emailVerified=false (Google fresh) → PAS un blocage
 *
 *   **Création** :
 *     - happy path → identity créée, DTO retourné, subject non-exposé
 *     - already linked (même user, même provider) → 409 `oauth.already_linked`
 *     - identity linked to another user → 409 `oauth.identity_linked_elsewhere`
 *     - race condition (ownLink null + otherLink null, puis create 23505) → propagate ConflictException du repo
 *     - args passthrough (provider, subject, email, displayName, avatarUrl)
 *     - verify `create` appelé avec `ctx` (RLS)
 *
 * ⚠️ **Stratégie de mock** — `ConfigService`, `OAuthStateService`,
 *    `OAuthRepository`, et les 3 providers sont mockés. Aucune I/O DB,
 *    aucun réseau.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/oauth-link.use-case.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : 0002_identity, 0011_row_level_security.
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import type { OAuthLinkResponse, OAuthProvider } from '../oauth/oauth.dto';
import type { OAuthStatePayload } from '../oauth/oauth-state.service';
import type {
  OAuthProfile,
  OAuthTokens,
} from '../oauth/providers/base.provider';
import { OAuthLinkUseCase } from './oauth-link.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════════

const USER_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_USER_ID = '33333333-3333-4333-8333-333333333333';
const ORG_ID = '11111111-1111-4111-8111-111111111111';
const IDENTITY_ID = '44444444-4444-4444-8444-444444444444';

const AUTHENTICATED_CTX: TenantContext = {
  userId: USER_ID,
  organizationIds: [ORG_ID],
};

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

function makeIdentityRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: IDENTITY_ID,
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

function makeStatePayload(
  overrides: Partial<OAuthStatePayload> = {},
): OAuthStatePayload {
  return {
    flow: 'link',
    nonce: 'nonce-abc',
    userId: USER_ID,
    expiresAt: Date.now() + 300_000,
    ...overrides,
  };
}

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  useCase: OAuthLinkUseCase;
  mocks: {
    config: { get: ReturnType<typeof vi.fn> };
    state: { consumeState: ReturnType<typeof vi.fn> };
    identities: {
      findByUserAndProvider: ReturnType<typeof vi.fn>;
      findByProviderAndSubjectSystem: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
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

function makeProviderMocks() {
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
        return undefined;
      }),
    },
    state: { consumeState: vi.fn().mockResolvedValue(makeStatePayload()) },
    identities: {
      findByUserAndProvider: vi.fn().mockResolvedValue(null),
      findByProviderAndSubjectSystem: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue(makeIdentityRow()),
    },
    providers: {
      google: makeProviderMocks(),
      facebook: makeProviderMocks(),
      apple: makeProviderMocks(),
    },
  };

  const useCase = new OAuthLinkUseCase(
    mocks.config as unknown as ConfigService<AppConfiguration, true>,
    mocks.state as never,
    mocks.identities as never,
    mocks.providers.google as never,
    mocks.providers.facebook as never,
    mocks.providers.apple as never,
    { findById: vi.fn().mockResolvedValue(null) } as never,
    { send: vi.fn(), commonText: vi.fn(() => 'inconnu') } as never,
  );

  return { useCase, mocks };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('OAuthLinkUseCase', () => {
  let h: Harness;

  beforeEach(() => {
    h = createHarness();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Garde-fous (avant échange de code)
  // ══════════════════════════════════════════════════════════════════════════

  describe('garde-fous', () => {
    it('ctx.userId absent → 401 auth.session_required (avant tout)', async () => {
      const ctx: TenantContext = { userId: null, organizationIds: [] };

      try {
        await h.useCase.execute(ctx, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(UnauthorizedException);
        expect((err as UnauthorizedException).getResponse()).toMatchObject({
          code: 'auth.session_required',
          status: 401,
        });
      }
      // Le state NE doit PAS être consommé (fail-fast)
      expect(h.mocks.state.consumeState).not.toHaveBeenCalled();
    });

    it('OAUTH_ENABLED=false → 503 oauth.disabled', async () => {
      h.mocks.config.get.mockImplementation((key: string) => {
        if (key === 'oauth.enabled') return false;
        return undefined;
      });

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ServiceUnavailableException);
        expect(
          (err as ServiceUnavailableException).getResponse(),
        ).toMatchObject({ code: 'oauth.disabled' });
      }
      expect(h.mocks.state.consumeState).not.toHaveBeenCalled();
    });

    it('provider isEnabled()=false → 404 oauth.provider_disabled', async () => {
      h.mocks.providers.google.isEnabled.mockReturnValue(false);

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'oauth.provider_disabled',
        });
      }
    });

    it('state flow=login → 400 oauth.state_invalid', async () => {
      h.mocks.state.consumeState.mockResolvedValueOnce(
        makeStatePayload({ flow: 'login' }),
      );

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        expect((err as BadRequestException).getResponse()).toMatchObject({
          code: 'oauth.state_invalid',
        });
      }
      // Code NE doit PAS être échangé
      expect(h.mocks.providers.google.exchangeCode).not.toHaveBeenCalled();
    });

    it('state sans userId (bug câblage) → 400 oauth.state_invalid', async () => {
      h.mocks.state.consumeState.mockResolvedValueOnce(
        makeStatePayload({ userId: undefined }),
      );

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(BadRequestException);
        expect((err as BadRequestException).getResponse()).toMatchObject({
          code: 'oauth.state_invalid',
        });
      }
      expect(h.mocks.providers.google.exchangeCode).not.toHaveBeenCalled();
    });

    it('state userId ≠ ctx.userId → 403 oauth.state_user_mismatch (anti-CSRF)', async () => {
      h.mocks.state.consumeState.mockResolvedValueOnce(
        makeStatePayload({ userId: OTHER_USER_ID }),
      );

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ForbiddenException);
        expect((err as ForbiddenException).getResponse()).toMatchObject({
          code: 'oauth.state_user_mismatch',
        });
      }
      // Aucun échange de code, aucune identité créée
      expect(h.mocks.providers.google.exchangeCode).not.toHaveBeenCalled();
      expect(h.mocks.identities.create).not.toHaveBeenCalled();
    });

    it('state HMAC invalide → propagate 400 (OAuthStateService)', async () => {
      h.mocks.state.consumeState.mockRejectedValueOnce(
        new BadRequestException({
          code: 'oauth.state_invalid',
        }),
      );

      await expect(
        h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state'),
      ).rejects.toThrow(BadRequestException);
    });

    it('state expiré → propagate 400 oauth.state_expired', async () => {
      h.mocks.state.consumeState.mockRejectedValueOnce(
        new BadRequestException({
          code: 'oauth.state_expired',
        }),
      );

      await expect(
        h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state'),
      ).rejects.toThrow(BadRequestException);
    });

    it('state déjà consommé → propagate 400 oauth.state_already_used', async () => {
      h.mocks.state.consumeState.mockRejectedValueOnce(
        new BadRequestException({
          code: 'oauth.state_already_used',
        }),
      );

      await expect(
        h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Échange code → tokens → profil
  // ══════════════════════════════════════════════════════════════════════════

  describe('échange et profil', () => {
    it('exchangeCode KO → 502 (propagé)', async () => {
      h.mocks.providers.google.exchangeCode.mockRejectedValueOnce(
        new ConflictException({
          code: 'oauth.exchange_failed',
        }),
      );

      await expect(
        h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state'),
      ).rejects.toThrow(ConflictException);
      expect(h.mocks.providers.google.fetchProfile).not.toHaveBeenCalled();
    });

    it('fetchProfile KO → 502 (propagé)', async () => {
      h.mocks.providers.google.fetchProfile.mockRejectedValueOnce(
        new ConflictException({
          code: 'oauth.userinfo_failed',
        }),
      );

      await expect(
        h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state'),
      ).rejects.toThrow(ConflictException);
    });

    it('profil email null (Facebook) — accepté pour le link', async () => {
      h.mocks.providers.google.fetchProfile.mockResolvedValueOnce(
        makeProfile({ email: null }),
      );
      h.mocks.identities.create.mockResolvedValueOnce(
        makeIdentityRow({ email: null }),
      );

      // Doit réussir (link accepte email null — voir JSDoc)
      const result = await h.useCase.execute(
        AUTHENTICATED_CTX,
        'google',
        'code',
        'state',
      );

      expect(result.linked).toBe(true);
      expect(result.identity.email).toBeNull();
    });

    it('profil emailVerified=false (Google fresh) — accepté pour le link', async () => {
      h.mocks.providers.google.fetchProfile.mockResolvedValueOnce(
        makeProfile({ emailVerified: false }),
      );

      // Doit réussir (link accepte email non vérifié — voir JSDoc)
      const result = await h.useCase.execute(
        AUTHENTICATED_CTX,
        'google',
        'code',
        'state',
      );

      expect(result.linked).toBe(true);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Création du lien
  // ══════════════════════════════════════════════════════════════════════════

  describe('création', () => {
    it('happy path — identity créée + DTO retourné (subject non-exposé)', async () => {
      const result = await h.useCase.execute(
        AUTHENTICATED_CTX,
        'google',
        'code',
        'state',
      );

      expect(result.linked).toBe(true);
      expect(result.identity).toMatchObject({
        provider: 'google',
        email: 'amina@example.com',
        displayName: 'Amina Fotso',
        avatarUrl: 'https://lh3.googleusercontent.com/a/xxx',
        lastUsedAt: null,
      });
      // ⚠️ subject NON exposé
      expect(result.identity).not.toHaveProperty('subject');
      // linkedAt sérialisé en ISO string
      expect(result.identity.linkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it('create appelé avec ctx (RLS-scoped) + args passthrough', async () => {
      await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');

      expect(h.mocks.identities.create).toHaveBeenCalledTimes(1);
      const [calledCtx, calledParams] = h.mocks.identities.create.mock.calls[0];
      expect(calledCtx).toBe(AUTHENTICATED_CTX);
      expect(calledParams).toEqual({
        provider: 'google',
        subject: 'google-sub-xyz',
        email: 'amina@example.com',
        displayName: 'Amina Fotso',
        avatarUrl: 'https://lh3.googleusercontent.com/a/xxx',
      });
    });

    it('déjà lié (ownLink trouvé) → 409 oauth.already_linked', async () => {
      h.mocks.identities.findByUserAndProvider.mockResolvedValueOnce(
        makeIdentityRow(),
      );

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'oauth.already_linked',
        });
      }
      // Pas d'INSERT (pré-check a rejeté)
      expect(h.mocks.identities.create).not.toHaveBeenCalled();
    });

    it('identity linked to another user → 409 oauth.identity_linked_elsewhere', async () => {
      h.mocks.identities.findByProviderAndSubjectSystem.mockResolvedValueOnce(
        makeIdentityRow({ userId: OTHER_USER_ID }),
      );

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'oauth.identity_linked_elsewhere',
        });
      }
      expect(h.mocks.identities.create).not.toHaveBeenCalled();
    });

    it('race condition : pré-checks null mais create 23505 → propagate 409', async () => {
      // ownLink = null, otherLink = null (pré-checks)
      // create throw ConflictException (race avec un autre POST /link)
      h.mocks.identities.create.mockRejectedValueOnce(
        new ConflictException({
          code: 'oauth.already_linked',
        }),
      );

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'oauth.already_linked',
        });
      }
    });

    it('retour avec lastUsedAt null (jamais utilisé pour login)', async () => {
      // Cas standard — le lien vient d'être créé
      h.mocks.identities.create.mockResolvedValueOnce(
        makeIdentityRow({ lastUsedAt: null }),
      );

      const result = await h.useCase.execute(
        AUTHENTICATED_CTX,
        'google',
        'code',
        'state',
      );

      expect(result.identity.lastUsedAt).toBeNull();
    });

    it('déjà lié ailleurs + ownLink null → 409 identity_linked_elsewhere (pré-check prioritaire)', async () => {
      // Les deux pré-checks sont null sauf otherLink
      h.mocks.identities.findByUserAndProvider.mockResolvedValueOnce(null);
      h.mocks.identities.findByProviderAndSubjectSystem.mockResolvedValueOnce(
        makeIdentityRow({ userId: OTHER_USER_ID }),
      );

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect((err as ConflictException).getResponse()).toMatchObject({
          code: 'oauth.identity_linked_elsewhere',
        });
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Sécurité : state.userId ≠ ctx.userId → aucun effet
  // ══════════════════════════════════════════════════════════════════════════

  describe('sécurité CSRF OAuth', () => {
    it('state.userId≠ctx.userId → aucun échange, aucune création', async () => {
      h.mocks.state.consumeState.mockResolvedValueOnce(
        makeStatePayload({ userId: OTHER_USER_ID }),
      );

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', 'code', 'state');
      } catch {
        // throw attendu
      }

      // Vérifie qu'aucun side-effect n'a eu lieu
      expect(h.mocks.providers.google.exchangeCode).not.toHaveBeenCalled();
      expect(h.mocks.providers.google.fetchProfile).not.toHaveBeenCalled();
      expect(h.mocks.identities.findByUserAndProvider).not.toHaveBeenCalled();
      expect(
        h.mocks.identities.findByProviderAndSubjectSystem,
      ).not.toHaveBeenCalled();
      expect(h.mocks.identities.create).not.toHaveBeenCalled();
    });
  });
});
