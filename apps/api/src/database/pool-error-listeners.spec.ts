import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

import { registerPoolErrorListeners } from './pool-error-listeners';

describe('registerPoolErrorListeners', () => {
  it('handles late client errors and logs a pool-forwarded error only once', () => {
    const pool = new EventEmitter();
    const client = new EventEmitter();
    const logger = { error: vi.fn() };

    registerPoolErrorListeners(pool as never, logger as never, 'Pool');
    pool.emit('connect', client);

    const connectionReset = new Error('read ECONNRESET');
    expect(() => client.emit('error', connectionReset)).not.toThrow();
    pool.emit('error', connectionReset, client);

    expect(logger.error).toHaveBeenCalledOnce();
    expect(logger.error).toHaveBeenCalledWith(
      'Pool error: read ECONNRESET',
      expect.any(String),
    );
  });
});
