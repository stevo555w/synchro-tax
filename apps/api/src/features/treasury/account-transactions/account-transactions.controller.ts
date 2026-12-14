/**
 * Rôle : contrôleur HTTP des mouvements de trésorerie et de leur workflow de
 * rapprochement.
 *
 * Routes exposées (préfixe global `/v1` configuré dans `main.ts`) :
 * - `GET /v1/treasury/account-transactions`
 * - `GET /v1/treasury/account-transactions/:id`
 * - `POST /v1/treasury/account-transactions`
 * - `POST /v1/treasury/account-transactions/:id/match-suggestions`
 * - `POST /v1/treasury/account-transactions/:id/match`
 * - `POST /v1/treasury/account-transactions/:id/ignore`
 * - `POST /v1/treasury/account-transactions/:id/reopen`
 *
 * Sécurité :
 * - `SessionGuard`, `OrganizationGuard` et `PermissionsGuard` sont appliqués
 *   à toutes les routes;
 * - les permissions `accounting.read` et `accounting.write` sont déclarées par
 *   route avec `RequirePermission`;
 * - aucun identifiant d'organisation n'est reçu dans l'URL ou le corps;
 * - les corps et filtres sont validés par `ZodValidationPipe`;
 * - les mutations protégées par idempotence reçoivent une clé stable.
 *
 * Le contrôleur ne porte ni SQL ni règle de rapprochement. Les écritures
 * candidates sont consultatives jusqu'à la confirmation transactionnelle par
 * le workflow applicatif.
 *
 * Dépendances : `AccountTransactionsService`, `MatchTransactionsUseCase`,
 * DTOs de `account-transactions.dto.ts`, guards et permissions Treasury.
 * Ressources DB touchées indirectement : `account_transactions`,
 * `financial_accounts`, `accounting_entries`.
 * Service externe : `reconciliation`, pour les suggestions uniquement.
 * Migrations : `0017_treasury_ledger`, `0021_rls_supabase_hardening`.
 */
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
  CreateAccountTransactionsSchema,
  AccountTransactionResponseDto,
  AccountTransactionsPageResponseDto,
  CreateAccountTransactionBodyDto,
  ListAccountTransactionsQueryDto,
  ListAccountTransactionsQuerySchema,
  MatchAccountTransactionBodyDto,
  MatchAccountTransactionSchema,
  ReconciliationMatchResponseDto,
  type CreateAccountTransactionsDto,
  type ListAccountTransactionsQuery,
  type MatchAccountTransactionDto,
} from './account-transactions.dto';
import { AccountTransactionsService } from './account-transactions.service';
import { MatchTransactionsUseCase } from '../use-cases/match-transactions.use-case';

/**
 * Endpoints tenant-aware de consultation, saisie et rapprochement des
 * mouvements; l'organisation provient toujours du contexte authentifié.
 */
