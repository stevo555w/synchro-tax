/**
 * Rôle : contrôleur HTTP de gestion plateforme du catalogue global des
 * régimes fiscaux, sous `/v1/platform/tax/regimes`. Le préfixe `v1` est posé
 * par `main.ts`.
 *
 * Routes exposées sous `/v1/platform/tax/regimes` :
 * - `GET /` : recherche paginée de toutes les entrées, y compris inactives ;
 * - `GET /:id` : consultation d'une entrée par UUID ;
 * - `POST /` : création d'une entrée globale ou associée à un pays ;
 * - `PATCH /:id` : modification du libellé, de la description ou de l'état.
 *
 * ⚠️ **Accès plateforme** — chaque route exige une session, un rôle
 *    plateforme actif via `PlatformRoleGuard` et la permission
 *    `platform.validate_rules`. Le rôle ouvre l'espace plateforme; la
 *    permission autorise spécifiquement la validation du référentiel fiscal.
 *
 * Un régime est une référence descriptive : son ajout ne certifie aucune
 * règle fiscale ni aucune source légale. Les règles et leur validation
 * restent dans leurs ressources versionnées dédiées. Le code et le pays
 * constituent l'identité stable de l'entrée; ils sont immuables après
 * création. La désactivation conserve les références historiques et évite
 * une suppression susceptible de casser les affectations.
 *
 * Les mutations requièrent l'en-tête global `Idempotency-Key`. Le contrôleur
 * ne contient ni SQL ni logique fiscale; validation et mapping sont délégués
 * au service, et les erreurs SQL sont transformées en problèmes HTTP stables.
 *
 * Dépend de :
 *   - `./regimes.service.ts` pour les opérations applicatives et le mapping
 *     des réponses ;
 *   - `./regimes.dto.ts` et `ZodValidationPipe` pour la validation runtime et
 *     les contrats OpenAPI ;
 *   - `PlatformRoleGuard`, `RequirePermission` et
 *     `platform.validate_rules` pour l'authentification et l'autorisation ;
 *   - l'intercepteur global d'idempotence pour les mutations et les filtres
 *     HTTP communs pour la forme des erreurs.
 *
 * Ressources persistées indirectement : `tax_regimes` et `audit_events`.
 *
 * Le contrôleur organisationnel en lecture seule est
 * `./regimes.controller.ts`; les déclarations historiques par tenant sont
 * exposées par `../regime-assignments/regime-assignments.controller.ts`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0013_cemac_multicountry`,
 * `0048_tax_regime_catalog_and_assignments`.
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
import { TAX_ROUTE_PERMISSIONS } from '../tax.permissions';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  CreateTaxRegimeRequest,
  CreateTaxRegimeSchema,
  ListTaxRegimesQueryDto,
  ListTaxRegimesQuerySchema,
  ListTaxRegimesResponseDto,
  TaxRegimeResponse,
  UpdateTaxRegimeRequest,
  UpdateTaxRegimeSchema,
  type CreateTaxRegimeDto,
  type ListTaxRegimesQuery,
  type UpdateTaxRegimeDto,
} from './regimes.dto';
import { TaxRegimesService } from './regimes.service';

/**
 * Contrôleur des opérations plateforme sur le catalogue des régimes fiscaux.
 *
 * Toutes les actions exigent `platform.validate_rules` et un rôle plateforme
 * actif. Les IDs de catalogue sont des UUIDs dans `/:id`; aucun ID
 * d'organisation n'est nécessaire, car le référentiel est global ou
 * pays-spécifique.
 */
@ApiTags('platform/tax/regimes')
@ApiCookieAuth('sessionCookie')
@Controller('platform/tax/regimes')
@UseGuards(PlatformRoleGuard)
export class PlatformRegimesController {
  /**
   * @param service Service applicatif du référentiel des régimes.
   */
  constructor(private readonly service: TaxRegimesService) {}

