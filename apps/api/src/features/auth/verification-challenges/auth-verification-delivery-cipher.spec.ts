import { describe, expect, it, vi } from 'vitest';

import { AuthVerificationDeliveryCipher } from './auth-verification-delivery-cipher';

describe('AuthVerificationDeliveryCipher', () => {
  const config = {
    get: vi.fn(() => '0123456789abcdef0123456789abcdef'),
  };

  it('chiffre puis déchiffre un code de vérification', () => {
    const cipher = new AuthVerificationDeliveryCipher(config as never);
    const encrypted = cipher.encrypt('004219');

    expect(encrypted.ciphertext).not.toContain('004219');
    expect(cipher.decrypt(encrypted)).toBe('004219');
  });

  it('rejette un payload altéré', () => {
    const cipher = new AuthVerificationDeliveryCipher(config as never);
    const encrypted = cipher.encrypt('004219');

    expect(() =>
      cipher.decrypt({ ...encrypted, ciphertext: 'YWJj' }),
    ).toThrow();
  });
});
