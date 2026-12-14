import {
  HttpException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContextRunner } from '../../database/tenant-context';
import { getOrInitContext } from '../decorators/current-context.decorator';
import { TokenBucketService } from '../rate-limit/token-bucket.service';
import { RateLimitInterceptor } from './rate-limit.interceptor';

describe('RateLimitInterceptor user API bucket', () => {
  const runner = { run: vi.fn() };
  const tokenBucket = { consume: vi.fn() };
  let interceptor: RateLimitInterceptor;

  beforeEach(() => {
    vi.clearAllMocks();
    interceptor = new RateLimitInterceptor(
      runner as unknown as TenantContextRunner,
      tokenBucket as unknown as TokenBucketService,
    );
  });

  function makeRequestContext(userId: string | null) {
    const request = {
      headers: {},
      ip: '203.0.113.8',
    } as Request;
    getOrInitContext(request).userId = userId;
    const response = { setHeader: vi.fn() };
    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;
    const next = { handle: () => of('ok') } as CallHandler;

    return { context, next, response };
  }

  it('applique un bucket Redis partagé aux requêtes de session', async () => {
    tokenBucket.consume.mockResolvedValue({
      allowed: true,
      remaining: 119,
      retry_after_ms: 0,
    });
    const { context, next } = makeRequestContext('user-123');

    await interceptor.intercept(context, next);

    expect(tokenBucket.consume).toHaveBeenCalledWith('rate:user:user-123:api', {
      capacity: 120,
      leak_rate_per_second: 2,
    });
    expect(runner.run).not.toHaveBeenCalled();
  });

  it('renvoie 429 avec Retry-After lorsque le bucket utilisateur est vide', async () => {
    tokenBucket.consume.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retry_after_ms: 1_500,
    });
    const { context, next, response } = makeRequestContext('user-123');

    await expect(interceptor.intercept(context, next)).rejects.toBeInstanceOf(
      HttpException,
    );

    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', 2);
  });

  it('laisse passer les requêtes anonymes', async () => {
    const { context, next } = makeRequestContext(null);

    await interceptor.intercept(context, next);

    expect(tokenBucket.consume).not.toHaveBeenCalled();
  });
});
