import { describe, expect, it, vi } from 'vitest';

import { AuthLinkWatchService } from './auth-link-watch.service';

describe('AuthLinkWatchService', () => {
  const makeService = () => {
    const redisClient = {
      get: vi.fn(),
      set: vi.fn().mockResolvedValue('OK'),
    };
    const service = new AuthLinkWatchService({
      getClient: () => redisClient,
    } as never);
    return { service, redisClient };
  };

  it('associates an opaque watch ID with a challenge for ten minutes', async () => {
    const { service, redisClient } = makeService();

    const watchId = await service.issue('challenge-123');

    expect(watchId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(redisClient.set).toHaveBeenCalledWith(
      `auth:link-watch:${watchId}`,
      JSON.stringify(['challenge-123']),
      'EX',
      600,
    );
  });

  it('returns false for unknown watches and true only after link verification', async () => {
    const { service, redisClient } = makeService();
    redisClient.get
      .mockResolvedValueOnce(JSON.stringify(['challenge-123']))
      .mockResolvedValueOnce('1');

    await expect(service.isVerified('watch-123')).resolves.toBe(true);
    expect(redisClient.get).toHaveBeenNthCalledWith(
      1,
      'auth:link-watch:watch-123',
    );
    expect(redisClient.get).toHaveBeenNthCalledWith(
      2,
      'auth:link-verified:challenge-123',
    );

    redisClient.get.mockResolvedValueOnce(null);
    await expect(service.isVerified('unknown')).resolves.toBe(false);
    expect(redisClient.get).toHaveBeenCalledTimes(3);
  });

  it('accepts a link verified for any challenge associated with the watch ID', async () => {
    const { service, redisClient } = makeService();
    redisClient.get
      .mockResolvedValueOnce(
        JSON.stringify(['email-challenge', 'phone-challenge']),
      )
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('1');

    await expect(service.isVerified('watch-123')).resolves.toBe(true);
    expect(redisClient.get).toHaveBeenNthCalledWith(
      3,
      'auth:link-verified:phone-challenge',
    );
  });

  it('keeps link verification successful if Redis cannot publish the event', async () => {
    const { service, redisClient } = makeService();
    redisClient.set.mockRejectedValueOnce(new Error('redis unavailable'));

    await expect(
      service.markVerified('challenge-123'),
    ).resolves.toBeUndefined();
  });
});
