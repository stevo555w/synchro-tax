import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ServiceUnavailableException } from '@nestjs/common';

import { AuthWelcomeEmailDeliveryCron } from './auth-welcome-email-delivery.cron';
import type { ClaimedAuthWelcomeEmailDelivery } from './auth-welcome-email-deliveries.repository';

function makeDelivery(
  overrides: Partial<ClaimedAuthWelcomeEmailDelivery> = {},
): ClaimedAuthWelcomeEmailDelivery {
  return {
    id: 'delivery-id',
    claimToken: 'claim-token',
    attempts: 1,
    userId: 'user-id',
    email: 'amina@example.cm',
    fullName: 'Amina Fotso',
    locale: 'fr',
    ...overrides,
  };
}

describe('AuthWelcomeEmailDeliveryCron', () => {
  let deliveries: {
    claimNext: ReturnType<typeof vi.fn>;
    markCompleted: ReturnType<typeof vi.fn>;
    markFailed: ReturnType<typeof vi.fn>;
    scheduleRetry: ReturnType<typeof vi.fn>;
  };
  let authEmail: { send: ReturnType<typeof vi.fn> };
  let cron: AuthWelcomeEmailDeliveryCron;

  beforeEach(() => {
    deliveries = {
      claimNext: vi.fn(),
      markCompleted: vi.fn().mockResolvedValue(true),
      markFailed: vi.fn().mockResolvedValue(true),
      scheduleRetry: vi.fn().mockResolvedValue(true),
    };
    authEmail = { send: vi.fn().mockResolvedValue(true) };
    cron = new AuthWelcomeEmailDeliveryCron(
      deliveries as never,
      authEmail as never,
    );
  });

  it('sends a claimed welcome email and completes its durable delivery', async () => {
    deliveries.claimNext
      .mockResolvedValueOnce(makeDelivery())
      .mockResolvedValueOnce(null);

    await cron.run();

    expect(authEmail.send).toHaveBeenCalledWith({
      template: 'welcome',
      to: 'amina@example.cm',
      locale: 'fr',
      translationParams: { firstName: 'Amina' },
    });
    expect(deliveries.markCompleted).toHaveBeenCalledWith(
      'delivery-id',
      'claim-token',
    );
  });

  it('schedules a retry when the provider does not accept the email', async () => {
    authEmail.send.mockResolvedValue(false);
    deliveries.claimNext
      .mockResolvedValueOnce(makeDelivery({ attempts: 2 }))
      .mockResolvedValueOnce(null);

    await cron.run();

    expect(deliveries.scheduleRetry).toHaveBeenCalledWith(
      'delivery-id',
      'claim-token',
      'provider_not_accepted',
      15,
    );
    expect(deliveries.markCompleted).not.toHaveBeenCalled();
  });

  it('marks a delivery failed after the final provider attempt', async () => {
    authEmail.send.mockResolvedValue(false);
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
      delivery: ClaimedAuthWelcomeEmailDelivery | null,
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
