/**
 * Rôle : Contrôleur HTTP des écritures comptables — sous
 * `/v1/accounting/entries`. Le préfixe `v1` est posé par `main.ts`.
 *
 * ⚠️ **Route org-scoped sans `:organizationId` dans le path** — le
 *    contexte org est posé par `SessionGuard` (depuis `user_sessions.
 *    organization_id`). Le client qui veut consulter une autre org
 *    doit switcher de session (login sur le slug correspondant).
 *
 * ⚠️ **Deux collaborateurs injectés** :
 *    - `AccountingEntriesService` (lecture seule : `findById` + `list`)
 *    - **6 use-cases** (mutations + agrégats) :
 *        - `RecordEntryUseCase`     → POST / (création draft)
 *        - `ValidateEntryUseCase`   → POST /:id/validate
 *        - `CorrectEntryUseCase`    → POST /:id/correct
 *        - `CancelEntryUseCase`     → POST /:id/cancel
 *        - `DashboardSummaryUseCase`→ GET /dashboard
 *        - `DetectDuplicatesUseCase`→ GET /duplicates
 *    Chaque use-case orchestre les transactions multi-tables
 *    (conversion FX, séquence, audit). Le contrôleur est un simple
 *    passe-plat — AUCUNE logique métier.
 *
 * ⚠️ **ORDRE CRITIQUE des routes** : `GET /dashboard` et
 *    `GET /duplicates` **DOIVENT** être déclarés **AVANT** `GET /:id`
 *    — sinon `dashboard` et `duplicates` seraient interprétés comme
 *    des `:id` valides (chemins dynamiques) et la route statique
 *    serait inaccessible (le router NestJS matche dans l'ordre de
 *    déclaration).
 *
 * ⚠️ **Permissions** (seed : `accounting.*` ×5) :
 *    - `GET /`, `GET /:id`, `GET /dashboard`, `GET /duplicates`
 *      → `ACCOUNTING_PERMISSIONS.ACCOUNTING_READ`
 *    - `POST /` → `ACCOUNTING_PERMISSIONS.ACCOUNTING_WRITE`
 *    - `POST /:id/validate` → `ACCOUNTING_PERMISSIONS.ACCOUNTING_VALIDATE`
 *    - `POST /:id/correct` → `ACCOUNTING_PERMISSIONS.ACCOUNTING_CORRECT`
 *    - `POST /:id/cancel`  → `ACCOUNTING_PERMISSIONS.ACCOUNTING_CORRECT`
 *
 * ⚠️ **`POST /:id/validate` — body vide** — la validation utilise
 *    `ctx.userId` comme `validatedBy`. Pas de body (ou `{}`). Le
 *    `ValidateAccountingEntrySchema` existe uniquement pour la
 *    cohérence OpenAPI (`z.object({}).strict()`).
 *
 * ⚠️ **`POST /:id/correct` — idempotence NON garantie** — chaque
 *    appel crée une NOUVELLE corrective. Un double-click crée deux
 *    correctives (cf. dette technique documentée dans
 *    `CorrectEntryUseCase`). Le client doit désactiver le bouton
 *    pendant la requête.
 *
 * ⚠️ **`GET /dashboard` — `periodFrom` / `periodTo` requis** — la
 *    balance comptable (`v_trial_balance`) est un snapshot as-of-now
 *    (non filtré par période) ; seul le cashflow est filtré. Détail
 *    dans la JSDoc de `DashboardSummaryUseCase`.
 *
 * ⚠️ **`GET /duplicates` — `minOccurrences` optionnel (défaut 2)** —
 *    filtre les clusters dont la taille est ≥ `minOccurrences`. Un
 *    cluster de 2 est la forme la plus simple (paire suspecte).
 *
 * ⚠️ **`@Body` / `@Query` — validation par `ZodValidationPipe`** —
 *    chaque schéma Zod est importé du DTO ou du use-case et branché
 *    sur le pipe. `class-validator` (`@IsString` etc.) est
 *    **documentation OpenAPI uniquement** — la source de vérité
 *    runtime est le schéma Zod.
 *
 * Dépend de :
 *   - `./accounting-entries.service.ts` (lecture)
 *   - `../use-cases/record-entry.use-case.ts`
 *   - `../use-cases/validate-entry.use-case.ts`
 *   - `../use-cases/correct-entry.use-case.ts`
 *   - `../use-cases/cancel-entry.use-case.ts`
 *   - `../use-cases/dashboard-summary.use-case.ts`
 *   - `../use-cases/detect-duplicates.use-case.ts`
 *   - `./accounting-entries.dto.ts` (schémas + classes OpenAPI)
 *   - `../accounting.permissions.ts` (`ACCOUNTING_PERMISSIONS`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *   - `apps/api/src/common/decorators/require-permission.decorator.ts`
 *   - `apps/api/src/common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées :
 *   - `accounting_entries` (via service + use-cases)
 *   - `accounting_categories`, `document_sequences`, `exchange_rates`,
 *     `users`, `organizations`, `audit_events` (via use-cases)
 *
 * Migrations d'origine :
 *   - `0002_identity`, `0004_accounting`, `0011_row_level_security`
 *   - `0016_accounting_views`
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
import { CancelEntryUseCase } from '../use-cases/cancel-entry.use-case';
import { CorrectEntryUseCase } from '../use-cases/correct-entry.use-case';
import {
  DashboardSummaryUseCase,
  DashboardSummaryQuerySchema,
  type DashboardSummaryQuery,
  type DashboardSummaryResponse,
} from '../use-cases/dashboard-summary.use-case';
import { DetectDuplicatesUseCase } from '../use-cases/detect-duplicates.use-case';
import { RecordEntryUseCase } from '../use-cases/record-entry.use-case';
import { ValidateEntryUseCase } from '../use-cases/validate-entry.use-case';
import {
  AccountingEntryResponse,
  CancelAccountingEntryRequest,
  CancelAccountingEntrySchema,
  CorrectAccountingEntryRequest,
  CorrectAccountingEntrySchema,
  CreateAccountingEntryRequest,
  CreateAccountingEntrySchema,
  DashboardSummaryResponseDto,
  DetectDuplicatesQuerySchema,
  DetectDuplicatesResponseDto,
  ListAccountingEntriesQueryDto,
  ListAccountingEntriesQuerySchema,
  ListAccountingEntriesResponseDto,
  type CancelAccountingEntryDto,
  type CorrectAccountingEntryDto,
  type CreateAccountingEntryDto,
  type ListAccountingEntriesQuery,
  type DetectDuplicatesQuery,
} from './accounting-entries.dto';
import { AccountingEntriesService } from './accounting-entries.service';

/**
 * Contrôleur HTTP des écritures comptables.
 *
 * Routes (ordre critique — statiques AVANT dynamiques) :
 *   - GET    /v1/accounting/entries               — liste paginée
 *   - GET    /v1/accounting/entries/dashboard     — agrégat cashflow + balance
 *   - GET    /v1/accounting/entries/duplicates    — détection de doublons
 *   - GET    /v1/accounting/entries/:id           — détail
 *   - POST   /v1/accounting/entries               — création (draft)
 *   - POST   /v1/accounting/entries/:id/validate  — validation (draft → validated)
 *   - POST   /v1/accounting/entries/:id/correct   — correction (validated → corrected)
 *   - POST   /v1/accounting/entries/:id/cancel    — annulation (validated|corrected → cancelled)
 */
