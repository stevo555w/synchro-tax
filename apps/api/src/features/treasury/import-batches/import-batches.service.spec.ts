/**
 * Tests unitaires du service `import-batches`.
 *
 * Vérifie la délégation tenant-aware, la conversion d'une absence en 404,
 * l'exigence d'un acteur authentifié et la propagation de cet acteur à la
 * mutation transactionnelle.
 */
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { TreasuryContext } from '../treasury.types';
import type { ImportBatchesRepository } from './import-batches.repository';
import { ImportBatchesService } from './import-batches.service';

/**
 * Contexte Treasury minimal simulant une session rattachée à une organisation.
 */
const ctx: TreasuryContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
};

describe('ImportBatchesService', () => {
  it('retourne la page du dépôt avec le contrat DTO partagé', async () => {
    const rows = [{ id: 'batch-id', status: 'uploaded' }];
    const nextCursor = 'next-cursor';
    const repo = { list: vi.fn().mockResolvedValue({ rows, nextCursor }) };
    const service = new ImportBatchesService(
      repo as unknown as ImportBatchesRepository,
    );
    const query = { limit: 25 };

    await expect(service.list(ctx, query)).resolves.toEqual({
      rows,
      nextCursor,
    });
    expect(repo.list).toHaveBeenCalledWith(ctx, query);
  });

  it('délègue la lecture org-scopée du lot', async () => {
    const row = { id: 'batch-id', status: 'uploaded' };
    const repo = { findById: vi.fn().mockResolvedValue(row) };
    const service = new ImportBatchesService(
      repo as unknown as ImportBatchesRepository,
    );
    await expect(service.findById(ctx, 'batch-id')).resolves.toBe(row);
    expect(repo.findById).toHaveBeenCalledWith(ctx, 'batch-id');
  });

  it('ne révèle pas un lot absent ou appartenant à une autre organisation', async () => {
    const repo = { findById: vi.fn().mockResolvedValue(null) };
    const service = new ImportBatchesService(
      repo as unknown as ImportBatchesRepository,
    );
    await expect(service.findById(ctx, 'missing-id')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('refuse l’application sans acteur authentifié', async () => {
    const repo = { applyStatement: vi.fn() };
    const service = new ImportBatchesService(
      repo as unknown as ImportBatchesRepository,
    );

    await expect(
      service.applyStatement(ctx, 'batch-id', { acceptedRowIds: [] }, null),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(repo.applyStatement).not.toHaveBeenCalled();
  });

  it('délègue l’application atomique en lui attribuant l’acteur', async () => {
    const result = {
      batch: { id: 'batch-id', status: 'applied' },
      createdTransactions: 2,
    };
    const repo = { applyStatement: vi.fn().mockResolvedValue(result) };
    const service = new ImportBatchesService(
      repo as unknown as ImportBatchesRepository,
    );
    const input = { acceptedRowIds: ['17', '18'] };

    await expect(
      service.applyStatement(ctx, 'batch-id', input, 'user-id'),
    ).resolves.toBe(result);
    expect(repo.applyStatement).toHaveBeenCalledWith(
      ctx,
      'batch-id',
      input,
      'user-id',
    );
  });
});
