/**
 * Rôle : contrôleur HTTP plateforme des règles fiscales structurées,
 * accessible sous `/v1/platform/tax/rules`.
 *
 * Routes :
 * - `GET /` et `GET /:id` : consultation et recherche paginée du catalogue;
 * - `POST /` : création d'une règle dans un jeu encore en brouillon;
 * - `PATCH /:id` : modification des expressions d'une règle en brouillon;
 * - `DELETE /:id` : suppression d'une règle modifiable.
 *
 * Chaque opération exige une session, un rôle plateforme actif et
 * `platform.validate_rules`. Ces données sont un catalogue global versionné,
 * elles ne sont pas rattachées au tenant actif et aucun `organizationId` n'est
 * accepté dans l'URL ou le corps. L'identité de l'opérateur vient de
 * `CurrentContext`; les créations/modifications/suppressions requièrent
 * `Idempotency-Key` conformément à l'intercepteur global.
 *
 * Le contrôleur ne manipule ni SQL ni les objets JSON des règles. Zod valide
 * les entrées, le service impose le statut brouillon, et les dépôts
 * verrouillent le jeu parent dans la même transaction que chaque écriture.
 *
 * Dépend de `RulesService`, des DTO OpenAPI/Zod, `PlatformRoleGuard`,
 * `RequirePermission`, `CurrentContext` et `ZodValidationPipe`.
 *
 * Ressources DB touchées indirectement : `tax_rules`, `tax_rule_sets`,
 * `tax_obligation_types`.
 * Migrations d'origine : `0005_tax_reference`, `0010_guards_views`,
 * `0013_cemac_multicountry`, `0047_tax_obligation_type_catalog`.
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
  CreateRuleRequest,
  CreateRuleSchema,
  ListRulesQueryDto,
  ListRulesQuerySchema,
  ListRulesResponseDto,
  RuleResponse,
  UpdateRuleRequest,
  UpdateRuleSchema,
  type CreateRuleDto,
  type ListRulesQuery,
  type UpdateRuleDto,
} from './rules.dto';
import { RulesService } from './rules.service';

/** Routes d'administration plateforme du catalogue des règles. */
@ApiTags('platform/tax/rules')
@ApiCookieAuth('sessionCookie')
@Controller('platform/tax/rules')
@UseGuards(PlatformRoleGuard)
export class PlatformRulesController {
  /** @param service Service applicatif sans accès SQL direct. */
  constructor(private readonly service: RulesService) {}

  /**
   * Liste les règles, éventuellement limitées à un jeu ou un type d'obligation.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres validés par Zod.
   * @returns Une page keyset du catalogue des règles.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Lister les règles fiscales',
    description:
      'Recherche paginée des règles de toutes les versions. Les filtres ' +
      '`ruleSetId`, `obligationTypeId` et `q` sont facultatifs.',
  })
  @ApiQuery({ type: ListRulesQueryDto })
  @ApiResponse({ status: 200, type: ListRulesResponseDto })
  @ApiResponse({ status: 400, description: 'Filtre ou curseur invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 403, description: 'Permission plateforme requise.' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListRulesQuerySchema))
    query: ListRulesQuery,
  ): Promise<ListRulesResponseDto> {
    return this.service.list(ctx, query);
  }

  /**
   * Consulte une règle par identifiant, y compris si son jeu est historique.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de la règle.
   * @returns La définition et la référence d'obligation.
   */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({ summary: 'Consulter une règle fiscale' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RuleResponse })
  @ApiResponse({ status: 400, description: 'UUID invalide.' })
  @ApiResponse({ status: 404, description: 'Règle introuvable.' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RuleResponse> {
    return this.service.findById(ctx, id);
  }

  /**
   * Crée une règle structurée dans un jeu en brouillon.
   *
   * @param ctx Contexte plateforme et auteur authentifié.
   * @param input Jeu parent, type d'obligation et expressions déclaratives.
   * @returns La règle créée.
   */
  @Post()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé stable de l’opération de création.',
  })
  @ApiOperation({
    summary: 'Créer une règle fiscale',
    description:
      'Ajoute une règle à un jeu encore en brouillon. Une seule règle par ' +
      'type d’obligation et par version est autorisée.',
  })
  @ApiBody({ type: CreateRuleRequest })
  @ApiResponse({ status: 201, type: RuleResponse })
  @ApiResponse({
    status: 400,
    description: 'Référence ou définition invalide.',
  })
  @ApiResponse({
    status: 409,
    description: 'Jeu verrouillé ou règle déjà définie.',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateRuleSchema)) input: CreateRuleDto,
  ): Promise<RuleResponse> {
    return this.service.create(ctx, input);
  }

  /**
   * Modifie une définition, uniquement dans un jeu en brouillon.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de la règle.
   * @param input Patch non vide des objets de définition.
   * @returns La règle mise à jour.
   */
  @Patch(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Modifier une règle en brouillon',
    description:
      'Les identifiants de règle, de jeu et de type d’obligation sont ' +
      'immuables. Toute modification est refusée dès que le jeu est soumis.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateRuleRequest })
  @ApiResponse({ status: 200, type: RuleResponse })
  @ApiResponse({ status: 400, description: 'Définition invalide.' })
  @ApiResponse({ status: 404, description: 'Règle introuvable.' })
  @ApiResponse({
    status: 409,
    description: 'Le jeu parent n’est plus un brouillon.',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateRuleSchema)) input: UpdateRuleDto,
  ): Promise<RuleResponse> {
    return this.service.update(ctx, id, input);
  }

  /**
   * Supprime une règle d'un jeu en brouillon non référencée historiquement.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de la règle.
   */
  @Delete(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Supprimer une règle de brouillon',
    description:
      'La suppression est refusée pour un jeu soumis ou une règle déjà ' +
      'référencée par des obligations ou calculs historiques.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Règle supprimée.' })
  @ApiResponse({ status: 404, description: 'Règle introuvable.' })
  @ApiResponse({ status: 409, description: 'Règle verrouillée ou référencée.' })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.delete(ctx, id);
  }
}
