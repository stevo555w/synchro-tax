/**
 * Rôle : contrôleur d'administration plateforme des scénarios de test,
 * sous `/v1/platform/tax/rule-test-cases`.
 *
 * Routes :
 * - `GET /`, `GET /:id` : rechercher/consulter les scénarios persistés;
 * - `POST /preview` : calculer des attendus depuis une règle brouillon;
 * - `POST /:id/run` : exécuter un scénario enregistré sans modifier les données;
 * - `POST /` : ajouter un scénario à une règle en brouillon;
 * - `PATCH /:id` : modifier le nom, les entrées ou les attendus d'un scénario;
 * - `DELETE /:id` : supprimer un scénario d'un jeu en brouillon.
 *
 * Toutes les routes exigent une session, `PlatformRoleGuard` et
 * `platform.validate_rules`. Les scénarios sont des données de catalogue
 * global, non des données organisationnelles. Le corps est un objet JSON
 * strict qui sera interprété par `tax-engine`, jamais exécuté comme code.
 *
 * Les écritures sont autorisées seulement si le jeu parent est en brouillon;
 * le dépôt verrouille ce parent dans la même transaction que l'opération.
 * Les mutations requièrent l'en-tête `Idempotency-Key`.
 *
 * Dépend de `RuleTestCasesService`, des DTO OpenAPI/Zod, `PlatformRoleGuard`,
 * `RequirePermission`, `CurrentContext` et `ZodValidationPipe`.
 *
 * Ressources DB touchées indirectement : `tax_rule_test_cases`, `tax_rules`,
 * `tax_rule_sets`.
 * Migrations d'origine : `0005_tax_reference`, `0010_guards_views`.
 */
import {
  Body,
  Controller,
  Delete,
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
import { TAX_ROUTE_PERMISSIONS } from '../tax.permissions';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  CreateRuleTestCaseRequest,
  CreateRuleTestCaseSchema,
  ListRuleTestCasesQueryDto,
  ListRuleTestCasesQuerySchema,
  ListRuleTestCasesResponseDto,
  RuleTestCaseResponse,
  PreviewRuleTestCaseRequest,
  PreviewRuleTestCaseResponse,
  PreviewRuleTestCaseSchema,
  RunRuleTestCaseResponse,
  UpdateRuleTestCaseRequest,
  UpdateRuleTestCaseSchema,
  type CreateRuleTestCaseDto,
  type ListRuleTestCasesQuery,
  type PreviewRuleTestCaseDto,
  type UpdateRuleTestCaseDto,
} from './rule-test-cases.dto';
import { RuleTestCasesService } from './rule-test-cases.service';
import { RunRuleTestCaseUseCase } from '../use-cases/run-rule-test-case.use-case';
import { PreviewRuleTestCaseUseCase } from '../use-cases/preview-rule-test-case.use-case';

/** Contrôleur plateforme des cas de test persistés des règles fiscales. */
@ApiTags('platform/tax/rule-test-cases')
@ApiCookieAuth('sessionCookie')
@Controller('platform/tax/rule-test-cases')
@UseGuards(PlatformRoleGuard)
export class PlatformRuleTestCasesController {
  /**
   * @param service Service de lecture et gestion du catalogue de scénarios.
   * @param runTestCase Workflow d'évaluation d'un scénario par tax-engine.
   * @param previewTestCase Workflow de calcul des attendus d'un brouillon.
   */
  constructor(
    private readonly service: RuleTestCasesService,
    private readonly runTestCase: RunRuleTestCaseUseCase,
    private readonly previewTestCase: PreviewRuleTestCaseUseCase,
  ) {}

