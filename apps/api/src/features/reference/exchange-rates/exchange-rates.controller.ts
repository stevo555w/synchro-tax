/**
 * Rôle : Contrôleur HTTP du référentiel `exchange_rates` sous
 * `reference/exchange-rates` — préfixe `v1` posé par `main.ts`.
 *
 * ⚠️ **Table APPEND-ONLY STRICTE** — pas d'endpoints CRUD d'écriture
 *    (`POST` / `PATCH` / `DELETE`). Le trigger
 *    `exchange_rates_append_only` rejette UPDATE et DELETE en DB. Les
 *    INSERT passent **exclusivement** par `SyncExchangeRatesUseCase`
 *    (worker cron, Vague 7) — PAS d'endpoint HTTP pour l'insert.
 *
 * ⚠️ **5 endpoints exposés** :
 *    - `GET /` — liste paginée (via `svc.list`, HTTP-facing)
 *    - `GET /:id` — détail en lecture seule (via `svc.getById`)
 *    - `GET /pairs` — paires disponibles à une date (via
 *      `svc.listAvailablePairs`)
 *    - `GET /rate` — taux spécifique `?base=X&quote=Y&date=D` (via
 *      `svc.getRate`, HTTP-facing)
 *    - `POST /convert` — conversion de montant (via
 *      `ConvertAmountUseCase`)
 *
 * ⚠️ **`POST /convert`** — pas un CRUD au sens REST strict :
 *    pure fonction (lecture + multiplication). Retourne
 *    `ConvertAmountResponse` avec `{ amount, from, to, rate,
 *    rateDate, converted, rateSource, isFixed }`. **`@HttpCode(200)`**
 *    — pas de ressource créée côté serveur.
 *
 * ⚠️ **Ordre routes CRITIQUE** — les routes statiques (`pairs`, `rate`,
 *    `convert`) sont déclarées avant `GET /:id` pour éviter qu'elles
 *    soient interprétées comme un UUID.
 *
 * ⚠️ **`GET /rate` — défaut date** : si `date` absent dans la query,
 *    le contrôleur utilise `today` (UTC). Le service retourne le taux
 *    le plus récent ≤ date (fallback « dernier taux connu »).
 *
 * ⚠️ **Pas de `@Public()`** — les taux de change ne sont PAS
 *    nécessaires avant login (contrairement aux pays/devises/locales
 *    `enabled`). SessionGuard global suffit.
 *
 * ⚠️ **Pas d'endpoint `sync`** — voir Vague 5bis (contrôleur admin
 *    plateforme séparé, optionnel). Le worker cron est la voie
 *    recommandée.
 *
 * Dépend de :
 *   - `./exchange-rates.service.ts` (`list`, `getById`,
 *     `listAvailablePairs`, `getRate`)
 *   - `../use-cases/convert-amount.use-case.ts` (`execute`)
 *   - `./exchange-rates.dto.ts`
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `exchange_rates` (via service + use-case).
 *
 * Migrations d'origine : `0004_reference_data`,
 *   `0011_row_level_security`, `0015_integration_routing`
 */

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Param,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';

import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { ConvertAmountUseCase } from '../use-cases/convert-amount.use-case';
import {
  AvailableExchangeRatePairDto,
  ConvertAmountRequest,
  ConvertAmountResponse,
  ConvertAmountSchema,
  ExchangeRateResponse,
  GetRateQueryDto,
  GetRateQuerySchema,
  ListAvailableExchangeRatePairsQueryDto,
  ListAvailableExchangeRatePairsQuerySchema,
  ListExchangeRatesQueryDto,
  ListExchangeRatesQuerySchema,
  ListExchangeRatesResponseDto,
  type ConvertAmountDto,
  type GetRateQuery,
  type ListAvailableExchangeRatePairsQuery,
  type ListExchangeRatesQuery,
} from './exchange-rates.dto';
import { ExchangeRatesService } from './exchange-rates.service';

/**
 * Contrôleur HTTP du référentiel `exchange_rates`.
 *
 * **Append-only strict** — 3 endpoints de lecture/calcul, aucun CRUD
 * d'écriture (les INSERT passent par le worker sync Vague 7).
 */
@ApiTags('reference/exchange-rates')
@ApiCookieAuth('sessionCookie')
@Controller('reference/exchange-rates')
export class ExchangeRatesController {
  constructor(
    private readonly svc: ExchangeRatesService,
    private readonly convertAmount: ConvertAmountUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  @Get()
  @ApiOperation({
    summary: 'Liste paginée des taux de change',
    description:
      'Retourne les taux avec filtres `baseCurrency`, `quoteCurrency`, ' +
      '`rateDateFrom`, `rateDateTo`, `source`. Pagination keyset ' +
      'opaque base64url, tri `rateDate DESC, id DESC`.',
  })
  @ApiQuery({ type: ListExchangeRatesQueryDto })
  @ApiResponse({ status: 200, type: ListExchangeRatesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListExchangeRatesQuerySchema))
    query: ListExchangeRatesQuery,
  ): Promise<ListExchangeRatesResponseDto> {
    return this.svc.list(ctx, query);
  }

