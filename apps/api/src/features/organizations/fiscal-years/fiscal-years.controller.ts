/**
 * Rôle : Contrôleur HTTP d'administration des exercices fiscaux d'une
 * organisation, sous `organizations/:organizationId/fiscal-years` — le
 * préfixe `v1` est posé par `main.ts`.
 *
 * Routes effectives :
 *   - `GET  /v1/organizations/:organizationId/fiscal-years`                          → liste paginée
 *   - `POST /v1/organizations/:organizationId/fiscal-years`                          → ouverture
 *   - `POST /v1/organizations/:organizationId/fiscal-years/:fiscalYearId/close`      → clôture
 *
 * ⚠️ **Contrôleur org-scoped** — les 3 guards globaux s'appliquent :
 *    - `SessionGuard` → pose `ctx.userId` + `ctx.user`
 *    - `OrganizationGuard` → résout `:organizationId`, pose
 *      `ctx.organizationId` + `ctx.organizationIds` + `ctx.membershipId`
 *    - `PermissionsGuard` → vérifie `@RequirePermission(...)` via
 *      `v_user_effective_permissions`
 *    Aucun `@UseGuards` local — les 3 guards sont `APP_GUARD`.
 *
 * ⚠️ **Pas de `PATCH`** — un exercice fiscal est **immuable une fois
 *    créé**. Correction = écriture comptable tracée (module accounting),
 *    **pas** une modification de la ligne fiscale. Seuls `open` (POST)
 *    et `close` (POST /:id/close) existent.
 *
 * ⚠️ **Chevauchement de périodes** :
 *    - Pré-check **applicatif** dans `FiscalYearsService.create` via
 *      `repo.findOverlapping` → **409** avec message clair
 *      (`fiscal_years.overlap`) incluant l'exercice en conflit
 *    - Filet de sécurité **DB** : contrainte EXCLUDE gist
 *      `fiscal_years_no_overlap` → SQLSTATE 23P01 → 409 via
 *      `ProblemDetailsFilter` (race condition entre deux INSERT
 *      concurrents)
 *
 * ⚠️ **Clôture terminale** : `closed` est **terminal** — pas de
 *    réouverture. Un `close` sur un exercice déjà clôturé retourne
 *    `null` côté repo → **404** (`fiscal_years.not_found`) — on ne
 *    révèle pas l'état à un appelant non autorisé.
 *
 * ⚠️ **Permissions** :
 *    - `GET /` → `ORGANIZATION_READ` (lecture configuration)
 *    - `POST /` (open) → `FISCAL_YEARS_CLOSE` (= `accounting.close_period`)
 *      — ouvrir un exercice active la comptabilisation sur cette
 *      période, opération sensible au même titre que la clôture
 *    - `POST /:id/close` → `FISCAL_YEARS_CLOSE` (idem)
 *
 * ⚠️ **Format `period`** : `daterange` PostgreSQL sérialisé en
 *    `{ from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }` avec **`to` exclusif**.
 *    Exemple : `{ from: '2026-01-01', to: '2027-01-01' }` couvre
 *    l'année calendaire 2026 complète. Validé par
 *    `FiscalYearPeriodSchema` (refine `to > from`).
 *
 * ⚠️ **Deux collaborateurs** :
 *    - `FiscalYearsService.list` — lecture pure (pagination keyset)
 *    - `OpenCloseFiscalYearUseCase.open` / `.close` — écritures
 *      (défense en profondeur : `orgs.findById` pour vérifier que
 *      l'org n'est pas fermée entre deux requêtes, pré-check
 *      chevauchement, etc.)
 *
 * Dépend de :
 *   - `./fiscal-years.service.ts` (`list`)
 *   - `../use-cases/open-close-fiscal-year.use-case.ts` (`open`, `close`)
 *   - `./fiscal-years.dto.ts` (schémas Zod + classes OpenAPI)
 *   - `../organizations.permissions.ts` (constantes)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `fiscal_years` (via service + use-case),
 *   `organizations` (via use-case `open` — vérif `closed_at`).
 *
 * Migrations d'origine :
 *   - `0013_cemac_multicountry`
 *   - `0024_organization_marketplace` (RLS `closed_at IS NULL`)
 */

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
import { ORGANIZATIONS_PERMISSIONS } from '../organizations.permissions';
import { OpenCloseFiscalYearUseCase } from '../use-cases/open-close-fiscal-year.use-case';
import {
  CloseFiscalYearRequest,
  CloseFiscalYearSchema,
  CreateFiscalYearRequest,
  CreateFiscalYearSchema,
  FiscalYearResponse,
  ListFiscalYearsQueryDto,
  ListFiscalYearsQuerySchema,
  ListFiscalYearsResponseDto,
  type CloseFiscalYearDto,
  type CreateFiscalYearDto,
  type ListFiscalYearsQuery,
} from './fiscal-years.dto';
import { FiscalYearsService } from './fiscal-years.service';

