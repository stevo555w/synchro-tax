/**
 * Tests du contrat HTTP du sous-module `import-batches`.
 *
 * Vérifie le préfixe de route, la portée organisationnelle des lectures, la
 * transmission de l'acteur à l'application atomique et le statut HTTP des
 * actions appliquée/annulation. Le service métier est simulé.
 */
import { HttpStatus } from '@nestjs/common';
import { HTTP_CODE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { ImportBatchesService } from './import-batches.service';
import { ImportBatchesController } from './import-batches.controller';

/**
 * Contexte de requête simulant une session valide dans l'organisation active.
 */
const ctx: RequestContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
  permissions: new Set(['accounting.read']),
  user: null,
  sessionId: 'session-id',
  membershipId: 'membership-id',
  correlationId: 'correlation-id',
  rateLimitPolicy: null,
};

describe('ImportBatchesController', () => {
  it('expose les lots sous le préfixe du module, sans organisation dans le chemin', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ImportBatchesController)).toBe(
      'treasury/import-batches',
    );
  });

  it('liste les lots avec l’organisation issue du contexte', async () => {
    const page = { rows: [{ id: 'batch-id' }], nextCursor: null };
    const service = { list: vi.fn().mockResolvedValue(page) };
    const controller = new ImportBatchesController(
      service as unknown as ImportBatchesService,
    );
    const query = { limit: 50 };

    await expect(controller.list(ctx, query)).resolves.toEqual({
      items: page.rows,
      nextCursor: null,
    });
    expect(service.list).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'organization-id' }),
      query,
    );
  });

  it('applique un lot via le service avec l’organisation et l’acteur courants', async () => {
    const result = { batch: { id: 'batch-id' }, createdTransactions: 1 };
    const service = { applyStatement: vi.fn().mockResolvedValue(result) };
    const controller = new ImportBatchesController(
      service as unknown as ImportBatchesService,
    );
    const input = { acceptedRowIds: ['17'] };

    await expect(controller.apply(ctx, 'batch-id', input)).resolves.toBe(
      result,
    );
    expect(service.applyStatement).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'organization-id' }),
      'batch-id',
      input,
      'user-id',
    );
  });

  it('retourne 200 pour les actions qui modifient un lot existant', () => {
    for (const action of ['apply', 'cancel'] as const) {
      const handler = Object.getOwnPropertyDescriptor(
        ImportBatchesController.prototype,
        action,
      )?.value;
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(
        HttpStatus.OK,
      );
    }
  });
});
