/**
 * Rôle : Tests unitaires de `VerifyUseCase`.
 *
 * Vérifie :
 *   - user inconnu → 400 (anti-énumération)
 *   - challenge invalide → propage l'exception du service
 *   - succès + `pending_verification` → transition `active` + timestamp
 *   - succès + déjà `active` → `{ alreadyActive: true }` sans réécrire
 *   - canal `email` vs `phone` correctement posé
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/verify.use-case.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : 0002_identity
 */

import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { UserRow } from '../users/users.repository';
import { VerifyUseCase } from './verify.use-case';

function makeCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 'user-uuid',
    fullName: 'Amina Fotso',
    email: 'amina@example.cm',
    emailVerifiedAt: null,
    phoneE164: null,
    phoneVerifiedAt: null,
    passwordHash: '$argon2id$v=19$m=19456,t=2,p=1$salt$hash',
    status: 'pending_verification',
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

describe('VerifyUseCase', () => {
  let users: ReturnType<typeof makeUsersRepo>;
  let challenges: ReturnType<typeof makeChallenges>;
  let welcomeEmails: ReturnType<typeof makeWelcomeEmails>;
  let verificationLinks: {
    generate: ReturnType<typeof vi.fn>;
    verify: ReturnType<typeof vi.fn>;
  };
  let resetToken: { generate: ReturnType<typeof vi.fn> };
  let linkWatch: { markVerified: ReturnType<typeof vi.fn> };

  let useCase: VerifyUseCase;

  function makeUsersRepo() {
    return {
      findByEmail: vi.fn(),
      findByPhone: vi.fn(),
      findById: vi.fn(),
      markContactVerified: vi.fn(),
      changeStatus: vi.fn(),
    };
  }
  function makeChallenges() {
    return {
      verify: vi.fn(),
      findActiveByPurpose: vi.fn(),
      createForDelivery: vi.fn(),
      findByIdForPurpose: vi.fn(),
      consumeIfActive: vi.fn(),
    };
  }
  function makeWelcomeEmails() {
    return {
      enqueue: vi.fn().mockResolvedValue(true),
    };
  }
  beforeEach(() => {
    users = makeUsersRepo();
    challenges = makeChallenges();
    welcomeEmails = makeWelcomeEmails();
    verificationLinks = {
      generate: vi.fn(),
      verify: vi.fn(() => ({
        userId: 'user-uuid',
        challengeId: 'challenge-uuid',
      })),
    };
    resetToken = {
      generate: vi.fn(() => ({
        token: 'password-setup-token',
        expiresAt: '2026-12-11T10:00:00.000Z',
      })),
    };
    linkWatch = { markVerified: vi.fn().mockResolvedValue(undefined) };
    useCase = new VerifyUseCase(
      users as never,
      challenges as never,
      welcomeEmails as never,
      verificationLinks as never,
      resetToken as never,
      linkWatch as never,
    );
  });

  it('user inconnu → 400 (anti-énumération)', async () => {
    users.findByEmail.mockResolvedValue(null);
    await expect(
      useCase.execute(makeCtx(), {
        email: 'unknown@example.cm',
        code: '123456',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('lien signup consommé → publie un événement pour les autres appareils', async () => {
    challenges.findByIdForPurpose.mockResolvedValue({
      channel: 'email',
      purpose: 'signup',
    });
    challenges.consumeIfActive.mockResolvedValue(true);
    users.findById.mockResolvedValue(
      makeUserRow({ status: 'active', emailVerifiedAt: new Date() }),
    );

    const result = await useCase.executeLink(makeCtx(), 'signup-link-token');

    expect(result.verified).toBe(true);
    expect(linkWatch.markVerified).toHaveBeenCalledWith('challenge-uuid');
  });

  it('lien signup partenaire → vérifie le compte et émet un jeton de premier mot de passe', async () => {
    challenges.findByIdForPurpose.mockResolvedValue({
      id: 'challenge-uuid',
      channel: 'email',
      target: 'amina@example.cm',
      purpose: 'signup',
      nextAction: 'password-reset',
    });
    challenges.consumeIfActive.mockResolvedValue(true);
    users.findById.mockResolvedValue(
      makeUserRow({ passwordHash: null, status: 'pending_verification' }),
    );

    const result = await useCase.executeLink(makeCtx(), 'signup-link-token');

    expect(result.passwordSetup).toEqual({
      resetToken: 'password-setup-token',
      expiresAt: '2026-12-11T10:00:00.000Z',
      email: 'amina@example.cm',
    });
    expect(resetToken.generate).toHaveBeenCalledWith(
      'user-uuid',
      'challenge-uuid',
    );
    expect(users.markContactVerified).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      'user-uuid',
      'email',
    );
    expect(users.changeStatus).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      'user-uuid',
      'active',
    );
  });

  it('lien signup vérifié → met le courriel de bienvenue en file sans attendre le fournisseur', async () => {
    challenges.findByIdForPurpose.mockResolvedValue({
      channel: 'email',
      purpose: 'signup',
    });
    challenges.consumeIfActive.mockResolvedValue(true);
    users.findById.mockResolvedValue(makeUserRow());

    await useCase.executeLink(makeCtx(), 'signup-link-token');

    expect(welcomeEmails.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      'user-uuid',
    );
  });

  it('succès + pending_verification → active', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    challenges.verify.mockResolvedValue({ purpose: 'signup' });

    const result = await useCase.execute(makeCtx(), {
      email: 'amina@example.cm',
      code: '123456',
    });

    expect(result.verified).toBe(true);
    expect(result.channel).toBe('email');
    expect(result.alreadyActive).toBe(false);
    expect(users.markContactVerified).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      'email',
    );
    expect(users.changeStatus).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      'active',
    );
    expect(welcomeEmails.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      'user-uuid',
    );
  });

  it('succès + déjà active → alreadyActive: true', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow({ status: 'active' }));
    challenges.verify.mockResolvedValue({ purpose: 'signup' });

    const result = await useCase.execute(makeCtx(), {
      email: 'amina@example.cm',
      code: '123456',
    });

    expect(result.alreadyActive).toBe(true);
    expect(users.changeStatus).not.toHaveBeenCalled();
    expect(users.markContactVerified).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      'user-uuid',
      'email',
    );
    expect(welcomeEmails.enqueue).not.toHaveBeenCalled();
  });

  it('renvoie le challenge signup avec les dates et le contexte utilisateur', async () => {
    const now = Date.now();
    const createdAt = new Date(now);
    const expiresAt = new Date(now + 600_000);
    users.findByEmail.mockResolvedValue(makeUserRow());
    challenges.findActiveByPurpose.mockImplementation(
      async (_ctx: TenantContext, _userId: string, purpose: string) =>
        purpose === 'signup'
          ? {
              purpose: 'signup',
              createdAt: new Date(now - 120_000),
            }
          : null,
    );
    challenges.createForDelivery.mockResolvedValue({
      challengeId: 'new-challenge',
      createdAt,
      expiresAt,
    });

    const result = await useCase.executeResend(makeCtx(), {
      email: 'amina@example.cm',
      next: 'password-reset',
    });

    expect(result.challengeExpiresAt).toBe(expiresAt.toISOString());
    expect(result.resendAvailableAt).toBe(
      new Date(createdAt.getTime() + 60_000).toISOString(),
    );
    expect(challenges.findActiveByPurpose).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      'user-uuid',
      'signup',
    );
    expect(challenges.createForDelivery).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      expect.objectContaining({
        purpose: 'signup',
        nextAction: 'password-reset',
      }),
    );
  });

  it('conserve le téléphone et la destination reset dans le lien SMS renvoyé', async () => {
    const phone = '+237655000000';
    users.findByPhone.mockResolvedValue(
      makeUserRow({ phoneE164: phone, phoneVerifiedAt: null }),
    );
    challenges.findActiveByPurpose.mockImplementation(
      async (_ctx: TenantContext, _userId: string, purpose: string) =>
        purpose === 'signup'
          ? {
              purpose: 'signup',
              createdAt: new Date(Date.now() - 120_000),
            }
          : null,
    );
    challenges.createForDelivery.mockResolvedValue({
      challengeId: 'new-challenge',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 600_000),
    });

    await useCase.executeResend(makeCtx(), {
      phoneE164: phone,
      next: 'password-reset',
    });

    expect(challenges.createForDelivery).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        purpose: 'signup',
        target: phone,
        nextAction: 'password-reset',
      }),
    );
  });
});
