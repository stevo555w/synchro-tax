import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { OrganizationGuard } from '../../common/guards/organization.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { SessionGuard } from '../../common/guards/session.guard';
import {
  FinancialAccountsPageResponseDto,
  ListFinancialAccountsQueryDto,
  ListFinancialAccountsQuerySchema,
  type ListFinancialAccountsQuery,
} from './financial-accounts/financial-accounts.dto';
import { FinancialAccountsService } from './financial-accounts/financial-accounts.service';
import { TREASURY_PERMISSIONS } from './treasury.permissions';
import { requireTreasuryContext } from './treasury.types';

/**
 * Contrôleur HTTP du résumé paginé des comptes et soldes Treasury.
 *
 * Route exposée (préfixe global `/v1` défini dans `main.ts`) :
 *
 * | Verbe | Route | Permission | Résultat |
 * | --- | --- | --- | --- |
 * | GET | `/v1/treasury/balances` | `accounting.read` | Page des comptes et soldes courants de l'organisation active. |
 *
 * Portée et sécurité :
 * - l'organisation active est issue de `RequestContext`; aucun identifiant
 *   tenant n'est accepté dans le chemin ou la query;
 * - `SessionGuard`, `OrganizationGuard` et `PermissionsGuard` vérifient
 *   l'identité, l'organisation et `TREASURY_PERMISSIONS.READ`;
 * - le contexte est converti en `TreasuryContext` avant d'appeler le service.
 *
 * Validation et réponse :
 * - `ListFinancialAccountsQuerySchema` valide les filtres et la pagination
 *   par curseur via `ZodValidationPipe`;
 * - le service renvoie le contrat interne `rows`; le contrôleur l'expose sous
 *   la propriété publique `items` du DTO de page;
 * - aucune agrégation SQL ni règle de calcul du solde n'est implémentée ici.
 *
 * Dépendances : `FinancialAccountsService`, DTOs de
 * `financial-accounts.dto.ts`, `TREASURY_PERMISSIONS`, `CurrentContext`,
 * `RequirePermission`, les guards et le pipe Zod.
 * Ressources DB touchées indirectement : `financial_accounts`,
 * `account_transactions` et la vue de solde utilisée par le repository.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
@ApiTags('treasury/balances')
@ApiCookieAuth('sessionCookie')
@Controller('treasury')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class TreasuryBalanceController {
  /**
   * Construit le contrôleur du résumé de trésorerie.
   *
   * @param accounts Service applicatif qui lit la page des comptes et soldes
   *   de l'organisation active.
   */
  constructor(private readonly accounts: FinancialAccountsService) {}

  /**
   * Liste les comptes financiers et leurs soldes pour l'organisation courante.
   *
   * Les filtres et le curseur sont validés avant leur transmission au service.
   * L'enveloppe HTTP conserve `items` et `nextCursor`; elle n'expose pas le
   * nom interne `rows` du résultat de service.
   *
   * @param ctx Contexte utilisateur et organisation produit par les guards.
   * @param query Filtres et pagination validés par
   *   `ListFinancialAccountsQuerySchema`.
   * @returns Page OpenAPI des comptes et soldes avec curseur suivant, ou `null`
   *   lorsque la page est terminale.
   * @throws BadRequestException si un filtre ou le curseur keyset est invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation active ou la permission de
   *   lecture est absente.
   */
  @Get('balances')
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiQuery({ type: ListFinancialAccountsQueryDto })
  @ApiOperation({
    summary: 'Résumé des soldes et mouvements non rapprochés',
    description:
      'Retourne une page de comptes financiers avec leurs soldes et compteurs de mouvements non rapprochés pour l’organisation sélectionnée dans la session. Les filtres et le curseur sont validés par Zod; la réponse publique utilise items et nextCursor. Aucun identifiant d’organisation n’est fourni par le client.',
  })
  @ApiResponse({
    status: 200,
    type: FinancialAccountsPageResponseDto,
    description: 'Page des comptes financiers et soldes courants.',
  })
  @ApiResponse({
    status: 400,
    description: 'Filtres ou curseur de pagination invalides',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  async getBalances(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListFinancialAccountsQuerySchema))
    query: ListFinancialAccountsQuery,
  ): Promise<FinancialAccountsPageResponseDto> {
    const page = await this.accounts.list(requireTreasuryContext(ctx), query);
    return { items: page.rows, nextCursor: page.nextCursor };
  }
}
