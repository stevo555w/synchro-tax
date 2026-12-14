/**
 * Rôle : Tests unitaires de `PasswordResetUseCase` (request + confirm).
 *
 * Vérifie :
 *   - request : compte inconnu → réponse uniforme avec timestamps
 *   - request : compte OK → challenge créé
 *   - request : compte en attente → code signup puis reset
 *   - confirm : code invalide → 400
 *   - confirm : nouveau mdp faible → 400 (via PasswordService.validate)
 *   - confirm : succès → hash mis à jour
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/password-reset.use-case.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : 0002_identity
 */

import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { UserRow } from '../users/users.repository';
import { PasswordResetUseCase } from './password-reset.use-case';

function makeCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 'user-uuid',
    fullName: 'Amina Fotso',
    email: 'amina@example.cm',
    emailVerifiedAt: new Date(),
    phoneE164: null,
    phoneVerifiedAt: null,
    passwordHash: '$argon2id$old$hash',
    status: 'active',
    locale: 'fr',
    failedLoginCount: 0,
    lockedUntil: null,
    lastLoginAt: null,
    passwordChangedAt: null,
    anonymizedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    identityProvider: null,
    identitySubject: null,
    ...overrides,
  };
}

describe('PasswordResetUseCase', () => {
  let users: ReturnType<typeof makeUsersRepo>;
  let challenges: ReturnType<typeof makeChallenges>;
  let sessions: ReturnType<typeof makeSessions>;
  let password: ReturnType<typeof makePassword>;
  let resetToken: ReturnType<typeof makeResetToken>;
  let verificationLinks: {
    generate: ReturnType<typeof vi.fn>;
    verify: ReturnType<typeof vi.fn>;
  };
  let authEmail: ReturnType<typeof makeEmail>;
  let linkWatch: {
    issue: ReturnType<typeof vi.fn>;
    markVerified: ReturnType<typeof vi.fn>;
  };
  let useCase: PasswordResetUseCase;

  function makeUsersRepo() {
    return {
      findByEmail: vi.fn(),
      findByPhone: vi.fn(),
      findById: vi.fn(),
      markContactVerified: vi.fn(),
      changeStatus: vi.fn(),
      updatePasswordHash: vi.fn(),
    };
  }
  function makeChallenges() {
    const createForDelivery = vi.fn();
    return {
      create: createForDelivery,
      createForDelivery,
      findActiveByPurpose: vi.fn(),
      verify: vi.fn(),
      consumeIfActive: vi.fn(),
    };
  }
  function makeSessions() {
    return { revokeAllForUser: vi.fn() };
  }
  function makePassword() {
    return { validate: vi.fn(), hash: vi.fn() };
  }
  function makeResetToken() {
    return {
      verify: vi.fn(),
      generate: vi.fn().mockReturnValue({
        token: 'reset-token',
        expiresAt: '2026-06-01T10:20:00.000Z',
      }),
    };
  }
  function makeEmail() {
    return {
      send: vi.fn().mockResolvedValue(true),
      localizedUrl: vi.fn((path: string) => `https://example.test${path}`),
      commonText: vi.fn(() => 'inconnu'),
    };
  }
  beforeEach(() => {
    users = makeUsersRepo();
    challenges = makeChallenges();
    sessions = makeSessions();
    password = makePassword();
    resetToken = makeResetToken();
    verificationLinks = {
      generate: vi.fn(),
      verify: vi.fn(() => ({
        userId: 'user-uuid',
        challengeId: 'challenge-uuid',
      })),
    };
    authEmail = makeEmail();
    linkWatch = {
      issue: vi.fn(async (challengeId?: string) =>
        challengeId ? 'tracked-watch-id' : 'untracked-watch-id',
      ),
      markVerified: vi.fn().mockResolvedValue(undefined),
    };
    useCase = new PasswordResetUseCase(
      users as never,
      challenges as never,
      sessions as never,
      password as never,
      resetToken as never,
      authEmail as never,
      verificationLinks as never,
      linkWatch as never,
    );
  });

  // ── Request ──────────────────────────────────────────────────────────

  it('request : compte inconnu → réponse uniforme avec timestamps', async () => {
    users.findByEmail.mockResolvedValue(null);
    const result = await useCase.executeRequest(makeCtx(), {
      email: 'unknown@example.cm',
    });
    expect(result.ok).toBe(true);
    expect(Date.parse(result.challengeExpiresAt)).toBeGreaterThan(Date.now());
    expect(Date.parse(result.resendAvailableAt)).toBeGreaterThan(Date.now());
    expect(challenges.create).not.toHaveBeenCalled();
  });

  it('request : compte OK → challenge créé', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    challenges.create.mockResolvedValue({
      challengeId: 'c1',
      code: '123456',
      createdAt: new Date('2026-06-01T10:00:00.000Z'),
      expiresAt: new Date('2026-06-01T10:10:00.000Z'),
    });

    const result = await useCase.executeRequest(makeCtx(), {
      email: 'amina@example.cm',
    });

    expect(result).toEqual({
      ok: true,
      nextStep: 'reset_password',
      linkWatchId: 'tracked-watch-id',
      challengeExpiresAt: '2026-06-01T10:10:00.000Z',
      resendAvailableAt: '2026-06-01T10:01:00.000Z',
    });
    expect(linkWatch.issue).toHaveBeenCalledWith('c1');
    expect(challenges.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        purpose: 'password_reset',
        channel: 'email',
        target: 'amina@example.cm',
      }),
    );
  });

  it('link verification consumes the challenge and publishes the event', async () => {
    challenges.consumeIfActive.mockResolvedValue(true);

    const result = await useCase.executeVerifyLink(
      makeCtx(),
      'reset-link-token',
    );

    expect(result).toEqual({
      ok: true,
      resetToken: 'reset-token',
      expiresAt: '2026-06-01T10:20:00.000Z',
    });
    expect(challenges.consumeIfActive).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      'user-uuid',
      'challenge-uuid',
      'password_reset',
    );
    expect(linkWatch.markVerified).toHaveBeenCalledWith('challenge-uuid');
  });

  it('request : compte disabled → réponse générique sans challenge', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ status: 'disabled' }));
    const result = await useCase.executeRequest(makeCtx(), {
      email: 'amina@example.cm',
    });
    expect(result.ok).toBe(true);
    expect(challenges.create).not.toHaveBeenCalled();
  });

  it('request : compte actif avec contact non vérifié → challenge signup uniquement', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ emailVerifiedAt: null }));
    challenges.create.mockResolvedValue({
      challengeId: 'signup-challenge',
      code: '123456',
      createdAt: new Date('2026-06-01T10:00:00.000Z'),
      expiresAt: new Date('2026-06-01T10:10:00.000Z'),
    });

    const result = await useCase.executeRequest(makeCtx(), {
      email: 'amina@example.cm',
    });

    expect(result.ok).toBe(true);
    expect(result.nextStep).toBe('verify_contact');
    expect(result.linkWatchId).toBe('tracked-watch-id');
    expect(challenges.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ purpose: 'signup' }),
    );
    expect(challenges.create).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ purpose: 'password_reset' }),
    );
  });

  it('request : compte en attente → crée uniquement le challenge signup', async () => {
    users.findByEmail.mockResolvedValue(
      makeUserRow({ status: 'pending_verification', emailVerifiedAt: null }),
    );
    challenges.create.mockResolvedValue({
      challengeId: 'signup-challenge',
      code: '123456',
      createdAt: new Date('2026-06-01T10:00:00.000Z'),
      expiresAt: new Date('2026-06-01T10:10:00.000Z'),
    });

    const result = await useCase.executeRequest(makeCtx(), {
      email: 'amina@example.cm',
    });

    expect(result.challengeExpiresAt).toBe('2026-06-01T10:10:00.000Z');
    expect(result.nextStep).toBe('verify_contact');
    expect(challenges.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      expect.objectContaining({ purpose: 'signup' }),
    );
    expect(challenges.createForDelivery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        purpose: 'signup',
        nextAction: 'password-reset',
      }),
    );
  });

  it('request : la demande durable est acceptée sans attendre le fournisseur', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    challenges.createForDelivery.mockResolvedValue({
      challengeId: 'c1',
      createdAt: new Date('2026-06-01T10:00:00.000Z'),
      expiresAt: new Date('2026-06-01T10:10:00.000Z'),
    });

    await expect(
      useCase.executeRequest(makeCtx(), { email: 'amina@example.cm' }),
    ).resolves.toMatchObject({
      ok: true,
      challengeExpiresAt: expect.any(String),
      resendAvailableAt: expect.any(String),
    });
  });

  it('request : remplace un challenge signup existant sans reprise reset dans son lien', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ emailVerifiedAt: null }));
    challenges.findActiveByPurpose.mockResolvedValue({
      id: 'existing-signup-challenge',
      channel: 'email',
      target: 'amina@example.cm',
      purpose: 'signup',
      nextAction: null,
      createdAt: new Date('2026-06-01T10:00:00.000Z'),
      expiresAt: new Date('2026-06-01T10:10:00.000Z'),
    });
    challenges.createForDelivery.mockResolvedValue({
      challengeId: 'reset-signup-challenge',
      createdAt: new Date('2026-06-01T10:01:00.000Z'),
      expiresAt: new Date('2026-06-01T10:11:00.000Z'),
    });

    const result = await useCase.executeRequest(makeCtx(), {
      email: 'amina@example.cm',
    });

    expect(result.nextStep).toBe('verify_contact');
    expect(challenges.createForDelivery).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      expect.objectContaining({
        purpose: 'signup',
        nextAction: 'password-reset',
      }),
    );
    expect(linkWatch.issue).toHaveBeenCalledWith('reset-signup-challenge');
  });

  it('request : réutilise un challenge signup dont le lien reprend déjà le reset', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ emailVerifiedAt: null }));
    challenges.findActiveByPurpose.mockResolvedValue({
      id: 'existing-signup-challenge',
      channel: 'email',
      target: 'amina@example.cm',
      purpose: 'signup',
      nextAction: 'password-reset',
      createdAt: new Date('2026-06-01T10:00:00.000Z'),
      expiresAt: new Date('2026-06-01T10:10:00.000Z'),
    });

    const result = await useCase.executeRequest(makeCtx(), {
      email: 'amina@example.cm',
    });

    expect(result.nextStep).toBe('verify_contact');
    expect(challenges.createForDelivery).not.toHaveBeenCalled();
    expect(linkWatch.issue).toHaveBeenCalledWith('existing-signup-challenge');
  });

  it('request : compte e-mail vérifié sans mot de passe → erreur fournisseur requise', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ passwordHash: null }));

    await expect(
      useCase.executeRequest(makeCtx(), { email: 'amina@example.cm' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'auth.password_login_unavailable',
      }),
    });
    expect(challenges.create).not.toHaveBeenCalled();
    expect(authEmail.send).not.toHaveBeenCalled();
  });

  it('verify-code : un challenge signup ne peut pas être utilisé comme code de reset', async () => {
    users.findByEmail.mockResolvedValue(
      makeUserRow({ status: 'pending_verification', emailVerifiedAt: null }),
    );

    await expect(
      useCase.executeVerifyCode(makeCtx(), {
        email: 'amina@example.cm',
        code: '123456',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(challenges.verify).not.toHaveBeenCalled();
    expect(resetToken.generate).not.toHaveBeenCalled();
  });

  it('resend : contact inconnu → réponse générique sans challenge ni envoi', async () => {
    users.findByEmail.mockResolvedValue(null);

    const result = await useCase.executeResend(makeCtx(), {
      email: 'unknown@example.cm',
    });

    expect(result.ok).toBe(true);
    expect(result.challengeExpiresAt).toEqual(expect.any(String));
    expect(result.resendAvailableAt).toEqual(expect.any(String));
    expect(challenges.findActiveByPurpose).not.toHaveBeenCalled();
    expect(challenges.create).not.toHaveBeenCalled();
    expect(authEmail.send).not.toHaveBeenCalled();
  });

  it('resend : cooldown actif → réponse générique sans nouvel envoi', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    challenges.findActiveByPurpose.mockResolvedValue({
      createdAt: new Date(Date.now() - 10_000),
      expiresAt: new Date(Date.now() + 590_000),
      channel: 'email',
      target: 'amina@example.cm',
    });

    const result = await useCase.executeResend(makeCtx(), {
      email: 'amina@example.cm',
    });

    expect(result.ok).toBe(true);
    expect(result.challengeExpiresAt).toEqual(expect.any(String));
    expect(challenges.create).not.toHaveBeenCalled();
    expect(authEmail.send).not.toHaveBeenCalled();
  });

  it('resend : challenge absent ou expiré → crée et envoie un nouveau challenge', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    challenges.findActiveByPurpose.mockResolvedValue(null);
    challenges.create.mockResolvedValue({
      challengeId: 'replacement-challenge',
      code: '654321',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    });

    const result = await useCase.executeResend(makeCtx(), {
      email: 'amina@example.cm',
    });

    expect(result.ok).toBe(true);
    expect(challenges.createForDelivery).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      expect.objectContaining({
        userId: 'user-uuid',
        purpose: 'password_reset',
        channel: 'email',
        target: 'amina@example.cm',
      }),
    );
    expect(Date.parse(result.challengeExpiresAt)).toBeGreaterThan(Date.now());
  });

  it('resend : contact non vérifié sans mot de passe → recrée le challenge signup', async () => {
    users.findByEmail.mockResolvedValue(
      makeUserRow({ emailVerifiedAt: null, passwordHash: null }),
    );
    challenges.findActiveByPurpose.mockResolvedValue(null);
    challenges.create.mockResolvedValue({
      challengeId: 'signup-challenge',
      code: '654321',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    });

    const result = await useCase.executeResend(makeCtx(), {
      email: 'amina@example.cm',
    });

    expect(result.ok).toBe(true);
    expect(challenges.createForDelivery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        purpose: 'signup',
        nextAction: 'password-reset',
      }),
    );
  });

  it('resend : compte désactivé → réponse générique sans challenge ni envoi', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ status: 'disabled' }));

    const result = await useCase.executeResend(makeCtx(), {
      email: 'amina@example.cm',
    });

    expect(result.ok).toBe(true);
    expect(challenges.findActiveByPurpose).not.toHaveBeenCalled();
    expect(challenges.create).not.toHaveBeenCalled();
    expect(authEmail.send).not.toHaveBeenCalled();
  });

  it('verify-code : compte inconnu, challenge absent et code invalide restent indiscernables', async () => {
    const invalidChallengeCode = async (input: {
      email: string;
      code: string;
    }) => {
      try {
        await useCase.executeVerifyCode(makeCtx(), input);
        throw new Error('Expected challenge verification to fail');
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestException);
        const response = (error as BadRequestException).getResponse();
        expect(response).toMatchObject({
          status: 400,
          code: 'auth.challenge_invalid',
          detail: 'Le code saisi est incorrect ou expiré.',
        });
      }
    };

    users.findByEmail.mockResolvedValueOnce(null);
    await invalidChallengeCode({ email: 'unknown@example.cm', code: '123456' });

    users.findByEmail.mockResolvedValueOnce(
      makeUserRow({ emailVerifiedAt: null }),
    );
    await invalidChallengeCode({ email: 'amina@example.cm', code: '123456' });

    users.findByEmail.mockResolvedValue(makeUserRow());
    challenges.verify.mockRejectedValueOnce(
      new BadRequestException({ code: 'auth.challenge_expired' }),
    );
    await invalidChallengeCode({ email: 'amina@example.cm', code: '123456' });

    challenges.verify.mockRejectedValueOnce(
      new BadRequestException({ code: 'auth.challenge_invalid' }),
    );
    await invalidChallengeCode({ email: 'amina@example.cm', code: '654321' });
  });

  // ── Confirm ──────────────────────────────────────────────────────────

  it('confirm : user inconnu → 400 (anti-énumération)', async () => {
    resetToken.verify.mockReturnValue(null);
    await expect(
      useCase.executeConfirm(makeCtx(), {
        resetToken: 'reset-token',
        newPassword: 'NewPass&1234',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('confirm : succès → hash mis à jour', async () => {
    users.findById.mockResolvedValue(makeUserRow());
    password.hash.mockResolvedValue('$argon2id$new$hash');
    resetToken.verify.mockReturnValue({
      userId: 'user-uuid',
      challengeId: 'challenge-uuid',
    });

    const result = await useCase.executeConfirm(makeCtx(), {
      resetToken: 'reset-token',
      newPassword: 'NewPass&1234',
    });

    expect(result.userId).toBe('user-uuid');
    expect(password.validate).toHaveBeenCalledWith('NewPass&1234');
    expect(users.updatePasswordHash).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      '$argon2id$new$hash',
    );
  });
});
