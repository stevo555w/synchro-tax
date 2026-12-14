import { describe, expect, it, vi } from 'vitest';

import { ExpiryPurgerCron } from './expiry-purger.cron';

describe('ExpiryPurgerCron', () => {
  it('purges expired rows only from existing session and challenge tables', async () => {
    const query = vi.fn().mockResolvedValue({ rowCount: 1 });
    const runner = {
      run: vi
        .fn()
        .mockImplementation(
          async (
            _context: unknown,
            operation: (executor: { query: typeof query }) => Promise<unknown>,
          ) => operation({ query }),
        ),
    };
    const cron = new ExpiryPurgerCron(runner as never);

    await cron.run();

    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]?.[0]).toContain('DELETE FROM user_sessions');
    expect(query.mock.calls[1]?.[0]).toContain(
      'DELETE FROM verification_challenges',
    );
    expect(query.mock.calls.flat().join(' ')).not.toMatch(
      /password_reset_tokens|email_verification_tokens|login_attempts/,
    );
  });
});
