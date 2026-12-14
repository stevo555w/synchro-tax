/**
 * Rôle : Contrôleur HTTP de l'**assistant IA de classification de
 * produit** (marketplace). **4 endpoints** sous
 * `/v1/marketplace/suggestions/*` (préfixe `v1` posé par `main.ts`) :
 *
 *    | Verbe | Route                                              | Orchestrateur                | Auth                | Code HTTP |
 *    |---|---|---|---|---|
 *    | `POST`  | `/v1/marketplace/suggestions/suggest`             | `SuggestProductTypeUseCase.execute` | `marketplace.write` | **201**   |
 *    | `POST`  | `/v1/marketplace/suggestions/:id/accept`          | `AcceptSuggestionUseCase.accept`    | `marketplace.write` | **200**   |
 *    | `POST`  | `/v1/marketplace/suggestions/:id/reject`          | `AcceptSuggestionUseCase.reject`    | `marketplace.write` | **200**   |
 *    | `GET`   | `/v1/marketplace/suggestions`                     | `SuggestionsService.list`           | `marketplace.read`  | 200       |
 *
 * ⚠️ **Architecture — 3 collaborateurs distincts injectés** —
 *    contrairement aux autres controllers du module qui n'injectent
 *    qu'un `Service`, ce controller orchestre :
 *
 *    - **`SuggestionsService`** — read-only (`list` uniquement). Le
 *      service n'a AUCUNE dépendance sur `LlmService`,
 *      `ProductTypesRepository`, ni `SuggestionsRepository.create`. Il
 *      fait juste le mapping `row → DTO` + pagination passthrough.
 *
 *    - **`SuggestProductTypeUseCase`** — orchestrateur complexe
 *      (vérif user actif, chargement types, appel LLM, validation
 *      défensive, fallback). Un service serait trop couplé au LLM.
 *
 *    - **`AcceptSuggestionUseCase`** — orchestrateur de décision
 *      terminale (vérif user actif, UPDATE `WHERE accepted IS NULL`,
 *      distinction 404/409 en cas d'échec). Deux méthodes (`accept`,
 *      `reject`) partagent la logique.
 *
 *    Cette séparation (use-case vs service) est documentée en tête de
 *    `suggestions.service.ts`. Anti-régression testée dans la spec
 *    (`SuggestionsService` ne contient PAS `suggest`/`accept`/`reject`).
 *
 * ⚠️ **`@HttpCode` explicite sur `accept` et `reject`** — le verbe est
 *    `POST` mais ce sont des **actions terminales** (UPDATE atomique),
 *    PAS des créations. Le défaut NestJS `POST → 201` serait trompeur.
 *    `@HttpCode(HttpStatus.OK)` neutralise ce défaut. **Seul `suggest`
 *    retourne 201** (vraie création — INSERT `product_type_suggestions`).
 *
 * ⚠️ **ORDRE CRITIQUE — `suggest` (statique) AVANT `:id/*`** — même
 *    s'il n'existe techniquement pas de collision (patterns différents :
 *    `suggest` = 1 segment statique, `:id/accept` = 2 segments), la
 *    convention statique-first du module est respectée (cf.
 *    `categories/tree` avant `:id`, `images/reorder` avant `:id`).
 *
 *    En pratique : `POST /suggestions/suggest` matcherait `:id` avec
 *    `id='suggest'` SI un `POST /:id` existait — mais il n'y en a pas
 *    (pas de `POST /:id` "update" — les suggestions sont append-only
 *    sur les inputs). Le risque est donc théorique, mais l'ordre reste
 *    stable par convention.
 *
 * ⚠️ **Pas de route publique** — toutes les méthodes sont org-scoped,
 *    authentifiées. Le `SuggestProductTypeUseCase` et
 *    `AcceptSuggestionUseCase` requièrent `ctx.userId` +
 *    `ctx.organizationId`. Un `@Public()` n'aurait ni l'un ni l'autre
 *    → 500 sur le premier guard.
 *
 * ⚠️ **Guards globaux** — `SessionGuard` + `OrganizationGuard` +
 *    `PermissionsGuard` (`APP_GUARD` dans `AppModule`). Aucun
 *    `@UseGuards(...)` local.
 *
 * ⚠️ **Permissions** — `MARKETPLACE_WRITE` sur les 3 mutations
 *    (`suggest` = INSERT + coût LLM, `accept`/`reject` = UPDATE) ;
 *    `MARKETPLACE_READ` sur `list`.
 *
 *    ⚠️ **`suggest` consomme des tokens LLM** — coût réel ($$). Un
 *    rate limiting par org (`@Throttle()` V2) est prévu — voir le
 *    JSDoc en tête de `suggestions.dto.ts`. Pas dans le contrat API
 *    actuel (politique d'infrastructure).
 *
 * ⚠️ **`suggest` retourne `201 Created`** — la suggestion est un
 *    **objet créé** (nouvelle ligne `product_type_suggestions`).
 *    Contraste avec `accept`/`reject` qui retournent 200 (actions sur
 *    un objet existant).
 *
 * ⚠️ **Codes d'erreur stables** émis par les use-cases / service :
 *    - `users.not_found` (404) — `ctx.userId` introuvable (bug câblage).
 *    - `users.not_active` (400) — utilisateur suspendu/inactif.
 *    - `suggestions.not_found` (404) — UUID de suggestion introuvable.
 *    - `suggestions.already_resolved` (409) — suggestion déjà décidée
 *      (accept OU reject déjà fait).
 *    - `suggestions.race_condition` (409) — état impossible (bug repo,
 *      filet de sécurité).
 *
 * ⚠️ **Pas de `requireOrgId` explicite au controller** — les use-cases
 *    gèrent leurs propres garde-fous (`ctx.userId` +
 *    `ctx.organizationId` → 500 si absents). Le `list` repose sur la
 *    RLS `product_type_suggestions_org_isolation`.
 *
 * ⚠️ **Pas de `ParseUUIDPipe` sur `suggest`** — `suggest` n'a pas de
 *    `:id`. Seuls `:id/accept` et `:id/reject` valident l'UUID
 *    (`ParseUUIDPipe` → 400 si mal formé, émis AVANT le handler).
 *
 * ⚠️ **Pas de `@ApiOperation` sur `:id/accept` et `:id/reject` avec
 *    `type: AcceptSuggestionRequest` / `RejectSuggestionRequest`** —
 *    les classes sont vides (décision binaire), mais présentes dans le
 *    DTO pour Swagger. Le body reste `{}` (strict, Zod rejette un
 *    body non-vide → 400).
 *
 * Dépend de :
 *   - `./suggestions.service.ts` (`SuggestionsService`, 1 méthode —
 *     `list` read-only)
 *   - `../use-cases/suggest-product-type.use-case.ts`
 *     (`SuggestProductTypeUseCase`, 1 méthode — `execute`)
 *   - `../use-cases/accept-suggestion.use-case.ts`
 *     (`AcceptSuggestionUseCase`, 2 méthodes — `accept`, `reject`)
 *   - `./suggestions.dto.ts` (schémas Zod + classes OpenAPI + types)
 *   - `../marketplace.permissions.ts` (`MARKETPLACE_PERMISSIONS`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`CurrentContext`, `RequestContext`)
 *   - `../../../common/decorators/require-permission.decorator.ts`
 *   - `../../../common/pipes/zod-validation.pipe.ts`
 *
 * Ressources DB touchées : `product_type_suggestions` (INSERT + SELECT
 *   + UPDATE), `users` (SELECT via use-cases), `product_types` (SELECT
 *   via use-case `suggest`).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create table + seed)
 *   - `0021_rls_supabase_hardening` (RLS tenant_isolation)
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
import { MARKETPLACE_PERMISSIONS } from '../marketplace.permissions';
import { AcceptSuggestionUseCase } from '../use-cases/accept-suggestion.use-case';
import { SuggestProductTypeUseCase } from '../use-cases/suggest-product-type.use-case';
import {
  AcceptSuggestionRequest,
  AcceptSuggestionSchema,
  ListSuggestionsQueryDto,
  ListSuggestionsQuerySchema,
  ListSuggestionsResponseDto,
  RejectSuggestionRequest,
  RejectSuggestionSchema,
  SuggestProductTypeRequest,
  SuggestProductTypeSchema,
  SuggestionResponse,
  type AcceptSuggestionDto,
  type ListSuggestionsQuery,
  type RejectSuggestionDto,
  type SuggestProductTypeDto,
} from './suggestions.dto';
import { SuggestionsService } from './suggestions.service';

// ══════════════════════════════════════════════════════════════════════════════
// CONTROLLER
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Contrôleur HTTP de l'assistant IA de classification produit.
 *
 * ⚠️ **3 collaborateurs injectés** — voir §Architecture du header
 *    JSDoc. Aucun ne peut être fusionné dans un autre sans coupler
 *    le service à des responsabilités qu'il n'a pas (LLM, garde
 *    terminale).
 *
 * ⚠️ **Ordre des méthodes** : `suggest` (statique) → `:id/accept` →
 *    `:id/reject` → `list` (`GET /`). Convention statique-first.
 */
