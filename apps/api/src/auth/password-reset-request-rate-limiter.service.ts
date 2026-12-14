import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'node:crypto';

import type { AppConfiguration } from '../config/configuration';
import { RedisService } from '../common/redis/redis.service';
import type { GucRedisClient } from '../common/redis/redis.client';

const MAX_REQUESTS = 5;
const REQUEST_WINDOW_SECONDS = 10 * 60;
const LOCK_SECONDS = 10 * 60;
const KEY_PREFIX = 'auth:password-reset:requests:';

const RATE_LIMIT_SCRIPT = `
local blocked = redis.call('TTL', KEYS[2])
if blocked > 0 then
  return { 0, blocked }
end

local attempts = redis.call('INCR', KEYS[1])
if attempts == 1 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
end

if attempts > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'EX', ARGV[3])
  return { 0, tonumber(ARGV[3]) }
end

return { 1, 0 }
`;

export interface PasswordResetContact {
  email?: string;
  phoneE164?: string;
}

@Injectable()
export class PasswordResetRequestRateLimiter {
  private readonly logger = new Logger(PasswordResetRequestRateLimiter.name);
  private readonly redis: GucRedisClient;
  private readonly hmacSecret: string;

  constructor(
    redisService: RedisService,
    config: ConfigService<AppConfiguration, true>,
  ) {
    this.redis = redisService.getClient();
    this.hmacSecret = config.get('fastapi.hmacSecret', { infer: true });
  }

  async assertAllowed(contact: PasswordResetContact): Promise<void> {
    const target = contact.email
      ? `email:${contact.email.trim().toLowerCase()}`
      : contact.phoneE164
        ? `phone:${contact.phoneE164.trim()}`
        : null;

    if (!target) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-contact-required',
        title: 'Contact requis',
        status: 400,
        detail: 'Fournissez un e-mail ou un numéro de téléphone.',
        code: 'auth.contact_required',
      });
    }

    if (this.redis.status !== 'ready') {
      throw this.rateLimitUnavailable();
    }

    const digest = createHmac('sha256', this.hmacSecret)
      .update(target)
      .digest('hex');
    let result: unknown;

    try {
      result = await this.redis.eval(
        RATE_LIMIT_SCRIPT,
        2,
        `${KEY_PREFIX}${digest}:count`,
        `${KEY_PREFIX}${digest}:lock`,
        REQUEST_WINDOW_SECONDS,
        MAX_REQUESTS,
        LOCK_SECONDS,
      );
    } catch (error) {
      this.logger.error(
        'Password reset rate limiter Redis request failed',
        error instanceof Error ? error.stack : undefined,
      );
      throw this.rateLimitUnavailable();
    }

    if (
      !Array.isArray(result) ||
      typeof result[0] !== 'number' ||
      typeof result[1] !== 'number'
    ) {
      this.logger.error(
        'Password reset rate limiter returned an invalid result',
      );
      throw this.rateLimitUnavailable();
    }

    if (result[0] === 0) {
      const retryAfterSeconds = Math.max(1, result[1]);
      throw new HttpException(
        {
          type: 'https://guc.cm/errors/auth-password-reset-rate-limited',
          title: 'Trop de demandes',
          status: HttpStatus.TOO_MANY_REQUESTS,
          detail: 'Trop de demandes de code. Patientez avant de réessayer.',
          code: 'auth.password_reset_rate_limited',
          retryAfterSeconds,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private rateLimitUnavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException({
      type: 'https://guc.cm/errors/auth-rate-limit-unavailable',
      title: 'Récupération temporairement indisponible',
      status: 503,
      detail:
        'La récupération du mot de passe est temporairement indisponible. Réessayez plus tard.',
      code: 'auth.password_reset_rate_limit_unavailable',
    });
  }
}
