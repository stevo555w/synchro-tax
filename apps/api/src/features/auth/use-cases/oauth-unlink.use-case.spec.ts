/**
 * Rôle : Tests unitaires de `OAuthUnlinkUseCase`. Vérifie les 4
 * garde-fous, le check `last_auth_method` (asymétrie password vs
 * OAuth-only), le happy path, et la gestion de race condition.
 *
 * ⚠️ **Couverture — 3 catégories** :
 *
 *   **Garde-fous (avant lookup)** :
 *     - `ctx.userId === null` → 401 `auth.session_required`
 *     - `OAUTH_ENABLED=false` → 503 `oauth.disabled`
 *     - provider inconnu (`'twitter' as OAuthProvider`) → 404
 *       `oauth.provider_unknown`
 *
 *   **Lookup + last_auth_method** :
 *     - `findByUserAndProvider` null → 404 `oauth.not_linked`
 *     - user introuvable (findById null) → 404 `auth.user_not_found`
 *     - **password user** + 1 lien → SUCCESS (pas de check count)
 *     - **password user** + 2 liens → SUCCESS (pas de check count)
 *     - **OAuth-only** + 1 lien → 422 `oauth.last_auth_method`
 *     - **OAuth-only** + 2 liens → SUCCESS
 *
 *   **Delete + réponse** :
 *     - happy path → `{ unlinked: true, provider }`, delete appelé
 *       avec `(ctx, link.id)`
 *     - delete retourne `false` (race) → 404 `oauth.not_linked`
 *     - `reason` custom → log contient le reason custom (spy logger)
 *     - `reason` absent → log contient le default `user_revocation`
 *
 * ⚠️ **Stratégie de mock** — `ConfigService`, `OAuthRepository`,
 *    `UsersRepository` mockés. Aucune I/O DB.
 *
 *    Le `Logger` est spy sur `Logger.prototype.log` et
 *    `Logger.prototype.warn` pour vérifier les traces (utile pour
 *    les raisons et la race condition — visibilité audit).
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/oauth-unlink.use-case.ts`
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
  UnprocessableEntityException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import type { OAuthProvider } from '../oauth/oauth.dto';
import type { UserIdentityProviderRow } from '../oauth/oauth.repository';
import type { UserRow } from '../users/users.repository';
import { OAuthUnlinkUseCase } from './oauth-unlink.use-case';

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════════

const USER_ID = '22222222-2222-4222-8222-222222222222';
const ORG_ID = '11111111-1111-4111-8111-111111111111';
const IDENTITY_ID = '44444444-4444-4444-8444-444444444444';

const AUTHENTICATED_CTX: TenantContext = {
  userId: USER_ID,
  organizationIds: [ORG_ID],
};

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: USER_ID,
    fullName: 'Amina Fotso',
    email: 'amina@example.com',
    emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
    phoneE164: null,
    phoneVerifiedAt: null,
    // Par défaut : password user (cas majoritaire)
    passwordHash: '$argon2id$v=19$m=19456,t=2,p=1$salt$hash',
    status: 'active',
    locale: 'fr',
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    passwordChangedAt: null,
    anonymizedAt: null,
    createdAt: new Date('2025-01-01T00:00:00Z'),
    updatedAt: new Date('2026-06-01T00:00:00Z'),
    identityProvider: null,
    identitySubject: null,
    ...overrides,
  };
}

function makeIdentityRow(
  overrides: Partial<UserIdentityProviderRow> = {},
): UserIdentityProviderRow {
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

// ══════════════════════════════════════════════════════════════════════════════
// HARNESS
// ══════════════════════════════════════════════════════════════════════════════

interface Harness {
  useCase: OAuthUnlinkUseCase;
  mocks: {
    config: { get: ReturnType<typeof vi.fn> };
    identities: {
      findByUserAndProvider: ReturnType<typeof vi.fn>;
      countForUser: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    users: {
      findById: ReturnType<typeof vi.fn>;
    };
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
    identities: {
      findByUserAndProvider: vi.fn().mockResolvedValue(makeIdentityRow()),
      countForUser: vi.fn().mockResolvedValue(1),
      delete: vi.fn().mockResolvedValue(true),
    },
    users: {
      findById: vi.fn().mockResolvedValue(makeUserRow()),
    },
  };

  const useCase = new OAuthUnlinkUseCase(
    mocks.config as unknown as ConfigService<AppConfiguration, true>,
    mocks.identities as never,
    mocks.users as never,
    { send: vi.fn(), commonText: vi.fn(() => 'inconnu') } as never,
  );

  return { useCase, mocks };
}

// ══════════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════════

describe('OAuthUnlinkUseCase', () => {
  let h: Harness;

  beforeEach(() => {
    h = createHarness();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Garde-fous (avant lookup)
  // ══════════════════════════════════════════════════════════════════════════

  describe('garde-fous', () => {
    it('ctx.userId absent → 401 auth.session_required (avant tout)', async () => {
      const ctx: TenantContext = { userId: null, organizationIds: [] };

      try {
        await h.useCase.execute(ctx, 'google', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(UnauthorizedException);
        expect((err as UnauthorizedException).getResponse()).toMatchObject({
          code: 'auth.session_required',
          status: 401,
        });
      }
      // Aucun lookup (fail-fast)
      expect(h.mocks.identities.findByUserAndProvider).not.toHaveBeenCalled();
    });

    it('OAUTH_ENABLED=false → 503 oauth.disabled', async () => {
      h.mocks.config.get.mockImplementation((key: string) => {
        if (key === 'oauth.enabled') return false;
        return undefined;
      });

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(ServiceUnavailableException);
        expect(
          (err as ServiceUnavailableException).getResponse(),
        ).toMatchObject({ code: 'oauth.disabled' });
      }
      expect(h.mocks.identities.findByUserAndProvider).not.toHaveBeenCalled();
    });

    it('provider inconnu (cast) → 404 oauth.provider_unknown', async () => {
      // Cast explicite — le pipe Zod aurait rejeté avant, mais on
      // teste la défense runtime du use-case.
      try {
        await h.useCase.execute(
          AUTHENTICATED_CTX,
          'twitter' as OAuthProvider,
          {},
        );
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'oauth.provider_unknown',
        });
      }
      expect(h.mocks.identities.findByUserAndProvider).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Lookup du lien
  // ══════════════════════════════════════════════════════════════════════════

  describe('lookup du lien', () => {
    it('lien absent → 404 oauth.not_linked', async () => {
      h.mocks.identities.findByUserAndProvider.mockResolvedValueOnce(null);

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'oauth.not_linked',
        });
      }
      // Aucun delete tenté
      expect(h.mocks.identities.delete).not.toHaveBeenCalled();
    });

    it('user introuvable → 404 auth.user_not_found', async () => {
      h.mocks.users.findById.mockResolvedValueOnce(null);

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'auth.user_not_found',
        });
      }
      expect(h.mocks.identities.delete).not.toHaveBeenCalled();
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Garde-fou last_auth_method
  // ══════════════════════════════════════════════════════════════════════════

  describe('garde-fou last_auth_method', () => {
    it('password user + 1 lien → SUCCESS (countForUser NON appelé)', async () => {
      // passwordHash non-null = password user
      h.mocks.users.findById.mockResolvedValueOnce(
        makeUserRow({ passwordHash: '$argon2id$...' }),
      );

      const result = await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});

      expect(result.unlinked).toBe(true);
      // countForUser PAS appelé (optimisation — check passwordHash
      // suffit pour les password users)
      expect(h.mocks.identities.countForUser).not.toHaveBeenCalled();
      expect(h.mocks.identities.delete).toHaveBeenCalledWith(
        AUTHENTICATED_CTX,
        IDENTITY_ID,
      );
    });

    it('password user + 2 liens → SUCCESS (peu importe le nombre)', async () => {
      h.mocks.users.findById.mockResolvedValueOnce(
        makeUserRow({ passwordHash: '$argon2id$...' }),
      );
      // Même si count=2, on ne le regarde pas (password présent)

      const result = await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});

      expect(result.unlinked).toBe(true);
      expect(h.mocks.identities.countForUser).not.toHaveBeenCalled();
    });

    it('OAuth-only + 1 lien → 422 oauth.last_auth_method', async () => {
      h.mocks.users.findById.mockResolvedValueOnce(
        makeUserRow({ passwordHash: null }),
      );
      h.mocks.identities.countForUser.mockResolvedValueOnce(1);

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        expect(
          (err as UnprocessableEntityException).getResponse(),
        ).toMatchObject({
          code: 'oauth.last_auth_method',
          status: 422,
        });
      }
      // countForUser appelé (check nécessaire)
      expect(h.mocks.identities.countForUser).toHaveBeenCalledWith(
        AUTHENTICATED_CTX,
      );
      // Delete NON tenté
      expect(h.mocks.identities.delete).not.toHaveBeenCalled();
    });

    it('OAuth-only + 2 liens → SUCCESS (reste 1 lien après)', async () => {
      h.mocks.users.findById.mockResolvedValueOnce(
        makeUserRow({ passwordHash: null }),
      );
      h.mocks.identities.countForUser.mockResolvedValueOnce(2);

      const result = await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});

      expect(result.unlinked).toBe(true);
      expect(h.mocks.identities.countForUser).toHaveBeenCalledWith(
        AUTHENTICATED_CTX,
      );
      expect(h.mocks.identities.delete).toHaveBeenCalledTimes(1);
    });

    it('OAuth-only + 3+ liens → SUCCESS (laisse 2+ liens)', async () => {
      h.mocks.users.findById.mockResolvedValueOnce(
        makeUserRow({ passwordHash: null }),
      );
      h.mocks.identities.countForUser.mockResolvedValueOnce(3);

      const result = await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});

      expect(result.unlinked).toBe(true);
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Delete + réponse
  // ══════════════════════════════════════════════════════════════════════════

  describe('delete et réponse', () => {
    it('happy path — response { unlinked: true, provider }', async () => {
      const result = await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});

      expect(result).toEqual({
        unlinked: true,
        provider: 'google',
      });
    });

    it('delete appelé avec (ctx, link.id)', async () => {
      await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});

      expect(h.mocks.identities.delete).toHaveBeenCalledTimes(1);
      const [calledCtx, calledId] = h.mocks.identities.delete.mock.calls[0];
      expect(calledCtx).toBe(AUTHENTICATED_CTX);
      expect(calledId).toBe(IDENTITY_ID);
    });

    it('delete retourne false (race) → 404 oauth.not_linked', async () => {
      h.mocks.identities.delete.mockResolvedValueOnce(false);

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(NotFoundException);
        expect((err as NotFoundException).getResponse()).toMatchObject({
          code: 'oauth.not_linked',
        });
      }
    });

    it('provider facebook → response echoes facebook', async () => {
      h.mocks.identities.findByUserAndProvider.mockResolvedValueOnce(
        makeIdentityRow({ provider: 'facebook' }),
      );

      const result = await h.useCase.execute(AUTHENTICATED_CTX, 'facebook', {});

      expect(result.provider).toBe('facebook');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Logging (reason + race)
  // ══════════════════════════════════════════════════════════════════════════

  describe('logging', () => {
    it('reason custom → log contient le reason', async () => {
      const logSpy = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);

      await h.useCase.execute(AUTHENTICATED_CTX, 'google', {
        reason: 'Changement de compte Google personnel.',
      });

      expect(logSpy).toHaveBeenCalledTimes(1);
      const logMessage = logSpy.mock.calls[0][0] as string;
      expect(logMessage).toContain(
        'reason=Changement de compte Google personnel.',
      );
    });

    it('reason absent → log contient le default user_revocation', async () => {
      const logSpy = vi
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);

      await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});

      expect(logSpy).toHaveBeenCalledTimes(1);
      const logMessage = logSpy.mock.calls[0][0] as string;
      expect(logMessage).toContain('reason=user_revocation');
    });

    it('race condition → log warn', async () => {
      const warnSpy = vi
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      h.mocks.identities.delete.mockResolvedValueOnce(false);

      try {
        await h.useCase.execute(AUTHENTICATED_CTX, 'google', {});
      } catch {
        // throw attendu
      }

      expect(warnSpy).toHaveBeenCalled();
      const warnMessage = warnSpy.mock.calls[0][0] as string;
      expect(warnMessage).toContain('race condition');
    });
  });
});
