import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';

import { AuthVerificationDeliveryCron } from './auth-verification-delivery.cron';
import type { ClaimedAuthVerificationDelivery } from './auth-verification-deliveries.repository';

/**
 * Crée une réclamation d'outbox représentative et complète, avec des
 * surcharges pour tester les canaux, tentatives et destinataires.
 */
function makeDelivery(
  overrides: Partial<ClaimedAuthVerificationDelivery> = {},
): ClaimedAuthVerificationDelivery {
  return {
    id: 'delivery-id',
    claimToken: 'claim-token',
    attempts: 1,
    userId: 'user-id',
    challengeId: 'challenge-id',
    purpose: 'signup',
    channel: 'email',
    target: 'amina@example.cm',
    fullName: 'Amina Fotso',
    locale: 'fr',
    nextAction: null,
    email: null,
    emailVerifiedAt: null,
    ciphertext: 'encrypted-code',
    iv: 'iv',
    authTag: 'tag',
    ...overrides,
  };
}

describe('AuthVerificationDeliveryCron', () => {
  let deliveries: {
    claimNext: ReturnType<typeof vi.fn>;
    markCompleted: ReturnType<typeof vi.fn>;
    markFailed: ReturnType<typeof vi.fn>;
    scheduleRetry: ReturnType<typeof vi.fn>;
  };
  let cipher: { decrypt: ReturnType<typeof vi.fn> };
  let email: {
    send: ReturnType<typeof vi.fn>;
    localizedUrl: ReturnType<typeof vi.fn>;
  };
  let sms: { sendCode: ReturnType<typeof vi.fn> };
  let links: { generate: ReturnType<typeof vi.fn> };
  let contactChangeTokens: { generateChangeToken: ReturnType<typeof vi.fn> };
  let cron: AuthVerificationDeliveryCron;

  beforeEach(() => {
    deliveries = {
      claimNext: vi.fn(),
      markCompleted: vi.fn().mockResolvedValue(true),
      markFailed: vi.fn().mockResolvedValue(true),
      scheduleRetry: vi.fn().mockResolvedValue(true),
    };
    cipher = { decrypt: vi.fn().mockReturnValue('004219') };
    email = {
      send: vi.fn().mockResolvedValue(true),
      localizedUrl: vi.fn((path: string) => `https://guc.cm${path}`),
    };
    sms = { sendCode: vi.fn().mockResolvedValue(true) };
    links = { generate: vi.fn().mockReturnValue('token') };
    contactChangeTokens = {
      generateChangeToken: vi.fn().mockReturnValue({ token: 'contact-token' }),
    };
    cron = new AuthVerificationDeliveryCron(
      deliveries as never,
      cipher as never,
      email as never,
      sms as never,
      links as never,
      contactChangeTokens as never,
    );
  });

  it('sends an encrypted queued code and clears it after provider acceptance', async () => {
    deliveries.claimNext
      .mockResolvedValueOnce(makeDelivery())
      .mockResolvedValueOnce(null);

    await cron.run();

    expect(cipher.decrypt).toHaveBeenCalledWith(
      expect.objectContaining({ ciphertext: 'encrypted-code' }),
    );
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({
        template: 'verify-code',
        to: 'amina@example.cm',
        data: expect.objectContaining({ code: '004219' }),
      }),
    );
    expect(deliveries.markCompleted).toHaveBeenCalledWith(
      'delivery-id',
      'claim-token',
    );
    expect(sms.sendCode).not.toHaveBeenCalled();
  });

  it.each([
    [1, 5],
    [2, 15],
    [3, 30],
    [4, 60],
  ])('retries attempt %i after %i seconds', async (attempts, delay) => {
    email.send.mockResolvedValue(false);
    deliveries.claimNext
      .mockResolvedValueOnce(makeDelivery({ attempts }))
      .mockResolvedValueOnce(null);

    await cron.run();

    expect(deliveries.scheduleRetry).toHaveBeenCalledWith(
      'delivery-id',
      'claim-token',
      'provider_not_accepted',
      delay,
    );
    expect(deliveries.markCompleted).not.toHaveBeenCalled();
  });

  it('sends a queued verification code through SMS', async () => {
    deliveries.claimNext
      .mockResolvedValueOnce(
        makeDelivery({ channel: 'phone', target: '+237655000000' }),
      )
      .mockResolvedValueOnce(null);

    await cron.run();

    expect(sms.sendCode).toHaveBeenCalledWith(
      expect.objectContaining({
        to: '+237655000000',
        purpose: 'signup_verification',
        code: '004219',
      }),
    );
    expect(deliveries.markCompleted).toHaveBeenCalledWith(
      'delivery-id',
      'claim-token',
    );
    expect(email.send).not.toHaveBeenCalled();
  });

  it('sends password reset email with a reset link', async () => {
    deliveries.claimNext
      .mockResolvedValueOnce(makeDelivery({ purpose: 'password_reset' }))
      .mockResolvedValueOnce(null);

    await cron.run();

    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({
        template: 'password-reset-code',
        data: expect.objectContaining({
          code: '004219',
          resetUrl: expect.stringContaining(
            '/password/reset/link?token=token&email=amina%40example.cm',
          ),
        }),
      }),
    );
    expect(deliveries.markCompleted).toHaveBeenCalledWith(
      'delivery-id',
      'claim-token',
    );
  });

  it('sends contact-change SMS and falls back to the verified email', async () => {
    sms.sendCode.mockResolvedValue(false);
    deliveries.claimNext
      .mockResolvedValueOnce(
        makeDelivery({
          purpose: 'contact_change',
          channel: 'phone',
          target: '+237655000000',
          email: 'amina@example.cm',
          emailVerifiedAt: new Date(),
        }),
      )
      .mockResolvedValueOnce(null);

    await cron.run();

    expect(contactChangeTokens.generateChangeToken).toHaveBeenCalledWith(
      'user-id',
      'challenge-id',
      'phone',
    );
    expect(email.send).toHaveBeenCalledWith(
      expect.objectContaining({
        template: 'phone-change-verify',
        to: 'amina@example.cm',
      }),
    );
    expect(deliveries.markCompleted).toHaveBeenCalledWith(
      'delivery-id',
      'claim-token',
    );
  });

  it('moves a delivery to failed state after the final attempt', async () => {
    email.send.mockResolvedValue(false);
    deliveries.claimNext
      .mockResolvedValueOnce(makeDelivery({ attempts: 5 }))
      .mockResolvedValueOnce(null);

    await cron.run();

    expect(deliveries.markFailed).toHaveBeenCalledWith(
      'delivery-id',
      'claim-token',
      'provider_not_accepted',
    );
    expect(deliveries.scheduleRetry).not.toHaveBeenCalled();
  });

  it('backs off claim attempts while the database is unavailable', async () => {
    deliveries.claimNext.mockRejectedValue(
      new ServiceUnavailableException('database unavailable'),
    );

    await cron.run();
    await cron.run();

    expect(deliveries.claimNext).toHaveBeenCalledOnce();
  });

  it('does not overlap database claims while a batch is running', async () => {
    let resolveClaim!: (
      delivery: ClaimedAuthVerificationDelivery | null,
    ) => void;
    deliveries.claimNext.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveClaim = resolve;
        }),
    );

    const activeRun = cron.run();
    await cron.run();

    expect(deliveries.claimNext).toHaveBeenCalledOnce();
    resolveClaim(null);
    await activeRun;
  });
});
