/**
 * Rôle : contrôleur HTTP de consultation et de cycle de vie des lots d'import.
 *
 * Routes exposées (préfixe global `/v1` configuré dans `main.ts`) :
 *
 * | Verbe | Route                                      | Permission         | Résultat |
 * |-------|--------------------------------------------|--------------------|----------|
 * | GET   | `/v1/treasury/import-batches`              | `accounting.read`  | Page de lots et curseur de continuation. |
 * | GET   | `/v1/treasury/import-batches/:id`          | `accounting.read`  | Détail et compteurs d'un lot. |
 * | POST  | `/v1/treasury/import-batches/:id/apply`    | `accounting.write` | Application atomique des propositions choisies. |
 * | POST  | `/v1/treasury/import-batches/:id/cancel`   | `accounting.write` | Annulation d'un lot non appliqué. |
 *
 * Sécurité et validation :
 * - `SessionGuard`, `OrganizationGuard` et `PermissionsGuard` protègent toutes
 *   les routes;
 * - `RequirePermission` sépare les lectures des mutations;
 * - l'organisation et l'acteur viennent du contexte authentifié, jamais du
 *   chemin ou du corps;
 * - les query strings et le corps d'application sont validés par Zod;
 * - les ID de lot sont validés comme UUID;
 * - les mutations exigent une clé `Idempotency-Key`.
 *
 * L'application concerne uniquement les relevés bancaires. Le repository
 * verrouille le lot et le compte, valide chaque proposition, puis écrit le
 * statut final et les mouvements Treasury dans une transaction atomique.
 *
 * Dépendances : `ImportBatchesService`, schémas et modèles de
 * `import-batches.dto.ts`, guards et permissions Treasury.
 * Ressources DB touchées indirectement : `import_batches`, `import_rows`,
 * `financial_accounts`, `account_transactions`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import {
  Body,
  Controller,
  Get,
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
  ApplyImportSchema,
  AppliedImportResponseDto,
  ApplyImportBodyDto,
  ImportBatchResponseDto,
  ImportBatchesPageResponseDto,
  ListImportBatchesQueryDto,
  ListImportBatchesQuerySchema,
  type ApplyImportDto,
  type ListImportBatchesQuery,
} from './import-batches.dto';
import { ImportBatchesService } from './import-batches.service';

/**
 * Endpoints tenant-aware de consultation, d'application et d'annulation des
 * lots d'import.
 *
 * Aucun identifiant d'organisation n'est reçu du client.
 */
@ApiTags('treasury/import-batches')
@ApiCookieAuth('sessionCookie')
@Controller('treasury/import-batches')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class ImportBatchesController {
  /**
   * Construit le contrôleur des lots d'import.
   *
   * @param service Service métier des lots et de leur application atomique.
   */
  constructor(private readonly service: ImportBatchesService) {}

  /**
   * Liste les lots filtrés de l'organisation active.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param query Filtres de type, statut et pagination validés par Zod.
   * @returns La page demandée et son curseur de continuation éventuel.
   * @throws BadRequestException si un filtre ou un curseur est invalide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   */
  @Get()
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiQuery({ type: ListImportBatchesQueryDto })
  @ApiOperation({ summary: 'Liste les lots d’import' })
  @ApiResponse({ status: 200, type: ImportBatchesPageResponseDto })
  @ApiResponse({ status: 400, description: 'Filtres ou curseur invalides' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListImportBatchesQuerySchema))
    query: ListImportBatchesQuery,
  ): Promise<ImportBatchesPageResponseDto> {
    const page = await this.service.list(requireTreasuryContext(ctx), query);
    return { items: page.rows, nextCursor: page.nextCursor };
  }

  /**
   * Retourne le détail d'un lot de l'organisation active.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param id UUID du lot.
   * @returns Le lot avec compteurs et métadonnées de traitement.
   * @throws BadRequestException si `id` n'est pas un UUID valide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le lot est absent du tenant courant.
   */
  @Get(':id')
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du lot à consulter.',
  })
  @ApiOperation({ summary: 'Détail d’un lot d’import' })
  @ApiResponse({ status: 200, type: ImportBatchResponseDto })
  @ApiResponse({ status: 400, description: 'UUID invalide' })
  @ApiResponse({ status: 404, description: 'Lot introuvable' })
  get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportBatchResponseDto> {
    return this.service.findById(requireTreasuryContext(ctx), id);
  }

  /**
   * Applique la sélection de propositions d'un relevé bancaire.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param id UUID du lot à appliquer.
   * @param body Identifiants bigint des propositions à retenir.
   * @returns Le lot final et le nombre de mouvements créés atomiquement.
   * @throws BadRequestException si l'UUID, le type du lot ou la sélection de
   *   propositions est invalide.
   * @throws UnauthorizedException si la session ou l'acteur manque.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le lot ou le compte financier est absent.
   * @throws ConflictException si le lot est déjà traité ou le compte clôturé.
   */
  @Post(':id/apply')
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du lot à appliquer.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de l’application du lot.',
  })
  @ApiOperation({ summary: 'Applique les lignes acceptées d’un relevé' })
  @ApiBody({ type: ApplyImportBodyDto })
  @ApiResponse({ status: 200, type: AppliedImportResponseDto })
  @ApiResponse({ status: 400, description: 'Sélection de lignes invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 404, description: 'Lot ou compte introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Lot déjà traité ou compte clôturé',
  })
  @HttpCode(HttpStatus.OK)
  apply(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ApplyImportSchema)) body: ApplyImportDto,
  ): Promise<AppliedImportResponseDto> {
    return this.service.applyStatement(
      requireTreasuryContext(ctx),
      id,
      body,
      ctx.userId,
    );
  }

  /**
   * Annule un lot qui n'a pas encore été appliqué.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param id UUID du lot à annuler.
   * @returns Le lot après transition vers l'état annulé.
   * @throws BadRequestException si `id` n'est pas un UUID valide.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le lot est absent du tenant courant.
   * @throws ConflictException si le lot a déjà été appliqué ou annulé.
   */
  @Post(':id/cancel')
  @RequirePermission(TREASURY_PERMISSIONS.WRITE)
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du lot à annuler.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de l’annulation du lot.',
  })
  @ApiOperation({ summary: 'Annule un lot qui n’a pas encore été appliqué' })
  @ApiResponse({ status: 200, type: ImportBatchResponseDto })
  @ApiResponse({ status: 404, description: 'Lot introuvable' })
  @ApiResponse({ status: 409, description: 'Lot déjà appliqué ou annulé' })
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ImportBatchResponseDto> {
    return this.service.cancel(requireTreasuryContext(ctx), id);
  }
}