@ApiTags('accounting/entries')
@ApiCookieAuth('sessionCookie')
@Controller('accounting/entries')
export class AccountingEntriesController {
  constructor(
    private readonly svc: AccountingEntriesService,
    private readonly recordEntry: RecordEntryUseCase,
    private readonly validateEntry: ValidateEntryUseCase,
    private readonly correctEntry: CorrectEntryUseCase,
    private readonly cancelEntry: CancelEntryUseCase,
    private readonly dashboardSummary: DashboardSummaryUseCase,
    private readonly detectDuplicates: DetectDuplicatesUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/entries — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des écritures de l'organisation courante.
   *
   * Filtres : `kind`, `status`, `categoryId`, `partyId`,
   * `entryDateFrom`, `entryDateTo`, `q` (ILIKE description +
   * entryNumber). Tri : `entryDate DESC, id DESC`. Curseur opaque
   * base64url.
   */
  @Get()
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Liste paginée des écritures comptables',
    description:
      'Retourne les écritures de l’organisation courante avec filtres ' +
      '(`kind`, `status`, `categoryId`, `partyId`, `entryDateFrom`, ' +
      '`entryDateTo`, `q`) et pagination keyset. Tri : `entryDate DESC, ' +
      'id DESC`.',
  })
  @ApiQuery({ type: ListAccountingEntriesQueryDto })
  @ApiResponse({ status: 200, type: ListAccountingEntriesResponseDto })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.read` absente',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListAccountingEntriesQuerySchema))
    query: ListAccountingEntriesQuery,
  ): Promise<ListAccountingEntriesResponseDto> {
    return this.svc.list(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/entries/dashboard — agrégat (AVANT :id)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Résumé du tableau de bord — cashflow mensuel + balance comptable.
   *
   * ⚠️ **`periodFrom` / `periodTo` requis** — filtrent le cashflow
   *    uniquement (la balance est un snapshot as-of-now). Voir la JSDoc
   *    de `DashboardSummaryUseCase` pour le détail.
   *
   * ⚠️ **`categoryIds` optionnel** — tableau d'UUIDs. Sérialisation
   *    HTTP : `?categoryIds=uuid1&categoryIds=uuid2` (Express
   *    par défaut) ou `?categoryIds[]=...` selon le parser.
   *
   * @throws BadRequestException (400) si query invalide
   * @throws NotFoundException (404) si user introuvable
   */
  @Get('dashboard')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Tableau de bord — cashflow + balance',
    description:
      'Agrège le cashflow mensuel (`v_monthly_cashflow`) filtré par ' +
      'période et la balance comptable (`v_trial_balance`) non filtrée ' +
      '(snapshot as-of-now).',
  })
  @ApiQuery({
    name: 'periodFrom',
    type: String,
    required: true,
    format: 'date',
    example: '2026-01-01',
    description: 'Borne basse INCLUSIVE (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'periodTo',
    type: String,
    required: true,
    format: 'date',
    example: '2026-03-31',
    description: 'Borne haute INCLUSIVE (YYYY-MM-DD)',
  })
  @ApiQuery({
    name: 'categoryIds',
    type: [String],
    required: false,
    description:
      'Filtrer le cashflow par catégories (UUIDs). Si fourni, ' +
      'utilise un SELECT custom sur accounting_entries (mirroir de la vue).',
  })
  @ApiResponse({
    status: 200,
    type: DashboardSummaryResponseDto,
    description:
      'Résumé du tableau de bord : { cashflow, trialBalance, totals }',
  })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.read` absente',
  })
  async dashboard(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(DashboardSummaryQuerySchema))
    query: DashboardSummaryQuery,
  ): Promise<DashboardSummaryResponse> {
    return this.dashboardSummary.execute(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/entries/duplicates — détection doublons (AVANT :id)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Détecte les écritures potentiellement dupliquées sur la période.
   *
   * Critère : même `(kind, amount, currency, partyId)` ET
   * `entryDate` à ±1 jour des autres entrées du cluster (clustering
   * par proximité temporelle, sans transitivité forcée).
   *
   * ⚠️ **`minOccurrences` optionnel (2–10)** — taille minimale du
   *    cluster retourné. Défaut 2 = toutes les paires.
   */
  @Get('duplicates')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Détecter les écritures potentiellement dupliquées',
    description:
      'Scanne les écritures non-annulées de la période et regroupe les ' +
      'écritures partageant `(kind, amount, currency, partyId)` et ' +
      'tombant à ±1 jour les unes des autres.',
  })
  @ApiQuery({
    name: 'periodFrom',
    type: String,
    required: true,
    format: 'date',
    example: '2026-01-01',
  })
  @ApiQuery({
    name: 'periodTo',
    type: String,
    required: true,
    format: 'date',
    example: '2026-03-31',
  })
  @ApiQuery({
    name: 'minOccurrences',
    type: Number,
    required: false,
    default: 2,
    minimum: 2,
    maximum: 10,
    description: 'Taille minimale du cluster retourné',
  })
  @ApiResponse({
    status: 200,
    type: DetectDuplicatesResponseDto,
    description:
      'Groupes de doublons potentiels : { groups, totalGroups, ' +
      'totalEntries }',
  })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.read` absente',
  })
  async duplicates(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(DetectDuplicatesQuerySchema))
    query: DetectDuplicatesQuery,
  ): Promise<DetectDuplicatesResponseDto> {
    return this.detectDuplicates.execute(ctx, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/accounting/entries/:id — détail (APRÈS les statiques)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne le détail d'une écriture par son UUID.
   *
   * @throws NotFoundException (404) si introuvable ou hors périmètre RLS
   */
  @Get(':id')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Détail d’une écriture comptable',
    description:
      'Retourne l’écriture identifiée par `:id` (tous les champs ' +
      'métier, y compris les flags `hasDocument` / `receiptMissing` si ' +
      'la vue est branchée).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AccountingEntryResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.read` absente',
  })
  @ApiResponse({ status: 404, description: 'Écriture introuvable' })
  async findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountingEntryResponse> {
    return this.svc.findById(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/accounting/entries — création (draft)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle écriture en brouillon.
   *
   * ⚠️ **Workflow** — la création passe par `RecordEntryUseCase` qui :
   *    - vérifie l'utilisateur et l'organisation
   *    - charge la catégorie et valide `category.kind === input.kind`
   *    - convertit `amount` → `amountBase` via `ConvertAmountUseCase`
   *    - génère `entryNumber` via `DocumentSequencesRepository`
   *    - insère (status `draft`)
   *    - audit best-effort `accounting.entry_created`
   *
   * ⚠️ **Statut initial `draft`** — la validation se fait via
   *    `POST /:id/validate`.
   */
  @Post()
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Créer une écriture comptable (draft)',
    description:
      'Crée une écriture en brouillon. Numérotation automatique ' +
      '(`TRX-YYYY-NNNN`), conversion FX server-side vers la devise de ' +
      'référence de l’organisation.',
  })
  @ApiBody({ type: CreateAccountingEntryRequest })
  @ApiResponse({ status: 201, type: AccountingEntryResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.write` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Catégorie, taux de change ou org introuvable',
  })
  @ApiResponse({
    status: 409,
    description:
      'Organisation clôturée, catégorie/kind incompatible, ou ' +
      'référence invalide (23505/23503)',
  })
  async create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateAccountingEntrySchema))
    body: CreateAccountingEntryDto,
  ): Promise<AccountingEntryResponse> {
    return this.recordEntry.execute(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/accounting/entries/:id/validate — validation
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Valide une écriture (`draft → validated`).
   *
   * ⚠️ **Irréversible** — après validation, l'écriture est immuable.
   *    Toute modification passe par `/correct` ou `/cancel`.
   *
   * ⚠️ **Pré-check période** — vérifie qu'une période `open` couvre
   *    `entry_date` (sinon 409 `no_period_for_date` ou `closed`).
   *
   * ⚠️ **Pas de body** — `validatedBy = ctx.userId`. Si le client
   *    envoie un body non vide, il sera rejeté par
   *    `ValidateAccountingEntrySchema.strict()`.
   */
  @Post(':id/validate')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_VALIDATE)
  @ApiOperation({
    summary: 'Valider une écriture (draft → validated)',
    description:
      'Transition draft → validated. Opération irréversible. Pas de body ' +
      '(validatedBy = user de la session).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AccountingEntryResponse })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.validate` absente',
  })
  @ApiResponse({ status: 404, description: 'Écriture introuvable' })
  @ApiResponse({
    status: 409,
    description:
      'Statut ≠ draft, aucune période ouverte, période clôturée, ou ' +
      'race concurrente',
  })
  async validate(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AccountingEntryResponse> {
    return this.validateEntry.execute(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/accounting/entries/:id/correct — correction
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Corrige une écriture validée — crée une corrective liée
   * (`correctsEntryId`) et marque l'originale `corrected`.
   *
   * ⚠️ **La corrective est en `draft`** — elle doit être validée via
   *    `POST /:id/validate` pour que le solde comptable redevienne
   *    cohérent (`v_monthly_cashflow` exclut l'originale `corrected` et
   *    n'inclut la corrective qu'une fois `validated`).
   *
   * ⚠️ **Body requis** — `reason` (≥ 3 chars) + les champs corrigés
   *    (`entryDate`, `amount`, `categoryId`, `description`,
   *    `paymentMethod?`, `partyId?`, `currency?`).
   *
   * ⚠️ **Dette technique** — pas de transaction partagée entre
   *    `create` (corrective) et `markCorrected` (originale). Si
   *    `markCorrected` échoue (race), la corrective est orpheline.
   *    Voir la JSDoc de `CorrectEntryUseCase`.
   */
  @Post(':id/correct')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_CORRECT)
  @ApiOperation({
    summary: 'Corriger une écriture (validated → corrected)',
    description:
      'Crée une écriture corrective liée (draft) et marque l’originale ' +
      'corrected. La corrective doit être validée séparément. Motif ' +
      'obligatoire (≥ 3 caractères).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: CorrectAccountingEntryRequest })
  @ApiResponse({ status: 201, type: AccountingEntryResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.correct` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Écriture originale ou catégorie introuvable',
  })
  @ApiResponse({
    status: 409,
    description:
      'Statut ≠ validated, org clôturée, ou race concurrente sur ' +
      'markCorrected',
  })
  async correct(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(CorrectAccountingEntrySchema))
    body: CorrectAccountingEntryDto,
  ): Promise<AccountingEntryResponse> {
    return this.correctEntry.execute(ctx, id, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/accounting/entries/:id/cancel — annulation
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Annule une écriture (`validated|corrected → cancelled`).
   *
   * ⚠️ **Terminal** — un `cancelled` ne peut pas être "un-cancelled".
   *
   * ⚠️ **Un brouillon n'est PAS annulable** — un `draft` doit être
   *    validé (puis annulé) ou supprimé par un admin. Testé via 409
   *    `not_cancellable`.
   *
   * ⚠️ **`reason` requis (≥ 3 chars)** — CHECK DB
   *    `accounting_entries_cancelled_trace`.
   */
  @Post(':id/cancel')
  @RequirePermission(ACCOUNTING_PERMISSIONS.ACCOUNTING_CORRECT)
  @ApiOperation({
    summary: 'Annuler une écriture (validated|corrected → cancelled)',
    description:
      'Transition terminale vers cancelled avec motif obligatoire ' +
      '(≥ 3 caractères). Un brouillon n’est pas annulable via cette ' +
      'route.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: CancelAccountingEntryRequest })
  @ApiResponse({ status: 200, type: AccountingEntryResponse })
  @ApiResponse({ status: 400, description: 'Body invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `accounting.correct` absente',
  })
  @ApiResponse({ status: 404, description: 'Écriture introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Statut ≠ validated|corrected, ou race concurrente',
  })
  async cancel(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(CancelAccountingEntrySchema))
    body: CancelAccountingEntryDto,
  ): Promise<AccountingEntryResponse> {
    return this.cancelEntry.execute(ctx, id, body);
  }
}
