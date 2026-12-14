/**
 * Frontière HTTP de l’administration plateforme du catalogue des types
 * d’obligations fiscales.
 *
 * Routes exposées sous `/v1/platform/tax/obligation-types` :
 * - `GET /` : recherche paginée de toutes les entrées, actives ou non ;
 * - `GET /:id` : consultation d’une entrée par son UUID ;
 * - `POST /` : création d’une entrée de référence ;
 * - `PATCH /:id` : modification des métadonnées modifiables ;
 * - `DELETE /:id` : suppression uniquement si aucune donnée ne la référence.
 *
 * Toutes les routes exigent une session authentifiée, un rôle plateforme
 * actif vérifié par `PlatformRoleGuard` et la permission
 * `platform.validate_rules` vérifiée par `RequirePermission`. La permission
 * est appliquée individuellement à chaque opération HTTP.
 *
 * Les opérations délèguent la validation métier et la persistance à
 * `TaxObligationTypesService`. Le contrôleur ne contient ni logique SQL ni
 * règle fiscale. Une création ou une modification du catalogue ne publie pas
 * de règles fiscales et ne valide pas, à elle seule, une source juridique.
 * La suppression est réservée aux entrées non référencées ; une entrée déjà
 * utilisée doit être désactivée pour préserver l’historique.
 *
 * Les mutations requièrent l’en-tête global `Idempotency-Key`. Les erreurs
 * applicatives sont traduites par les filtres communs en réponses
 * Problem Details ; le contrôleur ne renvoie jamais de message SQL brut.
 *
 * Dépend de :
 *   - `./obligation-types.service.ts` pour les opérations du catalogue et
 *     le mapping des réponses ;
 *   - `./obligation-types.dto.ts` pour les schémas de validation et modèles
 *     OpenAPI ;
 *   - `PlatformRoleGuard` pour l'accès aux routes d'administration ;
 *   - `RequirePermission` avec `platform.validate_rules` pour le droit de
 *     validation fiscale ;
 *   - `ZodValidationPipe` pour les paramètres et corps, ainsi que les
 *     filtres globaux d'authentification et d'erreurs HTTP ;
 *   - l'intercepteur d'idempotence global, requis pour toutes les mutations.
 *
 * Ressources persistées, indirectement via le service et le dépôt :
 * `tax_obligation_types`, `tax_authorities` et les tables qui référencent les
 * types, notamment `tax_rule_sets`, `tax_rules` et
 * `organization_obligations`.
 *
 * La lecture organisationnelle est une ressource distincte; les mutations
 * du catalogue ne sont pas proposées aux organisations.
 *
 * Évolution du schéma portée par la migration `0047_tax_obligation_type_catalog`.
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
  CreateTaxObligationTypeRequest,
  CreateTaxObligationTypeSchema,
  ListTaxObligationTypesQueryDto,
  ListTaxObligationTypesQuerySchema,
  ListTaxObligationTypesResponseDto,
  TaxObligationTypeResponse,
  UpdateTaxObligationTypeRequest,
  UpdateTaxObligationTypeSchema,
  type CreateTaxObligationTypeDto,
  type ListTaxObligationTypesQuery,
  type UpdateTaxObligationTypeDto,
} from './obligation-types.dto';
import { TaxObligationTypesService } from './obligation-types.service';

/**
 * Contrôleur de gestion plateforme du catalogue global des obligations
 * fiscales.
 *
 * Le rôle plateforme et la permission `platform.validate_rules` sont deux
 * contrôles distincts et cumulés. Les listes administratives incluent les
 * entrées inactives afin de permettre leur audit et leur réactivation. Les
 * règles fiscales versionnées et leur validation restent hors du périmètre de
 * ce contrôleur.
 */
@ApiTags('platform/tax/obligation-types')
@ApiCookieAuth('sessionCookie')
@Controller('platform/tax/obligation-types')
@UseGuards(PlatformRoleGuard)
export class PlatformObligationTypesController {
  /**
   * Injecte le service applicatif partagé avec la lecture organisationnelle.
   *
   * @param service Service chargé des opérations métier sur le catalogue.
   */
  constructor(private readonly service: TaxObligationTypesService) {}

