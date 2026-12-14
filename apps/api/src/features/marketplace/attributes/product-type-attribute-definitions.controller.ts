/**
 * Rôle : administration plateforme du catalogue global d'attributs partagé
 * par scope de type produit.
 *
 * Routes exposées sous `/v1/marketplace/product-type-scopes/:scope/attribute-definitions` :
 *
 *   | Verbe | Suffixe             | Action                         | Réponse |
 *   |-------|---------------------|--------------------------------|---------|
 *   | GET   | ``                  | Lister les définitions         | 200     |
 *   | GET   | `/:definitionId`    | Charger une définition         | 200     |
 *   | POST  | ``                  | Créer une définition           | 201     |
 *   | PATCH | `/:definitionId`    | Modifier une définition        | 200     |
 *   | DELETE| `/:definitionId`    | Désactiver (soft-disable)      | 200     |
 *
 * Portée du contrat :
 *   - les définitions sont partagées par tous les types du même scope ;
 *   - les définitions sont partagées par scope; leurs associations
 *     explicites aux types sont administrées séparément ;
 *   - seules les valeurs des définitions sont enregistrées par article et
 *     restent isolées par organisation ;
 *   - le DELETE ne supprime pas physiquement la définition : les valeurs
 *     d'articles historiques sont préservées.
 *
 * Sécurité : toutes les routes nécessitent une session, le rôle plateforme
 * géré par `PlatformRoleGuard` et la permission `platform.manage_marketplace`.
 * Aucune définition n'est filtrée par `organizationId`.
 *
 * Validation et erreurs :
 *   - les bodies et query params sont validés par les schémas Zod ;
 *   - `:scope` est une valeur de `product_type_scope`, pas un UUID ;
 *   - `:definitionId` est validé par `ParseUUIDPipe` ;
 *   - un scope invalide est rejeté par le schéma `product_type_scope` ;
 *   - une définition absente pour le scope demandé renvoie 404 ;
 *   - la désactivation répétée renvoie 409.
 *
 * Dépend de :
 *   - `AttributesService` pour les règles métier et la persistance ;
 *   - `PlatformRoleGuard`, `RequirePermission` pour l'accès plateforme ;
 *   - les schémas/DTO de `attributes.dto.ts` pour validation et OpenAPI.
 *
 * Utilisé par :
 *   - la page admin `marketplace/attributes` et les hooks de gestion
 *     des attributs partagés par scope.
 */

import {
  Body,
  Controller,
  Delete,
  Get,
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
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  AttributeDefinitionResponse,
  CreateAttributeDefinitionRequest,
  CreateAttributeDefinitionSchema,
  ListAttributeDefinitionsQueryDto,
  ListAttributeDefinitionsQuerySchema,
  ListAttributeDefinitionsResponseDto,
  UpdateAttributeDefinitionRequest,
  UpdateAttributeDefinitionSchema,
  type CreateAttributeDefinitionDto,
  type ListAttributeDefinitionsQuery,
  type UpdateAttributeDefinitionDto,
} from './attributes.dto';
import { AttributesService } from './attributes.service';
import {
  PRODUCT_TYPE_SCOPES,
  ProductTypeScopeSchema,
  type ProductTypeScope,
} from '../product-types/product-types.dto';

@ApiTags('marketplace/product-scope-attributes')
@ApiCookieAuth('sessionCookie')
@UseGuards(PlatformRoleGuard)
@Controller('marketplace/product-type-scopes/:scope/attribute-definitions')
export class PlatformProductTypeAttributeDefinitionsController {
  /**
   * @param attributes Service des définitions globales et valeurs d'articles.
   */
  constructor(private readonly attributes: AttributesService) {}

