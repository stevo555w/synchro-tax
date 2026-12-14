/**
 * Rôle : Tests unitaires de `LoginUseCase` (flow MFA 2 étapes).
 * Tous les repositories/services externes mockés — aucune connexion DB,
 * aucune connexion Redis.
 *
 * Vérifie :
 *   - email inconnu → 401 `auth.invalid_credentials` (anti-énumération)
 *   - mdp faux → 401 + incrément `failedLoginCount`
 *   - 5ᵉ échec → 403 `auth.user_locked`
 *   - compte `disabled` → 403 `auth.user_disabled`
 *   - compte `anonymized` → 401 `auth.invalid_credentials`
 *   - **TOTP enrôlé → 401 `auth.mfa_required` + `challengeToken`
 *     présent, PAS de session créée, PAS de `touchLastLogin`**
 *   - **TOTP enrôlé + org-scoped → `challengeToken.generate()` appelé
 *     avec `(userId, organizationId, ipAddress, userAgent)`**
 *   - pas de TOTP → session créée + reset + `touchLastLogin`
 *   - rehash silencieux si `needsRehash()`
 *
 * ⚠️ **Ce qui N'EST PLUS testé ici** (car supprimé du use-case) :
 *   - validation de `mfaCode` sur `/login` → déplacée dans
 *     `MfaChallengeUseCase` ;
 *   - branche `auth.mfa_invalid` sur `/login` → idem ;
 *   - `verifyTotpForLogin()` n'est plus appelé par ce use-case.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/login.use-case.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migration d'origine : 0002_identity, 0019_channels_security
 */

import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { UserRow } from '../users/users.repository';
import { LoginUseCase } from './login.use-case';

// ══════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════

function makeCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 'user-uuid',
    fullName: 'Amina Fotso',
    email: 'amina@example.cm',
    emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
    phoneE164: '+237655000000',
    phoneVerifiedAt: new Date('2026-01-01T00:00:00Z'),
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

// ══════════════════════════════════════════════════════════════════════════
// SUITE
// ══════════════════════════════════════════════════════════════════════════

