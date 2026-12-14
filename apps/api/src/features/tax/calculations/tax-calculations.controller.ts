/**
 * Frontière HTTP tenant-scoped des calculs fiscaux.
 *
 * Routes exposées sous `/v1/tax/calculations` :
 * - `GET /` : liste paginée, éventuellement filtrée par obligation;
 * - `GET /:id` : lecture d'un instantané immuable;
 * - `POST /` : exécution du workflow fiscal avec `Idempotency-Key`.
 *
 * Le tenant et l'utilisateur proviennent exclusivement du contexte établi
 * par les gardes globaux. Aucun `organizationId`, règle, période, formule,
 * montant, acteur ou indicateur officiel n'est accepté depuis le client.
 * La permission `tax.read` protège les lectures et `tax.calculate` protège
 * l'orchestration d'écriture. Le calcul et ses preuves sont append-only.
 *
 * Dépend de `TaxCalculationsService` pour les lectures, `CalculateUseCase`
 * pour le workflow multi-module, des contrats Zod/OpenAPI et des décorateurs
 * de contexte et permission.
 *
 * Ressources DB touchées indirectement : `organization_obligations`,
 * `tax_rules`, `tax_calculations`, `tax_calculation_entries`,
 * `accounting_entries`, `organizations`.
 * Service distant : tax-engine pour l'évaluation déterministe.
 *
 * Migrations d'origine : `0005_tax_reference`, `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`.
 */
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiBody,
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
import { TAX_ROUTE_PERMISSIONS } from '../tax.permissions';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  CalculateTaxSchema,
  CalculateTaxRequest,
  ListTaxCalculationsQueryDto,
  ListTaxCalculationsQuerySchema,
  ListTaxCalculationsResponseDto,
  TaxCalculationResponse,
  type CalculateTaxDto,
  type ListTaxCalculationsQuery,
} from './tax-calculations.dto';
import { TaxCalculationsService } from './tax-calculations.service';
import { CalculateUseCase } from '../use-cases/calculate.use-case';

/** Contrôleur HTTP tenant-scoped des calculs fiscaux immuables. */
@ApiTags('tax/calculations')
@ApiCookieAuth('sessionCookie')
@Controller('tax/calculations')
export class TaxCalculationsController {
  /**
   * @param service Service applicatif des lectures et du mapping public.
   * @param calculateUseCase Workflow de création de calcul et justificatifs.
   */
  constructor(
    private readonly service: TaxCalculationsService,
    private readonly calculateUseCase: CalculateUseCase,
  ) {}

  /**
   * Liste les calculs de l'organisation active.
   *
   * @param ctx Contexte authentifié, incluant le tenant posé par les gardes.
   * @param query Filtres de liste et curseur validés par Zod.
   * @returns Une page ordonnée des instantanés immuables.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Lister les calculs fiscaux de l’organisation active',
    description:
      'Le tenant est dérivé de la session. Le curseur est opaque; le filtre ' +
      'obligationId, s’il est fourni, ne peut sélectionner qu’une obligation ' +
      'visible dans cette organisation.',
  })
  @ApiQuery({ type: ListTaxCalculationsQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Page des calculs fiscaux.',
    type: ListTaxCalculationsResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Filtre ou curseur invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({ status: 404, description: 'Organisation inaccessible.' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListTaxCalculationsQuerySchema))
    query: ListTaxCalculationsQuery,
  ): Promise<ListTaxCalculationsResponseDto> {
    return this.service.list(ctx, query);
  }

  /**
   * Retourne un instantané de calcul du tenant courant.
   *
   * @param ctx Contexte authentifié et tenant actif.
   * @param id UUID du calcul.
   * @returns Résultat immuable avec la règle, les entrées et l'explication.
   */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.READ)
  @ApiOperation({
    summary: 'Consulter un calcul fiscal',
    description:
      'Un identifiant absent ou appartenant à une autre organisation produit ' +
      'la même réponse 404.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du calcul.' })
  @ApiResponse({
    status: 200,
    description: 'Instantané immuable du calcul.',
    type: TaxCalculationResponse,
  })
  @ApiResponse({ status: 400, description: 'UUID invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission tax.read absente.' })
  @ApiResponse({ status: 404, description: 'Calcul absent ou inaccessible.' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaxCalculationResponse> {
    return this.service.findById(ctx, id);
  }

  /**
   * Calcule une obligation avec les entrées fournies et les sources
   * comptables validées référencées dans le corps.
   *
   * @param ctx Contexte authentifié; l'organisation et l'acteur sont dérivés
   * du contexte et ne sont pas acceptés dans le corps.
   * @param input Contrat de calcul strictement validé par Zod.
   * @param idempotencyKey Clé stable obligatoire pour dédupliquer le workflow.
   * @returns Calcul inséré avec les valeurs officielles déterminées en base.
   */
  @Post()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.CALCULATE)
  @ApiOperation({
    summary: 'Calculer une obligation fiscale',
    description:
      'Le serveur résout l’obligation, la période, la formule versionnée et ' +
      'la devise. Il vérifie les écritures comptables, appelle tax-engine, ' +
      'puis enregistre le calcul et ses pièces dans une transaction. Les ' +
      'calculs existants ne sont jamais modifiés; utiliser supersedesId pour ' +
      'lier une nouvelle photographie à celle qu’elle remplace.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de déduplication de la commande de calcul.',
  })
  @ApiBody({ type: CalculateTaxRequest })
  @ApiResponse({
    status: 201,
    description: 'Calcul et justificatifs persistés atomiquement.',
    type: TaxCalculationResponse,
  })
  @ApiResponse({ status: 400, description: 'Corps ou clé invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description: 'Permission tax.calculate absente.',
  })
  @ApiResponse({
    status: 404,
    description: 'Obligation, calcul antérieur ou écriture source introuvable.',
  })
  @ApiResponse({
    status: 413,
    description: 'Entrées dépassant la taille admise par tax-engine.',
  })
  @ApiResponse({
    status: 422,
    description: 'Écriture non validée, hors période ou calcul non évaluable.',
  })
  @ApiResponse({
    status: 503,
    description: 'Moteur de calcul temporairement indisponible.',
  })
  async calculate(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CalculateTaxSchema))
    input: CalculateTaxDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<TaxCalculationResponse> {
    if (
      !idempotencyKey ||
      idempotencyKey.trim().length < 8 ||
      idempotencyKey.length > 120
    ) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/idempotency-key-required',
        title: 'Clé d’idempotence requise',
        status: 400,
        detail: 'Une clé Idempotency-Key d’au moins 8 caractères est requise.',
        code: 'idempotency.key_required',
      });
    }
    const row = await this.calculateUseCase.execute(ctx, input, idempotencyKey);
    return this.service.toResponse(row);
  }
}
