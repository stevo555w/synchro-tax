/**
 * Tests unitaires du service `account-transactions`.
 *
 * Vérifie le contrat DTO des lectures paginées, la délégation tenant-aware et
 * la conversion uniforme d'un mouvement absent en 404. Le dépôt est simulé;
 * aucune base de données ni service externe n'est appelée.
 */
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { TreasuryContext } from '../treasury.types';
import type { AccountTransactionsRepository } from './account-transactions.repository';
import { AccountTransactionsService } from './account-transactions.service';

/**
 * Contexte Treasury minimal simulant une session déjà authentifiée et
 * rattachée à l'organisation active.
 */
const ctx: TreasuryContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
};

describe('AccountTransactionsService', () => {
  it('convertit la page du dépôt en enveloppe DTO partagée', async () => {
    const rows = [{ id: 'transaction-id', matchStatus: 'unmatched' }];
    const nextCursor = 'next-cursor';
    const repo = { list: vi.fn().mockResolvedValue({ rows, nextCursor }) };
    const service = new AccountTransactionsService(
      repo as unknown as AccountTransactionsRepository,
    );

    await expect(service.list(ctx, { limit: 25 })).resolves.toEqual({
      items: rows,
      nextCursor,
    });
    expect(repo.list).toHaveBeenCalledWith(ctx, { limit: 25 });
  });

  it('retourne un mouvement trouvé sans modifier le contexte', async () => {
    const row = { id: 'transaction-id', matchStatus: 'unmatched' };
    const repo = { findById: vi.fn().mockResolvedValue(row) };
    const service = new AccountTransactionsService(
      repo as unknown as AccountTransactionsRepository,
    );
    await expect(service.findById(ctx, 'transaction-id')).resolves.toBe(row);
    expect(repo.findById).toHaveBeenCalledWith(ctx, 'transaction-id');
    expect(ctx.organizationIds).toEqual(['organization-id']);
  });

  it('renvoie 404 si le mouvement est absent ou hors périmètre', async () => {
    const repo = { findById: vi.fn().mockResolvedValue(null) };
    const service = new AccountTransactionsService(
      repo as unknown as AccountTransactionsRepository,
    );
    await expect(service.findById(ctx, 'missing-id')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
