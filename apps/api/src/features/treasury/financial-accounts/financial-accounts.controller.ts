/**
 * Rôle : contrôleur HTTP des comptes de trésorerie et de leurs soldes.
 *
 * Routes exposées (préfixe global `/v1` configuré dans `main.ts`) :
 *
 * | Verbe | Route                                      | Permission                 | Résultat |
 * |-------|--------------------------------------------|----------------------------|----------|
 * | GET   | `/v1/treasury/financial-accounts`          | `accounting.read`          | Page des comptes et soldes courants. |
 * | GET   | `/v1/treasury/financial-accounts/:id`     | `accounting.read`          | Compte et soldes courants. |
 * | POST  | `/v1/treasury/financial-accounts`          | `accounting.write`         | Création d'un compte ouvert. |
 * | PATCH | `/v1/treasury/financial-accounts/:id`     | `accounting.write`         | Modification des métadonnées d'un compte ouvert. |
 * | POST  | `/v1/treasury/financial-accounts/:id/close` | `accounting.write`       | Clôture d'un compte sans mouvement en attente. |
 *
 * Sécurité et validation :
 * - `SessionGuard`, `OrganizationGuard` et `PermissionsGuard` sont appliqués
 *   à la classe entière;
 * - `RequirePermission` distingue lecture (`accounting.read`) et mutation
 *   (`accounting.write`);
 * - l'organisation vient exclusivement du contexte authentifié, jamais du
 *   chemin ou du corps;
 * - `ZodValidationPipe` valide les paramètres, corps et filtres;
 * - les mutations protégées par idempotence exigent `Idempotency-Key`;
 * - les identifiants `:id` sont validés comme UUID.
 *
 * Le contrôleur ne porte aucune règle SQL. Le service utilise le dépôt pour
 * charger les soldes et appliquer les mutations atomiques. La clôture est
 * refusée tant que des mouvements restent à rapprocher.
 *
 * Dépendances : `FinancialAccountsService`, DTOs et schémas de
 * `financial-accounts.dto.ts`, guards et permissions Treasury.
 * Ressources DB touchées indirectement : `financial_accounts`,
 * `account_transactions`, `ledger_accounts`,
 * `v_financial_account_balances`.
 * Migrations : `0017_treasury_ledger`, `0021_rls_supabase_hardening`.
 */
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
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

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { OrganizationGuard } from '../../../common/guards/organization.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { SessionGuard } from '../../../common/guards/session.guard';
import { TREASURY_PERMISSIONS } from '../treasury.permissions';
import { requireTreasuryContext } from '../treasury.types';
import {
  CreateFinancialAccountsSchema,
  CreateFinancialAccountBodyDto,
  FinancialAccountResponseDto,
  FinancialAccountsPageResponseDto,
  ListFinancialAccountsQueryDto,
  ListFinancialAccountsQuerySchema,
  UpdateFinancialAccountBodyDto,
  UpdateFinancialAccountsSchema,
  type CreateFinancialAccountsDto,
  type ListFinancialAccountsQuery,
  type UpdateFinancialAccountsDto,
} from './financial-accounts.dto';
import { FinancialAccountsService } from './financial-accounts.service';

/**
 * Endpoints d'administration tenant-aware des comptes financiers.
 *
 * La classe ne reçoit aucun identifiant d'organisation du client; les guards
 * construisent le contexte qui est transmis au service.
 */
