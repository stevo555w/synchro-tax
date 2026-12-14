/**
 * Rôle : Contrôleur HTTP du référentiel `currencies` sous
 * `reference/currencies` — préfixe `v1` posé par `main.ts`.
 *
 * ⚠️ **Structure identique à `countries.controller.ts`** (pattern
 *    plateforme-global) :
 *    - Lecture : SessionGuard-only (sauf `GET /enabled` `@Public()`)
 *    - Écriture : `PlatformRoleGuard` (local)
 *    - Ordre routes : `enabled` statique AVANT `:code` dynamique
 *
 * ⚠️ **Pas de `cemac`** — cette route est spécifique à `countries`.
 *
 * Dépend de :
 *   - `./currencies.service.ts`
 *   - `./currencies.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/decorators/public.decorator.ts`
 *   - `../../../common/guards/platform-role.guard.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `currencies` (via service → repo).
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
  CreateCurrencyRequest,
  CreateCurrencySchema,
  CurrencyResponse,
  ListCurrenciesQueryDto,
  ListCurrenciesQuerySchema,
  ListCurrenciesResponseDto,
  UpdateCurrencyRequest,
  UpdateCurrencySchema,
  type CreateCurrencyDto,
  type ListCurrenciesQuery,
  type UpdateCurrencyDto,
} from './currencies.dto';
import { CurrenciesService } from './currencies.service';

/**
 * Contrôleur HTTP du référentiel `currencies`.
 */
@ApiTags('reference/currencies')
@ApiCookieAuth('sessionCookie')
@Controller('reference/currencies')
export class CurrenciesController {
  constructor(private readonly svc: CurrenciesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des devises avec filtre `isEnabled`.
   */
  @Get()
  @ApiOperation({
    summary: 'Liste paginée des devises',
    description:
      'Retourne les devises avec recherche `q` sur le code et le nom, ' +
      'filtre `isEnabled` et pagination keyset. Tri : `code ASC`.',
  })
  @ApiQuery({ type: ListCurrenciesQueryDto })
  @ApiResponse({ status: 200, type: ListCurrenciesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListCurrenciesQuerySchema))
    query: ListCurrenciesQuery,
  ): Promise<ListCurrenciesResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /enabled — variante @Public() (AVANT :code)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste des devises **activées** (`is_enabled = TRUE`).
   *
   * ⚠️ **`@Public()`** — endpoint anonyme utilisé par le formulaire
   *    d'inscription AVANT session.
   */
  @Get('enabled')
  @Public()
  @ApiOperation({
    summary: 'Devises activées (public)',
    description:
      'Retourne les devises activées — endpoint anonyme utilisé par ' +
      'le formulaire d’inscription. Pas de pagination.',
  })
  @ApiResponse({
    status: 200,
    type: [CurrencyResponse],
    description: 'Liste des devises activées',
  })
  async listEnabled(
    @CurrentContext() ctx: RequestContext,
  ): Promise<CurrencyResponse[]> {
    return this.svc.listEnabled(ctx);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:code — détail (DYNAMIQUE — DERNIER)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une devise par son code ISO 4217 alpha-3.
   */
  @Get(':code')
  @ApiOperation({
    summary: 'Détail d’une devise',
    description:
      'Retourne la devise identifiée par `:code` (ISO 4217 alpha-3, 3 ' +
      'lettres majuscules).',
  })
  @ApiParam({
    name: 'code',
    description: 'Code ISO 4217 alpha-3',
    example: 'XAF',
  })
  @ApiResponse({ status: 200, type: CurrencyResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 404, description: 'Devise introuvable' })
  async findByCode(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<CurrencyResponse> {
    return this.svc.findByCode(ctx, code);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (PlatformRoleGuard local)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle devise.
   *
   * ⚠️ **`isEnabled` défaut `true`** — une devise créée est
   *    immédiatement activée (contrairement à `countries`).
   */
  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Créer une devise (admin plateforme)',
    description:
      'Crée une nouvelle devise. `isEnabled = true` par défaut — la ' +
      'devise est immédiatement sélectionnable. Requiert un rôle ' +
      'plateforme actif.',
  })
  @ApiBody({ type: CreateCurrencyRequest })
  @ApiResponse({ status: 201, type: CurrencyResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 409, description: 'Code devise déjà existant' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateCurrencySchema))
    body: CreateCurrencyDto,
  ): Promise<CurrencyResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:code — mise à jour (PlatformRoleGuard local)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour partiellement une devise (patch).
   *
   * ⚠️ **`code` immuable** — exclu de `UpdateCurrencySchema`.
   */
  @Patch(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Mettre à jour une devise (admin plateforme)',
    description:
      'Met à jour partiellement une devise. Le `code` est immuable. ' +
      'Requiert un rôle plateforme actif.',
  })
  @ApiParam({ name: 'code', format: 'ISO 4217 alpha-3', example: 'XAF' })
  @ApiBody({ type: UpdateCurrencyRequest })
  @ApiResponse({ status: 200, type: CurrencyResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Devise introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
    @Body(new ZodValidationPipe(UpdateCurrencySchema))
    body: UpdateCurrencyDto,
  ): Promise<CurrencyResponse> {
    return this.svc.update(ctx, code, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:code — suppression (PlatformRoleGuard local, 204)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Supprime définitivement une devise.
   *
   * ⚠️ **FK bloquante** — la devise est référencée par de nombreuses
   *    tables (`organizations.base_currency`, `exchange_rates`,
   *    `invoices.currency`, etc.) → 409 Conflict si référencée.
   */
  @Delete(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer une devise (admin plateforme)',
    description:
      'Supprime définitivement une devise. Échoue (409) si référencée ' +
      'par une organisation, un taux de change, une facture, etc. ' +
      'Pour « retirer » une devise d’usage, préférer ' +
      '`PATCH { isEnabled: false }`.',
  })
  @ApiParam({ name: 'code', format: 'ISO 4217 alpha-3', example: 'EUR' })
  @ApiResponse({ status: 204, description: 'Devise supprimée' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Devise introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Devise référencée par une autre table',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<void> {
    return this.svc.delete(ctx, code);
  }
}
