/**
 * Rôle : Contrôleur HTTP des périodes comptables — sous
 * `/v1/accounting/periods`. Le préfixe `v1` est posé par `main.ts`.
 *
 * ⚠️ **Route org-scoped sans `:organizationId` dans le path** — le
 *    contexte org est posé par `SessionGuard` (depuis
 *    `user_sessions.organization_id`).
 *
 * ⚠️ **Deux collaborateurs injectés** :
 *    - `AccountingPeriodsService` (lecture + create)
 *    - `ClosePeriodUseCase` (transition `open → closed` — Vague 3)
 *
 * ⚠️ **Permissions** (seed : `accounting.*` ×5) :
 *    - `GET /`, `GET /:id` → `ACCOUNTING_PERMISSIONS.ACCOUNTING_READ`
 *    - `POST /` → `ACCOUNTING_PERMISSIONS.ACCOUNTING_WRITE`
 *    - `POST /:id/close` → `ACCOUNTING_PERMISSIONS.ACCOUNTING_CLOSE_PERIOD`
 *
 * ⚠️ **`POST /:id/close` — pas de body** — la clôture utilise
 *    `ctx.userId` comme `closedBy` et déclenche la cascade
 *    fiscal-year + l'audit via `ClosePeriodUseCase`.
 *
 * ⚠️ **Aucune route statique** (pas de `/dashboard`, `/enabled`, etc.)
 *    — l'ordre des routes est donc sans impact (mais si une route
 *    statique est ajoutée plus tard, elle devra être déclarée AVANT
 *    `:id`).
 *
 * ⚠️ **`POST /` — pré-check overlap** — le service pré-check
 *    `findOverlapping()` pour un 409 `accounting_periods.overlapping`
 *    lisible ; l'EXCLUDE `23P01` reste le filet de sécurité en cas de
 *    course.
 *
 * Dépend de :
 *   - `./accounting-periods.service.ts`
 *   - `../use-cases/close-period.use-case.ts`
 *   - `./accounting-periods.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../accounting.permissions.ts` (`ACCOUNTING_PERMISSIONS`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées :
 *   - `accounting_periods` (via service + use-case)
 *   - `accounting_entries`, `fiscal_years`, `users`, `audit_events`
 *     (via `ClosePeriodUseCase`)
 *
 * Migrations d'origine :
 *   - `0004_accounting`
 *   - `0011_row_level_security`
 */

import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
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
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { ACCOUNTING_PERMISSIONS } from '../accounting.permissions';
import { ClosePeriodUseCase } from '../use-cases/close-period.use-case';
import {
  AccountingPeriodResponse,
  CreateAccountingPeriodRequest,
  CreateAccountingPeriodSchema,
  ListAccountingPeriodsQueryDto,
  ListAccountingPeriodsQuerySchema,
  ListAccountingPeriodsResponseDto,
  type CreateAccountingPeriodDto,
  type ListAccountingPeriodsQuery,
} from './accounting-periods.dto';
import { AccountingPeriodsService } from './accounting-periods.service';

/**
 * Contrôleur HTTP des périodes comptables.
 *
 * Routes :
 *   - GET    /v1/accounting/periods               — liste paginée
 *   - GET    /v1/accounting/periods/:id           — détail
 *   - POST   /v1/accounting/periods               — création (`open`)
 *   - POST   /v1/accounting/periods/:id/close     — clôture (`open → closed`)
 */
@ApiTags('accounting/periods')
@ApiCookieAuth('sessionCookie')
@Controller('accounting/periods')
export class AccountingPeriodsController {
  constructor(
    private readonly svc: AccountingPeriodsService,
    private readonly closePeriod: ClosePeriodUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/periods — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des périodes de l'organisation courante.
   *
   * Filtre : `status` (`open` / `closed`). Tri : `periodFrom DESC,
   * id DESC` (les plus récentes en premier). Curseur opaque base64url.
   */
  @Get()
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Liste paginée des périodes comptables',
    description:
      'Retourne les périodes de l’organisation courante avec filtre ' +
      '`status` et pagination keyset. Tri : `periodFrom DESC, id DESC`.',
  })
  @ApiQuery({ type: ListAccountingPeriodsQueryDto })
  @ApiResponse({ status: 200, type: ListAccountingPeriodsResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.read` absente',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListAccountingPeriodsQuerySchema))
    query: ListAccountingPeriodsQuery,
  ): Promise<ListAccountingPeriodsResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/periods/:id — détail
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne le détail d'une période par son UUID.
   */
  @Get(':id')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Détail d’une période comptable',
    description:
      'Retourne la période identifiée par `:id` (bornes inclusives, ' +
      'status, closedAt, closedBy).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AccountingPeriodResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.read` absente',
  })
  @ApiResponse({ status: 404, description: 'Période introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountingPeriodResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/accounting/periods — création
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle période (`open`) dans l'organisation courante.
   *
   * ⚠️ **Bornes INCLUSIVES** — `periodFrom`/`periodTo` sont traités
   *    comme inclusifs ; le repo convertit en `daterange` `[from,
   *    to+1j)`.
   *
   * ⚠️ **Overlap** — 409 `accounting_periods.overlapping` si une
   *    période existante (open ou closed) chevauche.
   */
  @Post()
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Créer une période comptable',
    description:
      'Ajoute une période `open` (bornes INCLUSIVES). Chevauchement → ' +
      '409. Le `status` est forcé à `open` (la clôture passe par ' +
      '`POST /:id/close`).',
  })
  @ApiBody({ type: CreateAccountingPeriodRequest })
  @ApiResponse({ status: 201, type: AccountingPeriodResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.write` absente',
  })
  @ApiResponse({
    status: 409,
    description: 'Chevauchement avec une période existante',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateAccountingPeriodSchema))
    body: CreateAccountingPeriodDto,
  ): Promise<AccountingPeriodResponse> {
    return this.svc.create(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/accounting/periods/:id/close — clôture
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Clôture une période (`open → closed`).
   *
   * ⚠️ **Terminal** — un `closed` ne peut pas être rouvert (V1). Une
   *    nouvelle période doit être créée pour les dates suivantes.
   *
   * ⚠️ **Pré-requis** — aucune écriture `draft` dans la plage. Sinon
   *    409 `accounting_periods.has_draft_entries`.
   *
   * ⚠️ **Cascade fiscal-year** — si la période correspond exactement à
   *    un exercice fiscal (`fiscal_years.period`), toutes les autres
   *    périodes `open` de ce même exercice sont clôturées
   *    automatiquement. Sinon skip.
   *
   * ⚠️ **Pas de body** — `closedBy = ctx.userId`.
   */
  @Post(':id/close')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_CLOSE_PERIOD)
  @ApiOperation({
    summary: 'Clôturer une période (open → closed)',
    description:
      'Transition terminale open → closed. Refusée (409) si des ' +
      'écritures draft existent dans la plage. Cascade fiscal-year si ' +
      'la période correspond à un exercice complet. Pas de body.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AccountingPeriodResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.close_period` absente',
  })
  @ApiResponse({ status: 404, description: 'Période introuvable' })
  @ApiResponse({
    status: 409,
    description:
      'Période déjà clôturée, écritures draft dans la plage, ou race ' +
      'concurrente',
  })
  async close(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountingPeriodResponse> {
    return this.closePeriod.execute(ctx, id);
  }
}
