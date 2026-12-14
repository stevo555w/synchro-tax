/**
 * Contrôleur HTTP des comptes visibles et des comptes auxiliaires d'une
 * organisation.
 *
 * Portée : toutes les routes utilisent le contexte issu de la session et des
 * guards globaux; aucun `organizationId` n'est accepté depuis l'URL ou le
 * corps. La liste fusionne les comptes système du plan validé et les comptes
 * auxiliaires du tenant. La consultation accepte les deux origines, mais les
 * mutations sont limitées aux comptes organisationnels.
 *
 * Sécurité : `OrganizationGuard` établit le tenant, `PermissionsGuard`
 * applique les permissions centralisées `LEDGER_PERMISSIONS`; les pipelines
 * `ZodValidationPipe` et `ParseUUIDPipe` valident les entrées avant le service.
 * Les mutations requièrent une clé d'idempotence via l'intercepteur global.
 *
 * Dépendances :
 *   - NestJS pour le routage, la validation des paramètres et l'injection;
 *   - Swagger pour les contrats HTTP publiés;
 *   - `LedgerAccountsService` pour les règles métier et le mapping;
 *   - `ledger-accounts.dto.ts` pour les schémas Zod et DTO OpenAPI;
 *   - `ledger.permissions.ts` pour les codes d'autorisation de référence.
 *
 * Ressources DB indirectes : `organizations`, `account_plans`,
 * `ledger_accounts`, `journal_lines`, `accounting_category_accounts`,
 * `financial_accounts`.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  CreateOrganizationLedgerAccountRequest,
  CreateOrganizationLedgerAccountSchema,
  LedgerAccountResponse,
  ListLedgerAccountsQueryDto,
  ListLedgerAccountsQuerySchema,
  OrganizationLedgerAccountsResponseDto,
  UpdateLedgerAccountRequest,
  UpdateLedgerAccountSchema,
  type CreateOrganizationLedgerAccountDto,
  type ListLedgerAccountsQuery,
  type UpdateLedgerAccountDto,
} from './accounts.dto';
import { LedgerAccountsService } from './accounts.service';

/**
 * Endpoints organisationnels du plan comptable et des comptes auxiliaires.
 *
 * Le guard global `OrganizationGuard` valide l'organisation de la session et
 * pose le contexte tenant utilisé par les dépôts.
 * Les comptes du plan partagé sont consultables, tandis que seuls les
 * comptes auxiliaires de l'organisation sont modifiables.
 */
/**
 * Expose les opérations d'organisation sous la route `ledger/accounts`.
 */
@ApiTags('ledger/accounts')
@ApiCookieAuth('sessionCookie')
@Controller('ledger/accounts')
export class LedgerAccountsController {
  /**
   * Injecte le service applicatif qui applique les règles de portée et d'état.
   *
   * @param service Service partagé avec les endpoints plateforme.
   */
  constructor(private readonly service: LedgerAccountsService) {}

  /**
   * Liste les comptes du plan validé et les sous-comptes de l'organisation.
   *
   * @param ctx Contexte authentifié, dont l'organisation active.
   * @param query Filtres et pagination validés par Zod.
   * @returns Page fusionnée enrichie du plan affecté et du curseur éventuel.
   */
  @Get()
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Lister les comptes du plan et les sous-comptes de l’organisation',
    description:
      'Fusionne les comptes globaux du plan validé et les comptes auxiliaires de cette organisation.',
  })
  @ApiQuery({ type: ListLedgerAccountsQueryDto })
  @ApiResponse({ status: 200, type: OrganizationLedgerAccountsResponseDto })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListLedgerAccountsQuerySchema))
    query: ListLedgerAccountsQuery,
  ): Promise<OrganizationLedgerAccountsResponseDto> {
    return this.service.listForOrganization(ctx, query);
  }

  /**
   * Consulte un compte système ou auxiliaire dans le plan du tenant.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @param id UUID du compte.
   * @returns Projection publique du compte.
   */
  @Get(':id')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({ summary: 'Consulter un compte du plan organisationnel' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LedgerAccountResponse })
  @ApiResponse({ status: 404, description: 'Compte absent ou hors périmètre' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LedgerAccountResponse> {
    return this.service.findForOrganization(ctx, id);
  }

  /**
   * Crée un sous-compte dont le parent appartient au plan de l'organisation.
   *
   * @param ctx Contexte authentifié; le tenant est dérivé de celui-ci.
   * @param body Données validées; le parent est obligatoire pour ce périmètre.
   * @returns Compte nouvellement créé.
   */
  @Post()
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({ summary: 'Créer un compte auxiliaire organisationnel' })
  @ApiBody({ type: CreateOrganizationLedgerAccountRequest })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 201, type: LedgerAccountResponse })
  @ApiResponse({ status: 409, description: 'Plan ou parent invalide' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateOrganizationLedgerAccountSchema))
    body: CreateOrganizationLedgerAccountDto,
  ): Promise<LedgerAccountResponse> {
    return this.service.createForOrganization(ctx, body);
  }

  /**
   * Modifie les propriétés permises d'un compte auxiliaire du tenant.
   *
   * Les numéros, la classe et le parent ne sont pas modifiables depuis ce
   * endpoint; les comptes système sont en lecture seule.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @param id UUID du compte auxiliaire.
   * @param body Un ou plusieurs champs modifiables, validés par Zod.
   * @returns Compte après modification.
   */
  @Patch(':id')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({ summary: 'Modifier un compte auxiliaire organisationnel' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateLedgerAccountRequest })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 200, type: LedgerAccountResponse })
  @ApiResponse({ status: 409, description: 'Compte système ou compte utilisé' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateLedgerAccountSchema))
    body: UpdateLedgerAccountDto,
  ): Promise<LedgerAccountResponse> {
    return this.service.updateForOrganization(ctx, id, body);
  }

  /**
   * Désactive logiquement un compte auxiliaire qui n'est plus référencé.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @param id UUID du compte auxiliaire.
   * @returns Compte dont `isActive` est désormais faux.
   */
  @Delete(':id')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({ summary: 'Désactiver un compte auxiliaire organisationnel' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 200, type: LedgerAccountResponse })
  @ApiResponse({ status: 409, description: 'Compte système ou compte utilisé' })
  async disable(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<LedgerAccountResponse> {
    return this.service.disableForOrganization(ctx, id);
  }
}
