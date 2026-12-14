/**
 * Rôle : Dépôt SQL de la table `product_type_suggestions` — historique
 * des suggestions de classification de produit fournies par l'IA. Seul
 * point d'accès à cette table depuis l'API. Toutes les requêtes passent
 * par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table ORG-SCOPED** — chaque suggestion appartient à UNE
 *    organisation. RLS `product_type_suggestions_org_isolation`
 *    (migration 0018 + 0021) filtre par
 *    `organization_id = ANY(app_organization_ids())`.
 *
 * ⚠️ **Append-only sur les ENTRÉES** — `input_text`, `input_images`,
 *    `suggested_type_code`, `suggested_attributes`, `confidence`,
 *    `created_by`, `created_at` ne sont **jamais** modifiés après
 *    INSERT. Seuls `accepted` et `accepted_at` évoluent (une fois :
 *    `pending → accepted OR rejected`, terminal). Le repo n'expose
 *    **aucun** `update()` générique — seuls `accept()` et `reject()`
 *    sont disponibles.
 *
 * ⚠️ **Cycle de vie d'une suggestion** :
 *
 *    ```
 *    POST /suggest       → create()  → INSERT (accepted=NULL)
 *    POST /:id/accept    → accept()  → UPDATE accepted=TRUE,  accepted_at=now()
 *    POST /:id/reject    → reject()  → UPDATE accepted=FALSE, accepted_at=now()
 *    GET  /suggestions   → list()    → SELECT filtré
 *    ```
 *
 *    ⚠️ **Terminalité** — une fois `accepted IS NOT NULL`, aucune
 *       méthode du repo ne peut modifier la ligne (`accept()` et
 *       `reject()` incluent `WHERE accepted IS NULL`). Une seconde
 *       décision → `null` retourné → le service traduit en **409
 *       `suggestions.already_resolved`**.
 *
 * ⚠️ **Pas de hard DELETE** — les suggestions sont un **audit trail**
 *    (feedback loop IA, base d'entraînement future). Aucun
 *    `delete()` exposé. Une suggestion inutile reste en base — c'est
 *    volontaire (les modèles futurs s'entraîneront sur ces données).
 *    Si la volumétrie devient un problème, un worker de purge par
 *    ancienneté (ex. > 180 jours) sera ajouté en V2 — pas via l'API
 *    HTTP.
 *
 * ⚠️ **`suggested_type_code` NULLABLE** — 3 cas de null (cf. DTO) :
 *    stub IA désactivé, IA sans réponse exploitable, IA en erreur. Le
 *    repo accepte `null` et le persiste (pas de fallback serveur).
 *
 * ⚠️ **`confidence` NUMERIC(3,2) → string** — cast `::text` dans le
 *    SELECT pour préserver la précision (`"0.87"`, `"1.00"`). Le
 *    driver `pg` retourne déjà `string`, mais le cast explicite
 *    sécurise le contrat de type. Plage validée par CHECK DB
 *    `confidence >= 0 AND confidence <= 1` — le repo ne re-valide pas.
 *
 * ⚠️ **`suggested_attributes` JSONB** — le driver `pg` parse
 *    automatiquement en `Record<string, unknown>`. Pas de parsing
 *    manuel. Toujours un objet (DEFAULT `'{}'::jsonb` + CHECK
 *    `jsonb_typeof = 'object'`).
 *
 * ⚠️ **`input_images` text[]** — le driver `pg` parse en `string[]`
 *    natif. Toujours un array (DEFAULT `'{}'::text[]`), jamais `null`.
 *
 * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — clé
 *    composite standard (comme `catalog_items`, `attributes`
 *    définitions). Le curseur encode `{createdAt, id}` via
 *    `buildCursorClause` / `encodeCursor` de
 *    `common/pagination/cursor.ts` — pas de helper local (le tri est
 *    standard, pas un tri métier 3-tuple comme `categories` ou
 *    `attributes`).
 *
 * ⚠️ **Recherche `search` — ILIKE sur `input_text`** — pas d'index
 *    trigram (volume faible, suggestions par org < 10 000). Le repo
 *    échappe `%` et `_` avant l'ILIKE (pattern injection).
 *
 * ⚠️ **`list()` — filtres tri-state `accepted`** — `'true'` /
 *    `'false'` / `'pending'`. Distinction critique :
 *      - `accepted = 'true'` → `WHERE accepted = TRUE`
 *      - `accepted = 'false'` → `WHERE accepted = FALSE`
 *      - `accepted = 'pending'` → `WHERE accepted IS NULL`
 *    Un mapping correct côté repo évite les bugs silencieux (une
 *    requête `WHERE accepted = NULL` retournerait toujours 0 rows en
 *    SQL — `= NULL` n'est jamais vrai).
 *
 * ⚠️ **`hasSuggestion` — filtre binaire** — `true` = l'IA a produit
 *    un `typeCode` (`suggested_type_code IS NOT NULL`), `false` =
 *    stub/erreur (`suggested_type_code IS NULL`). Distinct de
 *    `accepted` (décision utilisateur).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`)
 *   - `apps/api/src/common/pagination/cursor.ts` (`buildCursorClause`,
 *     `encodeCursor`)
 *   - `./suggestions.dto.ts` (`ListSuggestionsQuery`,
 *     `SuggestProductTypeDto`)
 *
 * Ressources DB touchées : `product_type_suggestions`
 * (SELECT / INSERT / UPDATE — jamais DELETE).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create table + CHECK + FK)
 *   - `0021_rls_supabase_hardening` (RLS tenant_isolation)
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  ListSuggestionsQuery,
  SuggestProductTypeDto,
} from './suggestions.dto';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée de la table `product_type_suggestions` — projection complète
 * (camelCase).
 *
 * ⚠️ **Champs "input" immuables** — `inputText`, `inputImages`,
 *    `suggestedTypeCode`, `suggestedAttributes`, `confidence`,
 *    `createdBy`, `createdAt` ne changent jamais après INSERT.
 *
 * ⚠️ **Champs "décision" mutables une fois** — `accepted`, `acceptedAt`
 *    passent de `(null, null)` à `(true|false, now())`. État terminal
 *    une fois non-null.
 *
 * ⚠️ **`confidence` en string** — NUMERIC(3,2) casté `::text` dans le
 *    SELECT. Nullable (stub IA, provider sans confidence).
 *
 * ⚠️ **`suggestedTypeCode` nullable** — FK vers `product_types.code`
 *    mais nullable (cf. 3 cas de null dans le DTO).
 *
 * ⚠️ **`suggestedAttributes` — objet JSONB** — le driver `pg` parse
 *    automatiquement. Toujours un objet (jamais null).
 */
