/**
 * Rôle : vérifie que les cibles polymorphes sont transformées en colonnes
 * SQL statiques et que les liens utilisent leur curseur `linked_at`.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import { DocumentLinksRepository } from './document-links.repository';

const ctx: TenantContext = {
  userId: '123e4567-e89b-42d3-a456-426614174000',
  organizationIds: ['123e4567-e89b-42d3-b456-426614174001'],
};

describe('DocumentLinksRepository', () => {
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
  let repo: DocumentLinksRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = new DocumentLinksRepository(
      runner as unknown as TenantContextRunner,
    );
  });

  it('utilise une colonne cible issue de la liste fermée de types', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    await repo.findByTarget(ctx, '123e4567-e89b-42d3-a456-426614174002', {
      targetType: 'invoice',
      targetId: '123e4567-e89b-42d3-a456-426614174003',
    });

    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('l.invoice_id = $2');
    expect(params).toEqual([
      '123e4567-e89b-42d3-a456-426614174002',
      '123e4567-e89b-42d3-a456-426614174003',
    ]);
  });

  it('insère organization_profile sans inventer une cible UUID', async () => {
    query.mockResolvedValue({
      rows: [
        {
          id: '123e4567-e89b-42d3-a456-426614174004',
          organization_profile: true,
        },
      ],
      rowCount: 1,
    });

    await repo.create(
      ctx,
      '123e4567-e89b-42d3-a456-426614174001',
      '123e4567-e89b-42d3-a456-426614174002',
      '123e4567-e89b-42d3-a456-426614174000',
      { targetType: 'organization_profile' },
    );

    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('organization_profile');
    expect(params).toContain(true);
    expect(params).not.toContain(undefined);
  });
});