@ApiTags('treasury/financial-accounts')
@ApiCookieAuth('sessionCookie')
@Controller('treasury/financial-accounts')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class FinancialAccountsController {
  /**
   * Construit le contrôleur des comptes financiers.
   *
   * @param service Service métier des comptes et soldes.
   */
  constructor(private readonly service: FinancialAccountsService) {}

  /**
   * Retourne une page de comptes de l'organisation active.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param query Filtres et curseur validés par Zod.
   * @returns Comptes de la page et curseur de continuation éventuel.
   * @throws BadRequestException si un filtre ou un curseur est invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   */
  @Get()
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiQuery({ type: ListFinancialAccountsQueryDto })
  @ApiOperation({ summary: 'Liste les comptes de trésorerie et leurs soldes' })
  @ApiResponse({ status: 200, type: FinancialAccountsPageResponseDto })
  @ApiResponse({ status: 400, description: 'Filtres ou curseur invalides' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListFinancialAccountsQuerySchema))
    query: ListFinancialAccountsQuery,
  ): Promise<FinancialAccountsPageResponseDto> {
    const { rows, nextCursor } = await this.service.list(
      requireTreasuryContext(ctx),
      query,
    );
    return { items: rows, nextCursor };
  }

  /**
   * Retourne le compte et son solde courant.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param id UUID du compte recherché.
   * @returns Le compte financier présent dans l'organisation active.
   * @throws BadRequestException si `id` n'est pas un UUID valide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le compte est absent du tenant courant.
   */
  @Get(':id')
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte financier.',
  })
  @ApiOperation({ summary: 'Détail et solde d’un compte de trésorerie' })
  @ApiResponse({ status: 200, type: FinancialAccountResponseDto })
  @ApiResponse({ status: 400, description: 'UUID invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({ status: 404, description: 'Compte introuvable' })
  get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<FinancialAccountResponseDto> {
    return this.service.findById(requireTreasuryContext(ctx), id);
  }

  /**
   * Crée un compte de trésorerie dans l'organisation active.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param body Champs de création validés par `CreateFinancialAccountsSchema`.
   * @returns Le compte créé avec ses soldes initiaux.
   * @throws BadRequestException si le corps ou le compte comptable lié est
   *   invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   */
  @Post()
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de la mutation.',
  })
  @ApiOperation({ summary: 'Crée un compte de trésorerie' })
  @ApiBody({ type: CreateFinancialAccountBodyDto })
  @ApiResponse({ status: 201, type: FinancialAccountResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Corps ou compte comptable invalide',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateFinancialAccountsSchema))
    body: CreateFinancialAccountsDto,
  ): Promise<FinancialAccountResponseDto> {
    return this.service.create(requireTreasuryContext(ctx), body);
  }

  /**
   * Modifie les métadonnées d'un compte encore ouvert.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param id UUID du compte à modifier.
   * @param body Champs modifiables validés par Zod.
   * @returns Le compte après mise à jour.
   * @throws BadRequestException si l'UUID, le corps ou le compte comptable
   *   lié est invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le compte est absent du tenant courant.
   * @throws ConflictException si le compte est clôturé.
   */
  @Patch(':id')
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte financier à modifier.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de la mutation.',
  })
  @ApiOperation({ summary: 'Modifie les métadonnées d’un compte ouvert' })
  @ApiBody({ type: UpdateFinancialAccountBodyDto })
  @ApiResponse({ status: 200, type: FinancialAccountResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Corps, UUID ou compte comptable invalide',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({ status: 404, description: 'Compte introuvable' })
  @ApiResponse({ status: 409, description: 'Compte clôturé et non modifiable' })
  update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateFinancialAccountsSchema))
    body: UpdateFinancialAccountsDto,
  ): Promise<FinancialAccountResponseDto> {
    return this.service.update(requireTreasuryContext(ctx), id, body);
  }

  /**
   * Clôture définitivement un compte sans mouvement en attente.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param id UUID du compte à clôturer.
   * @returns Le compte avec son horodatage de clôture.
   * @throws BadRequestException si `id` n'est pas un UUID valide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le compte est absent du tenant courant.
   * @throws ConflictException si le compte est déjà clôturé ou comporte des
   *   mouvements non rapprochés.
   */
  @Post(':id/close')
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du compte financier à clôturer.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de la mutation.',
  })
  @ApiOperation({ summary: 'Clôture un compte sans mouvements non rapprochés' })
  @ApiResponse({ status: 200, type: FinancialAccountResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({ status: 404, description: 'Compte introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Compte déjà clôturé ou mouvements en attente',
  })
  @HttpCode(HttpStatus.OK)
  close(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<FinancialAccountResponseDto> {
    return this.service.close(requireTreasuryContext(ctx), id);
  }
}
