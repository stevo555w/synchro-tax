import { ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PasswordResetRequestRateLimiter } from './password-reset-request-rate-limiter.service';

describe('PasswordResetRequestRateLimiter', () => {
  let redis: { status: string; eval: ReturnType<typeof vi.fn> };
  let limiter: PasswordResetRequestRateLimiter;

  beforeEach(() => {
    redis = {
      status: 'ready',
      eval: vi.fn().mockResolvedValue([1, 0]),
    };
    limiter = new PasswordResetRequestRateLimiter(
      { getClient: () => redis as never } as never,
      { get: () => 'test-hmac-secret' } as never,
    );
  });

  it('uses a hashed contact key and allows requests under the limit', async () => {
    await expect(
      limiter.assertAllowed({ email: ' Person@Example.com ' }),
    ).resolves.toBeUndefined();

    expect(redis.eval).toHaveBeenCalledWith(
      expect.stringContaining('INCR'),
      2,
      expect.stringMatching(
        /^auth:password-reset:requests:[a-f0-9]{64}:count$/,
      ),
      expect.stringMatching(/^auth:password-reset:requests:[a-f0-9]{64}:lock$/),
      600,
      5,
      600,
    );
    expect(redis.eval.mock.calls[0].join(' ')).not.toContain(
      'person@example.com',
    );
  });

  it('returns the remaining lock duration when the limit is reached', async () => {
    redis.eval.mockResolvedValue([0, 427]);

    await expect(
      limiter.assertAllowed({ email: 'person@example.com' }),
    ).rejects.toMatchObject({
      status: 429,
      response: expect.objectContaining({
        code: 'auth.password_reset_rate_limited',
        retryAfterSeconds: 427,
      }),
    });
  });

  it('fails closed if Redis is unavailable', async () => {
    redis.status = 'connecting';

    await expect(
      limiter.assertAllowed({ email: 'person@example.com' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(redis.eval).not.toHaveBeenCalled();
  });
});
