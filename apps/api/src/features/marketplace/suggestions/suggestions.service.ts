/**
 * Rôle : Service **HTTP-facing** de l'historique des suggestions IA.
 * Mappe `SuggestionRow → SuggestionResponse`, expose **une seule
 * méthode publique** : `list` (lecture paginée).
 *
 * ⚠️ **Architecture — le controller appelle les USE-CASES, pas le
 *    service** pour les writes :
 *
 *      POST /suggest         → SuggestProductTypeUseCase.execute(ctx, dto)
 *                              (orchestre LlmService + INSERT + audit)
 *      POST /:id/accept      → AcceptSuggestionUseCase.accept(ctx, id)
 *                              (vérifie accepted IS NULL + UPDATE)
 *      POST /:id/reject      → AcceptSuggestionUseCase.reject(ctx, id)
 *                              (vérifie accepted IS NULL + UPDATE)
 *      GET  /suggestions     → SuggestionsService.list(ctx, query)
 *                              (SELECT paginé + mapping)
 *
 *    Pourquoi cette séparation ?
 *      - `suggest` fait un appel LLM externe (coût $, latence ~1-30 s,
 *        rate limiting). Ce n'est pas du "mapping HTTP" — c'est une
 *        **opération métier lourde** qui a sa place dans un use-case
 *        (testable isolément, mock du LLM).
 *      - `accept`/`reject` sont des **décisions terminales** (garde
 *        `accepted IS NULL`, idempotence, distinction 404/409). Un
 *        use-case documente cette sémantique clairement.
 *      - `list` est du **mapping pur** (filtres passthrough + row →
 *        DTO + pagination). Un service suffit.
 *
 *    ⚠️ **Ne PAS déplacer `suggest` dans le service** — le service
 *    n'a AUCUNE dépendance sur `LlmService`, `SuggestionsRepository.create`,
 *    `ProductTypesRepository.list`. Il reste **read-only**.
 *    Anti-régression testée dans la spec.
 *
 * ⚠️ **`findById` ABSENTE** — la DTO `suggestions.dto.ts` précise :
 *    « Pas d'endpoint `/suggestions/:id` (détail unitaire) — la liste
 *    `GET /suggestions` retourne déjà tous les champs utiles. Un
 *    détail unitaire serait redondant (payload identique, une seule
 *    ligne). » Le service n'expose donc **que** `list`.
 *
 * ⚠️ **`accepted` tri-state PASSTHROUGH** — le service ne convertit
 *    PAS `'pending'` → `IS NULL` (c'est le repo qui le fait). Le
 *    service transmet `query.accepted` tel quel, en laissant au repo
 *    la responsabilité du mapping SQL (`= TRUE` / `= FALSE` / `IS
 *    NULL`). Le repo est la seule source de vérité pour ce mapping —
 *    la spec du repo teste déjà les 3 cas.
 *
 * ⚠️ **`hasSuggestion` passthrough** — idem, filtrage `suggested_type_code
 *    IS NOT NULL` / `IS NULL` géré par le repo.
 *
 * ⚠️ **`suggestedTypeCode` passthrough** — match exact sur le code,
 *    validé par le DTO (`PRODUCT_TYPE_CODE_REGEX`). Aucune vérification
 *    côté service que le code existe dans `product_types` — c'est un
 *    filtre sur l'historique, pas une résolution de FK.
 *
 * ⚠️ **`search` passthrough** — escape `%`/`_` fait par le repo. Le
 *    service transmet la chaîne brute.
 *
 * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — curseur
 *    standard géré par `buildCursorClause` / `encodeCursor` dans le
 *    repo. Le service transmet `query.cursor` et `query.limit` au
 *    repo, et retourne `nextCursor` tel quel.
 *
 * ⚠️ **PAS de `requireOrgId`** — `list` est une lecture. La RLS
 *    `product_type_suggestions_org_isolation` filtre par
 *    `organization_id = ANY(app_organization_ids())`. Un id d'une
 *    autre org est invisible → row absente. `ctx.organizationId`
 *    n'est PAS requis (contrairement à `create`/`upsertValue` dans
 *    d'autres services qui doivent explicitement INSERT l'org).
 *
 * ⚠️ **`RequestContext` (PAS `TenantContext`)** — endpoint admin
 *    authentifié (`SessionGuard` + `OrganizationGuard` +
 *    `PermissionsGuard`). Le controller passe `ctx` de type
 *    `RequestContext`.
 *
 * ⚠️ **Pas de filtre anti-leak** — le DTO `SuggestionResponse`
 *    inclut tous les champs (pas de donnée admin sensible à cacher,
 *    pas de PII dans `input_text` — c'est une description produit
 *    fournie par l'admin lui-même). Aucun champ à retirer.
 *
 * ⚠️ **Pas de vérification user actif** — le controller est protégé
 *    par les guards. Le service fait confiance aux guards (comme
 *    `catalog-items`, `categories`, `attributes`, `images`).
 *
 * ⚠️ **Pas d'audit `audit_events`** — `list` est une lecture pure,
 *    aucun write. Pas d'audit à écrire.
 *
 * ⚠️ **Aucun use-case pour `list`** — mapping trivial. Les use-cases
 *    sont réservés aux workflows multi-étapes (suggest = LLM +
 *    INSERT, accept/reject = garde terminale + UPDATE).
 *
 * Dépend de :
 *   - `./suggestions.repository.ts` (`SuggestionsRepository`,
 *     `SuggestionRow`)
 *   - `./suggestions.dto.ts` (`ListSuggestionsQuery`,
 *     `ListSuggestionsResponseDto`, `SuggestionResponse`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../database/tenant-context.ts` (`TenantContext`)
 *
 * Ressources DB touchées : `product_type_suggestions` (SELECT via
 *   repo).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create table)
 *   - `0021_rls_supabase_hardening` (RLS tenant_isolation)
 */

