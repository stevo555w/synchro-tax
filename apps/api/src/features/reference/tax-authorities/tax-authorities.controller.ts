/**
 * Rôle : Contrôleur HTTP du référentiel `tax_authorities` sous
 * `reference/tax-authorities` — préfixe `v1` posé par `main.ts`.
 *
 * ⚠️ **Table globale plateforme-managed** — pas d'`organization_id` :
 *    - **Lecture** : SessionGuard-only (aucune route `@Public()`).
 *    - **Écriture** : `PlatformRoleGuard` (local `@UseGuards`).
 *    - Les écritures exigent `platform.manage_references`.
 *
 * ⚠️ **PK = `id` (UUID)** — contrairement aux 3 premiers référentiels
 *    (`code`-PK). Deux méthodes de lookup HTTP coexistent :
 *      - `GET /:id` — détail par UUID
 *      - `GET /code/:code` — détail par code technique unique global
 *    Les DEUX routes statiques (`country/`, `code/`) DOIVENT être
 *    déclarées AVANT `:id` (NestJS matche dans l'ordre de
 *    déclaration des méthodes — `country` matcherait `:id` sinon).
 *
 * ⚠️ **`listByCountry`** — route statique paramétrique
 *    (`GET /country/:countryCode`) pour les formulaires de
 *    rattachement fiscal. Retourne un tableau SANS pagination
 *    (un pays a typiquement 1–5 administrations).
 *
 * ⚠️ **Pas de soft-disable** — cette table n'a pas d'`isEnabled`.
 *    `DELETE` hard-delete uniquement, bloqué sur FK (organizations,
 *    tax_centres, tax_rule_sets, declaration_cases).
 *
 * ⚠️ **`createdAt` (Date → ISO 8601)** — le service mappe `Date` vers
 *    `string` dans `toResponse`. Le contrôleur reçoit déjà un DTO
 *    avec `createdAt: string`.
 *
 * ⚠️ **`@HttpCode(204)` sur DELETE** — le service retourne `void`
 *    (pas de body).
 *
 * Dépend de :
 *   - `./tax-authorities.service.ts`
 *   - `./tax-authorities.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/guards/platform-role.guard.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `tax_authorities` (via service → repo).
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
  CreateTaxAuthorityRequest,
  CreateTaxAuthoritySchema,
  ListTaxAuthoritiesQueryDto,
  ListTaxAuthoritiesQuerySchema,
  ListTaxAuthoritiesResponseDto,
  TaxAuthorityResponse,
  UpdateTaxAuthorityRequest,
  UpdateTaxAuthoritySchema,
  type CreateTaxAuthorityDto,
  type ListTaxAuthoritiesQuery,
  type UpdateTaxAuthorityDto,
} from './tax-authorities.dto';
import { TaxAuthoritiesService } from './tax-authorities.service';

/**
 * Contrôleur HTTP du référentiel `tax_authorities`.
 */
@ApiTags('reference/tax-authorities')
@ApiCookieAuth('sessionCookie')
@Controller('reference/tax-authorities')
export class TaxAuthoritiesController {
  constructor(private readonly svc: TaxAuthoritiesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  @Get()
  @ApiOperation({
    summary: 'Liste paginée des administrations fiscales',
    description:
      'Retourne les administrations avec filtres `countryCode` et ' +
      '`kind`, recherche insensible à la casse `q` sur le nom et le code, ' +
      'et pagination keyset (curseur opaque base64url, tri ' +
      '`createdAt DESC, id DESC`).',
  })
  @ApiQuery({ type: ListTaxAuthoritiesQueryDto })
  @ApiResponse({ status: 200, type: ListTaxAuthoritiesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListTaxAuthoritiesQuerySchema))
    query: ListTaxAuthoritiesQuery,
  ): Promise<ListTaxAuthoritiesResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /country/:countryCode — liste par pays (AVANT :id)
  // ══════════════════════════════════════════════════════════════════════════