@ApiTags('treasury/account-transactions')
@ApiCookieAuth('sessionCookie')
@Controller('treasury/account-transactions')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class AccountTransactionsController {
  /**
   * Construit le contrôleur des mouvements et de leur workflow de rapprochement.
   *
   * @param service Façade de lecture et de création des mouvements.
   * @param matchTransactions Use-case de suggestion et de transition de rapprochement.
   */
  constructor(
    private readonly service: AccountTransactionsService,
    private readonly matchTransactions: MatchTransactionsUseCase,
  ) {}

  /**
   * Liste les mouvements de l'organisation sélectionnée dans le contexte
   * authentifié, avec filtres et pagination par curseur.
   *
   * @param ctx Contexte utilisateur et organisation validé par les guards.
   * @param query Filtres validés par `ListAccountTransactionsQuerySchema`.
   * @returns Enveloppe paginée des mouvements et curseur de continuation.
   * @throws BadRequestException si un filtre ou un curseur est invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   */
  @Get()
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiQuery({ type: ListAccountTransactionsQueryDto })
  @ApiOperation({ summary: 'Liste les mouvements de trésorerie' })
  @ApiResponse({ status: 200, type: AccountTransactionsPageResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Filtres, dates ou curseur invalides',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListAccountTransactionsQuerySchema))
    query: ListAccountTransactionsQuery,
  ): Promise<AccountTransactionsPageResponseDto> {
    return this.service.list(requireTreasuryContext(ctx), query);
  }

  /**
   * Retourne un mouvement de l'organisation courante.
   *
   * @param ctx Contexte utilisateur et organisation validé par les guards.
   * @param id UUID du mouvement.
   * @returns Le mouvement demandé.
   * @throws BadRequestException si `id` n'est pas un UUID valide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le mouvement est absent du tenant courant.
   */
  @Get(':id')
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du mouvement de trésorerie.',
  })
  @ApiOperation({ summary: 'Détail d’un mouvement de trésorerie' })
  @ApiResponse({ status: 200, type: AccountTransactionResponseDto })
  @ApiResponse({ status: 400, description: 'UUID invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({ status: 404, description: 'Mouvement introuvable' })
  get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountTransactionResponseDto> {
    return this.service.findById(requireTreasuryContext(ctx), id);
  }

  /**
   * Crée un mouvement manuel non rapproché dans le compte financier indiqué.
   *
   * Le compte doit appartenir à l'organisation courante, être ouvert et
   * utiliser la devise demandée; la date ne peut précéder son ouverture.
   *
   * @param ctx Contexte utilisateur et organisation validé par les guards.
   * @param body Champs validés par `CreateAccountTransactionsSchema`.
   * @returns Le mouvement créé au statut `unmatched`.
   * @throws BadRequestException si le corps est invalide ou si devise/date
   *   contredit les règles du compte financier.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le compte financier est absent du tenant.
   * @throws ConflictException si le compte financier est clôturé.
   */
  @Post()
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de la mutation.',
  })
  @ApiOperation({ summary: 'Saisit un mouvement non rapproché' })
  @ApiBody({ type: CreateAccountTransactionBodyDto })
  @ApiResponse({ status: 201, type: AccountTransactionResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Corps invalide ou compte/devise/date incohérent',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({ status: 404, description: 'Compte de trésorerie introuvable' })
  @ApiResponse({ status: 409, description: 'Compte de trésorerie clôturé' })
  create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateAccountTransactionsSchema))
    body: CreateAccountTransactionsDto,
  ): Promise<AccountTransactionResponseDto> {
    return this.service.create(requireTreasuryContext(ctx), body);
  }

  /**
   * Demande au service de rapprochement un classement de candidats.
   *
   * Cette opération fournit des suggestions uniquement et ne crée aucun lien
   * comptable. La clé idempotente est transmise au client externe pour corréler
   * et dédupliquer la requête.
   *
   * @param ctx Contexte utilisateur et organisation validé par les guards.
   * @param id UUID du mouvement à rapprocher.
   * @param idempotencyKey Clé `Idempotency-Key` de la requête.
   * @returns Les écritures candidates classées par pertinence.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le mouvement est absent du tenant courant.
   * @throws ConflictException si le mouvement n'est plus rapprochable.
   * @throws HttpException si le service de suggestions est indisponible.
   */
  @Post(':id/match-suggestions')
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du mouvement à rapprocher.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable transmise au service externe de rapprochement.',
  })
  @ApiOperation({ summary: 'Propose les écritures comptables à rapprocher' })
  @ApiResponse({ status: 200, type: ReconciliationMatchResponseDto })
  @ApiResponse({
    status: 502,
    description: 'Service de rapprochement indisponible',
  })
  @ApiResponse({
    status: 503,
    description: 'Service de rapprochement temporairement indisponible',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({ status: 404, description: 'Mouvement introuvable' })
  @ApiResponse({ status: 409, description: 'Mouvement déjà traité' })
  @HttpCode(HttpStatus.OK)
  suggestMatches(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') idempotencyKey: string,
  ): Promise<ReconciliationMatchResponseDto> {
    requireTreasuryContext(ctx);
    return this.matchTransactions.suggest(ctx, id, idempotencyKey);
  }

  /**
   * Confirme le rapprochement du mouvement avec une écriture comptable validée.
   *
   * Le use-case et le dépôt vérifient l'organisation, le statut, le montant,
   * la devise et le sens avant de persister le lien.
   *
   * @param ctx Contexte utilisateur et organisation validé par les guards.
   * @param id UUID du mouvement.
   * @param body UUID de l'écriture comptable candidate.
   * @returns Le mouvement après passage au statut `matched`.
   * @throws BadRequestException si les critères de rapprochement divergent.
   * @throws UnauthorizedException si la session ou l'acteur manque.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le mouvement ou l'écriture est absent.
   * @throws ConflictException si le mouvement a déjà été traité.
   */
  @Post(':id/match')
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du mouvement à rapprocher.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de la mutation.',
  })
  @ApiOperation({
    summary: 'Confirme le rapprochement avec une écriture validée',
  })
  @ApiBody({ type: MatchAccountTransactionBodyDto })
  @ApiResponse({ status: 200, type: AccountTransactionResponseDto })
  @ApiResponse({
    status: 400,
    description: 'UUID ou critères de rapprochement invalides',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Mouvement ou écriture introuvable',
  })
  @ApiResponse({ status: 409, description: 'Mouvement déjà traité' })
  @HttpCode(HttpStatus.OK)
  match(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(MatchAccountTransactionSchema))
    body: MatchAccountTransactionDto,
  ): Promise<AccountTransactionResponseDto> {
    requireTreasuryContext(ctx);
    return this.matchTransactions.match(ctx, id, body);
  }

  /**
   * Marque un mouvement non rapproché comme ignoré.
   *
   * @param ctx Contexte utilisateur et organisation validé par les guards.
   * @param id UUID du mouvement.
   * @returns Le mouvement au statut `ignored`.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le mouvement est absent du tenant courant.
   * @throws ConflictException si le mouvement a déjà été traité.
   */
  @Post(':id/ignore')
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du mouvement à ignorer.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de la mutation.',
  })
  @ApiOperation({ summary: 'Exclut un mouvement du rapprochement' })
  @ApiResponse({ status: 200, type: AccountTransactionResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({ status: 404, description: 'Mouvement introuvable' })
  @ApiResponse({ status: 409, description: 'Mouvement déjà traité' })
  @HttpCode(HttpStatus.OK)
  ignore(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountTransactionResponseDto> {
    requireTreasuryContext(ctx);
    return this.matchTransactions.ignore(ctx, id);
  }

  /**
   * Rouvre un mouvement rapproché ou ignoré pour le rendre de nouveau
   * disponible au rapprochement.
   *
   * @param ctx Contexte utilisateur et organisation validé par les guards.
   * @param id UUID du mouvement.
   * @returns Le mouvement au statut `unmatched`, sans écriture liée.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le mouvement est absent du tenant courant.
   * @throws ConflictException si le mouvement est déjà ouvert ou non réouvrable.
   */
  @Post(':id/reopen')
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du mouvement à rouvrir.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de la mutation.',
  })
  @ApiOperation({
    summary: 'Remet un mouvement rapproché ou ignoré en attente',
  })
  @ApiResponse({ status: 200, type: AccountTransactionResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Organisation ou permission absente',
  })
  @ApiResponse({ status: 404, description: 'Mouvement introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Le mouvement est déjà unmatched ou ne peut pas être rouvert',
  })
  @HttpCode(HttpStatus.OK)
  reopen(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountTransactionResponseDto> {
    requireTreasuryContext(ctx);
    return this.matchTransactions.reopen(ctx, id);
  }
}