import { Injectable, Logger } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  ListSuggestionsQuery,
  ListSuggestionsResponseDto,
  SuggestionResponse,
} from './suggestions.dto';
import {
  SuggestionsRepository,
  type SuggestionRow,
} from './suggestions.repository';

@Injectable()
export class SuggestionsService {
  private readonly logger = new Logger(SuggestionsService.name);

  /**
   * @param repo Dépôt SQL de `product_type_suggestions`. Seul
   *             collaborateur du service — **PAS** de `LlmService`
   *             (réservé à `SuggestProductTypeUseCase`), **PAS** de
   *             `ProductTypesRepository`.
   */
  constructor(private readonly repo: SuggestionsRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE — LISTE PAGINÉE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste paginée des suggestions IA de l'organisation (historique
   * complet, trié par `created_at DESC`).
   *
   * ⚠️ **`accepted` tri-state passthrough** — `'true'` / `'false'` /
   *    `'pending'` transmis tel quel au repo. Le mapping SQL
   *    (`= TRUE` / `= FALSE` / `IS NULL`) est la responsabilité du
   *    repo (une seule source de vérité, anti-régression testée dans
   *    `suggestions.repository.spec.ts`).
   *
   * ⚠️ **Tous les autres filtres passthrough** — `hasSuggestion`,
   *    `suggestedTypeCode`, `search`, `cursor`, `limit` transmis
   *    tels quels. Aucune transformation côté service (mapping pur
   *    row → DTO).
   *
   * ⚠️ **`requireOrgId` absent** — lecture seule, RLS fait foi. Un
   *    `ctx.organizationId` null/absent ne fait PAS throw (contrairement
   *    à `create`/`upsertValue` d'autres services) — la RLS filtre
   *    déjà par `app.organization_ids`.
   *
   * ⚠️ **Aucun throw** — une liste vide (`items = []`,
   *    `nextCursor = null`) est un résultat valide (nouvelle org qui
   *    n'a jamais utilisé l'IA).
   *
   * ⚠️ **Mapper exhaustif** — 11 champs mappés (id, organizationId,
   *    inputText, inputImages, suggestedTypeCode, suggestedAttributes,
   *    confidence, accepted, acceptedAt, createdBy, createdAt). Aucun
   *    champ n'est retiré (admin authentifié, pas de PII à cacher).
   *
   * @param ctx   Contexte requête (RLS filtre par org)
   * @param query Filtres + pagination (validés par
   *              `ListSuggestionsQuerySchema`)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière
   *          page
   */
  async list(
    ctx: RequestContext,
    query: ListSuggestionsQuery,
  ): Promise<ListSuggestionsResponseDto> {
    const { rows, nextCursor } = await this.repo.list(toTenantCtx(ctx), query);
    return {
      items: rows.map(toSuggestionResponse),
      nextCursor,
    };
  }
}

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES (fonctions pures, testables indépendamment)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Convertit un `RequestContext` (HTTP) en `TenantContext` (repo).
 *
 * ⚠️ **`organizationId` retiré** — le repo utilise `organizationIds`
 *    (pluriel) pour la RLS. Le `organizationId` singulier n'est PAS
 *    passé au repo (aucune méthode de `SuggestionsRepository` n'en a
 *    besoin — `create` est appelé par `SuggestProductTypeUseCase`,
 *    pas par ce service).
 */
function toTenantCtx(ctx: RequestContext): TenantContext {
  return {
    userId: ctx.userId,
    organizationIds: ctx.organizationIds,
  };
}

/**
 * Mapper `SuggestionRow → SuggestionResponse`.
 *
 * ⚠️ **11 champs mappés** — correspondance exacte avec le DTO
 *    `SuggestionResponse`. Aucun retrait (admin authentifié, pas de
 *    donnée à cacher).
 *
 * ⚠️ **Dates converties en ISO strings** (`toISOString()`). `pg`
 *    retourne des `Date` JS pour `timestamptz`.
 *
 * ⚠️ **`acceptedAt` nullable** — `Date | null` en row, `string | null`
 *    en DTO. Le `toISOString()` n'est appliqué que si non-null.
 *
 * ⚠️ **`suggestedAttributes` passthrough** — objet JSONB déjà parsé
 *    par `pg`. Aucune transformation (l'admin voit exactement ce que
 *    l'IA a proposé).
 *
 * ⚠️ **`confidence` déjà string** — castée `::text` par le repo (NUMERIC
 *    → string). Aucune conversion Number côté service.
 */
function toSuggestionResponse(row: SuggestionRow): SuggestionResponse {
  return {
    id: row.id,
    organizationId: row.organizationId,
    inputText: row.inputText,
    inputImages: row.inputImages,
    suggestedTypeCode: row.suggestedTypeCode,
    suggestedAttributes: row.suggestedAttributes,
    confidence: row.confidence,
    accepted: row.accepted,
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}
