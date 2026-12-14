/**
 * Tests du contrat HTTP du sous-module `financial-accounts`.
 *
 * Vérifie le préfixe de route, la propagation du contexte organisationnel, la
 * forme de la réponse paginée et le code HTTP de clôture d'une ressource
 * existante. Les services sont simulés; aucune base de données n'est contactée.
 */
import { HttpStatus } from '@nestjs/common';
import { HTTP_CODE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { FinancialAccountsService } from './financial-accounts.service';
import { FinancialAccountsController } from './financial-accounts.controller';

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

describe('FinancialAccountsController', () => {
  it('expose les comptes sous le préfixe du module, sans organisation dans le chemin', () => {
    expect(
      Reflect.getMetadata(PATH_METADATA, FinancialAccountsController),
    ).toBe('treasury/financial-accounts');
  });

  it('liste les comptes dans l’organisation validée par le guard', async () => {
    const page = { rows: [{ id: 'account-id' }], nextCursor: null };
    const service = { list: vi.fn().mockResolvedValue(page) };
    const controller = new FinancialAccountsController(
      service as unknown as FinancialAccountsService,
    );
    const result = await controller.list(ctx, {
      limit: 50,
      includeClosed: false,
    });

    expect(service.list).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'organization-id' }),
      { limit: 50, includeClosed: false },
    );
    expect(result).toEqual({ items: page.rows, nextCursor: page.nextCursor });
  });

  it('documente et retourne 200 pour la clôture, qui modifie un compte existant', () => {
    const closeHandler = Object.getOwnPropertyDescriptor(
      FinancialAccountsController.prototype,
      'close',
    )?.value;
    expect(Reflect.getMetadata(HTTP_CODE_METADATA, closeHandler)).toBe(
      HttpStatus.OK,
    );
  });
});