@ApiTags('marketplace/suggestions')
@ApiCookieAuth('sessionCookie')
@Controller('marketplace/suggestions')
export class SuggestionsController {
  constructor(
    private readonly svc: SuggestionsService,
    private readonly suggestUseCase: SuggestProductTypeUseCase,
    private readonly acceptUseCase: AcceptSuggestionUseCase,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/marketplace/suggestions/suggest — demande IA (201 Created)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Demande une suggestion de type de produit à l'IA (persistée pour
   * audit + feedback loop).
   *
   * ⚠️ **Orchestration complète dans `SuggestProductTypeUseCase`** —
   *    le controller ne fait que déléguer (pas de logique métier ici) :
   *      1. Vérifie `ctx.userId` + `ctx.organizationId` (500 si absents).
   *      2. Vérifie que l'utilisateur est `active` (404/400 sinon).
   *      3. Charge les types actifs (`product_types`).
   *      4. Construit le prompt + appelle `LlmService.completeStructured`.
   *      5. **Valide défensivement la sortie LLM** (code ∈ types actifs,
   *         confidence ∈ [0,1], attributes ⊆ hints).
   *      6. INSERT `product_type_suggestions` (accepted=NULL).
   *      7. Retourne `SuggestionResponse`.
   *
   * ⚠️ **Fallback silencieux sur échec LLM** — timeout, quota, JSON
   *    invalide, `MARKETPLACE_AI_ENABLED=false` → l'use-case crée une
   *    suggestion "vide" (`suggestedTypeCode=null`, `confidence=null`,
   *    `suggestedAttributes={}`) et TRACE la tentative. Le client voit
   *    « l'assistant n'a pas pu classifier, sélectionnez manuellement ».
   *    Le 201 Created est TOUJOURS retourné (la tentative est
   *    persistée).
   *
   * ⚠️ **`confidence` string** — castée `::text` par le repo (NUMERIC
   *    3,2 → string). Le DTO reflète ça : `'0.87'`, `'0.50'`, `null`.
   *
   * ⚠️ **Aucun body vide** — `inputText` obligatoire (1–500 chars),
   *    `inputImages` optionnel (0–5 URLs HTTPS). Le pipe Zod rejette
   *    le reste (`.strict()`).
   *
   * @param ctx  Contexte requête (org-scoped, guards 3 globaux)
   * @param body Body validé par `SuggestProductTypeSchema`
   * @returns    La suggestion persistée (11 champs — `SuggestionResponse`)
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.organizationId` absent (bug câblage guards)
   * @throws NotFoundException (404, `users.not_found`) si le `userId`
   *         de la session est introuvable
   * @throws BadRequestException (400, `users.not_active`) si
   *         l'utilisateur est suspendu/inactif
   * @throws BadRequestException (400, `VALIDATION_ERROR`) si le body
   *         est invalide (Zod, AVANT le handler)
   */
  @Post('suggest')
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Demander une suggestion IA de classification produit',
    description:
      "Envoie la description + les images à l'IA (OpenAI structuré ou " +
      'mock si `MARKETPLACE_AI_ENABLED=false`) et persiste la suggestion ' +
      '(accepted=NULL → pending). Fallback silencieux vers suggestion ' +
      "vide en cas d'échec LLM — le 201 Created est toujours retourné. " +
      'Consomme des tokens IA (rate limiting V2 à venir).',
  })
  @ApiBody({ type: SuggestProductTypeRequest })
  @ApiResponse({
    status: 201,
    type: SuggestionResponse,
    description:
      "Suggestion créée (peut avoir `suggestedTypeCode: null` si l'IA " +
      "n'a pas pu classifier)",
  })
  @ApiResponse({
    status: 400,
    description:
      'Body invalide (Zod) OU utilisateur non actif (`users.not_active`)',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({
    status: 404,
    description: 'Utilisateur introuvable — code `users.not_found`',
  })
  async suggest(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(SuggestProductTypeSchema))
    body: SuggestProductTypeDto,
  ): Promise<SuggestionResponse> {
    return this.suggestUseCase.execute(ctx, body);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/marketplace/suggestions/:id/accept — décision (200 OK)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Accepte une suggestion (`accepted=TRUE, accepted_at=now()`).
   *
   * ⚠️ **`POST` → `200 OK` (PAS 201)** — c'est une **action terminale**
   *    (UPDATE atomique `WHERE accepted IS NULL`), PAS une création.
   *    `@HttpCode(HttpStatus.OK)` explicite neutralise le défaut NestJS.
   *
   * ⚠️ **Décision TERMINALE** — une suggestion ne peut être décidée
   *    qu'UNE fois. `SuggestionsRepository.accept()` inclut
   *    `WHERE accepted IS NULL`, donc un second appel retourne `null`.
   *    Le use-case distingue :
   *      - row retournée → 200 (succès)
   *      - row absente → **404 `suggestions.not_found`**
   *      - row déjà décidée → **409 `suggestions.already_resolved`**
   *
   * ⚠️ **Race condition gérée** — deux appels concurrents (accept +
   *    reject) : le premier UPDATE `WHERE accepted IS NULL` réussit, le
   *    second affecte 0 ligne → findById montre `accepted IS NOT NULL`
   *    → 409. Pas besoin de verrou explicite (WHERE = CAS).
   *
   * ⚠️ **Body strict `{}`** — `.strict()` refuse tout body non-vide.
   *    Une V2 pourrait ajouter `note?: string` (feedback RLHF), hors
   *    scope V1.
   *
   * @param ctx  Contexte requête (org-scoped)
   * @param id   UUID de la suggestion (validé par `ParseUUIDPipe` —
   *             400 si mal formé, émis AVANT le handler)
   * @param _body Body `{}` validé par `AcceptSuggestionSchema`
   * @returns    La suggestion dans son état final (`accepted=true`)
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.organizationId` absent
   * @throws NotFoundException (404, `users.not_found`) si l'utilisateur
   *         de la session est introuvable
   * @throws BadRequestException (400, `users.not_active`) si
   *         l'utilisateur est suspendu/inactif
   * @throws NotFoundException (404, `suggestions.not_found`) si la
   *         suggestion est introuvable (ou d'une autre org — RLS)
   * @throws ConflictException (409, `suggestions.already_resolved`) si
   *         la suggestion est déjà décidée (accept OU reject)
   */
  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Accepter une suggestion (décision terminale)',
    description:
      'Marque la suggestion `accepted=true, accepted_at=now()`. ' +
      '**POST retourne 200 OK** (action terminale, pas de création). ' +
      'Une suggestion déjà décidée → 409 `suggestions.already_resolved`.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de la suggestion',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @ApiBody({ type: AcceptSuggestionRequest, required: false })
  @ApiResponse({
    status: 200,
    type: SuggestionResponse,
    description: 'Suggestion acceptée (état final, `accepted=true`)',
  })
  @ApiResponse({
    status: 400,
    description: 'Body non-vide (doit être `{}`) OU utilisateur non actif',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({
    status: 404,
    description:
      'Suggestion ou utilisateur introuvable — codes ' +
      '`suggestions.not_found` / `users.not_found`',
  })
  @ApiResponse({
    status: 409,
    description:
      'Suggestion déjà résolue (accept OU reject) — code ' +
      '`suggestions.already_resolved`',
  })
  async accept(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(AcceptSuggestionSchema))
    _body: AcceptSuggestionDto,
  ): Promise<SuggestionResponse> {
    return this.acceptUseCase.accept(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/marketplace/suggestions/:id/reject — décision (200 OK)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Refuse une suggestion (`accepted=FALSE, accepted_at=now()`).
   *
   * ⚠️ **Symétrique d'`accept`** — même logique (200 OK, décision
   *    terminale, 404/409), seul le booléen `accepted` change. Le
   *    use-case partage la logique via `decide(ctx, id, false)`.
   *
   * ⚠️ **Body strict `{}`** — même logique que `accept`. Une V2
   *    pourrait ajouter `reason?: 'wrong_type' | 'wrong_attributes' |
   *    'unusable'`, hors scope V1.
   *
   * @param ctx  Contexte requête (org-scoped)
   * @param id   UUID de la suggestion (validé par `ParseUUIDPipe`)
   * @param _body Body `{}` validé par `RejectSuggestionSchema`
   * @returns    La suggestion dans son état final (`accepted=false`)
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.organizationId` absent
   * @throws NotFoundException (404, `users.not_found`)
   * @throws BadRequestException (400, `users.not_active`)
   * @throws NotFoundException (404, `suggestions.not_found`)
   * @throws ConflictException (409, `suggestions.already_resolved`)
   */
  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_WRITE)
  @ApiOperation({
    summary: 'Refuser une suggestion (décision terminale)',
    description:
      'Marque la suggestion `accepted=false, accepted_at=now()`. ' +
      '**POST retourne 200 OK** (action terminale, pas de création). ' +
      'Une suggestion déjà décidée → 409 `suggestions.already_resolved`.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de la suggestion',
  })
  @ApiBody({ type: RejectSuggestionRequest, required: false })
  @ApiResponse({
    status: 200,
    type: SuggestionResponse,
    description: 'Suggestion refusée (état final, `accepted=false`)',
  })
  @ApiResponse({
    status: 400,
    description: 'Body non-vide (doit être `{}`) OU utilisateur non actif',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.write` absente',
  })
  @ApiResponse({
    status: 404,
    description:
      'Suggestion ou utilisateur introuvable — codes ' +
      '`suggestions.not_found` / `users.not_found`',
  })
  @ApiResponse({
    status: 409,
    description:
      'Suggestion déjà résolue (accept OU reject) — code ' +
      '`suggestions.already_resolved`',
  })
  async reject(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(RejectSuggestionSchema))
    _body: RejectSuggestionDto,
  ): Promise<SuggestionResponse> {
    return this.acceptUseCase.reject(ctx, id);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/marketplace/suggestions — liste paginée
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des suggestions IA de l'organisation courante
   * (historique complet, trié par `created_at DESC`).
   *
   * ⚠️ **Mapping pur côté service** — le controller appelle
   *    directement `SuggestionsService.list` (pas de use-case). Le
   *    service fait juste `repo.list → mapper row → DTO` + pagination
   *    passthrough. Pas de logique métier lourde.
   *
   * ⚠️ **`accepted` tri-state passthrough** — `'true'` / `'false'` /
   *    `'pending'` transmis tel quel au service (qui transmet au repo).
   *    Le mapping SQL `= TRUE` / `= FALSE` / `IS NULL` vit exclusivement
   *    dans le repo.
   *
   * ⚠️ **`hasSuggestion` passthrough** — filtre `suggested_type_code
   *    IS NOT NULL` / `IS NULL` géré par le repo (mesure le taux de
   *    succès réel de l'IA).
   *
   * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — curseur
   *    base64url opaque. Le client itère en passant `nextCursor` à la
   *    requête suivante.
   *
   * ⚠️ **Pas de `requireOrgId`** — lecture seule, la RLS
   *    `product_type_suggestions_org_isolation` filtre par
   *    `organization_id = ANY(app_organization_ids())`. Une suggestion
   *    d'une autre org est invisible → row absente.
   *
   * ⚠️ **Aucun throw** — liste vide (`items: []`, `nextCursor: null`)
   *    est un résultat valide (nouvelle org qui n'a jamais utilisé
   *    l'IA).
   *
   * @param ctx   Contexte requête (org-scoped)
   * @param query Filtres + pagination (validés par
   *              `ListSuggestionsQuerySchema`)
   * @returns     `{ items, nextCursor }` — `nextCursor` null si
   *              dernière page
   *
   * @throws ForbiddenException (403, `marketplace.read`) si la
   *         permission est absente
   */
  @Get()
  @RequirePermission(MARKETPLACE_PERMISSIONS.MARKETPLACE_READ)
  @ApiOperation({
    summary: 'Lister les suggestions IA de l’organisation',
    description:
      'Retourne l’historique paginé des suggestions (tri ' +
      '`created_at DESC`). Filtres : `accepted` (tri-state : ' +
      '`true`/`false`/`pending`), `hasSuggestion`, `suggestedTypeCode`, ' +
      '`search`. Pagination keyset opaque (`nextCursor`).',
  })
  @ApiQuery({ type: ListSuggestionsQueryDto })
  @ApiResponse({
    status: 200,
    type: ListSuggestionsResponseDto,
    description: 'Liste paginée des suggestions',
  })
  @ApiResponse({ status: 400, description: 'Query invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({
    status: 403,
    description: 'Permission `marketplace.read` absente',
  })
  async list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListSuggestionsQuerySchema))
    query: ListSuggestionsQuery,
  ): Promise<ListSuggestionsResponseDto> {
    return this.svc.list(ctx, query);
  }
}
