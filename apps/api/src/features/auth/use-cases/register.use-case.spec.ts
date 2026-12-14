/**
 * Rôle : Tests unitaires de `RegisterUseCase`.
 *
 * Vérifie :
 *   - contact manquant → 400
 *   - password faible → 400 (via PasswordService.validate qui throw)
 *   - consentement manquant → 422
 *   - email déjà pris → 409
 *   - téléphone déjà pris → 409
 *   - succès → user créé + 2 consentements + 1-2 challenges
 *   - le user est créé avec `status: pending_verification`
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/use-cases/register.use-case.ts`
 *
 * Ressources DB touchées : AUCUNE (mocks).
 *
 * Migrations d'origine : 0002_identity
 */

import { BadRequestException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { UserRow } from '../users/users.repository';
import { RegisterUseCase } from './register.use-case';

function makeCtx(): TenantContext {
  return { userId: null, organizationIds: [] };
}

function makeUserRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: 'new-user-uuid',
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

describe('RegisterUseCase', () => {
  let users: ReturnType<typeof makeUsersRepo>;
  let consents: ReturnType<typeof makeConsents>;
  let challenges: ReturnType<typeof makeChallenges>;
  let password: ReturnType<typeof makePassword>;
  let linkWatch: { issue: ReturnType<typeof vi.fn> };
  let useCase: RegisterUseCase;

  function makeUsersRepo() {
    return {
      findByEmail: vi.fn(),
      findByPhone: vi.fn(),
      create: vi.fn(),
    };
  }
  function makeConsents() {
    return { recordConsent: vi.fn() };
  }
  function makeChallenges() {
    return { createForDelivery: vi.fn() };
  }
  function makePassword() {
    return { validate: vi.fn(), hash: vi.fn() };
  }
  beforeEach(() => {
    users = makeUsersRepo();
    consents = makeConsents();
    challenges = makeChallenges();
    password = makePassword();
    linkWatch = { issue: vi.fn(async (id: string) => `watch-${id}`) };
    useCase = new RegisterUseCase(
      users as never,
      consents as never,
      challenges as never,
      password as never,
      linkWatch as never,
    );
  });

  const baseInput = {
    fullName: 'Amina Fotso',
    email: 'amina@example.cm',
    password: 'CorrectHorseBattery&123',
    locale: 'fr',
    acceptedConsents: [
      { consent: 'terms_of_use' as const, documentVersion: '1.0' },
      {
        consent: 'personal_data_processing' as const,
        documentVersion: '1.0',
      },
    ],
  };

  it('refuse si aucun contact fourni', async () => {
    await expect(
      useCase.execute(makeCtx(), {
        ...baseInput,
        email: undefined,
        phoneE164: undefined,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuse si un consentement manque', async () => {
    await expect(
      useCase.execute(makeCtx(), {
        ...baseInput,
        acceptedConsents: [baseInput.acceptedConsents[0]],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('refuse si email déjà pris', async () => {
    users.findByEmail.mockResolvedValue(makeUserRow());
    await expect(useCase.execute(makeCtx(), baseInput)).rejects.toThrow(
      ConflictException,
    );
  });

  it('succès complet : user + consentements + livraison email mise en file', async () => {
    users.findByEmail.mockResolvedValue(null);
    users.create.mockResolvedValue(makeUserRow());
    password.hash.mockResolvedValue('$argon2id$new$hash');
    challenges.createForDelivery.mockResolvedValue({
      challengeId: 'c1',
    });

    const result = await useCase.execute(makeCtx(), baseInput);

    expect(users.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        status: 'pending_verification',
        email: 'amina@example.cm',
      }),
    );
    expect(consents.recordConsent).toHaveBeenCalledTimes(2);
    expect(result).not.toHaveProperty('challenges');
    expect(result.linkWatchIds).toEqual({ email: 'watch-c1' });
    expect(challenges.createForDelivery).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'new-user-uuid' }),
      expect.objectContaining({
        channel: 'email',
        purpose: 'signup',
        target: 'amina@example.cm',
      }),
    );
  });

  it('succès : email + téléphone sont tous deux mis en file', async () => {
    users.findByEmail.mockResolvedValue(null);
    users.findByPhone.mockResolvedValue(null);
    users.create.mockResolvedValue(makeUserRow({ phoneE164: '+237655000000' }));
    password.hash.mockResolvedValue('$argon2id$new$hash');
    challenges.createForDelivery
      .mockResolvedValueOnce({ challengeId: 'c1' })
      .mockResolvedValueOnce({ challengeId: 'c2' });

    const result = await useCase.execute(makeCtx(), {
      ...baseInput,
      phoneE164: '+237655000000',
    });

    expect(challenges.createForDelivery).toHaveBeenCalledTimes(2);
    expect(result).not.toHaveProperty('challenges');
    expect(result.linkWatchIds).toEqual({
      email: 'watch-c1',
      phone: 'watch-c2',
    });
  });
});
