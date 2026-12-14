/**
 * Spécification unitaire du contrat HTTP de `TreasuryBalanceController`.
 *
 * Scénarios couverts :
 * - préfixe du contrôleur et métadonnées de la route GET;
 * - permission de lecture déclarée sur le handler;
 * - transmission au service du tenant actif et des filtres de pagination;
 * - conversion de la forme interne `{ rows, nextCursor }` en réponse publique
 *   `{ items, nextCursor }`;
 * - refus du contexte sans organisation active avant l'appel au service.
 *
 * Limites :
 * - le contrôleur est instancié directement; les guards, le pipe Zod et le
 *   binding HTTP Nest ne sont pas exécutés;
 * - le service est simulé; calcul des soldes et isolation SQL relèvent des
 *   tests du service et du repository;
 * - aucun appel réseau ni accès SQL n'est effectué.
 *
 * Dépendances :
 * - `TreasuryBalanceController` pour les métadonnées et le mapping HTTP;
 * - `FinancialAccountsService` remplacé par une fonction espionnée;
 * - `RequestContext` synthétique et filtres de liste;
 * - `TREASURY_PERMISSIONS` et `RequirePermission` pour le contrat d'accès.
 *
 * Ressources DB touchées : aucune.
 * Outil : Vitest.
 * Migration liée au modèle persisté : `0017_treasury_ledger`.
 */
import { ForbiddenException, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { describe, expect, it, vi } from 'vitest';

import type { RequestContext } from '../../common/decorators/current-context.decorator';
import { PERMISSION_METADATA_KEY } from '../../common/decorators/require-permission.decorator';
import type { ListFinancialAccountsQuery } from './financial-accounts/financial-accounts.dto';
import type { FinancialAccountsService } from './financial-accounts/financial-accounts.service';
import { TREASURY_PERMISSIONS } from './treasury.permissions';
import { TreasuryBalanceController } from './treasury-balance.controller';

/**
 * Contexte de requête simulant une lecture autorisée de l'organisation active.
 *
 * Les guards ne sont pas exécutés dans ces tests unitaires.
 */
const context: RequestContext = {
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

describe('TreasuryBalanceController', () => {
  it('déclare le préfixe, la méthode, le chemin et la permission de la route', () => {
    expect(Reflect.getMetadata(PATH_METADATA, TreasuryBalanceController)).toBe(
      'treasury',
    );
    const handler = Object.getOwnPropertyDescriptor(
      TreasuryBalanceController.prototype,
      'getBalances',
    )?.value;

    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('balances');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(
      RequestMethod.GET,
    );
    expect(Reflect.getMetadata(PERMISSION_METADATA_KEY, handler)).toEqual([
      TREASURY_PERMISSIONS.READ,
    ]);
  });

  it('transmet au service le contexte d’organisation et les filtres validés', async () => {
    const page = { rows: [{ id: 'account-id' }], nextCursor: 'next' };
    const accounts = { list: vi.fn().mockResolvedValue(page) };
    const controller = new TreasuryBalanceController(
      accounts as unknown as FinancialAccountsService,
    );
    const query: ListFinancialAccountsQuery = {
      limit: 25,
      includeClosed: false,
    };

    await expect(controller.getBalances(context, query)).resolves.toEqual({
      items: page.rows,
      nextCursor: 'next',
    });
    expect(accounts.list).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'organization-id' }),
      query,
    );
  });

  it('refuse la lecture si aucune organisation active n’est présente dans le contexte', async () => {
    const accounts = { list: vi.fn() };
    const controller = new TreasuryBalanceController(
      accounts as unknown as FinancialAccountsService,
    );

    await expect(
      controller.getBalances(
        { ...context, organizationId: null, membershipId: null },
        { limit: 25, includeClosed: false },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(accounts.list).not.toHaveBeenCalled();
  });
});
