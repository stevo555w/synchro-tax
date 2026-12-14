/**
 * Frontière HTTP en lecture seule des pièces d'un calcul fiscal.
 *
 * Routes exposées sous `/v1/tax/calculations/:calculationId/entries` :
 * - `GET /` : liste paginée des écritures comptables liées au calcul;
 * - `GET /:accountingEntryId` : lecture par clé composée.
 *
 * L'organisation active est issue de `RequestContext` et des gardes globaux.
 * La ressource parent est vérifiée dans ce tenant avant chaque lecture. Le
 * contrôleur n'expose aucune création ou suppression : les preuves sont
 * enregistrées atomiquement avec leur calcul par `CalculateUseCase`.
 *
 * Dépend de `TaxCalculationEntriesService`, des DTO Zod/OpenAPI,
 * `CurrentContext` et `RequirePermission`.
 *
 * Ressources DB touchées indirectement : `tax_calculation_entries`,
 * `tax_calculations`.
 *
 * Migrations d'origine : `0007_tax_declarations`,
 * `0011_row_level_security`.
 */
import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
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
import { TAX_ROUTE_PERMISSIONS } from '../tax.permissions';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  ListTaxCalculationEntriesQueryDto,
  ListTaxCalculationEntriesQuerySchema,
  ListTaxCalculationEntriesResponseDto,
  TaxCalculationEntryResponse,
  type ListTaxCalculationEntriesQuery,
} from './calculation-entries.dto';
import { TaxCalculationEntriesService } from './tax-calculation-entries.service';

/** Contrôleur HTTP des pièces comptables immuables des calculs fiscaux. */
@ApiTags('tax/calculation-entries')
@ApiCookieAuth('sessionCookie')
@Controller('tax/calculations/:calculationId/entries')
export class TaxCalculationEntriesController {
  /**
   * @param service Service applicatif de vérification et lecture tenant.
   */
  constructor(private readonly service: TaxCalculationEntriesService) {}

  /**
   * Liste les pièces d'un calcul du tenant actif.
   *
   * @param ctx Contexte authentifié, incluant l'organisation active.
   * @param calculationId UUID du calcul parent.
   * @param query Paramètres de pagination validés.
   * @returns Une page des pièces justificatives liées au calcul.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Lister les pièces justificatives d’un calcul fiscal',
    description:
      'Le calcul parent doit exister dans l’organisation active. La liste ' +
      'est ordonnée par UUID d’écriture et paginée par curseur.',
  })
  @ApiParam({
    name: 'calculationId',
    format: 'uuid',
    description: 'Calcul propriétaire des pièces justificatives.',
  })
  @ApiQuery({ type: ListTaxCalculationEntriesQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Page des sources attachées au calcul.',
    type: ListTaxCalculationEntriesResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'UUID, limite ou curseur invalide.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({
    status: 404,
    description: 'Calcul parent absent ou inaccessible.',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Param('calculationId', ParseUUIDPipe) calculationId: string,
    @Query(new ZodValidationPipe(ListTaxCalculationEntriesQuerySchema))
    query: ListTaxCalculationEntriesQuery,
  ): Promise<ListTaxCalculationEntriesResponseDto> {
    return this.service.list(ctx, calculationId, query);
  }

  /**
   * Lit une pièce selon la clé composée calcul/écriture.
   *
   * @param ctx Contexte authentifié, incluant le tenant actif.
   * @param calculationId UUID du calcul propriétaire.
   * @param accountingEntryId UUID de l'écriture justificative.
   * @returns La ligne append-only avec son montant conservé.
   */
  @Get(':accountingEntryId')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Consulter une pièce justificative de calcul',
    description:
      'La pièce n’est visible que si le calcul et la source appartiennent au ' +
      'tenant courant. Les deux identifiants forment la clé de lecture.',
  })
  @ApiParam({
    name: 'calculationId',
    format: 'uuid',
    description: 'Calcul propriétaire.',
  })
  @ApiParam({
    name: 'accountingEntryId',
    format: 'uuid',
    description: 'Écriture comptable source.',
  })
  @ApiResponse({
    status: 200,
    description: 'Pièce justificative du calcul.',
    type: TaxCalculationEntryResponse,
  })
  @ApiResponse({ status: 400, description: 'UUID invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({
    status: 404,
    description: 'Calcul ou pièce absent de l’organisation active.',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('calculationId', ParseUUIDPipe) calculationId: string,
    @Param('accountingEntryId', ParseUUIDPipe) accountingEntryId: string,
  ): Promise<TaxCalculationEntryResponse> {
    return this.service.findById(ctx, calculationId, accountingEntryId);
  }
}
