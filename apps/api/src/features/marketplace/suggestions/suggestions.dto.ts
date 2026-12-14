/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI) de l'**assistant IA de classification de
 * produit** (`product_type_suggestions`, migration 0018).
 *
 * ⚠️ **Cas d'usage** — l'admin d'une organisation décrit un produit
 *    (texte + images) et l'API retourne une **suggestion** de type de
 *    produit + d'attributs. La suggestion est **persistée** pour :
 *      1. **Audit** — traçabilité de ce que l'IA a proposé.
 *      2. **Feedback loop** — l'admin accepte/refuse, les décisions
 *         alimentent un futur ré-entraînement du modèle.
 *      3. **Base d'entraînement** — paires `(input, output)` disponibles
 *         pour fine-tuning V2.
 *
 * ⚠️ **Table `product_type_suggestions` — append-only sur les ENTRÉES**
 *    — `input_text`, `input_images`, `suggested_type_code`,
 *    `suggested_attributes`, `confidence`, `created_by`, `created_at`
 *    ne sont **jamais** modifiés après INSERT. Seuls `accepted` et
 *    `accepted_at` évoluent (une fois : pending → accepted OR rejected,
 *    terminal). Une seconde décision → **409
 *    `suggestions.already_resolved`** (le service vérifie
 *    `accepted IS NULL` avant UPDATE).
 *
 * ⚠️ **Cycle de vie d'une suggestion** :
 *
 *    ```
 *    POST /suggest          → INSERT (accepted=NULL, accepted_at=NULL)
 *    POST /:id/accept       → UPDATE accepted=TRUE,  accepted_at=now()
 *    POST /:id/reject       → UPDATE accepted=FALSE, accepted_at=now()
 *    GET  /suggestions      → liste (filtre accepted=true/false/pending)
 *    ```
 *
 *    Une fois `accepted IS NOT NULL`, la ligne est **immuable** (aucun
 *    endpoint de "désacceptation" — l'admin doit créer une nouvelle
 *    suggestion s'il s'est trompé).
 *
 * ⚠️ **`suggested_type_code` NULLABLE** — 3 cas de null :
 *      1. **AI stub** (`MARKETPLACE_AI_ENABLED=false`) — la suggestion
 *         est tracée mais sans contenu (`suggested_attributes={}`,
 *         `confidence=null`). Le frontend affiche « l'assistant n'est
 *         pas disponible, sélectionnez le type manuellement ».
 *      2. **AI n'a pas pu classifier** (input ambigu, images illisibles)
 *         — l'IA retourne `typeCode: null` avec une `confidence` basse.
 *      3. **AI a échoué** (timeout, quota, erreur provider) — le
 *         service crée une ligne "empty suggestion" pour tracer la
 *         tentative (métadonnée `error` stockée dans
 *         `suggested_attributes.__error`).
 *    Le client DOIT gérer `suggestedTypeCode === null` comme "pas de
 *    suggestion exploitable" et proposer la sélection manuelle.
 *
 * ⚠️ **`suggested_attributes` — map `{ code_attribut: valeur }`** —
 *    même structure que `catalog_item_attribute_values` :
 *      - clés = `code` des définitions associées au type choisi dans
 *        `product_type_attribute_definitions`,
 *      - valeurs = `string | number | boolean | string[]` selon le
 *        `value_type` attendu.
 *    L'IA propose des attributs **non validés** (elle ne connaît pas les
 *    `product_attribute_definitions` de l'org). Le frontend les utilise
 *    comme **valeurs par défaut** du formulaire — l'admin peut tout
 *    modifier avant de créer l'article.
 *
 * ⚠️ **`confidence` — string NUMERIC(3,2)** — valeur `0.00` à `1.00`
 *    (2 décimales), sérialisée en **string** pour cohérence avec
 *    `unitPrice` et `defaultTaxRatePercent`. `null` si l'IA n'a pas
 *    fourni de score (stub, erreur, provider sans confidence).
 *
 * ⚠️ **Pas d'endpoint `/suggestions/:id` (détail unitaire)** — la liste
 *    `GET /suggestions` retourne déjà tous les champs utiles. Un détail
 *    unitaire serait redondant (payload identique, une seule ligne).
 *    Si un jour le besoin apparaît (ex. logging détaillé), ajouter
 *    `GET /suggestions/:id` — le service lira la même row.
 *
 * ⚠️ **`input_images` — URLs HTTPS Supabase Storage** — même contrainte
 *    que `catalog_item_images.url`. Pas de base64, pas d'upload direct
 *    via cet endpoint (le client uploade d'abord, puis envoie les URLs).
 *    Plafond 5 images — coût LLM (vision) et surface d'abus.
 *
 * ⚠️ **Quotas / rate limiting** — cet endpoint appelle un LLM externe
 *    (coût $$). Le controller DOIT appliquer un rate limit par org
 *    (ex. `10 suggestions / heure / org`, à implémenter en V2 via un
 *    `@Throttle()` NestJS ou une table `ai_usage` dédiée). Aucun champ
 *    de quota n'est exposé dans le DTO — c'est une politique
 *    d'infrastructure, pas de contrat API.
 *
 * Dépend de :
 *   - `zod` (validation runtime)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (product_type_suggestions)
 *   - `0021_rls_supabase_hardening` (RLS tenant_isolation)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBooleanString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Regex URL HTTPS — alignée sur les autres modules (`catalog_items`,
 * `images`, `attributes`).
 */
export const HTTPS_URL_REGEX = /^https:\/\//;

/**
 * Regex `code` de type de produit — alignée sur `product_types_code_check`
 * (`^[a-z][a-z0-9_]{1,40}$`). Utilisée pour valider le `suggestedTypeCode`
 * dans le **filtre de recherche** (jamais dans le body — le type suggéré
 * vient de l'IA, pas de l'utilisateur).
 */
export const PRODUCT_TYPE_CODE_REGEX = /^[a-z][a-z0-9_]{1,40}$/;

/**
 * Bornes de `input_text` — alignées sur
 * `product_type_suggestions_input_text_check`
 * (`char_length(btrim(input_text)) BETWEEN 1 AND 500`).
 *
 * ⚠️ **Minimum 1 caractère** — pas d'`input_text` vide même si des
 *    images sont fournies. Le CHECK DB l'impose. Une évolution V2
 *    pourrait relâcher la contrainte si l'UX image-only est validée.
 */
export const SUGGESTION_INPUT_TEXT_MIN = 1;
export const SUGGESTION_INPUT_TEXT_MAX = 500;

/**
 * Nombre max d'images envoyées à l'IA — plafond UX/coût. La plupart des
 * APIs vision (GPT-4V, Claude 3) acceptent 5–20 images, mais 5 suffisent
 * largement pour classifier un produit (face, dos, détail, packaging,
 * couleur).
 */
export const SUGGESTION_INPUT_IMAGES_MAX = 5;

/**
 * Taille max de `suggested_attributes` en JSONB — alignée sur
 * `product_type_suggestions_suggested_attributes_check`
 * (`pg_column_size(suggested_attributes) <= 4096`).
 *
 * ⚠️ **Vérifiée côté service** (pas Zod — l'IA produit ce JSON,
 *    l'utilisateur ne le contrôle pas). En cas de dépassement, le
 *    service tronque ou ignore les attributs excédentaires.
 */
export const SUGGESTION_SUGGESTED_ATTRIBUTES_MAX_BYTES = 4096;

/**
 * Bornes de `confidence` — alignées sur
 * `product_type_suggestions_confidence_check`
 * (`confidence IS NULL OR (confidence >= 0 AND confidence <= 1)`).
 */
export const SUGGESTION_CONFIDENCE_MIN = 0;
export const SUGGESTION_CONFIDENCE_MAX = 1;

/**
 * Plafonds de pagination — 100 suggestions/page max. Un admin génère
 * typiquement 5–20 suggestions par jour ; 100 couvre plusieurs jours.
 */
export const SUGGESTIONS_LIMIT_MAX = 100;
export const SUGGESTIONS_LIMIT_DEFAULT = 20;

/**
 * Tri-state du filtre `accepted` — reflète la nullabilité de la colonne
 * `accepted` :
 *   - `true`    → suggestions acceptées (`accepted = TRUE`)
 *   - `false`   → suggestions refusées (`accepted = FALSE`)
 *   - `pending` → suggestions sans décision (`accepted IS NULL`)
 */
export const SUGGESTION_ACCEPTED_FILTERS = [
  'true',
  'false',
  'pending',
] as const;
export type SuggestionAcceptedFilter =
  (typeof SUGGESTION_ACCEPTED_FILTERS)[number];

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — CORPS DE REQUÊTE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/marketplace/suggestions/suggest` — demande une
 * suggestion de type de produit à l'IA.
 *
 * ⚠️ `organizationId` et `createdBy` ne sont PAS dans le body — déduits
 *    de `ctx.organizationId` et `ctx.userId` (posés par les guards).
 *
 * ⚠️ **Aucune validation `typeCode`/`attributes`** ici — ces champs
 *    viennent de l'**output IA**, pas de l'utilisateur. Le client ne
 *    fait que fournir la description + les images.
 */
export const SuggestProductTypeSchema = z
  .object({
    /**
     * Description du produit (1–500 chars, espaces de bord trimés).
     * Exemples : « T-shirt coton noir homme taille M », « Sac de riz
     * 5 kg », « Prestation de conseil fiscal 2 heures ».
     */
    inputText: z
      .string()
      .trim()
      .min(SUGGESTION_INPUT_TEXT_MIN, 'Description trop courte (min 1 char)')
      .max(
        SUGGESTION_INPUT_TEXT_MAX,
        'Description trop longue (max 500 chars)',
      ),

    /**
     * URLs HTTPS des images du produit (0 à 5). Optionnel — l'IA peut
     * classifier avec texte seul. Le client uploade d'abord via Supabase
     * Storage, puis envoie les URLs.
     */
    inputImages: z
      .array(z.string().regex(HTTPS_URL_REGEX, 'URL HTTPS attendue'))
      .max(
        SUGGESTION_INPUT_IMAGES_MAX,
        `Max ${SUGGESTION_INPUT_IMAGES_MAX} images`,
      )
      .default([]),
  })
  .strict();

export type SuggestProductTypeDto = z.infer<typeof SuggestProductTypeSchema>;

/**
 * Corps de `POST /v1/marketplace/suggestions/:id/accept`.
 *
 * ⚠️ **Objet vide** — l'acceptation est binaire (l'IA avait raison).
 *    Pas de note, pas de correction. Si l'admin veut un type différent,
 *    il **rejette** puis sélectionne manuellement sur le catalogue.
 *
 *    Une future V2 pourrait ajouter `userCorrectionTypeCode?: string`
 *    et `note?: string` pour capturer les désaccords partiels (feedback
 *    RLHF). Hors périmètre V1.
 *
 * ⚠️ `suggestionId` est dans le **path** (`:id`), pas dans le body.
 */
export const AcceptSuggestionSchema = z.object({}).strict();

export type AcceptSuggestionDto = z.infer<typeof AcceptSuggestionSchema>;

/**
 * Corps de `POST /v1/marketplace/suggestions/:id/reject`.
 *
 * ⚠️ **Objet vide** — même logique que `Accept`. Le rejet marque
 *    `accepted = FALSE, accepted_at = now()`. Une V2 pourrait ajouter
 *    un `reason` (énuméré : `wrong_type`, `wrong_attributes`,
 *    `unusable`), mais ce n'est pas dans le schéma DB actuel.
 */
export const RejectSuggestionSchema = z.object({}).strict();

export type RejectSuggestionDto = z.infer<typeof RejectSuggestionSchema>;

/**
 * Filtres de `GET /v1/marketplace/suggestions` — historique des
 * suggestions de l'organisation, trié par `created_at DESC`.
 *
 * ⚠️ **`accepted` — tri-state** :
 *    - `'true'` → suggestions acceptées uniquement.
 *    - `'false'` → suggestions refusées uniquement.
 *    - `'pending'` → suggestions sans décision (pour retrouver les
 *      suggestions à arbitrer).
 *    - absent → toutes (pas de filtre).
 *
 * ⚠️ **`hasSuggestion`** — filtre "l'IA a produit une réponse
 *    exploitable" (`suggested_type_code IS NOT NULL`). Utile pour
 *    mesurer le taux de succès réel de l'IA.
 *
 * ⚠️ **`search`** — ILIKE sur `input_text`. Pas d'index trigram (volume
 *    faible), scan séquentiel acceptable pour < 10 000 suggestions par
 *    org.
 */
export const ListSuggestionsQuerySchema = z
  .object({
    /** Filtrer par décision (`true` / `false` / `pending`). */
    accepted: z.enum(SUGGESTION_ACCEPTED_FILTERS).optional(),

    /** Filtrer par présence/absence de `suggested_type_code`. */
    hasSuggestion: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),

    /** Filtrer par code de type suggéré (ex. `tshirt`). */
    suggestedTypeCode: z.string().regex(PRODUCT_TYPE_CODE_REGEX).optional(),

    /** Recherche ILIKE sur `input_text` (1–100 chars). */
    search: z.string().trim().min(1).max(100).optional(),

    /** Curseur opaque base64url pour la page suivante. */
    cursor: z.string().max(500).optional(),

    /** Nombre max de résultats par page (1–100). */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(SUGGESTIONS_LIMIT_MAX)
      .default(SUGGESTIONS_LIMIT_DEFAULT),
  })
  .strict();

export type ListSuggestionsQuery = z.infer<typeof ListSuggestionsQuerySchema>;

/**
 * Paramètre de path pour `/:id/accept`, `/:id/reject`.
 */
export const SuggestionIdParamSchema = z
  .object({
    /** UUID de la suggestion. */
    id: z.uuid(),
  })
  .strict();

export type SuggestionIdParam = z.infer<typeof SuggestionIdParamSchema>;

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Une suggestion de type de produit — ligne complète de
 * `product_type_suggestions`.
 *
 * ⚠️ **Champs "input" immuables** — `inputText`, `inputImages`,
 *    `suggestedTypeCode`, `suggestedAttributes`, `confidence`,
 *    `createdBy`, `createdAt` ne changent jamais après INSERT.
 *
 * ⚠️ **Champs "décision" mutables une fois** — `accepted`, `acceptedAt`
 *    passent de `(null, null)` à `(true|false, now())`. Une deuxième
 *    décision → 409 (idempotent par refus, pas par acceptation du
 *    nouveau choix).
 */
export class SuggestionResponse {
  @ApiProperty({
    description: 'UUID de la suggestion.',
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  @ApiProperty({
    description:
      "UUID de l'organisation. Déduit de `ctx.organizationId` à la " +
      'création, immuable.',
    format: 'uuid',
  })
  organizationId!: string;

  @ApiProperty({
    description: "Description du produit envoyée à l'IA (1–500 chars).",
    minLength: SUGGESTION_INPUT_TEXT_MIN,
    maxLength: SUGGESTION_INPUT_TEXT_MAX,
    example: 'T-shirt coton noir homme taille M',
  })
  inputText!: string;

  @ApiProperty({
    description: "URLs HTTPS des images envoyées à l'IA (0 à 5).",
    type: [String],
    example: ['https://cdn.guc.cm/tmp/suggest-abc.jpg'],
  })
  inputImages!: string[];

  /**
   * Code du type de produit suggéré par l'IA. `null` si l'IA n'a pas pu classifier (stub, ambiguïté,
   * erreur). Le client DOIT gérer ce cas (sélection manuelle).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Code du type de produit suggéré par l'IA. `null` si l'IA " +
      "n'a pas pu classifier (stub, ambiguïté, erreur). Le client " +
      'DOIT gérer ce cas (sélection manuelle).',
    nullable: true,
    pattern: PRODUCT_TYPE_CODE_REGEX.source,
    example: 'tshirt',
  })
  suggestedTypeCode!: string | null;

  @ApiProperty({
    description:
      "Attributs suggérés par l'IA — map `{ code_attribut: valeur }`. " +
      "Utilisable comme **valeurs par défaut** du formulaire, l'admin " +
      "peut les modifier avant de créer l'article. `{}` si aucune " +
      "suggestion d'attributs (stub ou IA sans détail).",
    type: Object,
    additionalProperties: true,
    example: { size: 'M', color: '#000000' },
  })
  suggestedAttributes!: Record<string, unknown>;

  /**
   * Score de confiance de l'IA (0.00 à 1.00, 2 décimales) sérialisé en string. `null` si l'IA n'a pas
   * fourni de score.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Score de confiance de l'IA (0.00 à 1.00, 2 décimales) sérialisé " +
      "en string. `null` si l'IA n'a pas fourni de score.",
    nullable: true,
    example: '0.87',
  })
  confidence!: string | null;

  @ApiPropertyOptional({
    description:
      'Décision utilisateur : `true` = acceptée, `false` = refusée, ' +
      "`null` = en attente d'arbitrage.",
    nullable: true,
    example: true,
  })
  accepted!: boolean | null;

  /**
   * Date de la décision (acceptation ou refus). `null` tant que `accepted IS NULL`. Une fois non-null,
   * la suggestion est terminale.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Date de la décision (acceptation ou refus). `null` tant que ' +
      '`accepted IS NULL`. Une fois non-null, la suggestion est ' +
      'terminale.',
    format: 'date-time',
    nullable: true,
    example: '2026-03-15T10:30:00.000Z',
  })
  acceptedAt!: string | null;

  @ApiProperty({
    description: "UUID de l'utilisateur qui a lancé la suggestion.",
    format: 'uuid',
  })
  createdBy!: string;

  @ApiProperty({
    description: 'Date et heure de la suggestion (UTC).',
    format: 'date-time',
    example: '2026-03-15T10:28:15.000Z',
  })
  createdAt!: string;
}

/**
 * Réponse paginée de `GET /v1/marketplace/suggestions`.
 */
export class ListSuggestionsResponseDto {
  @ApiProperty({
    description: 'Liste des suggestions de la page courante.',
    type: [SuggestionResponse],
  })
  items!: SuggestionResponse[];

  /**
   * Curseur opaque base64url pour la page suivante. `null` si dernière page. Encodage interne : `{c:
   * ISO, i: uuid}` (clé composite `created_at` + `id`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque base64url pour la page suivante. `null` si ' +
      'dernière page. Encodage interne : `{c: ISO, i: uuid}` (clé ' +
      'composite `created_at` + `id`).',
    nullable: true,
    example: 'eyJjIjoiMjAyNi0wMy0xNVQxMDoyODoxNVoiLCJpIjoiLi4uIn0',
  })
  nextCursor!: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/marketplace/suggestions/suggest` — miroir
 * de `SuggestProductTypeSchema`.
 *
 * ⚠️ **Réponse attendue = 201 Created** — la suggestion est un **objet
 *    créé** (nouvelle ligne `product_type_suggestions`). Le corps de la
 *    réponse est la row créée (`SuggestionResponse`).
 */
export class SuggestProductTypeRequest {
  @ApiProperty({
    description:
      "Description du produit (1–500 chars). Sert d'entrée principale " +
      "à l'IA. Ex. « T-shirt coton noir homme taille M », « Sac de riz " +
      '5 kg », « Prestation de conseil fiscal 2 heures ».',
    minLength: SUGGESTION_INPUT_TEXT_MIN,
    maxLength: SUGGESTION_INPUT_TEXT_MAX,
    example: 'T-shirt coton noir homme taille M',
  })
  @IsString()
  @MinLength(SUGGESTION_INPUT_TEXT_MIN)
  @MaxLength(SUGGESTION_INPUT_TEXT_MAX)
  inputText!: string;

  @ApiPropertyOptional({
    description:
      'URLs HTTPS des images du produit (0 à 5). Le client uploade ' +
      "d'abord via Supabase Storage, puis envoie les URLs. " +
      '`[]` ou absent = classification texte seule.',
    type: [String],
    maxItems: SUGGESTION_INPUT_IMAGES_MAX,
    default: [],
    example: ['https://cdn.guc.cm/tmp/suggest-abc.jpg'],
  })
  @IsOptional()
  @IsArray()
  @IsUrl({ protocols: ['https'] }, { each: true })
  inputImages?: string[];
}

/**
 * Corps OpenAPI de `POST /v1/marketplace/suggestions/:id/accept` —
 * **objet vide** (décision binaire). Présent uniquement pour que
 * Swagger affiche la route avec un body « {} » explicite.
 */
export class AcceptSuggestionRequest {
  // Aucun champ — décision binaire (accepted = TRUE).
  // Une V2 pourrait ajouter `note?: string` ou
  // `userCorrectionTypeCode?: string` (feedback RLHF).
}

/**
 * Corps OpenAPI de `POST /v1/marketplace/suggestions/:id/reject` —
 * **objet vide** (décision binaire). Même logique que `Accept`.
 */
export class RejectSuggestionRequest {
  // Aucun champ — décision binaire (accepted = FALSE).
}

/**
 * Filtres OpenAPI de `GET /v1/marketplace/suggestions`.
 */
export class ListSuggestionsQueryDto {
  @ApiPropertyOptional({
    description:
      'Filtrer par décision. `pending` = suggestions sans décision ' +
      '(à arbitrer). Absent = toutes.',
    enum: SUGGESTION_ACCEPTED_FILTERS,
    example: 'pending',
  })
  @IsOptional()
  @IsIn(SUGGESTION_ACCEPTED_FILTERS)
  accepted?: SuggestionAcceptedFilter;

  @ApiPropertyOptional({
    description:
      "Filtrer par présence de `suggested_type_code`. `true` = l'IA " +
      'a proposé un type, `false` = rien proposé (stub/erreur). Absent ' +
      '= tous.',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsBooleanString()
  hasSuggestion?: string;

  @ApiPropertyOptional({
    description:
      'Filtrer par code de type de produit suggéré (ex. `tshirt`). ' +
      "Utile pour analyser ce que l'IA propose le plus souvent.",
    pattern: PRODUCT_TYPE_CODE_REGEX.source,
    example: 'tshirt',
  })
  @IsOptional()
  @IsString()
  @Matches(PRODUCT_TYPE_CODE_REGEX)
  suggestedTypeCode?: string;

  @ApiPropertyOptional({
    description: 'Recherche ILIKE sur `input_text` (1–100 chars).',
    minLength: 1,
    maxLength: 100,
    example: 't-shirt',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description: 'Curseur opaque base64url pour la page suivante.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Nombre max de résultats par page (1–100).',
    minimum: 1,
    maximum: SUGGESTIONS_LIMIT_MAX,
    default: SUGGESTIONS_LIMIT_DEFAULT,
    example: 20,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(SUGGESTIONS_LIMIT_MAX)
  limit?: number;
}