  /**
   * Liste les définitions d'un scope avec pagination keyset et filtres
   * optionnels.
   *
   * @param ctx Contexte de requête de l'administrateur authentifié.
   * @param productTypeScope Scope partagé par les types de produits.
   * @param query Filtres et curseur validés par `ListAttributeDefinitionsQuerySchema`.
   * @returns Définitions de la page et curseur de continuation éventuel.
   */
  @Get()
  @RequirePermission('platform.manage_marketplace')
  @ApiOperation({
    summary: 'Lister les définitions d’attributs d’un scope produit',
    description:
      'Liste les définitions globales du scope demandé, avec pagination par curseur. ' +
      'Les résultats ne sont pas filtrés par organisation. Session, rôle plateforme ' +
      'et permission `platform.manage_marketplace` requis.',
  })
  @ApiParam({ name: 'scope', enum: PRODUCT_TYPE_SCOPES })
  @ApiQuery({ type: ListAttributeDefinitionsQueryDto })
  @ApiResponse({ status: 200, type: ListAttributeDefinitionsResponseDto })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Param('scope', new ZodValidationPipe(ProductTypeScopeSchema))
    productTypeScope: ProductTypeScope,
    @Query(new ZodValidationPipe(ListAttributeDefinitionsQuerySchema))
    query: ListAttributeDefinitionsQuery,
  ): Promise<ListAttributeDefinitionsResponseDto> {
    return this.attributes.listDefinitions(ctx, query, productTypeScope);
  }

  /**
   * Charge une définition globale appartenant au scope demandé.
   *
   * @param ctx Contexte de requête de l'administrateur authentifié.
   * @param productTypeScope Scope partagé par les types de produits.
   * @param definitionId UUID de la définition.
   * @returns La définition complète, y compris ses valeurs possibles et dates.
   * @throws NotFoundException si la définition n'existe pas pour ce type.
   */
  @Get(':definitionId')
  @RequirePermission('platform.manage_marketplace')
  @ApiOperation({
    summary: 'Détail d’une définition globale',
    description:
      'Charge une définition appartenant au scope indiqué. Une définition ' +
      'd’un autre scope est considérée introuvable. Session, rôle plateforme ' +
      'et permission `platform.manage_marketplace` requis.',
  })
  @ApiParam({ name: 'scope', enum: PRODUCT_TYPE_SCOPES })
  @ApiParam({ name: 'definitionId', format: 'uuid' })
  @ApiResponse({ status: 200, type: AttributeDefinitionResponse })
  @ApiResponse({ status: 404, description: 'Définition introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('scope', new ZodValidationPipe(ProductTypeScopeSchema))
    productTypeScope: ProductTypeScope,
    @Param('definitionId', ParseUUIDPipe) definitionId: string,
  ): Promise<AttributeDefinitionResponse> {
    return this.attributes.findDefinitionById(
      ctx,
      definitionId,
      productTypeScope,
    );
  }

  /**
   * Crée une définition globale au scope; les hints de types restent
   * indicatifs et indépendants de ce catalogue.
   *
   * @param ctx Contexte de requête de l'administrateur authentifié.
   * @param productTypeScope Scope propriétaire de la définition.
   * @param body Champs validés par `CreateAttributeDefinitionSchema`.
   * @returns La définition créée.
   * @throws UnprocessableEntityException si les valeurs possibles sont
   *   incompatibles avec le type de valeur.
   */
  @Post()
  @RequirePermission('platform.manage_marketplace')
  @ApiOperation({
    summary: 'Créer une définition globale pour un scope produit',
    description:
      'Crée une définition partagée par tous les types du scope. Les associations ' +
      'entre cette définition et chaque type sont configurées séparément. ' +
      'Session, rôle plateforme et permission `platform.manage_marketplace` requis.',
  })
  @ApiParam({ name: 'scope', enum: PRODUCT_TYPE_SCOPES })
  @ApiBody({ type: CreateAttributeDefinitionRequest })
  @ApiResponse({ status: 201, type: AttributeDefinitionResponse })
  @ApiResponse({
    status: 422,
    description: 'Valeurs possibles incompatibles avec le type de valeur',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Param('scope', new ZodValidationPipe(ProductTypeScopeSchema))
    productTypeScope: ProductTypeScope,
    @Body(new ZodValidationPipe(CreateAttributeDefinitionSchema))
    body: CreateAttributeDefinitionDto,
  ): Promise<AttributeDefinitionResponse> {
    return this.attributes.createDefinition(ctx, productTypeScope, body);
  }

  /**
   * Modifie une définition du scope sans changer son code ni son type de valeur.
   *
   * @param ctx Contexte de requête de l'administrateur authentifié.
   * @param productTypeScope Scope propriétaire de la définition.
   * @param definitionId UUID de la définition.
   * @param body Champs partiels validés par `UpdateAttributeDefinitionSchema`.
   * @returns La définition mise à jour.
   * @throws NotFoundException si la définition n'existe pas pour ce type.
   * @throws UnprocessableEntityException si les valeurs possibles ne
   *   correspondent pas au type immuable de la définition.
   */
  @Patch(':definitionId')
  @RequirePermission('platform.manage_marketplace')
  @ApiOperation({
    summary: 'Modifier une définition globale',
    description:
      'Modifie les propriétés configurables sans changer le code ni le type de valeur. ' +
      'Les valeurs possibles doivent rester compatibles avec le type de valeur. ' +
      'Session, rôle plateforme et permission `platform.manage_marketplace` requis.',
  })
  @ApiParam({ name: 'scope', enum: PRODUCT_TYPE_SCOPES })
  @ApiParam({ name: 'definitionId', format: 'uuid' })
  @ApiBody({ type: UpdateAttributeDefinitionRequest })
  @ApiResponse({ status: 200, type: AttributeDefinitionResponse })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('scope', new ZodValidationPipe(ProductTypeScopeSchema))
    productTypeScope: ProductTypeScope,
    @Param('definitionId', ParseUUIDPipe) definitionId: string,
    @Body(new ZodValidationPipe(UpdateAttributeDefinitionSchema))
    body: UpdateAttributeDefinitionDto,
  ): Promise<AttributeDefinitionResponse> {
    return this.attributes.updateDefinition(
      ctx,
      productTypeScope,
      definitionId,
      body,
    );
  }

  /**
   * Désactive une définition sans effacer les valeurs déjà saisies sur les
   * articles.
   *
   * @param ctx Contexte de requête de l'administrateur authentifié.
   * @param productTypeScope Scope propriétaire de la définition.
   * @param definitionId UUID de la définition à désactiver.
   * @returns La définition désactivée.
   * @throws NotFoundException si la définition n'existe pas pour ce type.
   * @throws ConflictException si la définition est déjà désactivée.
   */
  @Delete(':definitionId')
  @RequirePermission('platform.manage_marketplace')
  @ApiOperation({
    summary: 'Désactiver une définition globale',
    description:
      'Désactive la définition sans supprimer les valeurs historiques des articles. ' +
      'Une seconde désactivation renvoie 409. Session, rôle plateforme et permission ' +
      '`platform.manage_marketplace` requis.',
  })
  @ApiParam({ name: 'scope', enum: PRODUCT_TYPE_SCOPES })
  @ApiParam({ name: 'definitionId', format: 'uuid' })
  @ApiResponse({ status: 200, type: AttributeDefinitionResponse })
  async disable(
    @CurrentContext() ctx: RequestContext,
    @Param('scope', new ZodValidationPipe(ProductTypeScopeSchema))
    productTypeScope: ProductTypeScope,
    @Param('definitionId', ParseUUIDPipe) definitionId: string,
  ): Promise<AttributeDefinitionResponse> {
    return this.attributes.softDisableDefinition(
      ctx,
      productTypeScope,
      definitionId,
    );
  }
}
