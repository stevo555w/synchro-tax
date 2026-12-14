/**
 * Rôle : Contrôleur HTTP du référentiel `countries` sous
 * `reference/countries` — le préfixe `v1` est posé par `main.ts` →
 * routes effectives `/v1/reference/countries/...`.
 *
 * ⚠️ **Table globale plateforme-managed** — pas d'`organization_id` :
 *    - **Lecture** : SessionGuard-only (sauf `GET /enabled` qui est
 *      `@Public()` — utilisé par les formulaires d'inscription
 *      AVANT session).
 *    - **Écriture** (create / update / delete) : `PlatformRoleGuard`
 *      (local `@UseGuards`) — l'admin plateforme DOIT avoir un rôle
 *      `platform` actif. La RLS `countries_platform_admin_write`
 *      rejette en dernier recours (42501 → 403 mappé par le filtre).
 *
 * ⚠️ Les écritures exigent le rôle plateforme ET
 *    `platform.manage_references`; les lectures restent accessibles aux
 *    sessions authentifiées (sauf `GET /enabled`, public).
 *
 * ⚠️ **Ordre des routes CRITIQUE** — les routes statiques (`enabled`,
 *    `cemac`) DOIVENT être déclarées AVANT la route dynamique `:code`.
 *    NestJS matche dans l'ordre de déclaration des méthodes —
 *    déclarer `:code` en premier ferait matcher `enabled` et `cemac`
 *    comme des codes → 404.
 *
 * ⚠️ **`@HttpCode(204)` sur DELETE** — le service retourne `void`
 *    (pas de body). Sans override, NestJS retournerait 200 avec un
 *    body vide, ce qui viole RFC 7231 §4.3.5 (204 = No Content).
 *
 * ⚠️ **Pas de `@Public()` sur `cemac`** — la variante CEMAC n'est
 *    PAS publique (contrairement à `enabled`). Si le frontend marketing
 *    a besoin d'afficher la zone CEMAC avant login, une route
 *    `@Public()` dédiée peut être ajoutée dans un second temps.
 *
 * Dépend de :
 *   - `./countries.service.ts` (`findByCode`, `list`, `listEnabled`,
 *     `listCemac`, `create`, `update`, `delete`)
 *   - `./countries.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/decorators/public.decorator.ts`
 *   - `../../../common/guards/platform-role.guard.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `countries` (via le service → repo).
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
  CountryResponse,
  CreateCountryRequest,
  CreateCountrySchema,
  ListCountriesQueryDto,
  ListCountriesQuerySchema,
  ListCountriesResponseDto,
  UpdateCountryRequest,
  UpdateCountrySchema,
  type CreateCountryDto,
  type ListCountriesQuery,
  type UpdateCountryDto,
} from './countries.dto';
import { CountriesService } from './countries.service';

/**
 * Contrôleur HTTP du référentiel `countries`.
 *
 * Toutes les routes sont sous `/v1/reference/countries` (préfixe `v1`
 * ajouté par `main.ts`).
 */
