/**
 * Rôle : Contrôleur HTTP du référentiel `tax_centres` sous
 * `reference/tax-centres` — préfixe `v1` posé par `main.ts`.
 *
 * ⚠️ **Table globale plateforme-managed** — pas d'`organization_id` :
 *    - **Lecture** : SessionGuard-only.
 *    - **Écriture** : `PlatformRoleGuard` (local `@UseGuards`).
 *    - Les écritures exigent `platform.manage_references`.
 *
 * ⚠️ **PK = `id` (UUID) + unicité composite `(authority_id, code)`** —
 *    **PAS de `findByCode` HTTP global** (le `code` n'est unique que
 *    par administration). Deux méthodes de lookup HTTP coexistent :
 *      - `GET /:id` — détail par UUID
 *      - `GET /authority/:authorityId` — centres d'une administration
 *    `GET /authority/:authorityId` DOIT être déclaré AVANT `:id`.
 *
 * ⚠️ **`findByAuthorityAndCode` N'EST PAS exposé** — méthode interne
 *    (seed scripts, tests d'intégration). Les routes HTTP utilisent
 *    `GET /:id` (404) ou `GET /authority/:authorityId` (tableau).
 *
 * ⚠️ **Pas de pagination keyset** — cette table n'a pas de
 *    `created_at`. Le `list()` expose `{ items, count }` (pas de
 *    `nextCursor`), avec un `limit` plafonné (défaut 200, max 500).
 *    Pour un volume important, filtrer par `authorityId` — chaque
 *    administration a typiquement 1–20 centres.
 *
 * ⚠️ **Soft-disable via `isActive: false`** — un centre inactif reste
 *    visible sur les organisations existantes (FK
 *    `organization_authorities.centre_id`) mais n'est plus proposé aux
 *    nouvelles saisies. `DELETE` hard-delete reste possible si le
 *    centre n'est pas référencé.
 *
 * Dépend de :
 *   - `./tax-centres.service.ts`
 *   - `./tax-centres.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/guards/platform-role.guard.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `tax_centres` (via service → repo).
 *
 * Migrations d'origine : `0004_reference_data`,
 *   `0011_row_level_security`, `0057_organization_authorites`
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
  CreateTaxCentreRequest,
  CreateTaxCentreSchema,
  FindTaxCentresByAuthorityQueryDto,
  FindTaxCentresByAuthorityQuerySchema,
  TaxCentresByAuthorityResponseDto,
  ListTaxCentresQueryDto,
  ListTaxCentresQuerySchema,
  ListTaxCentresResponseDto,
  TaxCentreResponse,
  UpdateTaxCentreRequest,
  UpdateTaxCentreSchema,
  type CreateTaxCentreDto,
  type FindTaxCentresByAuthorityQuery,
  type ListTaxCentresQuery,
  type UpdateTaxCentreDto,
} from './tax-centres.dto';
import { TaxCentresService } from './tax-centres.service';

/**
 * Contrôleur HTTP du référentiel `tax_centres`.
 */
@ApiTags('reference/tax-centres')
@ApiCookieAuth('sessionCookie')
@Controller('reference/tax-centres')
export class TaxCentresController {
  constructor(private readonly svc: TaxCentresService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste plafonnée
  // ══════════════════════════════════════════════════════════════════════════

  @Get()
  @ApiOperation({
    summary: 'Liste plafonnée des centres fiscaux',
    description:
      'Retourne les centres avec filtres `authorityId` et `isActive`. ' +
      '⚠️ Pas de pagination keyset (pas de `created_at` sur cette ' +
      'table) — `limit` plafonné à 500. La réponse expose ' +
      '`{ items, count }` (pas de `nextCursor`). Pour un volume ' +
      'important, filtrer par `authorityId`.',
  })
  @ApiQuery({ type: ListTaxCentresQueryDto })
  @ApiResponse({ status: 200, type: ListTaxCentresResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListTaxCentresQuerySchema))
    query: ListTaxCentresQuery,
  ): Promise<ListTaxCentresResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /authority/:authorityId — centres d'une administration (AVANT :id)
  // ══════════════════════════════════════════════════════════════════════════

  @Get('authority/:authorityId')
  @ApiOperation({
    summary: 'Centres d’une administration fiscale',
    description:
      'Retourne une page de centres (triés par `code ASC`) pour une ' +
      'administration. `cursor` est le code du dernier élément reçu. ' +
      'La recherche `q` est insensible à la casse.',
  })
  @ApiQuery({ type: FindTaxCentresByAuthorityQueryDto })
  @ApiParam({ name: 'authorityId', format: 'uuid' })
  @ApiResponse({
    status: 200,
    type: TaxCentresByAuthorityResponseDto,
    description: 'Page de centres de l’administration',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async findByAuthority(
    @CurrentContext() ctx: RequestContext,
    @Param('authorityId') authorityId: string,
    @Query(new ZodValidationPipe(FindTaxCentresByAuthorityQuerySchema))
    query: FindTaxCentresByAuthorityQuery = { limit: 50 },
  ): Promise<TaxCentresByAuthorityResponseDto> {
    return this.svc.findByAuthority(ctx, authorityId, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:id — détail par UUID (DYNAMIQUE — DERNIER)
  // ══════════════════════════════════════════════════════════════════════════

  @Get(':id')
  @ApiOperation({
    summary: 'Détail d’un centre fiscal',
    description: 'Retourne le centre identifié par son UUID (PK).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: TaxCentreResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 404, description: 'Centre introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TaxCentreResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Créer un centre fiscal (admin plateforme)',
    description:
      'Crée un centre. L’unicité métier est le couple ' +
      '`(authorityId, code)` — deux administrations peuvent avoir un ' +
      'centre de même code. `isActive = true` par défaut. Requiert un ' +
      'rôle plateforme actif.',
  })
  @ApiBody({ type: CreateTaxCentreRequest })
  @ApiResponse({ status: 201, type: TaxCentreResponse })
  @ApiResponse({ status: 400, description: 'Body invalide ou FK invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({
    status: 409,
    description: 'Couple (authorityId, code) déjà existant',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateTaxCentreSchema))
    body: CreateTaxCentreDto,
  ): Promise<TaxCentreResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:id — mise à jour (PlatformRoleGuard)
  // ══════════════════════════════════════════════════════════════════════════

  @Patch(':id')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Mettre à jour un centre fiscal (admin plateforme)',
    description:
      'Met à jour partiellement un centre. `authorityId` et `code` ' +
      'sont immuables. `isActive: false` = soft-disable. Requiert un ' +
      'rôle plateforme actif.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateTaxCentreRequest })
  @ApiResponse({ status: 200, type: TaxCentreResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Centre introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateTaxCentreSchema))
    body: UpdateTaxCentreDto,
  ): Promise<TaxCentreResponse> {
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
    summary: 'Supprimer un centre fiscal (admin plateforme)',
    description:
      'Supprime définitivement un centre. Échoue (409) si référencé ' +
      'par une organisation. Pour « retirer » un centre d’usage, ' +
      'préférer `PATCH { isActive: false }`.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Centre supprimé' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Centre introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Centre référencé par une organisation',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.svc.delete(ctx, id);
  }
}
