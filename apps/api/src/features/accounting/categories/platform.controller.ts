/**
 * Rôle : administration plateforme des catégories comptables système et
 * consultation des catégories organisationnelles. Les opérations sont séparées des routes comptables
 * org-scoppées afin que les catégories puissent être gérées sans appartenance
 * à une organisation.
 *
 * Toutes les routes exigent un rôle plateforme actif et la permission
 * `platform.manage_references`. La RLS reste appliquée par le dépôt et
 * autorise ce rôle à parcourir les catégories de toutes les portées.
 *
 * Routes :
 *   - GET    /v1/platform/accounting/categories
 *   - GET    /v1/platform/accounting/categories/:id
 *   - POST   /v1/platform/accounting/categories
 *   - PATCH  /v1/platform/accounting/categories/:id
 *   - DELETE /v1/platform/accounting/categories/:id
 *
 * Dépend de :
 *   - `AccountingCategoriesService`
 *   - `PlatformRoleGuard`
 *   - `platform.manage_references`
 *   - DTOs et schémas de `accounting-categories.dto.ts`
 *
 * Ressources DB touchées : `accounting_categories` (via service et dépôt).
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
  AccountingCategoryResponse,
  CreatePlatformAccountingCategoryRequest,
  CreatePlatformAccountingCategorySchema,
  ListAccountingCategoriesResponseDto,
  ListPlatformAccountingCategoriesQueryDto,
  ListPlatformAccountingCategoriesQuerySchema,
  UpdateAccountingCategoryRequest,
  UpdateAccountingCategorySchema,
  type CreatePlatformAccountingCategoryDto,
  type ListPlatformAccountingCategoriesQuery,
  type UpdateAccountingCategoryDto,
} from './accounting-categories.dto';
import { AccountingCategoriesService } from './accounting-categories.service';

/** CRUD plateforme distinct du catalogue comptable de chaque organisation. */
@ApiTags('platform/accounting/categories')
@ApiCookieAuth('sessionCookie')
@Controller('platform/accounting/categories')
@UseGuards(PlatformRoleGuard)
export class PlatformAccountingCategoriesController {
  constructor(private readonly service: AccountingCategoriesService) {}

  /**
   * Liste les catégories toutes portées, avec filtres et pagination.
   *
   * @param ctx Contexte de session plateforme.
   * @param query Filtres de portée, nature, état, texte et pagination.
   * @returns Page de catégories.
   */
  @Get()
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Lister les catégories comptables toutes portées',
    description:
      'Liste les catégories système et organisationnelles. La portée ' +
      'organisation peut être filtrée par organizationId.',
  })
  @ApiQuery({ type: ListPlatformAccountingCategoriesQueryDto })
  @ApiResponse({ status: 200, type: ListAccountingCategoriesResponseDto })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission platform.manage_references requise',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListPlatformAccountingCategoriesQuerySchema))
    query: ListPlatformAccountingCategoriesQuery,
  ): Promise<ListAccountingCategoriesResponseDto> {
    return this.service.listForPlatform(ctx, query);
  }

  /**
   * Retourne une catégorie de n'importe quelle portée.
   *
   * @param ctx Contexte de session plateforme.
   * @param id UUID de la catégorie.
   * @returns Catégorie demandée.
   */
  @Get(':id')
  @RequirePermission('platform.manage_references')
  @ApiOperation({ summary: 'Détail d’une catégorie comptable plateforme' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AccountingCategoryResponse })
  @ApiResponse({ status: 404, description: 'Catégorie introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountingCategoryResponse> {
    return this.service.findByIdForPlatform(ctx, id);
  }

  /**
   * Crée une catégorie système.
   *
   * @param ctx Contexte de session plateforme.
   * @param body Données de la catégorie système.
   * @returns Catégorie créée.
   */
  @Post()
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Créer une catégorie système',
    description:
      'La catégorie créée est partagée avec toutes les organisations. ' +
      'Les catégories organisationnelles se créent depuis leur espace comptable.',
  })
  @ApiBody({ type: CreatePlatformAccountingCategoryRequest })
  @ApiResponse({ status: 201, type: AccountingCategoryResponse })
  @ApiResponse({ status: 400, description: 'Corps invalide' })
  @ApiResponse({
    status: 409,
    description: 'Code déjà utilisé dans cette portée',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreatePlatformAccountingCategorySchema))
    body: CreatePlatformAccountingCategoryDto,
  ): Promise<AccountingCategoryResponse> {
    return this.service.createForPlatform(ctx, body);
  }

  /**
   * Met à jour le libellé, l'activation ou les paramètres comptables
   * d'une catégorie. Son code, sa nature et sa portée restent immuables.
   *
   * @param ctx Contexte de session plateforme.
   * @param id UUID de la catégorie.
   * @param body Valeurs modifiables.
   * @returns Catégorie mise à jour.
   */
  @Patch(':id')
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Mettre à jour une catégorie comptable',
    description:
      'Le libellé, l’activation et les paramètres comptables sont modifiables. ' +
      'Le code, la nature et la portée restent immuables.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateAccountingCategoryRequest })
  @ApiResponse({ status: 200, type: AccountingCategoryResponse })
  @ApiResponse({ status: 404, description: 'Catégorie introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateAccountingCategorySchema))
    body: UpdateAccountingCategoryDto,
  ): Promise<AccountingCategoryResponse> {
    return this.service.update(ctx, id, body);
  }

  /**
   * Supprime une catégorie organisationnelle non référencée.
   *
   * Les catégories système et les catégories utilisées par des écritures
   * sont protégées explicitement par le service et par les triggers/FK en
   * base; la base reste la source de vérité pour les références concurrentes.
   *
   * @param ctx Contexte de session plateforme.
   * @param id UUID de la catégorie.
   */
  @Delete(':id')
  @RequirePermission('platform.manage_references')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprimer une catégorie organisationnelle' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Catégorie supprimée' })
  @ApiResponse({ status: 404, description: 'Catégorie introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Catégorie système ou référencée par une écriture',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.service.deleteForPlatform(ctx, id);
  }
}