/**
 * Contrôleur HTTP des exercices fiscaux (org-scoped).
 *
 * Toutes les routes exigent une session valide + appartenance à
 * l'organisation + une permission.
 */
@ApiTags('organizations/fiscal-years')
@ApiCookieAuth('sessionCookie')
@Controller('organizations/:organizationId/fiscal-years')
export class FiscalYearsController {
  constructor(
    private readonly svc: FiscalYearsService,
    private readonly openClose: OpenCloseFiscalYearUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET / — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des exercices fiscaux de l'organisation courante.
   *
   * Filtres (`ListFiscalYearsQuerySchema`) :
   *   - `status` (`open` | `closed`) — absent = tous les exercices
   *   - `cursor` / `limit` (pagination keyset, tri `created_at DESC, id DESC`)
   *
   * @param ctx   Contexte org-scoped posé par `OrganizationGuard`
   * @param query Filtres validés par `ZodValidationPipe`
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   *
   * @throws BadRequestException (400) si la query est invalide
   * @throws NotFoundException (404) si l'org est hors périmètre RLS
   */
  @Get()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Liste paginée des exercices fiscaux',
    description:
      'Retourne les exercices fiscaux de l’organisation avec filtres ' +
      '(`status`) et pagination par curseur. Les exercices les plus ' +
      'récents en tête.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiQuery({ type: ListFiscalYearsQueryDto })
  @ApiResponse({ status: 200, type: ListFiscalYearsResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `organization.read` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou hors périmètre',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListFiscalYearsQuerySchema))
    query: ListFiscalYearsQuery,
  ): Promise<ListFiscalYearsResponseDto> {
    return this.svc.list(ctx, query);
  }

  /**
   * Détail d'un **exercice fiscal** de l'organisation courante.
   *
   * @throws `NotFoundException` (404, `fiscal_years.not_found`).
   */
  @Get(':fiscalYearId')
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.ORGANIZATION_READ)
  @ApiOperation({
    summary: 'Détail d’un exercice fiscal',
    description:
      'Retourne un exercice fiscal avec ses bornes [from, to) et son ' +
      'statut. Réservé à `organization.read`.',
  })
  @ApiParam({ name: 'fiscalYearId', format: 'uuid' })
  @ApiResponse({ status: 200, type: FiscalYearResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission organization.read requise',
  })
  @ApiResponse({
    status: 404,
    description: 'Exercice fiscal introuvable ou hors organisation',
  })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('fiscalYearId', ParseUUIDPipe) fiscalYearId: string,
  ): Promise<FiscalYearResponse> {
    return this.svc.findById(ctx, fiscalYearId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST / — ouverture d'un exercice fiscal
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Ouvre un nouvel exercice fiscal (`status='open'`).
   *
   * L'exercice est créé avec :
   *   - `label` (texte libre, 1–40 chars — ex. `2026`, `Exercice 2026-2027`)
   *   - `period` (`[from, to)` — `to` **exclusif**)
   *   - `status='open'` (défaut DB)
   *
   * ⚠️ **Pré-check chevauchement** : la use-case appelle
   *    `repo.findOverlapping` AVANT l'INSERT. Un chevauchement avec un
   *    exercice existant retourne **409** avec un message clair
   *    (`fiscal_years.overlap`) incluant le label et la période de
   *    l'exercice en conflit. La contrainte EXCLUDE DB
   *    `fiscal_years_no_overlap` rattrape les races (SQLSTATE 23P01 →
   *    409 via `ProblemDetailsFilter`).
   *
   * ⚠️ **Défense `orgs.findById`** : la use-case vérifie
   *    explicitement que l'org existe et n'est pas fermée
   *    (`closed_at IS NULL`) — double sécurité avec la RLS qui filtre
   *    déjà les orgs fermées (0024).
   *
   * ⚠️ **201 Created** (défaut POST) — création d'une ressource.
   *
   * @param ctx  Contexte org-scoped posé par `OrganizationGuard`
   * @param body Champs validés par `ZodValidationPipe`
   * @returns Le DTO de l'exercice créé (`status='open'`)
   *
   * @throws BadRequestException (400) si le body est invalide
   *         (label vide, période `to ≤ from`, etc.)
   * @throws NotFoundException (404) si l'org est introuvable ou fermée
   * @throws ConflictException (409) si la période chevauche un exercice
   *         existant
   */
  @Post()
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.FISCAL_YEARS_CLOSE)
  @ApiOperation({
    summary: 'Ouvrir un exercice fiscal',
    description:
      'Crée un exercice fiscal en statut `open`. La période (`to` ' +
      'exclusif) ne doit chevaucher aucun exercice existant pour cette ' +
      'organisation — sinon 409 avec le label de l’exercice en conflit.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiBody({ type: CreateFiscalYearRequest })
  @ApiResponse({
    status: 201,
    type: FiscalYearResponse,
    description: 'Exercice fiscal créé (status=open)',
  })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.close_period` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Organisation introuvable ou fermée',
  })
  @ApiResponse({
    status: 409,
    description: 'Chevauchement avec un exercice existant',
  })
  async open(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateFiscalYearSchema))
    body: CreateFiscalYearDto,
  ): Promise<FiscalYearResponse> {
    return this.openClose.open(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /:fiscalYearId/close — clôture
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Clôture un exercice fiscal (`status='open' → 'closed'`).
   *
   * L'UPDATE pose `closed_at = now()` + `closed_by = ctx.userId`
   * ensemble (CHECK DB `fiscal_years_closure`). Le `note` optionnel
   * est **journalisé dans `audit_events.metadata`** par
   * `AuditInterceptor` (pas de colonne dédiée en base).
   *
   * ⚠️ **Terminal** — pas de réouverture. Un second `close` sur le
   *    même exercice retourne `null` côté repo → **404**
   *    (`fiscal_years.not_found`) — on ne révèle pas l'état à un
   *    appelant non autorisé.
   *
   * ⚠️ **`@HttpCode(200)`** : c'est une **transition d'état**, pas une
   *    création de ressource. Un 201 par défaut serait trompeur (le
   *    frontend afficherait « nouvelle ressource créée » au lieu de
   *    « mise à jour »).
   *
   * ⚠️ **Après clôture** : plus aucune écriture comptable ne peut être
   *    passée sur cette période. Les corrections passent par une
   *    **écriture comptable tracée** dans la période suivante (module
   *    accounting).
   *
   * @param ctx          Contexte org-scoped posé par `OrganizationGuard`
   * @param fiscalYearId UUID de l'exercice à clôturer (path param)
   * @param body         `note?` — journalisé mais pas persisté
   * @returns Le DTO de l'exercice clôturé (`status='closed'`)
   *
   * @throws BadRequestException (400) si le body est invalide
   *         (`note` > 500 chars)
   * @throws NotFoundException (404) si l'exercice est introuvable,
   *         déjà clôturé, ou hors périmètre RLS
   * @throws InternalServerErrorException (500) si `ctx.userId` null
   *         (SessionGuard manquant — bug de câblage)
   */
  @Post(':fiscalYearId/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(ORGANIZATIONS_PERMISSIONS.FISCAL_YEARS_CLOSE)
  @ApiOperation({
    summary: 'Clôturer un exercice fiscal',
    description:
      'Passe le statut `open → closed` de manière terminale. Pose ' +
      '`closed_at` + `closed_by` ensemble (trigger DB). Aucune ' +
      'réouverture n’est supportée. Le motif `note` est journalisé ' +
      'dans `audit_events` mais non persisté en base.',
  })
  @ApiParam({ name: 'organizationId', format: 'uuid' })
  @ApiParam({ name: 'fiscalYearId', format: 'uuid' })
  @ApiBody({ type: CloseFiscalYearRequest })
  @ApiResponse({
    status: 200,
    type: FiscalYearResponse,
    description: 'Exercice clôturé (status=closed)',
  })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.close_period` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Exercice introuvable ou déjà clôturé',
  })
  async close(
    @CurrentContext() ctx: RequestContext,
    @Param('fiscalYearId') fiscalYearId: string,
    @Body(new ZodValidationPipe(CloseFiscalYearSchema))
    body: CloseFiscalYearDto,
  ): Promise<FiscalYearResponse> {
    return this.openClose.close(ctx, fiscalYearId, body);
  }
}