describe('LoginUseCase (flow MFA 2 étapes)', () => {
  let users: ReturnType<typeof makeUsersRepo>;
  let sessions: ReturnType<typeof makeSessions>;
  let mfa: ReturnType<typeof makeMfa>;
  let password: ReturnType<typeof makePassword>;
  let challengeToken: ReturnType<typeof makeChallengeToken>;
  let devices: ReturnType<typeof makeDevices>;
  let authEmail: ReturnType<typeof makeAuthEmail>;
  let challenges: ReturnType<typeof makeChallenges>;
  let useCase: LoginUseCase;

  // ── Factories de mocks ────────────────────────────────────────────────
  function makeUsersRepo() {
    return {
      findByEmail: vi.fn(),
      findByPhone: vi.fn(),
      recordFailedLogin: vi.fn(),
      resetFailedLogin: vi.fn(),
      touchLastLogin: vi.fn(),
      updatePasswordHash: vi.fn(),
    };
  }
  function makeSessions() {
    return {
      createForUser: vi.fn(),
      countActiveForUser: vi.fn(),
      findLatestOrganizationForDevice: vi.fn(),
      findLatestOrganizationForClientDevice: vi.fn(),
    };
  }
  function makeChallenges() {
    return {
      findActiveByPurpose: vi.fn(),
      createForDelivery: vi.fn(),
    };
  }
  function makeDevices() {
    return { ensureForLogin: vi.fn() };
  }
  function makeAuthEmail() {
    return {
      send: vi.fn().mockResolvedValue(true),
      localizedUrl: vi.fn((path: string) => `https://example.test${path}`),
      sendNewDeviceNotification: vi.fn().mockResolvedValue(true),
      commonText: vi.fn(() => 'inconnu'),
    };
  }
  function makeMfa() {
    // ⚠️ Le use-case n'utilise QUE `hasConfirmedTotp`.
    //    `verifyTotpForLogin` a été déplacé dans `MfaChallengeUseCase`.
    return {
      hasConfirmedTotp: vi.fn(),
    };
  }
  function makePassword() {
    return {
      verify: vi.fn(),
      hash: vi.fn(),
      needsRehash: vi.fn(),
    };
  }
  function makeChallengeToken() {
    // ⚠️ `generate()` est appelé quand TOTP enrôlé :
    //    generate(userId, organizationId, ipAddress, userAgent)
    return { generate: vi.fn() };
  }

  beforeEach(() => {
    users = makeUsersRepo();
    sessions = makeSessions();
    mfa = makeMfa();
    password = makePassword();
    challengeToken = makeChallengeToken();
    devices = makeDevices();
    authEmail = makeAuthEmail();
    challenges = makeChallenges();
    useCase = new LoginUseCase(
      users as never,
      sessions as never,
      mfa as never,
      password as never,
      challengeToken as never,
      authEmail as never,
      challenges as never,
      devices as never,
      { issue: vi.fn(async (id: string) => `watch-${id}`) } as never,
    );
    devices.ensureForLogin.mockImplementation(
      (_ctx: unknown, _userId: string, deviceId: string | null) =>
        Promise.resolve({ deviceId, isNew: false }),
    );
  });

  const baseInput = {
    email: 'amina@example.cm',
    password: 'CorrectHorseBattery&123',
    ipAddress: '203.0.113.7',
    userAgent: 'Mozilla/5.0',
    deviceId: null,
    ttlSeconds: 86_400,
  };

  it('pending email login durably queues verification without waiting for delivery', async () => {
    users.findByEmail.mockResolvedValue(
      makeUserRow({
        status: 'pending_verification',
        emailVerifiedAt: null,
        phoneVerifiedAt: null,
      }),
    );
    password.verify.mockResolvedValue(true);
    password.needsRehash.mockReturnValue(false);
    challenges.findActiveByPurpose.mockResolvedValue(null);
    challenges.createForDelivery.mockResolvedValue({
      challengeId: 'challenge-uuid',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    });

    const error = await useCase
      .execute(makeCtx(), baseInput)
      .catch((err) => err);
    expect(error).toBeInstanceOf(ForbiddenException);
    if (error instanceof ForbiddenException) {
      expect(error.getResponse()).toMatchObject({
        code: 'auth.pending_verification',
        deliveryQueued: true,
      });
    }

    expect(authEmail.send).not.toHaveBeenCalled();
    expect(challenges.createForDelivery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        purpose: 'signup',
        channel: 'email',
      }),
    );
  });

  it('pending phone login queues verification without waiting for SMS delivery', async () => {
    users.findByPhone.mockResolvedValue(
      makeUserRow({
        email: null,
        emailVerifiedAt: null,
        phoneVerifiedAt: null,
        status: 'pending_verification',
      }),
    );
    password.verify.mockResolvedValue(true);
    password.needsRehash.mockReturnValue(false);
    challenges.findActiveByPurpose.mockResolvedValue(null);
    challenges.createForDelivery.mockResolvedValue({
      challengeId: 'challenge-uuid',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    });

    await expect(
      useCase.execute(makeCtx(), {
        ...baseInput,
        email: undefined,
        phoneE164: '+237655000000',
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(authEmail.send).not.toHaveBeenCalled();
    expect(challenges.createForDelivery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        purpose: 'signup',
        channel: 'phone',
      }),
    );
  });

  it('pending login reports an already queued delivery without replacing its challenge', async () => {
    users.findByEmail.mockResolvedValue(
      makeUserRow({
        status: 'pending_verification',
        emailVerifiedAt: null,
        phoneVerifiedAt: null,
      }),
    );
    password.verify.mockResolvedValue(true);
    password.needsRehash.mockReturnValue(false);
    challenges.findActiveByPurpose.mockResolvedValue({
      id: 'existing-challenge',
      createdAt: new Date(Date.now() - 10_000),
      expiresAt: new Date(Date.now() + 590_000),
      deliveryPending: true,
    });

    const error = await useCase
      .execute(makeCtx(), baseInput)
      .catch((err) => err);

    expect(error).toBeInstanceOf(ForbiddenException);
    if (error instanceof ForbiddenException) {
      expect(error.getResponse()).toMatchObject({
        code: 'auth.pending_verification',
        deliveryQueued: true,
      });
    }
    expect(challenges.createForDelivery).not.toHaveBeenCalled();
  });

  // ══════════════════════════════════════════════════════════════════════
  // Anti-énumération
  // ══════════════════════════════════════════════════════════════════════

  it('email inconnu → 401 auth.invalid_credentials (anti-énumération)', async () => {
    users.findByEmail.mockResolvedValue(null);
    password.verify.mockResolvedValue(false);

    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toMatchObject({
      response: { code: 'auth.invalid_credentials' },
    });

    // Le verify() a bien été appelé sur DUMMY_HASH (anti-timing).
    expect(password.verify).toHaveBeenCalledOnce();
  });

  it('téléphone inconnu → 401 auth.invalid_credentials', async () => {
    users.findByPhone.mockResolvedValue(null);
    password.verify.mockResolvedValue(false);

    await expect(
      useCase.execute(makeCtx(), {
        ...baseInput,
        email: undefined,
        phoneE164: '+237699999999',
      }),
    ).rejects.toMatchObject({
      response: { code: 'auth.invalid_credentials' },
    });

    expect(users.findByPhone).toHaveBeenCalledWith(
      expect.anything(),
      '+237699999999',
    );
  });

  it('compte anonymisé → 401 auth.invalid_credentials (indistinguable)', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ status: 'anonymized' }));

    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toMatchObject({
      response: { code: 'auth.invalid_credentials' },
    });
  });

  // ══════════════════════════════════════════════════════════════════════
  // Mot de passe faux / lockout
  // ══════════════════════════════════════════════════════════════════════

  it('mot de passe faux → 401 + incrément failedLoginCount', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(false);
    users.recordFailedLogin.mockResolvedValue(
      makeUserRow({ status: 'active', failedLoginCount: 1 }),
    );

    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    expect(users.recordFailedLogin).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      5, // MAX_FAILED_ATTEMPTS
      900, // LOCK_SECONDS
    );
  });

  it('5ᵉ échec → 403 auth.user_locked', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(false);
    users.recordFailedLogin.mockResolvedValue(
      makeUserRow({
        status: 'locked',
        lockedUntil: new Date(Date.now() + 900_000),
      }),
    );

    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toMatchObject({
      response: { code: 'auth.user_locked' },
    });
  });

  it('compte déjà verrouillé → 403 auth.user_locked avant vérif mdp', async () => {
    users.findByEmail.mockResolvedValue(
      makeUserRow({
        status: 'locked',
        lockedUntil: new Date(Date.now() + 900_000),
      }),
    );

    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toMatchObject({
      response: { code: 'auth.user_locked' },
    });

    // Pas de verify() : le statut est rejeté avant.
    expect(password.verify).not.toHaveBeenCalled();
  });

  it('compte disabled → 403 auth.user_disabled', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ status: 'disabled' }));

    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toMatchObject({
      response: { code: 'auth.user_disabled' },
    });
  });

  it('compte OAuth-only par email → 401 auth.password_login_unavailable', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ passwordHash: null }));
    password.verify.mockResolvedValue(false);

    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toMatchObject({
      response: { code: 'auth.password_login_unavailable', status: 401 },
    });
    expect(password.verify).toHaveBeenCalledOnce();
  });

  it('compte sans mot de passe par téléphone garde la réponse générique', async () => {
    users.findByPhone.mockResolvedValue(
      makeUserRow({ passwordHash: null, emailVerifiedAt: null }),
    );
    password.verify.mockResolvedValue(false);

    await expect(
      useCase.execute(makeCtx(), {
        ...baseInput,
        email: undefined,
        phoneE164: '+237655000000',
      }),
    ).rejects.toMatchObject({
      response: { code: 'auth.invalid_credentials' },
    });
  });

  // ══════════════════════════════════════════════════════════════════════
  // MFA — détection et challenge token
  // ══════════════════════════════════════════════════════════════════════

  it('TOTP enrôlé → 401 auth.mfa_required + challengeToken, PAS de session', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(true);
    challengeToken.generate.mockReturnValue('MOCKED_CHALLENGE_TOKEN');

    try {
      await useCase.execute(makeCtx(), baseInput);
      expect.fail('devrait throw UnauthorizedException');
    } catch (err) {
      expect(err).toBeInstanceOf(UnauthorizedException);
      const response = (err as UnauthorizedException).getResponse() as Record<
        string,
        unknown
      >;
      expect(response.code).toBe('auth.mfa_required');
      expect(response.requiresMfa).toBe(true);
      expect(response.challengeToken).toBe('MOCKED_CHALLENGE_TOKEN');
    }

    // ⚠️ AUCUNE session créée à cette étape (LoginUseCase refuse).
    expect(sessions.createForUser).not.toHaveBeenCalled();
    // ⚠️ touchLastLogin PAS appelé — sera fait par MfaChallengeUseCase.
    expect(users.touchLastLogin).not.toHaveBeenCalled();
    // ⚠️ resetFailedLogin OUI — appelé AVANT la détection MFA.
    expect(users.resetFailedLogin).toHaveBeenCalled();
    // ⚠️ hash rehash — non appelé (pas de session créée).
    expect(users.updatePasswordHash).not.toHaveBeenCalled();
  });

  it('TOTP enrôlé + login générique → generate(userId, null, ip, ua)', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(true);
    challengeToken.generate.mockReturnValue('MOCKED_CHALLENGE_TOKEN');

    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );

    // ⚠️ `organizationId` = null (login générique).
    expect(challengeToken.generate).toHaveBeenCalledWith(
      'user-uuid',
      null,
      '203.0.113.7',
      'Mozilla/5.0',
    );
  });

  it('TOTP enrôlé + login org-scoped → generate(userId, orgId, ip, ua)', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(true);
    challengeToken.generate.mockReturnValue('MOCKED_CHALLENGE_TOKEN');

    await expect(
      useCase.execute(makeCtx(), {
        ...baseInput,
        organizationId: 'acme-org-uuid',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    // ⚠️ `organizationId` = 'acme-org-uuid' — embarqué dans le token signé.
    expect(challengeToken.generate).toHaveBeenCalledWith(
      'user-uuid',
      'acme-org-uuid',
      '203.0.113.7',
      'Mozilla/5.0',
    );
  });

  it('TOTP enrôlé + UserAgent null → generate(userId, orgId, ip, null)', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(true);
    challengeToken.generate.mockReturnValue('MOCKED_CHALLENGE_TOKEN');

    await expect(
      useCase.execute(makeCtx(), {
        ...baseInput,
        userAgent: null,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(challengeToken.generate).toHaveBeenCalledWith(
      'user-uuid',
      null,
      '203.0.113.7',
      null,
    );
  });

  // ══════════════════════════════════════════════════════════════════════
  // Succès sans MFA
  // ══════════════════════════════════════════════════════════════════════

  it('pas de TOTP → session créée + reset + touch_last_login', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(false);
    password.needsRehash.mockReturnValue(false);
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {
        id: 'session-uuid',
        ipAddress: '203.0.113.7',
        userAgent: 'Mozilla/5.0',
        createdAt: '2026-06-01T10:00:00.000Z',
        lastSeenAt: '2026-06-01T10:00:00.000Z',
        expiresAt: '2026-06-02T10:00:00.000Z',
        revokedAt: null,
        revocationReason: null,
        deviceId: null,
        isCurrent: true,
      },
    });
    sessions.countActiveForUser.mockResolvedValue(1);

    const result = await useCase.execute(makeCtx(), baseInput);

    expect(result.kind).toBe('session');
    expect(users.resetFailedLogin).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
    );
    expect(users.touchLastLogin).toHaveBeenCalled();
    expect(sessions.createForUser).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      expect.objectContaining({
        userId: 'user-uuid',
        ipAddress: '203.0.113.7',
        userAgent: 'Mozilla/5.0',
        organizationId: null,
      }),
    );
    // ⚠️ challengeToken.generate PAS appelé — pas de MFA.
    expect(challengeToken.generate).not.toHaveBeenCalled();
  });

  it('notifie un nouvel appareil après une connexion réussie', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(false);
    password.needsRehash.mockReturnValue(false);
    devices.ensureForLogin.mockResolvedValue({
      deviceId: 'device-uuid',
      isNew: true,
    });
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {
        id: 'session-uuid',
        ipAddress: '203.0.113.7',
        userAgent: 'Mozilla/5.0',
        createdAt: '2026-06-01T10:00:00.000Z',
        lastSeenAt: '2026-06-01T10:00:00.000Z',
        expiresAt: '2026-06-02T10:00:00.000Z',
        revokedAt: null,
        revocationReason: null,
        deviceId: 'device-uuid',
        isCurrent: true,
      },
    });
    sessions.countActiveForUser.mockResolvedValue(3);

    await useCase.execute(makeCtx(), {
      ...baseInput,
      deviceId: 'device-uuid',
    });

    expect(sessions.createForUser).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ deviceId: 'device-uuid' }),
    );
    await vi.waitFor(() => {
      expect(sessions.countActiveForUser).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
      );
      expect(authEmail.sendNewDeviceNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'amina@example.cm',
          activeSessions: 3,
          userAgent: 'Mozilla/5.0',
        }),
      );
    });
  });

  it('does not wait for the new-device notification before returning the session', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(false);
    password.needsRehash.mockReturnValue(false);
    devices.ensureForLogin.mockResolvedValue({
      deviceId: 'device-uuid',
      isNew: true,
    });
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {} as never,
    });

    let resolveSessionCount!: (count: number) => void;
    sessions.countActiveForUser.mockReturnValue(
      new Promise<number>((resolve) => {
        resolveSessionCount = resolve;
      }),
    );

    const result = await useCase.execute(makeCtx(), baseInput);

    expect(result.kind).toBe('session');
    expect(sessions.countActiveForUser).toHaveBeenCalledOnce();
    expect(authEmail.sendNewDeviceNotification).not.toHaveBeenCalled();

    resolveSessionCount(1);
    await vi.waitFor(() => {
      expect(authEmail.sendNewDeviceNotification).toHaveBeenCalledOnce();
    });
  });

  it('pas de TOTP + org-scoped → session porte organizationId', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(false);
    password.needsRehash.mockReturnValue(false);
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {} as never,
    });

    await useCase.execute(makeCtx(), {
      ...baseInput,
      organizationId: 'acme-org-uuid',
    });

    expect(sessions.createForUser).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      expect.objectContaining({ organizationId: 'acme-org-uuid' }),
    );
  });

  it('résout la préférence du client en parallèle de l’appareil', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(false);
    password.needsRehash.mockReturnValue(false);
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {} as never,
    });

    let resolveDevice!: (device: { deviceId: string; isNew: boolean }) => void;
    let resolveOrganization!: (organizationId: string | null) => void;
    devices.ensureForLogin.mockReturnValue(
      new Promise((resolve) => {
        resolveDevice = resolve;
      }),
    );
    sessions.findLatestOrganizationForClientDevice.mockReturnValue(
      new Promise((resolve) => {
        resolveOrganization = resolve;
      }),
    );

    const execution = useCase.execute(makeCtx(), {
      ...baseInput,
      deviceId: 'client-device-id',
    });

    await vi.waitFor(() => {
      expect(devices.ensureForLogin).toHaveBeenCalledOnce();
      expect(
        sessions.findLatestOrganizationForClientDevice,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'user-uuid' }),
        'user-uuid',
        'client-device-id',
      );
    });

    resolveDevice({ deviceId: 'device-uuid', isNew: false });
    resolveOrganization('recent-org-id');
    await execution;

    expect(sessions.createForUser).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        deviceId: 'device-uuid',
        organizationId: 'recent-org-id',
      }),
    );
  });

  // ══════════════════════════════════════════════════════════════════════
  // Rehash
  // ══════════════════════════════════════════════════════════════════════

  it('rehash silencieux si needsRehash()', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(false);
    password.needsRehash.mockReturnValue(true);
    password.hash.mockResolvedValue('$argon2id$new$hash');
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {} as never,
    });

    await useCase.execute(makeCtx(), baseInput);

    expect(password.hash).toHaveBeenCalledWith(baseInput.password);
    expect(users.updatePasswordHash).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      '$argon2id$new$hash',
    );
  });

  // ══════════════════════════════════════════════════════════════════════
  // Retour (non-régression)
  // ══════════════════════════════════════════════════════════════════════

  it('retour succès → { kind: "session", token, session, user }', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    password.verify.mockResolvedValue(true);
    mfa.hasConfirmedTotp.mockResolvedValue(false);
    password.needsRehash.mockReturnValue(false);
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {
        id: 'session-uuid',
        ipAddress: '203.0.113.7',
        userAgent: 'Mozilla/5.0',
        createdAt: '2026-06-01T10:00:00.000Z',
        lastSeenAt: '2026-06-01T10:00:00.000Z',
        expiresAt: '2026-06-02T10:00:00.000Z',
        revokedAt: null,
        revocationReason: null,
        deviceId: null,
        isCurrent: true,
      },
    });

    const result = await useCase.execute(makeCtx(), baseInput);

    expect(result).toEqual(
      expect.objectContaining({
        kind: 'session',
        token: 'guc_abc',
        user: expect.objectContaining({
          id: 'user-uuid',
          email: 'amina@example.cm',
        }),
      }),
    );
    // ⚠️ Aucun champ sensible dans user.
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.user).not.toHaveProperty('failedLoginCount');
    expect(result.user).not.toHaveProperty('lockedUntil');
    expect(result.user).not.toHaveProperty('identityProvider');
    expect(result.user).not.toHaveProperty('identitySubject');
  });
});
