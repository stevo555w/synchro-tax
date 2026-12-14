import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';

import type { AppConfiguration } from '../config/configuration';

export type AuthVerificationLinkPurpose = 'signup' | 'password_reset';

interface LinkPayload {
  purpose: AuthVerificationLinkPurpose;
  sub: string;
  cid: string;
  iat: number;
  exp: number;
}

export interface VerifiedAuthLink {
  userId: string;
  challengeId: string;
}

const LINK_TOKEN_TTL_SECONDS = 600;

@Injectable()
export class AuthVerificationLinkTokenService {
  private readonly secret: Buffer;

  constructor(config: ConfigService<AppConfiguration, true>) {
    const secret = config.get('session.secret', { infer: true });
    if (!secret || secret.length < 32) {
      throw new Error(
        'AuthVerificationLinkTokenService requires a session.secret of at least 32 characters',
      );
    }
    this.secret = Buffer.from(secret, 'utf8');
  }

  generate(
    userId: string,
    challengeId: string,
    purpose: AuthVerificationLinkPurpose,
  ): string {
    const now = Math.floor(Date.now() / 1000);
    const payload: LinkPayload = {
      purpose,
      sub: userId,
      cid: challengeId,
      iat: now,
      exp: now + LINK_TOKEN_TTL_SECONDS,
    };
    const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
    return `${encoded}.${this.sign(encoded)}`;
  }

  verify(
    token: string,
    purpose: AuthVerificationLinkPurpose,
  ): VerifiedAuthLink | null {
    const [encoded, signature, extra] = token.split('.');
    if (!encoded || !signature || extra !== undefined) return null;

    const expected = this.sign(encoded);
    const actualBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expected);
    if (
      actualBuffer.length !== expectedBuffer.length ||
      !timingSafeEqual(actualBuffer, expectedBuffer)
    ) {
      return null;
    }

    try {
      const payload = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as Partial<LinkPayload>;
      const now = Math.floor(Date.now() / 1000);
      if (
        payload.purpose !== purpose ||
        typeof payload.sub !== 'string' ||
        typeof payload.cid !== 'string' ||
        typeof payload.iat !== 'number' ||
        typeof payload.exp !== 'number' ||
        payload.iat > now ||
        payload.exp <= now ||
        payload.exp - payload.iat > LINK_TOKEN_TTL_SECONDS
      ) {
        return null;
      }

      return { userId: payload.sub, challengeId: payload.cid };
    } catch {
      return null;
    }
  }

  private sign(encoded: string): string {
    return createHmac('sha256', this.secret)
      .update(encoded, 'utf8')
      .digest('base64url');
  }
}