  /**
   * Recherche les entrées globales du catalogue, qu’elles soient actives ou
   * désactivées. Les filtres et le curseur sont validés par le schéma Zod
   * avant l’appel au service.
   *
   * @param ctx Contexte authentifié de l’opérateur plateforme.
   * @param query Filtres facultatifs et paramètres de pagination keyset.
   * @returns Une page d’entrées et le curseur de la page suivante, le cas
   * échéant.
   */
  @Get()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Lister les types d’obligations fiscales du catalogue',
    description:
      'Recherche paginée de toutes les entrées globales, y compris les ' +
      'entrées inactives. Les filtres facultatifs portent sur le pays, la ' +
      'fréquence, l’état actif et le texte; la pagination utilise un curseur.',
  })
  @ApiQuery({ type: ListTaxObligationTypesQueryDto })
  @ApiResponse({
    status: 200,
    description: 'Page du catalogue correspondant aux filtres.',
    type: ListTaxObligationTypesResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Un filtre, une limite ou le curseur de pagination est invalide.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absent.',
  })
  @ApiResponse({
    status: 500,
    description: 'Erreur interne inattendue, traitée par le filtre commun.',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListTaxObligationTypesQuerySchema))
    query: ListTaxObligationTypesQuery,
  ): Promise<ListTaxObligationTypesResponseDto> {
    return this.service.list(ctx, query);
  }

  /**
   * Consulte une entrée du catalogue par son identifiant immuable.
   *
   * @param ctx Contexte authentifié de l’opérateur plateforme.
   * @param id UUID de l’entrée à consulter.
   * @returns Les métadonnées complètes du type, y compris son administration
   * liée lorsque celle-ci existe.
   * @throws Une réponse HTTP 400 si l’identifiant n’est pas un UUID valide.
   * @throws Une réponse HTTP 404 si aucune entrée ne porte cet identifiant.
   */
  @Get(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Consulter un type d’obligation fiscale du catalogue',
    description:
      'Retourne une entrée par UUID. Cette route d’administration permet ' +
      'également de consulter une entrée inactive.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'Identifiant immuable du type d’obligation.',
  })
  @ApiResponse({
    status: 200,
    description: 'Entrée trouvée dans le catalogue.',
    type: TaxObligationTypeResponse,
  })
  @ApiResponse({
    status: 400,
    description: 'Le paramètre id n’est pas un UUID valide.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absent.',
  })
  @ApiResponse({ status: 404, description: 'Type d’obligation introuvable.' })
  @ApiResponse({
    status: 500,
    description: 'Erreur interne inattendue, traitée par le filtre commun.',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaxObligationTypeResponse> {
    return this.service.findById(ctx, id);
  }

  /**
   * Ajoute une entrée globale au catalogue.
   *
   * L’ajout enregistre des métadonnées de référence et ne crée ni ne publie
   * de règles fiscales. Si une administration est fournie, le pays doit être
   * cohérent avec celui de cette administration; la contrainte composite en
   * base constitue la garantie finale.
   *
   * @param ctx Contexte authentifié de l’opérateur plateforme.
   * @param body Données de création validées, incluant le code stable et le
   * libellé.
   * @returns L’entrée créée et ses métadonnées résolues.
   * @throws Une réponse HTTP 400 si le corps est invalide.
   * @throws Une réponse HTTP 409 si le code est déjà utilisé.
   * @throws Une réponse HTTP 422 si l’administration et le pays sont
   * incompatibles.
   */
  @Post()
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Créer un type d’obligation fiscale',
    description:
      'Crée une entrée globale du catalogue. Le code est stable après ' +
      'création; la référence documentaire ne vaut ni validation juridique ' +
      'ni publication d’un jeu de règles.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Clé requise par le mécanisme global d’idempotence des mutations.',
  })
  @ApiBody({
    type: CreateTaxObligationTypeRequest,
    description:
      'Le pays doit correspondre à l’administration sélectionnée, le cas échéant.',
  })
  @ApiResponse({
    status: 201,
    description: 'Type ajouté au catalogue.',
    type: TaxObligationTypeResponse,
  })
  @ApiResponse({ status: 400, description: 'Corps de création invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absent.',
  })
  @ApiResponse({ status: 409, description: 'Le code du type existe déjà.' })
  @ApiResponse({
    status: 422,
    description: 'Le pays ou l’administration de référence est invalide.',
  })
  @ApiResponse({
    status: 500,
    description: 'Erreur interne inattendue, traitée par le filtre commun.',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateTaxObligationTypeSchema))
    body: CreateTaxObligationTypeDto,
  ): Promise<TaxObligationTypeResponse> {
    return this.service.create(ctx, body);
  }

  /**
   * Modifie les métadonnées non identitaires d’une entrée existante.
   *
   * Le schéma impose au moins un champ modifiable. Le code n’est pas
   * modifiable; une valeur `null` efface une métadonnée facultative lorsque
   * le contrat du champ le permet. Désactiver l’entrée la retire des listes
   * organisationnelles sans supprimer son historique.
   *
   * @param ctx Contexte authentifié de l’opérateur plateforme.
   * @param id UUID de l’entrée à modifier.
   * @param body Modification partielle validée par le schéma Zod.
   * @returns L’entrée après modification.
   * @throws Une réponse HTTP 400 si l’UUID ou le corps est invalide, ou si
   * aucun champ n’est fourni.
   * @throws Une réponse HTTP 404 si l’entrée n’existe pas.
   * @throws Une réponse HTTP 422 si le pays et l’administration ne sont pas
   * cohérents.
   */
  @Patch(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @ApiOperation({
    summary: 'Modifier les métadonnées d’un type d’obligation',
    description:
      'Met à jour les champs modifiables sans changer le code stable. ' +
      'Une désactivation conserve les références historiques et masque ' +
      'l’entrée des lectures organisationnelles.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Clé requise par le mécanisme global d’idempotence des mutations.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'Identifiant immuable du type d’obligation.',
  })
  @ApiBody({
    type: UpdateTaxObligationTypeRequest,
    description:
      'Au moins un champ modifiable est requis. Le code ne peut pas être ' +
      'changé; null efface les métadonnées facultatives concernées.',
  })
  @ApiResponse({
    status: 200,
    description: 'Type modifié.',
    type: TaxObligationTypeResponse,
  })
  @ApiResponse({
    status: 400,
    description: 'UUID invalide ou corps absent, vide ou invalide.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absent.',
  })
  @ApiResponse({ status: 404, description: 'Type d’obligation introuvable.' })
  @ApiResponse({
    status: 422,
    description: 'L’administration et le pays associés sont incompatibles.',
  })
  @ApiResponse({
    status: 500,
    description: 'Erreur interne inattendue, traitée par le filtre commun.',
  })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateTaxObligationTypeSchema))
    body: UpdateTaxObligationTypeDto,
  ): Promise<TaxObligationTypeResponse> {
    return this.service.update(ctx, id, body);
  }

  /**
   * Supprime définitivement une entrée qui n’est référencée par aucune
   * règle ni obligation.
   *
   * Si des données historiques la référencent, l’opération échoue avec HTTP
   * 409. Dans ce cas, utiliser la désactivation via `PATCH` afin de préserver
   * l’intégrité référentielle et l’interprétation des données historiques.
   *
   * @param ctx Contexte authentifié de l’opérateur plateforme.
   * @param id UUID de l’entrée à supprimer.
   * @returns Une promesse résolue sans contenu lorsque la suppression réussit.
   * @throws Une réponse HTTP 400 si l’UUID est invalide.
   * @throws Une réponse HTTP 404 si l’entrée n’existe pas.
   * @throws Une réponse HTTP 409 si une règle ou une obligation référence
   * encore l’entrée.
   */
  @Delete(':id')
  @RequirePermission(TAX_ROUTE_PERMISSIONS.PLATFORM_VALIDATE_RULES)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un type d’obligation non référencé',
    description:
      'Supprime uniquement une entrée sans référence historique. Une entrée ' +
      'utilisée doit être désactivée avec PATCH pour conserver son historique.',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Clé requise par le mécanisme global d’idempotence des mutations.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'Identifiant immuable du type d’obligation.',
  })
  @ApiResponse({ status: 204, description: 'Type supprimé sans contenu.' })
  @ApiResponse({
    status: 400,
    description: 'Le paramètre id n’est pas un UUID valide.',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle plateforme actif ou permission platform.validate_rules absent.',
  })
  @ApiResponse({ status: 404, description: 'Type d’obligation introuvable.' })
  @ApiResponse({
    status: 409,
    description:
      'Le type est encore référencé; le désactiver au lieu de le supprimer.',
  })
  @ApiResponse({
    status: 500,
    description: 'Erreur interne inattendue, traitée par le filtre commun.',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.service.delete(ctx, id);
  }
}
