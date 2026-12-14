/**
 * Tests unitaires du service `financial-accounts`.
 *
 * Vérifie la conversion de page repository vers le DTO partagé, la délégation
 * tenant-aware des lectures individuelles et la traduction d'une ressource
 * absente en erreur HTTP 404. Le repository est simulé.
 */
import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { TreasuryContext } from '../treasury.types';
import type { FinancialAccountsRepository } from './financial-accounts.repository';
import { FinancialAccountsService } from './financial-accounts.service';

/**
 * Contexte Treasury minimal simulant une organisation authentifiée.
 */
const ctx: TreasuryContext = {
  userId: 'user-id',
  organizationIds: ['organization-id'],
  organizationId: 'organization-id',
};

describe('FinancialAccountsService', () => {
  it('retourne la page avec le contrat DTO partagé sans dépendance de type repository', async () => {
    const rows = [{ id: 'account-id', balance: '200.00' }];
    const nextCursor = 'next-cursor';
    const repo = { list: vi.fn().mockResolvedValue({ rows, nextCursor }) };
    const service = new FinancialAccountsService(
      repo as unknown as FinancialAccountsRepository,
    );

    await expect(
      service.list(ctx, { limit: 25, includeClosed: false }),
    ).resolves.toEqual({ rows, nextCursor });
    expect(repo.list).toHaveBeenCalledWith(ctx, {
      limit: 25,
      includeClosed: false,
    });
  });

  it('délègue la lecture au repository avec le contexte tenant', async () => {
    const row = { id: 'account-id', balance: '200.00' };
    const repo = { findById: vi.fn().mockResolvedValue(row) };
    const service = new FinancialAccountsService(
      repo as unknown as FinancialAccountsRepository,
    );
    await expect(service.findById(ctx, 'account-id')).resolves.toBe(row);
    expect(repo.findById).toHaveBeenCalledWith(ctx, 'account-id');
  });

  it('retourne 404 pour un compte absent ou hors organisation', async () => {
    const repo = { findById: vi.fn().mockResolvedValue(null) };
    const service = new FinancialAccountsService(
      repo as unknown as FinancialAccountsRepository,
    );
    await expect(service.findById(ctx, 'missing-id')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
