/**
 * Rôle : contrôleur d'administration plateforme du catalogue versionné des
 * règles fiscales, sous `/v1/platform/tax/rule-sets`.
 *
 * Routes :
 * - `GET /`, `GET /:id` : rechercher/consulter les versions;
 * - `POST /` : créer un brouillon;
 * - `PATCH /:id` et `DELETE /:id` : modifier/supprimer un brouillon sans
 *   enfants;
 * - `POST /:id/submit-for-validation` : soumettre à une revue séparée;
 * - `POST /:id/return-to-draft` : renvoyer en correction;
 * - `POST /:id/publish` : exécuter tax-engine et approuver tous les tests;
 * - `POST /:id/retire` : retirer une version publiée sans effacer l'historique.
 *
 * Toutes les routes exigent `PlatformRoleGuard` et `platform.validate_rules`.
 * Le catalogue est global ou pays-spécifique et ne dépend d'aucune
 * organisation de session. Les mutations requièrent `Idempotency-Key`;
 * l'identité auteur/validateur est toujours prise dans `CurrentContext`.
 *
 * Le statut n'est jamais modifiable par PATCH. La publication appelle le
 * UseCase, qui photographie et teste le contenu hors transaction, puis
 * compare cette photographie sous verrou avant d'effectuer une transition
 * atomique.
 *
 * Dépend de `RuleSetsService`, `PublishRuleSetUseCase`, des contrats DTO,
 * `PlatformRoleGuard`, `RequirePermission` et `ZodValidationPipe`.
 *
 * Ressources DB touchées indirectement : `tax_rule_sets`, `tax_rules`,
 * `tax_rule_test_cases`.
 * Service interne : FastAPI `tax-engine`, uniquement pour la publication.
 * Migrations d'origine : `0005_tax_reference`, `0010_guards_views`,
 * `0013_cemac_multicountry`.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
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
import { PublishRuleSetUseCase } from '../use-cases/publish-rule-set.use-case';
import {
  CreateRuleSetRequest,
  CreateRuleSetSchema,
  ListRuleSetsQueryDto,
  ListRuleSetsQuerySchema,
  ListRuleSetsResponseDto,
  PublishRuleSetResultDto,
  RuleSetResponse,
  UpdateRuleSetRequest,
  UpdateRuleSetSchema,
  type CreateRuleSetDto,
  type ListRuleSetsQuery,
  type UpdateRuleSetDto,
} from './rule-sets.dto';
import { RuleSetsService } from './rule-sets.service';

/** Contrôleur plateforme des jeux versionnés de règles fiscales. */
@ApiTags('platform/tax/rule-sets')
@ApiCookieAuth('sessionCookie')
@Controller('platform/tax/rule-sets')
@UseGuards(PlatformRoleGuard)
export class PlatformRuleSetsController {
  /**
   * @param service Opérations catalogue et transitions unitaires.
   * @param publishUseCase Flux de tests à distance et publication atomique.
   */
  constructor(
    private readonly service: RuleSetsService,
    private readonly publishUseCase: PublishRuleSetUseCase,
  ) {}