  @Get('pairs')
  @ApiOperation({
    summary: 'Paires de devises convertibles à une date donnée',
    description:
      'Retourne les paires directes et celles convertibles via EUR, ' +
      'en utilisant les taux les plus récents dont la date est ≤ à la date demandée.',
  })
  @ApiQuery({ type: ListAvailableExchangeRatePairsQueryDto })
  @ApiResponse({ status: 200, type: [AvailableExchangeRatePairDto] })
  @ApiResponse({ status: 400, description: 'Date invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  async listAvailablePairs(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListAvailableExchangeRatePairsQuerySchema))
    query: ListAvailableExchangeRatePairsQuery,
  ): Promise<AvailableExchangeRatePairDto[]> {
    return this.svc.listAvailablePairs(ctx, query.date ?? todayIso());
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /rate — taux spécifique (AVANT /convert, convention)
  // ══════════════════════════════════════════════════════════════════════════

  @Get('rate')
  @ApiOperation({
    summary: 'Taux de change spécifique (paire + date)',
    description:
      'Retourne le taux le plus récent ≤ `date` pour la paire ' +
      '`base → quote`. Utilise le fallback « dernier taux connu » — un ' +
      'taux publié il y a 3 jours reste valide tant qu’aucun nouveau ' +
      'n’est publié. 404 si aucun taux n’existe à cette date ou avant.',
  })
  @ApiQuery({ type: GetRateQueryDto })
  @ApiResponse({
    status: 200,
    type: ExchangeRateResponse,
    description: 'Taux le plus récent ≤ date',
  })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 404,
    description: 'Aucun taux pour cette paire à cette date ou avant',
  })
  async getRate(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(GetRateQuerySchema))
    query: GetRateQuery,
  ): Promise<ExchangeRateResponse> {
    const date = query.date ?? todayIso();
    return this.svc.getRate(ctx, query.base, query.quote, date);
  }

  /**
   * GET /:id — read one immutable exchange-rate record by UUID.
   *
   * This endpoint exposes the same read-only record shape as the list and
   * deliberately adds no mutation capability.
   *
   * @param ctx Authenticated request context.
   * @param id UUID primary key of the rate.
   * @returns The requested exchange-rate record.
   */
  @Get(':id')
  @ApiOperation({
    summary: 'Détail d’un taux de change immuable',
    description:
      'Retourne une ligne de taux par UUID. Les taux restent append-only; ' +
      'aucun endpoint de modification ou de suppression n’est exposé.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ExchangeRateResponse })
  @ApiResponse({ status: 400, description: 'UUID invalide.' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée.' })
  @ApiResponse({ status: 404, description: 'Taux introuvable.' })
  async getById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<ExchangeRateResponse> {
    return this.svc.getById(ctx, id);
  }

  /**
   * POST /convert — conversion avec gate de souscription.
   *
   * ⚠️ **Gate** :
   *    - `rateSource = 'fixed_parity'` → 200 (gratuit)
   *    - `rateSource = null` (same-currency) → 200 (gratuit)
   *    - `rateSource ∈ {'central_bank','provider','manual'}` → 403 si
   *      aucune souscription active ne couvre `fx.rates.fetch`
   *
   * @throws ForbiddenException (403) `reference.fx_subscription_required`
   */
  @Post('convert')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Convertir un montant (gate souscription sur taux non-fixes)',
    description:
      'Convertit `amount` de `from` vers `to`. **Les conversions à ' +
      'parité fixe (ex. EUR→XAF) sont gratuites.** Les taux provenant ' +
      'de banques centrales / providers / saisie manuelle nécessitent ' +
      'une souscription active à un plan dont les capacités incluent ' +
      '`fx.rates.fetch` — 403 sinon.',
  })
  @ApiBody({ type: ConvertAmountRequest })
  @ApiResponse({ status: 200, type: ConvertAmountResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description:
      'Souscription FX absente (taux non-fixe demandé sans ' +
      '`fx.rates.fetch` actif)',
  })
  @ApiResponse({
    status: 404,
    description: 'Devise inconnue OU aucun taux (ni direct, ni pivot)',
  })
  async convert(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(ConvertAmountSchema))
    body: ConvertAmountDto,
  ): Promise<ConvertAmountResponse> {
    return this.convertAmount.execute(ctx, body);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════════════════════════════════════

/** Retourne la date du jour au format ISO (YYYY-MM-DD, UTC). */
function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}
