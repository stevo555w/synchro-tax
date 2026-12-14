/**
 * Rôle : confirme que les preuves TSA ne sont modifiées que pour leur
 * première vérification et que la table ne reçoit pas de suppression.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import { DocumentTimestampsRepository } from './document-timestamps.repository';

const ctx: TenantContext = {
  userId: '123e4567-e89b-42d3-a456-426614174000',
  organizationIds: ['123e4567-e89b-42d3-b456-426614174001'],
};

describe('DocumentTimestampsRepository', () => {
  const query = vi.fn();
  const runner = {
    run: vi.fn(
      async (
        _context: TenantContext,
        callback: (client: unknown) => Promise<unknown>,
      ) => callback({ query } as never),
    ),
    runAsSystem: vi.fn(),
  };
  let repo: DocumentTimestampsRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = new DocumentTimestampsRepository(
      runner as unknown as TenantContextRunner,
    );
  });

  it('n’inscrit verified_at qu’une seule fois', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    await repo.markVerified(
      ctx,
      '123e4567-e89b-42d3-a456-426614174002',
      '123e4567-e89b-42d3-a456-426614174003',
      new Date('2026-12-03T10:00:00.000Z'),
    );

    const [sql] = query.mock.calls[0]!;
    expect(sql).toContain('verified_at IS NULL');
    expect(sql).not.toContain('DELETE FROM document_timestamps');
  });
});
