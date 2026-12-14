/**
 * Rôle : contrôleur HTTP en lecture seule des propositions `import_rows`.
 *
 * Routes exposées (préfixe global `/v1` configuré dans `main.ts`) :
 *
 * | Verbe | Route                             | Permission        | Résultat |
 * |-------|-----------------------------------|-------------------|----------|
 * | GET   | `/v1/treasury/import-rows`        | `accounting.read` | Page des lignes d'un lot déterminé. |
 * | GET   | `/v1/treasury/import-rows/:id`    | `accounting.read` | Détail d'une proposition bigint. |
 *
 * Sécurité et validation :
 * - session, organisation et permission sont vérifiées par les guards;
 * - le lot parent est obligatoirement fourni pour une liste;
 * - l'organisation est dérivée du contexte authentifié;
 * - `batchId`, filtres, curseur et ID de ligne sont validés avec les schémas
 *   de `import-rows.dto.ts`;
 * - aucune mutation de ligne n'est exposée par ces routes.
 *
 * Les données de chaque ligne restent bornées par le tenant et par le lot.
 * Les changements d'état sont orchestrés atomiquement par l'application du
 * lot, pas par ce contrôleur.
 *
 * Dépendances : `ImportRowsService`, DTOs et schémas de `import-rows.dto.ts`,
 * guards et permissions Treasury.
 * Ressources DB touchées indirectement : `import_rows`, `import_batches`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiCookieAuth,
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
  ImportRowIdSchema,
  ImportRowResponseDto,
  ImportRowsPageResponseDto,
  ListImportRowsQueryDto,
  ListImportRowsQuerySchema,
  type ImportRowId,
  type ListImportRowsQuery,
} from './import-rows.dto';
import { ImportRowsService } from './import-rows.service';

/**
 * Endpoints tenant-aware de consultation des lignes d'un lot d'import.
 *
 * Le parent doit appartenir à l'organisation active avant que ses
 * propositions puissent être listées.
 */
@ApiTags('treasury/import-rows')
@ApiCookieAuth('sessionCookie')
@Controller('treasury/import-rows')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class ImportRowsController {
  /**
   * Construit le contrôleur des lignes de lot.
   *
   * @param service Service métier des lignes d'import.
   */
  constructor(private readonly service: ImportRowsService) {}

  /**
   * Liste les propositions d'un lot avec pagination keyset.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param query UUID du lot, filtres et curseur validés par Zod.
   * @returns La page de lignes et son curseur de continuation éventuel.
   * @throws BadRequestException si le lot, les filtres ou le curseur sont
   *   invalides.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si le lot n'appartient pas à l'organisation.
   */
  @Get()
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiQuery({ type: ListImportRowsQueryDto })
  @ApiOperation({ summary: 'Liste les propositions et erreurs d’un lot' })
  @ApiResponse({ status: 200, type: ImportRowsPageResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Filtres, identifiant ou curseur invalide',
  })
  @ApiResponse({ status: 404, description: 'Lot introuvable' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListImportRowsQuerySchema))
    query: ListImportRowsQuery,
  ): Promise<ImportRowsPageResponseDto> {
    const page = await this.service.list(requireTreasuryContext(ctx), query);
    return { items: page.rows, nextCursor: page.nextCursor };
  }

  /**
   * Retourne une ligne de lot à partir de son identifiant bigint décimal.
   *
   * @param ctx Contexte utilisateur/organisation validé par les guards.
   * @param id Identifiant bigint transmis comme chaîne pour conserver la précision.
   * @returns La proposition normalisée et ses éventuelles informations d'erreur.
   * @throws BadRequestException si l'identifiant n'est pas un bigint positif
   *   représentable par PostgreSQL.
   * @throws UnauthorizedException si la session est absente ou expirée.
   * @throws ForbiddenException si l'organisation ou la permission manque.
   * @throws NotFoundException si la ligne est absente du tenant courant.
   */
  @Get(':id')
  @RequirePermission(TREASURY_PERMISSIONS.READ)
  @ApiParam({
    name: 'id',
    description:
      'Identifiant bigint positif signé sur 64 bits, transmis sans perte de précision.',
    schema: {
      type: 'string',
      pattern: '^[1-9][0-9]{0,18}$',
    },
  })
  @ApiOperation({ summary: 'Détail d’une ligne de lot' })
  @ApiResponse({ status: 200, type: ImportRowResponseDto })
  @ApiResponse({ status: 400, description: 'Identifiant bigint invalide' })
  @ApiResponse({ status: 404, description: 'Ligne introuvable' })
  get(
    @CurrentContext() ctx: RequestContext,
    @Param('id', new ZodValidationPipe(ImportRowIdSchema))
    id: ImportRowId,
  ): Promise<ImportRowResponseDto> {
    return this.service.findById(requireTreasuryContext(ctx), id);
  }
}
