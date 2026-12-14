/**
 * Rôle : endpoints Marketplace qui exposent les définitions globales en
 * lecture publique et les valeurs d'attributs des articles aux organisations.
 *
 * Routes exposées sous `/v1/marketplace` :
 *
 *   | Verbe  | Suffixe                                      | Accès        | Réponse |
 *   |--------|----------------------------------------------|--------------|---------|
 *   | GET    | `/product-types/:code/attribute-definitions` | Public       | 200     |
 *   | GET    | `/catalog-items/:itemId/attributes`          | Organisation | 200     |
 *   | PUT    | `/catalog-items/:itemId/attributes/:id`      | Organisation | 200     |
 *   | DELETE | `/catalog-items/:itemId/attributes/:id`      | Organisation | 204     |
 *
 * Contrat de portée :
 *   - les définitions sont partagées par scope, puis associées aux types
 *     via `product_type_attribute_definitions`;
 *   - la liste publique retourne uniquement les définitions actives liées
 *     au type demandé ;
 *   - la consultation et l'écriture des valeurs exigent une session,
 *     l'organisation courante et les permissions Marketplace ;
 *   - chaque valeur est validée par le service contre le type et les valeurs
 *     possibles de sa définition avant la persistance.
 *
 * Sécurité : les routes des valeurs utilisent `MARKETPLACE_READ` ou
 * `MARKETPLACE_WRITE`. `OrganizationGuard` et les politiques RLS isolent les
 * enregistrements à l'organisation du contexte; aucune route de valeur ne
 * permet de lire ou modifier celles d'une autre organisation.
 *
 * Validation : query params et bodies passent par `ZodValidationPipe`;
 * les identifiants d'articles/définitions sont convertis en UUID par
 * `ParseUUIDPipe`.
 *
 * Dépend de :
 *   - `AttributesService` pour les règles métier et la validation croisée ;
 *   - `CurrentContext` pour le contexte d'organisation et de session ;
 *   - `MARKETPLACE_PERMISSIONS` pour l'accès aux valeurs d'article ;
 *   - les schémas/DTO de `attributes.dto.ts` pour validation et OpenAPI.
 *
 * Ressources DB touchées indirectement : définitions, associations de types
 * et valeurs d'attributs via `AttributesService` et `AttributesRepository`.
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
  Put,
  Query,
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
import { Public } from '../../../common/decorators/public.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { MARKETPLACE_PERMISSIONS } from '../marketplace.permissions';
import {
  AttributeValueResponse,
  ListAttributeDefinitionsQueryDto,
  ListAttributeDefinitionsResponseDto,
  ListAttributeValuesForItemResponseDto,
  SetAttributeValueRequest,
  SetAttributeValueSchema,
  ListAttributeDefinitionsQuerySchema,
  type ListAttributeDefinitionsQuery,
  type SetAttributeValueDto,
} from './attributes.dto';
import { AttributesService } from './attributes.service';

@ApiTags('marketplace/attributes')
@Controller('marketplace')
export class AttributesController {
  /**
   * @param svc Service des définitions et valeurs d'attributs Marketplace.
   */
  constructor(private readonly svc: AttributesService) {}

  /**
   * Liste les définitions actives du scope correspondant au type produit.
   *
   * @param ctx Contexte public ou authentifié (les définitions sont globales).
   * @param productTypeCode Code stable du type de produit.
   * @param query Filtres et pagination validés par le schéma Zod.
   * @returns Page de définitions; les inactives sont exclues par défaut.
   */
  @Get('product-types/:code/attribute-definitions')
  @Public()
  @ApiOperation({
    summary: 'Lister les définitions actives d’un type de produit',
  })
  @ApiParam({ name: 'code', description: 'Code du type de produit' })
  @ApiQuery({ type: ListAttributeDefinitionsQueryDto })
  @ApiResponse({ status: 200, type: ListAttributeDefinitionsResponseDto })
  async listDefinitions(
    @CurrentContext() ctx: RequestContext,
    @Param('code') productTypeCode: string,
    @Query(new ZodValidationPipe(ListAttributeDefinitionsQuerySchema))
    query: ListAttributeDefinitionsQuery,
  ): Promise<ListAttributeDefinitionsResponseDto> {
    return this.svc.listDefinitionsForProductType(
      ctx,
      { ...query, isActive: query.isActive ?? true },
      productTypeCode,
    );
  }

  /**
   * Liste les valeurs actuellement enregistrées pour un article accessible
   * dans l'organisation courante.
   *
   * @param ctx Contexte de requête et d'organisation.
   * @param itemId UUID de l'article du catalogue.
   * @returns Toutes les valeurs de l'article, sans pagination.
   */
  @Get('catalog-items/:itemId/attributes')
  @ApiCookieAuth('sessionCookie')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: "Lister les valeurs d'attributs d'un article",
    description:
      "Retourne les valeurs enregistrées pour l'article de l'organisation " +
      'courante. Les définitions associées sont globales au type de produit.',
  })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiResponse({ status: 200, type: ListAttributeValuesForItemResponseDto })
  async listValuesForItem(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
  ): Promise<ListAttributeValuesForItemResponseDto> {
    return this.svc.listValuesForItem(ctx, itemId);
  }

  /**
   * Enregistre ou remplace la valeur d'un attribut d'article. Le service
   * valide son type, ses limites et son appartenance au type de l'article.
   *
   * @param ctx Contexte de requête et d'organisation.
   * @param itemId UUID de l'article du catalogue.
   * @param definitionId UUID de la définition globale.
   * @param body Valeur JSON validée par `SetAttributeValueSchema`.
   * @returns La valeur persistée après insertion ou mise à jour.
   * @throws NotFoundException si l'article ou la définition est introuvable.
   * @throws UnprocessableEntityException si la valeur ne respecte pas la définition.
   */
  @Put('catalog-items/:itemId/attributes/:definitionId')
  @ApiCookieAuth('sessionCookie')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: "Enregistrer la valeur d'un attribut d'article",
    description:
      "Vérifie que la définition appartient au type de produit de l'article " +
      'et que la valeur respecte son type et ses valeurs possibles.',
  })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiParam({ name: 'definitionId', format: 'uuid' })
  @ApiBody({ type: SetAttributeValueRequest })
  @ApiResponse({ status: 200, type: AttributeValueResponse })
  @ApiResponse({
    status: 404,
    description: 'Article ou définition introuvable',
  })
  @ApiResponse({ status: 422, description: 'Valeur incompatible' })
  async upsertValue(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('definitionId', ParseUUIDPipe) definitionId: string,
    @Body(new ZodValidationPipe(SetAttributeValueSchema))
    body: SetAttributeValueDto,
  ): Promise<AttributeValueResponse> {
    return this.svc.upsertValue(ctx, itemId, definitionId, body);
  }

  /**
   * Supprime la valeur d'un attribut pour l'article courant. Cette opération
   * ne supprime pas la définition globale.
   *
   * @param ctx Contexte de requête et d'organisation.
   * @param itemId UUID de l'article du catalogue.
   * @param definitionId UUID de la définition globale.
   * @returns Aucune donnée (`204 No Content`).
   * @throws NotFoundException si aucune valeur correspondante n'existe.
   */
  @Delete('catalog-items/:itemId/attributes/:definitionId')
  @ApiCookieAuth('sessionCookie')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: "Supprimer la valeur d'un attribut d'article",
  })
  @ApiParam({ name: 'itemId', format: 'uuid' })
  @ApiParam({ name: 'definitionId', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Valeur supprimée' })
  async deleteValue(
    @CurrentContext() ctx: RequestContext,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('definitionId', ParseUUIDPipe) definitionId: string,
  ): Promise<void> {
    return this.svc.deleteValue(ctx, itemId, definitionId);
  }
}
