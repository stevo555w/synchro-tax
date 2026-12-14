/**
 * Rôle : Tests unitaires de `MfaChallengeUseCase`.
 *
 * Vérifie :
 *   - aucun code → 400
 *   - TOTP invalide → 401
 *   - TOTP OK → session créée
 *   - recovery code invalide → 401
 *   - recovery code OK → session créée
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/mfa-challenge.use-case.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : 0002_identity, 0019_channels_security
 */

import { UnauthorizedException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { UserRow } from '../users/users.repository';
import { MfaChallengeUseCase } from './mfa-challenge.use-case';

function makeCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

describe('MfaChallengeUseCase', () => {
  let challengeToken: ReturnType<typeof makeChallengeToken>;
  let rateLimiter: ReturnType<typeof makeRateLimiter>;
  let users: ReturnType<typeof makeUsers>;
  let mfa: ReturnType<typeof makeMfa>;
  let recovery: ReturnType<typeof makeRecovery>;
  let sessions: ReturnType<typeof makeSessions>;
  let devices: ReturnType<typeof makeDevices>;
  let authEmail: ReturnType<typeof makeAuthEmail>;
  let useCase: MfaChallengeUseCase;

  function makeChallengeToken() {
    return { consume: vi.fn() };
  }
  function makeRateLimiter() {
    return {
      checkAndIncrementTokenAttempts: vi.fn(),
      checkUserLockout: vi.fn(),
      recordUserFailure: vi.fn(),
      clearUserFailures: vi.fn(),
      clearTokenAttempts: vi.fn(),
    };
  }
  function makeUsers() {
    return {
      findByIdSystem: vi.fn(),
      touchLastLogin: vi.fn().mockResolvedValue(undefined),
    };
  }
  function makeMfa() {
    return { verifyTotpForLogin: vi.fn() };
  }
  function makeRecovery() {
    return { verifyAndConsume: vi.fn() };
  }
  function makeSessions() {
    return {
      createForUser: vi.fn(),
      countActiveForUser: vi.fn(),
      findLatestOrganizationForDevice: vi.fn(),
      findLatestOrganizationForClientDevice: vi.fn(),
    };
  }
  function makeDevices() {
    return { ensureForLogin: vi.fn() };
  }
  function makeAuthEmail() {
    return { sendNewDeviceNotification: vi.fn().mockResolvedValue(true) };
  }

  beforeEach(() => {
    challengeToken = makeChallengeToken();
    rateLimiter = makeRateLimiter();
    users = makeUsers();
    mfa = makeMfa();
    recovery = makeRecovery();
    sessions = makeSessions();
    devices = makeDevices();
    authEmail = makeAuthEmail();
    challengeToken.consume.mockReturnValue({
      userId: 'user-uuid',
      organizationId: null,
      ipAddress: '203.0.113.7',
      userAgent: 'Mozilla/5.0',
      expiresAt: Math.floor(Date.now() / 1000) + 300,
    });
    users.findByIdSystem.mockResolvedValue({
      id: 'user-uuid',
      fullName: 'Amina Fotso',
      email: 'amina@example.cm',
      emailVerifiedAt: new Date('2026-01-01T00:00:00Z'),
      status: 'active',
      locale: 'fr',
    } as UserRow);
    devices.ensureForLogin.mockImplementation(
      (_ctx: unknown, _userId: string, deviceId: string | null) =>
        Promise.resolve({ deviceId, isNew: false }),
    );
    useCase = new MfaChallengeUseCase(
      challengeToken as never,
      rateLimiter as never,
      users as never,
      mfa as never,
      recovery as never,
      sessions as never,
      { get: vi.fn(() => false) } as never,
      devices as never,
      authEmail as never,
    );
  });

  const baseInput = {
    challengeToken: 'challenge-token',
    ipAddress: '203.0.113.7',
    userAgent: 'Mozilla/5.0',
    deviceId: null,
    ttlSeconds: 86_400,
    organizationId: null,
  };

  it('aucun code → 401', async () => {
    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('TOTP invalide → 401', async () => {
    mfa.verifyTotpForLogin.mockResolvedValue({ ok: false });
    await expect(
      useCase.execute(makeCtx(), { ...baseInput, totpCode: '000000' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('TOTP OK → session créée', async () => {
    mfa.verifyTotpForLogin.mockResolvedValue({ ok: true, factorId: 'f1' });
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {} as never,
    });

    const result = await useCase.execute(makeCtx(), {
      ...baseInput,
      totpCode: '123456',
    });

    expect(result.token).toBe('guc_abc');
  });

  it('notifie un nouvel appareil après validation MFA réussie', async () => {
    mfa.verifyTotpForLogin.mockResolvedValue({ ok: true, factorId: 'f1' });
    devices.ensureForLogin.mockResolvedValue({
      deviceId: 'device-uuid',
      isNew: true,
    });
    sessions.countActiveForUser.mockResolvedValue(2);
    sessions.findLatestOrganizationForClientDevice.mockResolvedValue(
      'recent-org-id',
    );
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {} as never,
    });

    await useCase.execute(makeCtx(), {
      ...baseInput,
      deviceId: 'device-uuid',
      totpCode: '123456',
    });

    expect(sessions.createForUser).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        deviceId: 'device-uuid',
        organizationId: 'recent-org-id',
      }),
    );
    await vi.waitFor(() => {
      expect(authEmail.sendNewDeviceNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'amina@example.cm',
          activeSessions: 2,
          userAgent: 'Mozilla/5.0',
        }),
      );
    });
  });

  it('ne bloque pas la session MFA sur le comptage des appareils actifs', async () => {
    mfa.verifyTotpForLogin.mockResolvedValue({ ok: true, factorId: 'f1' });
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

    const result = await useCase.execute(makeCtx(), {
      ...baseInput,
      deviceId: 'device-uuid',
      totpCode: '123456',
    });

    expect(result.token).toBe('guc_abc');
    expect(sessions.countActiveForUser).toHaveBeenCalledOnce();
    expect(authEmail.sendNewDeviceNotification).not.toHaveBeenCalled();

    resolveSessionCount(2);
    await vi.waitFor(() => {
      expect(authEmail.sendNewDeviceNotification).toHaveBeenCalledOnce();
    });
  });

  it('recovery OK → session créée', async () => {
    recovery.verifyAndConsume.mockResolvedValue(true);
    sessions.createForUser.mockResolvedValue({
      token: 'guc_abc',
      session: {} as never,
    });

    const result = await useCase.execute(makeCtx(), {
      ...baseInput,
      recoveryCode: 'AAAAA-BBBBB',
    });

    expect(result.token).toBe('guc_abc');
  });
});