  /**
   * Recherche les entrées du catalogue, actives ou non.
   *
   * Les filtres pays/global, état et texte sont facultatifs. La pagination
   * keyset utilise le curseur opaque de la page précédente.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres et paramètres validés par Zod.
   * @returns Une page de régimes et le curseur de continuation éventuel.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Lister les régimes fiscaux du catalogue',
    description:
      'Recherche paginée du référentiel global, y compris les régimes ' +
      'inactifs. Les filtres `countryCode`, `isGlobal`, `isActive` et `q` ' +
      'sont optionnels. La pagination utilise un curseur keyset.',
  })
  @ApiQuery({ type: ListTaxRegimesQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Page du catalogue correspondant aux filtres.',
    type: ListTaxRegimesResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Filtre ou curseur invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absents.',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListTaxRegimesQuerySchema))
    query: ListTaxRegimesQuery,
  ): Promise<ListTaxRegimesResponseDto> {
    return this.service.list(ctx, query);
  }

  /**
   * Charge une entrée de catalogue, y compris lorsqu'elle est inactive.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du régime.
   * @returns Les métadonnées administratives de la référence.
   */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Consulter un régime fiscal',
    description:
      'Retourne une entrée par UUID, qu’elle soit active ou inactive. ' +
      'Cette route consulte la référence; elle ne valide pas ses règles.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du régime.' })
  @ApiResponse({ status: 200, type: TaxRegimeResponse })
  @ApiResponse({ status: 400, description: 'UUID invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absents.',
  })
  @ApiResponse({ status: 404, description: 'Régime introuvable.' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaxRegimeResponse> {
    return this.service.findById(ctx, id);
  }

  /**
   * Ajoute une référence au catalogue global.
   *
   * `countryCode` absent ou nul signifie que l'entrée est globale. La création
   * ne crée ni une règle juridique, ni une affectation organisationnelle.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param body Champs validés par `CreateTaxRegimeSchema`.
   * @returns Le régime créé.
   */
  @Post()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Créer un régime fiscal dans le référentiel',
    description:
      'Crée une référence descriptive globale ou liée à un pays. Le code ' +
      'doit être unique; aucun taux ou règle fiscale n’est déduit. La ' +
      'création est auditée et requiert une clé d’idempotence.',
  })
  @ApiBody({ type: CreateTaxRegimeRequest })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé requise par l’intercepteur global pour les mutations.',
  })
  @ApiResponse({
    status: 201,
    type: TaxRegimeResponse,
    description: 'Référence créée.',
  })
  @ApiResponse({ status: 400, description: 'Corps ou pays invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absents.',
  })
  @ApiResponse({ status: 409, description: 'Code de régime déjà utilisé.' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateTaxRegimeSchema))
    body: CreateTaxRegimeDto,
  ): Promise<TaxRegimeResponse> {
    return this.service.create(ctx, body);
  }

  /**
   * Modifie les métadonnées ou l'état actif d'une référence.
   *
   * Le code et le pays ne sont pas modifiables. La désactivation empêche les
   * nouvelles affectations sans effacer l'historique déjà enregistré.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de l'entrée à modifier.
   * @param body Champs partiels validés par `UpdateTaxRegimeSchema`.
   * @returns La ligne mise à jour et son horodatage actualisé.
   */
  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Modifier ou désactiver un régime fiscal',
    description:
      'Modifie le libellé, la description ou l’activation. Les identifiants ' +
      'code et pays restent immuables. La désactivation conserve les ' +
      'affectations historiques.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du régime.' })
  @ApiBody({ type: UpdateTaxRegimeRequest })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé requise par l’intercepteur global pour les mutations.',
  })
  @ApiResponse({ status: 200, type: TaxRegimeResponse })
  @ApiResponse({ status: 400, description: 'UUID ou corps invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absents.',
  })
  @ApiResponse({ status: 404, description: 'Régime introuvable.' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateTaxRegimeSchema))
    body: UpdateTaxRegimeDto,
  ): Promise<TaxRegimeResponse> {
    return this.service.update(ctx, id, body);
  }
}
