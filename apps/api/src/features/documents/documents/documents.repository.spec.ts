/**
 * Rôle : vérifie la pagination keyset tenant-scopée et les clauses de
 * transition protégées du dépôt documents sans base PostgreSQL réelle.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import { encodeCursor } from '../../../common/pagination/cursor';
import { DocumentsRepository } from './documents.repository';

const ctx: TenantContext = {
  userId: '123e4567-e89b-42d3-a456-426614174000',
  organizationIds: ['123e4567-e89b-42d3-b456-426614174001'],
};

function row(id: string, createdAt: Date) {
  return {
    id,
    organization_id: ctx.organizationIds[0],
    uploaded_by: ctx.userId,
    kind: 'receipt',
    original_filename: `${id}.pdf`,
    mime_type: 'application/pdf',
    size_bytes: '100',
    sha256: 'a'.repeat(64),
    storage_key: `orgs/${ctx.organizationIds[0]}/docs/2026/12/${id}`,
    scan_status: 'clean',
    scanned_at: createdAt,
    created_at: createdAt,
    deleted_at: null,
    deleted_by: null,
  };
}

describe('DocumentsRepository', () => {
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
  let repo: DocumentsRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = new DocumentsRepository(runner as unknown as TenantContextRunner);
  });

  it('pagine sans OFFSET avec les filtres SQL paramétrés', async () => {
    const first = row(
      '123e4567-e89b-42d3-a456-426614174002',
      new Date('2026-12-03T10:00:00.000Z'),
    );
    const second = row(
      '123e4567-e89b-42d3-a456-426614174003',
      new Date('2026-12-03T09:00:00.000Z'),
    );
    query.mockResolvedValue({ rows: [first, second], rowCount: 2 });

    const result = await repo.list(ctx, {
      limit: 1,
      cursor: encodeCursor({ createdAt: first.created_at, id: first.id }),
      kind: 'receipt',
      scanStatus: 'clean',
      sha256: 'a'.repeat(64),
      search: 'receipt',
    });

    expect(result.items).toEqual([first]);
    expect(result.nextCursor).toBeTruthy();
    const [sql, params] = query.mock.calls[0]!;
    expect(sql).toContain('deleted_at IS NULL');
    expect(sql).toContain('(created_at, id) <');
    expect(sql).not.toContain('OFFSET');
    expect(params).toContain('receipt');
    expect(params).toContain('clean');
    expect(params).toContain('a'.repeat(64));
  });

  it('borne la transition antivirus à une ligne encore pending', async () => {
    query.mockResolvedValue({ rows: [], rowCount: 0 });

    await repo.setScanResult(ctx, {
      documentId: '123e4567-e89b-42d3-a456-426614174002',
      status: 'failed',
      scannedAt: new Date('2026-12-03T10:00:00.000Z'),
    });

    const [sql] = query.mock.calls[0]!;
    expect(sql).toContain("scan_status = 'pending'");
    expect(sql).toContain('deleted_at IS NULL');
    expect(sql).not.toContain('DELETE FROM documents');
  });
});
