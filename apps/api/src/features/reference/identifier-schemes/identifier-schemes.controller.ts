/**
 * Rôle : Contrôleur HTTP du référentiel `identifier_schemes` sous
 * `reference/identifier-schemes` — préfixe `v1` posé par `main.ts`.
 *
 * ⚠️ **Table globale plateforme-managed** — pas d'`organization_id` :
 *    - **Lecture** : SessionGuard-only (aucune route `@Public()` —
 *      contrairement à countries/currencies `enabled`).
 *    - **Écriture** : `PlatformRoleGuard` (local `@UseGuards`).
 *    - Les écritures exigent `platform.manage_references`.
 *
 * ⚠️ **PK = `code` (string, snake_case)** — comme `countries`. Le path
 *    param est `:code`. **Ordre CRITIQUE** : `country/:countryCode`
 *    DOIT être déclaré AVANT `:code` (sinon `country` matcherait
 *    `:code` et échouerait avec un code invalide → 404 trompeur).
 *
 * ⚠️ **`country_code` nullable** — `GET /country/:countryCode`
 *    retourne uniquement les schémas **nationaux** du pays donné. Les
 *    schémas **globaux** (`country_code = NULL`, ex. `iban`) ne sont
 *    **PAS** inclus. Pour tout voir, utiliser `GET /` sans filtre.
 *
 * ⚠️ **`@HttpCode(204)` sur DELETE** — le service retourne `void`.
 *
 * Dépend de :
 *   - `./identifier-schemes.service.ts`
 *   - `./identifier-schemes.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/guards/platform-role.guard.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `identifier_schemes` (via service → repo).
 *
 * Migrations d'origine : `0004_reference_data`,
 *   `0011_row_level_security`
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
  CreateIdentifierSchemeRequest,
  CreateIdentifierSchemeSchema,
  IdentifierSchemeResponse,
  ListIdentifierSchemesQueryDto,
  ListIdentifierSchemesQuerySchema,
  ListIdentifierSchemesResponseDto,
  UpdateIdentifierSchemeRequest,
  UpdateIdentifierSchemeSchema,
  type CreateIdentifierSchemeDto,
  type ListIdentifierSchemesQuery,
  type UpdateIdentifierSchemeDto,
} from './identifier-schemes.dto';
import { IdentifierSchemesService } from './identifier-schemes.service';

/**
 * Contrôleur HTTP du référentiel `identifier_schemes`.
 */
@ApiTags('reference/identifier-schemes')
@ApiCookieAuth('sessionCookie')
@Controller('reference/identifier-schemes')
export class IdentifierSchemesController {
  constructor(private readonly svc: IdentifierSchemesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  @Get()
  @ApiOperation({
    summary: 'Liste paginée des schémas d’identifiant',
    description:
      'Retourne les schémas avec filtres `countryCode`, `kind`, ' +
      '`isEnabled` et pagination keyset (tri `code ASC`, curseur brut).',
  })
  @ApiQuery({ type: ListIdentifierSchemesQueryDto })
  @ApiResponse({ status: 200, type: ListIdentifierSchemesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListIdentifierSchemesQuerySchema))
    query: ListIdentifierSchemesQuery,
  ): Promise<ListIdentifierSchemesResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /country/:countryCode — liste par pays (AVANT :code)
  // ══════════════════════════════════════════════════════════════════════════

  @Get('country/:countryCode')
  @ApiOperation({
    summary: 'Schémas d’identifiant d’un pays',
    description:
      'Retourne les schémas **nationaux** d’un pays (`country_code = ' +
      'code`), triés par `code ASC`. Les schémas globaux ' +
      '(`country_code = NULL`) ne sont **pas** inclus. Pas de ' +
      'pagination (2–6 schémas par pays).',
  })
  @ApiParam({
    name: 'countryCode',
    description: 'Code pays ISO 3166-1 alpha-2',
    example: 'CM',
  })
  @ApiResponse({
    status: 200,
    type: [IdentifierSchemeResponse],
    description: 'Schémas nationaux du pays',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async listByCountry(
    @CurrentContext() ctx: RequestContext,
    @Param('countryCode') countryCode: string,
  ): Promise<IdentifierSchemeResponse[]> {
    return this.svc.listByCountry(ctx, countryCode);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:code — détail (DYNAMIQUE — DERNIER)
  // ══════════════════════════════════════════════════════════════════════════

  @Get(':code')
  @ApiOperation({
    summary: 'Détail d’un schéma d’identifiant',
    description:
      'Retourne le schéma identifié par son code technique unique ' +
      'global (snake_case, ex. `cm_niu`).',
  })
  @ApiParam({
    name: 'code',
    description: 'Code technique (snake_case)',
    example: 'cm_niu',
  })
  @ApiResponse({ status: 200, type: IdentifierSchemeResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 404, description: 'Schéma introuvable' })
  async findByCode(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<IdentifierSchemeResponse> {
    return this.svc.findByCode(ctx, code);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Créer un schéma d’identifiant (admin plateforme)',
    description:
      'Crée un schéma. `formatRegex` nécessite `formatConfirmed = true` ' +
      '(invariant Zod + CHECK DB). `isEnabled = true` par défaut. ' +
      'Requiert un rôle plateforme actif.',
  })
  @ApiBody({ type: CreateIdentifierSchemeRequest })
  @ApiResponse({ status: 201, type: IdentifierSchemeResponse })
  @ApiResponse({
    status: 400,
    description: 'Body invalide OU invariant formatRegex/formatConfirmed violé',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 409, description: 'Code déjà existant' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateIdentifierSchemeSchema))
    body: CreateIdentifierSchemeDto,
  ): Promise<IdentifierSchemeResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:code — mise à jour (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  @Patch(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Mettre à jour un schéma d’identifiant (admin plateforme)',
    description:
      'Met à jour partiellement un schéma. `code` et `countryCode` ' +
      'sont immuables. Invariant `formatRegex ⇔ formatConfirmed` ' +
      'enforcé par Zod. Requiert un rôle plateforme actif.',
  })
  @ApiParam({ name: 'code', example: 'cm_niu' })
  @ApiBody({ type: UpdateIdentifierSchemeRequest })
  @ApiResponse({ status: 200, type: IdentifierSchemeResponse })
  @ApiResponse({
    status: 400,
    description: 'Body invalide OU invariant formatRegex/formatConfirmed violé',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Schéma introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
    @Body(new ZodValidationPipe(UpdateIdentifierSchemeSchema))
    body: UpdateIdentifierSchemeDto,
  ): Promise<IdentifierSchemeResponse> {
    return this.svc.update(ctx, code, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:code — suppression (PlatformRoleGuard, 204)
  // ══════════════════════════════════════════════════════════════════════════

  @Delete(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un schéma d’identifiant (admin plateforme)',
    description:
      'Supprime définitivement un schéma. Échoue (409) si référencé ' +
      'par un identifiant d’organisation ou un tiers. Pour « retirer » ' +
      'un schéma d’usage, préférer `PATCH { isEnabled: false }`.',
  })
  @ApiParam({ name: 'code', example: 'cm_rccm' })
  @ApiResponse({ status: 204, description: 'Schéma supprimé' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Schéma introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Schéma référencé par une autre table',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<void> {
    return this.svc.delete(ctx, code);
  }
}
