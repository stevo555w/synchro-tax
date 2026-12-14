import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  TenantContext,
  TenantContextRunner,
} from '../../../database/tenant-context';
import { DevicesRepository } from './devices.repository';

describe('DevicesRepository.listForUser', () => {
  let clientQuery: ReturnType<typeof vi.fn>;
  let repository: DevicesRepository;

  beforeEach(() => {
    clientQuery = vi.fn().mockResolvedValue({
      rows: [{ id: 'device-1', userAgent: 'Chrome/131.0.0.0' }],
      rowCount: 1,
    });
    const runner = {
      run: vi.fn(async (...args: unknown[]) => {
        const execute = args[args.length - 1] as (
          client: unknown,
        ) => Promise<unknown>;
        return execute({ query: clientQuery });
      }),
    };
    repository = new DevicesRepository(
      runner as unknown as TenantContextRunner,
    );
  });

  it('returns the latest session User-Agent alongside each device', async () => {
    const context: TenantContext = { userId: 'admin-1', organizationIds: [] };

    const rows = await repository.listForUser(context, 'user-1', {
      includeRevoked: false,
      platform: 'web',
    });

    expect(rows[0]?.userAgent).toBe('Chrome/131.0.0.0');
    const [sql, params] = clientQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('FROM user_sessions s');
    expect(sql).toContain('s.device_id = d.id');
    expect(sql).toContain('ORDER BY s.last_seen_at DESC, s.created_at DESC');
    expect(params).toEqual(['user-1', 'web']);
  });
});
