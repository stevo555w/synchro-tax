/**
 * Rôle : Contrôleur HTTP du référentiel `locales` sous
 * `reference/locales` — préfixe `v1` posé par `main.ts`.
 *
 * ⚠️ **TOUS les GET sont `@Public()`** — particularité critique de
 *    cette table : les pages de login et d'inscription doivent
 *    lister les langues disponibles AVANT que l'utilisateur n'ait
 *    une session. Aucun cookie n'est requis pour les lectures.
 *
 * ⚠️ **Écriture** : `PlatformRoleGuard` (local `@UseGuards`) — les
 *    3 mutations (`POST`/`PATCH`/`DELETE`) exigent une session
 *    (`SessionGuard` global) + un rôle plateforme actif. Un anonyme
 *    qui tenterait `POST /locales` recevrait 401 (SessionGuard) avant
 *    même d'atteindre `PlatformRoleGuard`.
 *
 * ⚠️ **Ordre routes CRITIQUE** — `enabled` statique AVANT `:code`.
 *
 * ⚠️ **Convention projet** : `@Public()` ne s'applique QU'AUX
 *    handlers de lecture (GET). Les mutations ne sont jamais publiques.
 *
 * Dépend de :
 *   - `./locales.service.ts`
 *   - `./locales.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/decorators/public.decorator.ts`
 *   - `../../../common/guards/platform-role.guard.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `locales` (via service → repo).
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
import { Public } from '../../../common/decorators/public.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import {
  CreateLocaleRequest,
  CreateLocaleSchema,
  ListLocalesQueryDto,
  ListLocalesQuerySchema,
  ListLocalesResponseDto,
  LocaleResponse,
  UpdateLocaleRequest,
  UpdateLocaleSchema,
  type CreateLocaleDto,
  type ListLocalesQuery,
  type UpdateLocaleDto,
} from './locales.dto';
import { LocalesService } from './locales.service';

/**
 * Contrôleur HTTP du référentiel `locales`.
 *
 * Toutes les routes de lecture sont `@Public()` (login/register AVANT
 * session). Les écritures exigent `PlatformRoleGuard`.
 */
@ApiTags('reference/locales')
@ApiCookieAuth('sessionCookie')
@Controller('reference/locales')
export class LocalesController {
  constructor(private readonly svc: LocalesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée @Public()
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des locales avec recherche et filtres
   * `isEnabled` + `isRtl`.
   *
   * ⚠️ **`@Public()`** — les pages publiques (login, register,
   *    marketplace) affichent le sélecteur de langue.
   */
  @Get()
  @Public()
  @ApiOperation({
    summary: 'Liste paginée des locales (public)',
    description:
      'Retourne les locales avec recherche `q` sur le code et le nom, ' +
      'filtres `isEnabled` et `isRtl`, et pagination keyset. Endpoint ' +
      'anonyme — utilisé par les pages de login/register.',
  })
  @ApiQuery({ type: ListLocalesQueryDto })
  @ApiResponse({ status: 200, type: ListLocalesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListLocalesQuerySchema))
    query: ListLocalesQuery,
  ): Promise<ListLocalesResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /enabled — variante @Public() (AVANT :code)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste des locales **activées** — endpoint critique pour le
   * sélecteur de langue du login.
   *
   * ⚠️ **`@Public()`** — appelé par le frontend AVANT toute
   *    authentification. Aucune session requise.
   */
  @Get('enabled')
  @Public()
  @ApiOperation({
    summary: 'Locales activées (public)',
    description:
      'Retourne les locales activées (`is_enabled = TRUE`) — endpoint ' +
      'anonyme critique pour le sélecteur de langue du login/register. ' +
      'Pas de pagination.',
  })
  @ApiResponse({
    status: 200,
    type: [LocaleResponse],
    description: 'Liste des locales activées',
  })
  async listEnabled(
    @CurrentContext() ctx: RequestContext,
  ): Promise<LocaleResponse[]> {
    return this.svc.listEnabled(ctx);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:code — détail @Public() (DYNAMIQUE — DERNIER)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une locale par son code ISO 639.
   *
   * ⚠️ **`@Public()`** — endpoint anonyme (ex. page de prévisualisation
   *    d'une langue spécifique).
   */
  @Get(':code')
  @Public()
  @ApiOperation({
    summary: 'Détail d’une locale (public)',
    description:
      'Retourne la locale identifiée par `:code` (ISO 639, 2–3 lettres ' +
      'minuscules). Endpoint anonyme.',
  })
  @ApiParam({
    name: 'code',
    description: 'Code ISO 639 (2–3 lettres minuscules)',
    example: 'fr',
  })
  @ApiResponse({ status: 200, type: LocaleResponse })
  @ApiResponse({ status: 404, description: 'Locale introuvable' })
  async findByCode(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<LocaleResponse> {
    return this.svc.findByCode(ctx, code);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (PlatformRoleGuard local)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle locale.
   *
   * ⚠️ **PAS `@Public()`** — SessionGuard global impose une session
   *    active. Un anonyme → 401 avant même d'atteindre
   *    `PlatformRoleGuard` + `platform.manage_references`.
   */
  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Créer une locale (admin plateforme)',
    description:
      'Crée une nouvelle locale. `isRtl = false` et `isEnabled = true` ' +
      'par défaut. Requiert un rôle plateforme actif.',
  })
  @ApiBody({ type: CreateLocaleRequest })
  @ApiResponse({ status: 201, type: LocaleResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 409, description: 'Code locale déjà existant' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateLocaleSchema))
    body: CreateLocaleDto,
  ): Promise<LocaleResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:code — mise à jour (PlatformRoleGuard local)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour partiellement une locale (patch).
   *
   * ⚠️ **`code` immuable** — exclu de `UpdateLocaleSchema`.
   */
  @Patch(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Mettre à jour une locale (admin plateforme)',
    description:
      'Met à jour partiellement une locale. Le `code` est immuable. ' +
      'Requiert un rôle plateforme actif.',
  })
  @ApiParam({ name: 'code', format: 'ISO 639', example: 'fr' })
  @ApiBody({ type: UpdateLocaleRequest })
  @ApiResponse({ status: 200, type: LocaleResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Locale introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
    @Body(new ZodValidationPipe(UpdateLocaleSchema))
    body: UpdateLocaleDto,
  ): Promise<LocaleResponse> {
    return this.svc.update(ctx, code, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:code — suppression (PlatformRoleGuard local, 204)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Supprime définitivement une locale.
   *
   * ⚠️ **FK bloquante** — si la locale est référencée par `users.locale`,
   *    `countries.default_locale` ou `message_templates.locale` →
   *    409 Conflict.
   */
  @Delete(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer une locale (admin plateforme)',
    description:
      'Supprime définitivement une locale. Échoue (409) si référencée ' +
      'par un utilisateur, un pays ou un modèle de message. Pour ' +
      '« retirer » une locale d’usage, préférer ' +
      '`PATCH { isEnabled: false }`.',
  })
  @ApiParam({ name: 'code', format: 'ISO 639', example: 'swa' })
  @ApiResponse({ status: 204, description: 'Locale supprimée' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Locale introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Locale référencée par une autre table',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<void> {
    return this.svc.delete(ctx, code);
  }
}