export interface SuggestionRow {
  id: string;
  organizationId: string;
  inputText: string;
  inputImages: string[];
  suggestedTypeCode: string | null;
  suggestedAttributes: Record<string, unknown>;
  confidence: string | null;
  accepted: boolean | null;
  acceptedAt: Date | null;
  createdBy: string;
  createdAt: Date;
}

/**
 * Colonnes SELECT — centralisées pour éviter les omissions lors d'un
 * ajout futur. Casts `::text` sur `confidence` (NUMERIC → string).
 */
const SELECT_COLUMNS = `
  id,
  organization_id        AS "organizationId",
  input_text             AS "inputText",
  input_images           AS "inputImages",
  suggested_type_code    AS "suggestedTypeCode",
  suggested_attributes   AS "suggestedAttributes",
  confidence::text       AS confidence,
  accepted,
  accepted_at            AS "acceptedAt",
  created_by             AS "createdBy",
  created_at             AS "createdAt"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de `product_type_suggestions`.
 */
@Injectable()
export class SuggestionsRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule` — config `pg.Pool` + middlewares
   *               `app.user_id` / `app.organization_ids`).
   *
   *               Le runner applique la RLS automatiquement : chaque
   *               requête est filtrée par
   *               `organization_id = ANY(app_organization_ids())`.
   *               Aucune méthode du repo n'a besoin de passer
   *               `organizationId` en WHERE (sauf pour le filtre
   *               applicatif de `create`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cherche une suggestion par son UUID (PK).
   *
   * ⚠️ **RLS filtre déjà par `organization_id`** — un UUID d'une
   *    suggestion d'une autre org retourne `null`.
   *
   * ⚠️ **Inclut les suggestions résolues** — pas de filtre sur
   *    `accepted`. Le caller décide s'il accepte une suggestion
   *    terminale (utile pour les endpoints `GET /:id` futurs, ou pour
   *    la vérification avant `accept()`/`reject()`).
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de la suggestion
   * @returns La row complète, ou `null` si introuvable / autre org
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<SuggestionRow | null> {
    return this.queryOne<SuggestionRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM product_type_suggestions
         WHERE id = $1`,
      [id],
    );
  }

  /**
   * Liste paginée des suggestions de l'organisation, triées par
   * `created_at DESC, id DESC`.
   *
   * ⚠️ **Filtre `accepted` — tri-state** :
   *      - `'true'`    → `WHERE accepted = TRUE` (suggestions acceptées)
   *      - `'false'`   → `WHERE accepted = FALSE` (refusées)
   *      - `'pending'` → `WHERE accepted IS NULL` (à arbitrer)
   *      - absent      → pas de filtre (toutes)
   *
   *    ⚠️ **Ne PAS utiliser `WHERE accepted = $n`** pour `'pending'` —
   *       en SQL, `= NULL` n'est jamais vrai. Le mapping `'pending'`
   *       → `IS NULL` est explicite dans le code (anti-régression
   *       testée dans la spec).
   *
   * ⚠️ **Filtre `hasSuggestion`** — `true` → `suggested_type_code IS
   *    NOT NULL`, `false` → `IS NULL`. Permet de mesurer le taux de
   *    succès réel de l'IA (indépendamment de la décision utilisateur).
   *
   * ⚠️ **Filtre `suggestedTypeCode`** — match exact sur le code
   *    suggéré. Utile pour analyser ce que l'IA propose le plus
   *    souvent.
   *
   * ⚠️ **Recherche `search` — ILIKE sur `input_text`** — escape `%`
   *    et `_` avant injection (pattern injection). Pas d'index trigram
   *    (volume faible).
   *
   * ⚠️ **Pagination keyset `(created_at DESC, id DESC)`** — standard,
   *    gérée par `buildCursorClause` / `encodeCursor`. Un curseur
   *    malformé déclenche `BadRequestException` (400) — comportement
   *    de `decodeCursor` dans `common/pagination/cursor.ts`.
   *
   * @param ctx   Contexte tenant (RLS filtre par `organization_id`)
   * @param query Filtres + pagination (validés par
   *              `ListSuggestionsQuerySchema`)
   * @returns `{ rows, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: TenantContext,
    query: ListSuggestionsQuery,
  ): Promise<{ rows: SuggestionRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    // `accepted` — tri-state : 'true' | 'false' | 'pending'.
    if (query.accepted === 'true') {
      where.push('accepted = TRUE');
    } else if (query.accepted === 'false') {
      where.push('accepted = FALSE');
    } else if (query.accepted === 'pending') {
      where.push('accepted IS NULL');
    }
    // `accepted === undefined` → pas de filtre.

    // `hasSuggestion` — présence ou absence de `suggested_type_code`.
    if (query.hasSuggestion !== undefined) {
      where.push(
        query.hasSuggestion
          ? 'suggested_type_code IS NOT NULL'
          : 'suggested_type_code IS NULL',
      );
    }

    // `suggestedTypeCode` — match exact.
    if (query.suggestedTypeCode) {
      where.push(`suggested_type_code = ${addParam(query.suggestedTypeCode)}`);
    }

    // `search` — ILIKE sur `input_text` (escape `%` / `_`).
    if (query.search) {
      const pattern = `%${query.search.replace(/[%_]/g, '\\$&')}%`;
      where.push(`input_text ILIKE ${addParam(pattern)} ESCAPE '\\'`);
    }

    // Pagination keyset — `(created_at, id) < ($n, $n+1)`.
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1); // +1 pour détecter next
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await this.query<SuggestionRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM product_type_suggestions
         ${whereSql}
         ORDER BY created_at DESC, id DESC
         LIMIT ${limitParam}`,
      params,
    );

    return this.paginate(rows, query.limit);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — CRÉATION
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle suggestion (statut `pending`).
   *
   * ⚠️ **`accepted` et `accepted_at` initialisés à `NULL`** — pas de
   *    défaut à `FALSE` (une suggestion non décidée n'est PAS un refus).
   *    Le DEFAULT DB n'existe pas sur ces colonnes — l'INSERT les met
   *    explicitement à `NULL`.
   *
   * ⚠️ **Pas de cast `::jsonb` explicite nécessaire** — `suggested_attributes`
   *    est fourni par le service sous forme d'objet JS, sérialisé via
   *    `JSON.stringify(...)`. Le paramètre est passé en string et
   *    PostgreSQL infère le cast implicite `text → jsonb` (ou l'API
   *    peut forcer `::jsonb`).
   *
   * ⚠️ **`input_images` — array de strings** — le driver `pg` gère
   *    correctement `text[]`. Pas de sérialisation manuelle.
   *
   * ⚠️ **`confidence` en string** — NUMERIC(3,2) attendu en paramètre
   *    sous forme de string (`"0.87"`, `"1.00"`) pour préserver la
   *    précision. Un `number` JS serait accepté mais arrondi (risque
   *    d'erreur `0.875 → 0.87` au lieu de `0.88`).
   *
   * ⚠️ **Erreurs DB attendues** (SQLSTATE → statut via filtre global) :
   *      - `23503` sur `suggested_type_code` → **500** (bug — le
   *        service aurait dû valider via `ProductTypesRepository`).
   *      - `23514` sur `confidence` → **400** (hors 0..1 — bug Zod).
   *      - `23514` sur `input_text` → **400** (vide — bug Zod).
   *    En pratique, ces erreurs ne devraient jamais survenir grâce à
   *    la validation Zod en amont.
   *
   * @param ctx            Contexte tenant
   * @param organizationId UUID de l'organisation (déduit de
   *                       `ctx.organizationId`)
   * @param createdBy      UUID de l'utilisateur qui lance la suggestion
   *                       (déduit de `ctx.userId`)
   * @param input          Champs validés par `SuggestProductTypeSchema`
   * @param output         Résultat de l'appel LLM (validé par le
   *                       service, pas par Zod — c'est l'output du
   *                       provider)
   * @returns La ligne créée (SELECT complet via `RETURNING`)
   *
   * @throws Error si INSERT sans RETURNING (bug schéma)
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    createdBy: string,
    input: SuggestProductTypeDto,
    output: {
      suggestedTypeCode: string | null;
      suggestedAttributes: Record<string, unknown>;
      confidence: string | null;
    },
  ): Promise<SuggestionRow> {
    const row = await this.queryOne<SuggestionRow>(
      ctx,
      `INSERT INTO product_type_suggestions (
         organization_id, input_text, input_images,
         suggested_type_code, suggested_attributes, confidence,
         created_by
       ) VALUES (
         $1, $2, $3,
         $4, $5::jsonb, $6::numeric,
         $7
       )
       RETURNING ${SELECT_COLUMNS}`,
      [
        organizationId,
        input.inputText,
        input.inputImages,
        output.suggestedTypeCode,
        JSON.stringify(output.suggestedAttributes),
        output.confidence,
        createdBy,
      ],
    );
    if (!row) {
      throw new Error('product_type_suggestions: INSERT sans RETURNING');
    }
    return row;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — DÉCISION UTILISATEUR (terminal)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Marque une suggestion comme **acceptée** (`accepted = TRUE`).
   *
   * ⚠️ **`WHERE accepted IS NULL`** — garde d'idempotence : si la
   *    suggestion a déjà été décidée (acceptée OU refusée), l'UPDATE
   *    affecte 0 lignes → retourne `null`. Le service distingue :
   *      - `null` + `findById` → row existe + `accepted` non-null →
   *        **409 `suggestions.already_resolved`**
   *      - `null` + `findById` → row absente → **404 not_found**
   *      - row retournée → **200** (succès)
   *
   * ⚠️ **`accepted_at = now()`** — horodatage de la décision. Utilisé
   *    dans l'audit trail et pour le tri des suggestions récemment
   *    décidées.
   *
   * ⚠️ **Terminalité** — après `accept()`, plus aucune méthode du
   *    repo ne peut modifier la row (`reject()` échouera aussi via
   *    `WHERE accepted IS NULL`). L'admin doit créer une nouvelle
   *    suggestion s'il s'est trompé.
   *
   * ⚠️ **RLS** — filtre par `organization_id` (une suggestion d'une
   *    autre org retourne `null` comme si elle n'existait pas).
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de la suggestion
   * @returns La ligne acceptée (avec `acceptedAt` renseigné), ou
   *          `null` si introuvable / déjà résolue / autre org
   */
  async accept(ctx: TenantContext, id: string): Promise<SuggestionRow | null> {
    return this.queryOne<SuggestionRow>(
      ctx,
      `UPDATE product_type_suggestions
          SET accepted = TRUE,
              accepted_at = now()
        WHERE id = $1
          AND accepted IS NULL
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  /**
   * Marque une suggestion comme **refusée** (`accepted = FALSE`).
   *
   * ⚠️ **`WHERE accepted IS NULL`** — même garde d'idempotence que
   *    `accept()`. Si déjà résolue → `null` → le service traduit en
   *    **409 `suggestions.already_resolved`**.
   *
   * ⚠️ **`accepted = FALSE`** (pas `NULL`) — un refus est une
   *    décision explicite, distincte d'une suggestion en attente.
   *    Le tri-state `accepted` du DTO reflète cette distinction.
   *
   * ⚠️ **Terminalité** — après `reject()`, plus aucune méthode ne
   *    peut modifier la row (y compris `accept()`).
   *
   * @param ctx Contexte tenant (RLS filtre par `organization_id`)
   * @param id  UUID de la suggestion
   * @returns La ligne refusée (avec `acceptedAt` renseigné), ou
   *          `null` si introuvable / déjà résolue / autre org
   */
  async reject(ctx: TenantContext, id: string): Promise<SuggestionRow | null> {
    return this.queryOne<SuggestionRow>(
      ctx,
      `UPDATE product_type_suggestions
          SET accepted = FALSE,
              accepted_at = now()
        WHERE id = $1
          AND accepted IS NULL
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // HELPERS
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Tronque `rows` à `limit` et calcule le `nextCursor` (curseur
   * standard `(created_at, id)`).
   *
   * ⚠️ **Sémantique "fetch N+1"** — `rows` contient au plus
   *    `limit + 1` éléments. Si `rows.length > limit`, on tronque et
   *    on encode un curseur avec le dernier élément retourné.
   *
   * ⚠️ **Curseur basé sur le DERNIER élément RETOURNÉ** — pas sur le
   *    `limit + 1`-ième. La page suivante commencera strictement
   *    après ce dernier élément.
   *
   * @param rows  Rows brutes (avec `limit + 1` élément possible)
   * @param limit Limite demandée par le client
   * @returns `{ rows: pageRows, nextCursor }` — `nextCursor` null si
   *          dernière page
   */
  private paginate(
    rows: SuggestionRow[],
    limit: number,
  ): { rows: SuggestionRow[]; nextCursor: string | null } {
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last
        ? encodeCursor({ createdAt: last.createdAt, id: last.id })
        : null;
    return { rows: pageRows, nextCursor };
  }
}