  /** Recherche paginée des scénarios par règle, jeu et nom. */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Lister les scénarios des règles fiscales',
    description:
      'Recherche paginée des cas de test avec filtres facultatifs `ruleId`, ' +
      '`ruleSetId` et `q`.',
  })
  @ApiQuery({ type: ListRuleTestCasesQueryDto })
  @ApiResponse({ status: 200, type: ListRuleTestCasesResponseDto })
  @ApiResponse({ status: 400, description: 'Filtre ou curseur invalide.' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListRuleTestCasesQuerySchema))
    query: ListRuleTestCasesQuery,
  ): Promise<ListRuleTestCasesResponseDto> {
    return this.service.list(ctx, query);
  }

  /** Consulte un scénario par UUID, même si sa version est historique. */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({ summary: 'Consulter un scénario de test' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RuleTestCaseResponse })
  @ApiResponse({ status: 404, description: 'Scénario introuvable.' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RuleTestCaseResponse> {
    return this.service.findById(ctx, id);
  }

  /** Calcule les résultats attendus d'une règle encore en brouillon. */
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Prévisualiser les résultats attendus d’un scénario',
    description:
      'Le corps fournit uniquement une règle et ses entrées. Le serveur ' +
      'relit la formule et la version canoniques puis retourne les montants ' +
      'et métriques calculés par tax-engine. Aucune donnée n’est persistée.',
  })
  @ApiBody({ type: PreviewRuleTestCaseRequest })
  @ApiResponse({ status: 200, type: PreviewRuleTestCaseResponse })
  @ApiResponse({ status: 404, description: 'Règle ou jeu introuvable.' })
  @ApiResponse({ status: 409, description: 'Le jeu n’est plus en brouillon.' })
  @ApiResponse({
    status: 422,
    description: 'Entrées ou formule non évaluables.',
  })
  @ApiResponse({
    status: 503,
    description: 'Moteur fiscal temporairement indisponible.',
  })
  async preview(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(PreviewRuleTestCaseSchema))
    input: PreviewRuleTestCaseDto,
  ): Promise<PreviewRuleTestCaseResponse> {
    return this.previewTestCase.execute(ctx, input);
  }

  /** Exécute une fois un scénario sauvegardé et compare le montant attendu. */
  @Post(':id/run')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Tester un scénario de règle fiscale',
    description:
      'Charge le scénario, la formule courante et la version du jeu, puis ' +
      'exécute uniquement ce scénario dans tax-engine. Le test ne modifie ' +
      'ni le scénario ni le statut du jeu. `passed` indique une égalité ' +
      'des montants après arrondi monétaire; le détail du calcul est retourné.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID du scénario à tester.',
  })
  @ApiResponse({ status: 200, type: RunRuleTestCaseResponse })
  @ApiResponse({
    status: 404,
    description: 'Scénario, règle ou jeu introuvable.',
  })
  @ApiResponse({
    status: 422,
    description: 'Entrées, formule ou attendu non évaluable.',
  })
  @ApiResponse({
    status: 502,
    description: 'Réponse de tax-engine incompatible.',
  })
  @ApiResponse({
    status: 503,
    description: 'Moteur fiscal temporairement indisponible.',
  })
  async runTest(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RunRuleTestCaseResponse> {
    return this.runTestCase.execute(ctx, id);
  }

  /** Ajoute un scénario unique à une règle d'un jeu en brouillon. */
  @Post()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Ajouter un scénario de test',
    description:
      'Le nom est unique parmi les scénarios de sa règle. Un jeu doit ' +
      'posséder au moins un scénario par règle avant publication.',
  })
  @ApiBody({ type: CreateRuleTestCaseRequest })
  @ApiResponse({ status: 201, type: RuleTestCaseResponse })
  @ApiResponse({ status: 404, description: 'Règle parente introuvable.' })
  @ApiResponse({
    status: 409,
    description: 'Jeu verrouillé ou nom déjà utilisé.',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateRuleTestCaseSchema))
    input: CreateRuleTestCaseDto,
  ): Promise<RuleTestCaseResponse> {
    return this.service.create(ctx, input);
  }

  /** Modifie un scénario dans un jeu en brouillon. */
  @Patch(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Modifier un scénario de test',
    description:
      'Le jeu parent doit être en brouillon. Le patch ne peut pas déplacer ' +
      'le scénario vers une autre règle.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateRuleTestCaseRequest })
  @ApiResponse({ status: 200, type: RuleTestCaseResponse })
  @ApiResponse({ status: 404, description: 'Scénario introuvable.' })
  @ApiResponse({
    status: 409,
    description: 'Jeu verrouillé ou nom déjà utilisé.',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateRuleTestCaseSchema))
    input: UpdateRuleTestCaseDto,
  ): Promise<RuleTestCaseResponse> {
    return this.service.update(ctx, id, input);
  }

  /** Supprime un scénario uniquement si le jeu parent est encore éditable. */
  @Delete(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Supprimer un scénario de brouillon' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Scénario supprimé.' })
  @ApiResponse({ status: 404, description: 'Scénario introuvable.' })
  @ApiResponse({ status: 409, description: 'Le jeu parent est verrouillé.' })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.delete(ctx, id);
  }
}
