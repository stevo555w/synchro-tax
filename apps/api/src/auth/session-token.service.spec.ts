import { createHmac } from 'node:crypto';

import type { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppConfiguration } from '../config/configuration';
import { SessionTokenService } from './session-token.service';

const SESSION_SECRET = 'test-session-secret-with-at-least-32-characters';

describe('SessionTokenService', () => {
  let service: SessionTokenService;

  beforeEach(() => {
    const config = {
      get: vi.fn().mockReturnValue(SESSION_SECRET),
    } as unknown as ConfigService<AppConfiguration, true>;
    service = new SessionTokenService(config);
  });

  it('accepts a valid token whose random base64url segment contains underscores', () => {
    const random = Buffer.alloc(32, 0xff);
    const signature = createHmac('sha256', SESSION_SECRET)
      .update(random)
      .digest()
      .subarray(0, 16);
    const token = `guc_${random.toString('base64url')}_${signature.toString('base64url')}`;

    expect(random.toString('base64url')).toContain('_');
    expect(service.verifyFormat(token)).toBe(true);
  });

  it('accepts generated tokens and rejects a tampered signature', () => {
    const { token, tokenHash } = service.generate();

    expect(service.verifyFormat(token)).toBe(true);
    expect(service.hash(token)).toBe(tokenHash);
    expect(service.verifyFormat(`${token.slice(0, -1)}x`)).toBe(false);
  });
});
