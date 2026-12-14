import { afterEach, describe, expect, it, vi } from 'vitest';
import { Reflector } from '@nestjs/core';

import { HealthController } from './health.controller';
import {
  IS_PUBLIC_KEY,
  SKIP_OPTIONAL_SESSION_KEY,
} from '../decorators/public.decorator';

describe('HealthController readiness', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('expose une liveness indépendante des dépendances et des cookies', () => {
    const pool = { query: vi.fn() };
    const redis = { ping: vi.fn() };
    const config = { get: vi.fn() };
    const controller = new HealthController(
      pool as never,
      redis as never,
      config as never,
    );
    const reflector = new Reflector();

    expect(controller.liveness()).toMatchObject({ status: 'ok' });
    expect(pool.query).not.toHaveBeenCalled();
    expect(redis.ping).not.toHaveBeenCalled();
    expect(config.get).not.toHaveBeenCalled();
    expect(reflector.get(IS_PUBLIC_KEY, HealthController)).toBe(true);
    expect(reflector.get(SKIP_OPTIONAL_SESSION_KEY, HealthController)).toBe(
      true,
    );
  });

  it('keeps API readiness when only optional FastAPI services are unavailable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 503 }),
    );
    const pool = { query: vi.fn().mockResolvedValue({}) };
    const redis = { ping: vi.fn().mockResolvedValue(true) };
    const config = {
      get: vi.fn((key: string) => `http://${key}.invalid`),
    };
    const controller = new HealthController(
      pool as never,
      redis as never,
      config as never,
    );
    const response = { status: vi.fn() };

    const result = await controller.readiness(response as never);

    expect(result.status).toBe('degraded');
    expect(result.checks.filter((check) => !check.ok)).toHaveLength(4);
    expect(response.status).not.toHaveBeenCalled();
  });

  it('returns 503 when a critical database check fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200 }),
    );
    const pool = {
      query: vi.fn().mockRejectedValue(new Error('database down')),
    };
    const redis = { ping: vi.fn().mockResolvedValue(true) };
    const config = {
      get: vi.fn((key: string) => `http://${key}.invalid`),
    };
    const controller = new HealthController(
      pool as never,
      redis as never,
      config as never,
    );
    const response = { status: vi.fn() };

    const result = await controller.readiness(response as never);

    expect(result.status).toBe('down');
    expect(response.status).toHaveBeenCalledWith(503);
  });

  it('returns 503 when readiness checks exceed the global deadline', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200 }),
    );
    const pool = { query: vi.fn(() => new Promise(() => {})) };
    const redis = { ping: vi.fn().mockResolvedValue(true) };
    const config = {
      get: vi.fn((key: string) => `http://${key}.invalid`),
    };
    const controller = new HealthController(
      pool as never,
      redis as never,
      config as never,
    );
    const response = { status: vi.fn() };

    const result = await controller.readiness(response as never);

    expect(result.status).toBe('down');
    expect(result.checks[0]?.name).toBe('ready-timeout');
    expect(response.status).toHaveBeenCalledWith(503);
  });

  it('partage les checks lorsqu’une dépendance ralentit plusieurs sondes simultanées', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, status: 200 }),
    );
    const pool = {
      query: vi.fn(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, 20);
          }),
      ),
    };
    const redis = { ping: vi.fn().mockResolvedValue(true) };
    const config = {
      get: vi.fn((key: string) => `http://${key}.invalid`),
    };
    const controller = new HealthController(
      pool as never,
      redis as never,
      config as never,
    );

    await Promise.all([
      controller.readiness({ status: vi.fn() } as never),
      controller.readiness({ status: vi.fn() } as never),
    ]);

    expect(pool.query).toHaveBeenCalledTimes(1);
    expect(redis.ping).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(4);
  });
});
