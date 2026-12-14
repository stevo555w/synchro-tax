/**
 * Tests unitaires du service `import-rows`.
 *
 * Vérifie le contrat de liste partagé, la délégation tenant-aware et la
 * conversion en 404 d'une ligne absente ou inaccessible. Le repository est
 * simulé; aucun accès SQL réel n'est effectué.
 */
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { TreasuryContext } from '../treasury.types';
import type { ImportRowsRepository } from './import-rows.repository';
import { ImportRowsService } from './import-rows.service';

/**
 * Contexte Treasury minimal simulant une organisation authentifiée.
 */
const ctx: TreasuryContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
};

describe('ImportRowsService', () => {
  it('retourne la page du repository avec le DTO partagé', async () => {
    const rows = [{ id: '42', status: 'accepted' }];
    const nextCursor = 'next-cursor';
    const repo = { list: vi.fn().mockResolvedValue({ rows, nextCursor }) };
    const service = new ImportRowsService(
      repo as unknown as ImportRowsRepository,
    );
    const query = { batchId: 'batch-id', limit: 25 };

    await expect(service.list(ctx, query)).resolves.toEqual({
      rows,
      nextCursor,
    });
    expect(repo.list).toHaveBeenCalledWith(ctx, query);
  });

  it('délègue le détail de ligne au repository org-scopé', async () => {
    const row = { id: '42', status: 'accepted' };
    const repo = { findById: vi.fn().mockResolvedValue(row) };
    const service = new ImportRowsService(
      repo as unknown as ImportRowsRepository,
    );
    await expect(service.findById(ctx, '42')).resolves.toBe(row);
    expect(repo.findById).toHaveBeenCalledWith(ctx, '42');
  });

  it('renvoie 404 pour une ligne absente ou non accessible', async () => {
    const repo = { findById: vi.fn().mockResolvedValue(null) };
    const service = new ImportRowsService(
      repo as unknown as ImportRowsRepository,
    );
    await expect(service.findById(ctx, '999')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