@ApiTags('reference/countries')
@ApiCookieAuth('sessionCookie')
@Controller('reference/countries')
export class CountriesController {
  constructor(private readonly svc: CountriesService) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée (SessionGuard-only)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des pays avec filtres.
   *
   * Filtres (`ListCountriesQuerySchema`) : `isCemac`, `isOhada`,
   * `isEnabled`, `q` (recherche ILIKE), `cursor`, `limit`.
   *
   * @throws BadRequestException (400) si la query est invalide
   */
  @Get()
  @ApiOperation({
    summary: 'Liste paginée des pays',
    description:
      'Retourne les pays avec filtres (`isCemac`, `isOhada`, ' +
      '`isEnabled`, recherche par nom) et pagination keyset. Tri : ' +
      '`code ASC`.',
  })
  @ApiQuery({ type: ListCountriesQueryDto })
  @ApiResponse({ status: 200, type: ListCountriesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListCountriesQuerySchema))
    query: ListCountriesQuery,
  ): Promise<ListCountriesResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /enabled — variante filtrée @Public() (AVANT :code)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste des pays **activés** (variante filtrée `is_enabled = TRUE`,
   * sans pagination).
   *
   * ⚠️ **`@Public()`** — endpoint anonyme utilisé par le formulaire
   *    d'inscription AVANT que l'utilisateur n'ait une session.
   *    `SessionGuard` est bypassé.
   *
   * ⚠️ **Pas de pagination** — un référentiel pays activé < 50 lignes.
   *    Le frontend affiche la liste complète dans le `<select>`.
   *
   * @returns Tableau de pays activés (vide si config error côté admin)
   */
  @Get('enabled')
  @Public()
  @ApiOperation({
    summary: 'Pays activés (public)',
    description:
      'Retourne les pays activés (`is_enabled = TRUE`) — endpoint ' +
      'anonyme utilisé par le formulaire d’inscription. Pas de ' +
      'pagination.',
  })
  @ApiResponse({
    status: 200,
    type: [CountryResponse],
    description: 'Liste des pays activés',
  })
  async listEnabled(
    @CurrentContext() ctx: RequestContext,
  ): Promise<CountryResponse[]> {
    return this.svc.listEnabled(ctx);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /cemac — variante filtrée CEMAC (AVANT :code)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste des pays **membres de la CEMAC** (`is_cemac = TRUE`).
   *
   * Utilisé par la page marketing « zone CEMAC », les rapports
   * régionaux, les règles fiscales CEMAC.
   *
   * ⚠️ **Pas `@Public()`** — SessionGuard-only (contrairement à
   *    `enabled`). Si le frontend marketing a besoin d'un accès
   *    anonyme, ajouter une route dédiée dans un second temps.
   *
   * @returns Tableau de pays CEMAC (6 seedés par défaut)
   */
  @Get('cemac')
  @ApiOperation({
    summary: 'Pays membres de la CEMAC',
    description:
      'Retourne les 6 pays CEMAC (`is_cemac = TRUE`). Utilisé par la ' +
      'page marketing « zone CEMAC » et les règles fiscales régionales.',
  })
  @ApiResponse({
    status: 200,
    type: [CountryResponse],
    description: 'Liste des pays CEMAC',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async listCemac(
    @CurrentContext() ctx: RequestContext,
  ): Promise<CountryResponse[]> {
    return this.svc.listCemac(ctx);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:code — détail par code ISO (SessionGuard-only)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne un pays par son code ISO 3166-1 alpha-2.
   *
   * ⚠️ **DYNAMIQUE — DÉCLARÉ EN DERNIER** — ne matche que les codes
   *    ISO 2 lettres majuscules (Zod valide en amont via le pipe, mais
   *    la validation du path param est déléguée à la DB — une string
   *    `enabled` y serait envoyée si la route statique `enabled`
   *    n'était pas déclarée AVANT).
   *
   * @throws NotFoundException (404) si le code n'existe pas
   */
  @Get(':code')
  @ApiOperation({
    summary: 'Détail d’un pays',
    description:
      'Retourne le pays identifié par `:code` (ISO 3166-1 alpha-2, 2 ' +
      'lettres majuscules).',
  })
  @ApiParam({
    name: 'code',
    description: 'Code ISO 3166-1 alpha-2',
    example: 'CM',
  })
  @ApiResponse({ status: 200, type: CountryResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 404, description: 'Pays introuvable' })
  async findByCode(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<CountryResponse> {
    return this.svc.findByCode(ctx, code);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — création (PlatformRoleGuard local)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un nouveau pays.
   *
   * ⚠️ **`PlatformRoleGuard`** — l'admin plateforme DOIT avoir un rôle
   *    `platform` actif. Sans rôle → 403 (`42501 insufficient_privilege`
   *    mappé par le filtre global).
   *
   * ⚠️ **201 Created** (défaut POST).
   *
   * @throws BadRequestException (400) si le body est invalide ou une FK
   *         invalide (`defaultCurrency`/`defaultLocale` inexistants)
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   * @throws ConflictException (409) si `code` existe déjà
   */
  @Post()
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Créer un pays (admin plateforme)',
    description:
      'Crée un nouveau pays. Défauts : `isCemac/isOhada/isEnabled = ' +
      'false` — un `PATCH` explicite est requis pour l’activer. ' +
      'Requiert un rôle plateforme actif.',
  })
  @ApiBody({ type: CreateCountryRequest })
  @ApiResponse({ status: 201, type: CountryResponse })
  @ApiResponse({ status: 400, description: 'Body invalide ou FK invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 409, description: 'Code pays déjà existant' })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateCountrySchema))
    body: CreateCountryDto,
  ): Promise<CountryResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:code — mise à jour (PlatformRoleGuard local)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Met à jour partiellement un pays (patch).
   *
   * ⚠️ **`code` immuable** — exclu de `UpdateCountrySchema`. Pour
   *    changer de code, supprimer + recréer.
   *
   * @throws BadRequestException (400) si le body est invalide
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   * @throws NotFoundException (404) si le code n'existe pas
   */
  @Patch(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @ApiOperation({
    summary: 'Mettre à jour un pays (admin plateforme)',
    description:
      'Met à jour partiellement un pays. Le `code` est immuable. ' +
      'Requiert un rôle plateforme actif.',
  })
  @ApiParam({ name: 'code', format: 'ISO 3166-1 alpha-2', example: 'CM' })
  @ApiBody({ type: UpdateCountryRequest })
  @ApiResponse({ status: 200, type: CountryResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Pays introuvable' })
  async update(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
    @Body(new ZodValidationPipe(UpdateCountrySchema))
    body: UpdateCountryDto,
  ): Promise<CountryResponse> {
    return this.svc.update(ctx, code, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /:code — suppression (PlatformRoleGuard local, 204)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Supprime définitivement un pays.
   *
   * ⚠️ **204 No Content** — pas de body (le service retourne `void`).
   *
   * ⚠️ **FK bloquante** — si le pays est référencé (organisations,
   *    exchange_rates, users, business_parties, tax_authorities,
   *    identifier_schemes) → 409 Conflict.
   *
   * @throws ForbiddenException (403) si l'appelant n'est pas admin
   *         plateforme
   * @throws NotFoundException (404) si le code n'existe pas
   * @throws ConflictException (409) si le pays est référencé
   */
  @Delete(':code')
  @UseGuards(PlatformRoleGuard)
  @RequirePermission('platform.manage_references')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un pays (admin plateforme)',
    description:
      'Supprime définitivement un pays. Échoue (409) si le pays est ' +
      'référencé par une organisation, un taux de change, un tiers, ' +
      'etc. Pour « retirer » un pays d’usage, préférer ' +
      '`PATCH { isEnabled: false }`.',
  })
  @ApiParam({ name: 'code', format: 'ISO 3166-1 alpha-2', example: 'GA' })
  @ApiResponse({ status: 204, description: 'Pays supprimé' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Rôle plateforme actif requis',
  })
  @ApiResponse({ status: 404, description: 'Pays introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Pays référencé par une autre table',
  })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('code') code: string,
  ): Promise<void> {
    return this.svc.delete(ctx, code);
  }
}
