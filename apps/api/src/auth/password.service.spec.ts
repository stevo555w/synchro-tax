import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

import { PasswordService } from './password.service.js';

describe('PasswordService password length policy', () => {
  const service = new PasswordService();

  it('accepts a password with exactly 8 characters and all required character types', () => {
    expect(() => service.validate('Aa1!bcde')).not.toThrow();
  });

  it('rejects a password shorter than 8 characters', () => {
    expect(() => service.validate('Aa1!bcd')).toThrow(BadRequestException);
  });
});