  /** Liste des versions, incluant les brouillons, les démos et l'historique. */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Lister les jeux de règles fiscales',
    description:
      'Recherche paginée de toutes les versions, filtrable par pays, code, ' +
      'statut et caractère de démonstration.',
  })
  @ApiQuery({ type: ListRuleSetsQueryDto })
  @ApiResponse({ status: 200, type: ListRuleSetsResponseDto })
  @ApiResponse({ status: 400, description: 'Filtre ou curseur invalide.' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListRuleSetsQuerySchema))
    query: ListRuleSetsQuery,
  ): Promise<ListRuleSetsResponseDto> {
    return this.service.list(ctx, query);
  }

  /** Consulte une version, quel que soit son statut ou son caractère historique. */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({ summary: 'Consulter une version de règles fiscales' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RuleSetResponse })
  @ApiResponse({ status: 404, description: 'Jeu de règles introuvable.' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RuleSetResponse> {
    return this.service.findById(ctx, id);
  }

  /** Crée un nouveau brouillon dont l'auteur vient exclusivement de la session. */
  @Post()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Créer un brouillon de règles fiscales',
    description:
      'Un brouillon identifie un couple code/version et un pays. Son statut ' +
      'initial et son créateur sont imposés côté serveur.',
  })
  @ApiBody({ type: CreateRuleSetRequest })
  @ApiResponse({ status: 201, type: RuleSetResponse })
  @ApiResponse({
    status: 400,
    description: 'Métadonnée ou référence invalide.',
  })
  @ApiResponse({ status: 409, description: 'Code/version déjà utilisé.' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateRuleSetSchema))
    input: CreateRuleSetDto,
  ): Promise<RuleSetResponse> {
    return this.service.create(ctx, input);
  }

  /** Met à jour les métadonnées d'un brouillon; identité et statut exclus. */
  @Patch(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Modifier les métadonnées d’un brouillon',
    description:
      'Le code, la version, le pays, le statut et les identités de contrôle ' +
      'ne sont jamais modifiables par ce PATCH.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateRuleSetRequest })
  @ApiResponse({ status: 200, type: RuleSetResponse })
  @ApiResponse({ status: 404, description: 'Jeu de règles introuvable.' })
  @ApiResponse({ status: 409, description: 'Le jeu a quitté le brouillon.' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateRuleSetSchema))
    input: UpdateRuleSetDto,
  ): Promise<RuleSetResponse> {
    return this.service.update(ctx, id, input);
  }

  /** Supprime un brouillon uniquement s'il ne possède encore aucune règle. */
  @Delete(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Supprimer un brouillon vide',
    description:
      'La suppression physique est limitée aux brouillons sans règles ' +
      'ni références historiques. Un jeu soumis ou publié est conservé.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Brouillon supprimé.' })
  @ApiResponse({ status: 404, description: 'Jeu de règles introuvable.' })
  @ApiResponse({ status: 409, description: 'Jeu verrouillé ou référencé.' })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.delete(ctx, id);
  }

  /** Soumet un brouillon à une revue indépendante de son auteur. */
  @Post(':id/submit-for-validation')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Soumettre un jeu à validation',
    description:
      'Transition contrôlée `draft → in_validation`. Les règles et scénarios ' +
      'restent modifiables uniquement après un retour explicite en brouillon.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RuleSetResponse })
  @ApiResponse({ status: 404, description: 'Jeu de règles introuvable.' })
  @ApiResponse({ status: 409, description: 'Transition non autorisée.' })
  async submitForValidation(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RuleSetResponse> {
    return this.service.submitForValidation(ctx, id);
  }

  /** Renvoie une soumission en brouillon pour permettre des corrections. */
  @Post(':id/return-to-draft')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Renvoyer un jeu en brouillon',
    description: 'Transition contrôlée `in_validation → draft`.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RuleSetResponse })
  @ApiResponse({ status: 404, description: 'Jeu de règles introuvable.' })
  @ApiResponse({ status: 409, description: 'Transition non autorisée.' })
  async returnToDraft(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RuleSetResponse> {
    return this.service.returnToDraft(ctx, id);
  }

  /**
   * Exécute les scénarios persistés par tax-engine et publie le jeu après
   * vérification de leur succès et de l'absence de modification concurrente.
   */
  @Post(':id/publish')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Tester et publier une version de règles',
    description:
      'Exécute chaque scénario persistant via le moteur tax-engine. Toute ' +
      'erreur, échec de test ou modification concurrente empêche la transition ' +
      '`in_validation → validated`. Le créateur ne peut pas valider son propre jeu.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublishRuleSetResultDto })
  @ApiResponse({ status: 404, description: 'Jeu de règles introuvable.' })
  @ApiResponse({
    status: 409,
    description: 'Séparation des pouvoirs, état ou contenu concurrent.',
  })
  @ApiResponse({
    status: 422,
    description: 'Scénarios échoués ou jeu incomplet.',
  })
  @ApiResponse({ status: 503, description: 'Moteur de règles indisponible.' })
  async publish(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('idempotency-key') idempotencyKey: string,
  ): Promise<PublishRuleSetResultDto> {
    return this.publishUseCase.execute(ctx, {
      ruleSetId: id,
      idempotencyKey,
    });
  }

  /** Retire une version publiée en préservant toutes ses données historiques. */
  @Post(':id/retire')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Retirer une version publiée',
    description:
      'Transition terminale `validated → retired`; la version et les règles ' +
      'demeurent consultables par les obligations et calculs historiques.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RuleSetResponse })
  @ApiResponse({ status: 404, description: 'Jeu de règles introuvable.' })
  @ApiResponse({ status: 409, description: 'Jeu non publié ou démonstration.' })
  async retire(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RuleSetResponse> {
    return this.service.retire(ctx, id);
  }
}
