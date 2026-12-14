/**
 * Tests du contrat HTTP du sous-module `import-rows`.
 *
 * Vérifie le préfixe de route, la propagation du contexte organisationnel et
 * l'enveloppe paginée des lignes bornées au lot demandé. Le service métier est
 * simulé.
 */
import { PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { ImportRowsService } from './import-rows.service';
import { ImportRowsController } from './import-rows.controller';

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

describe('ImportRowsController', () => {
  it('expose les lignes sous le préfixe du module, sans organisation dans le chemin', () => {
    expect(Reflect.getMetadata(PATH_METADATA, ImportRowsController)).toBe(
      'treasury/import-rows',
    );
  });

  it('liste les lignes uniquement pour le lot sélectionné', async () => {
    const page = { rows: [{ id: '17', status: 'accepted' }], nextCursor: null };
    const service = { list: vi.fn().mockResolvedValue(page) };
    const controller = new ImportRowsController(
      service as unknown as ImportRowsService,
    );
    const query = { batchId: 'batch-id', limit: 50 };

    await expect(controller.list(ctx, query)).resolves.toEqual({
      items: page.rows,
      nextCursor: null,
    });
    expect(service.list).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'organization-id' }),
      query,
    );
  });
});