  @Get('country/:countryCode')
  @ApiOperation({
    summary: 'Administrations fiscales d’un pays',
    description:
      'Retourne toutes les administrations d’un pays (DGI, douanes, ' +
      'CNPS, trésor) — utilisé par le formulaire de rattachement ' +
      'fiscal. Pas de pagination (1–5 administrations par pays).',
  })
  @ApiParam({
    name: 'countryCode',
    description: 'Code pays ISO 3166-1 alpha-2',
    example: 'CM',
  })
  @ApiResponse({
    status: 200,
    type: [TaxAuthorityResponse],
    description: 'Administrations du pays',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async listByCountry(
    @CurrentContext() ctx: RequestContext,
    @Param('countryCode') countryCode: string,
  ): Promise<TaxAuthorityResponse[]> {
    return this.svc.listByCountry(ctx, countryCode);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /code/:code — détail par code technique (AVANT :id)
  // ══════════════════════════════════════════════════════════════════════════

  @Get('code/:code')
  @ApiOperation({
    summary: 'Détail d’une administration par code technique',
    description:
      'Retourne l’administration identifiée par son code technique ' +
      'unique global (snake_case, ex. `cm_dgi`). Utilisé par les seed ' +
      'scripts et les lookups cross-feature.',
  })
  @ApiParam({
    name: 'code',
    description: 'Code technique unique global',
    example: 'cm_dgi',
  })
  @ApiResponse({ status: 200, type: TaxAuthorityResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 404,
    description: 'Administration introuvable (message distingue "code")',
  })
  async findByCode(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<TaxAuthorityResponse> {
    return this.svc.findByCode(ctx, code);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:id — détail par UUID (DYNAMIQUE — DERNIER)
  // ══════════════════════════════════════════════════════════════════════════

  @Get(':id')
  @ApiOperation({
    summary: 'Détail d’une administration par UUID',
    description: 'Retourne l’administration identifiée par son UUID (PK).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: TaxAuthorityResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 404,
    description: 'Administration introuvable (message distingue "identifiant")',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaxAuthorityResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Créer une administration fiscale (admin plateforme)',
    description:
      'Crée une administration. Le `code` (snake_case) est unique ' +
      'globalement. Le `countryCode` doit exister dans ' +
      '`countries`. Requiert un rôle plateforme actif.',
  })
  @ApiBody({ type: CreateTaxAuthorityRequest })
  @ApiResponse({ status: 201, type: TaxAuthorityResponse })
  @ApiResponse({ status: 400, description: 'Body invalide ou FK invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 409, description: 'Code technique déjà existant' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateTaxAuthoritySchema))
    body: CreateTaxAuthorityDto,
  ): Promise<TaxAuthorityResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:id — mise à jour (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  @Patch(':id')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Mettre à jour une administration fiscale (admin plateforme)',
    description:
      'Met à jour partiellement une administration. Le `code` doit rester ' +
      'unique et le `countryCode` doit correspondre à un pays existant. ' +
      'Requiert un rôle plateforme actif.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateTaxAuthorityRequest })
  @ApiResponse({ status: 200, type: TaxAuthorityResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Administration introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateTaxAuthoritySchema))
    body: UpdateTaxAuthorityDto,
  ): Promise<TaxAuthorityResponse> {
    return this.svc.update(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:id — suppression (PlatformRoleGuard, 204)
  // ══════════════════════════════════════════════════════════════════════════

  @Delete(':id')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer une administration fiscale (admin plateforme)',
    description:
      'Supprime définitivement une administration. Échoue (409) si ' +
      'référencée par une organisation, un centre fiscal, un jeu de ' +
      'règles ou un dossier de déclaration. Pas de soft-disable ' +
      '(pas de colonne `is_enabled`).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Administration supprimée' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Administration introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Administration référencée par une autre table',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.svc.delete(ctx, id);
  }
}
