/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI) des **attributs produits** — deux périmètres liés :
 *
 *   1. **Définitions** (`product_attribute_definitions`) — CRUD de l'axe
 *      d'attribut (couleur, taille, matière…). Globales par scope de types,
 *      `code` unique par scope. Les types sélectionnent les définitions
 *      disponibles via `product_type_attribute_definitions`. Chaque définition a
 *      un `value_type` qui détermine
 *      la forme des valeurs autorisées.
 *
 *   2. **Valeurs** (`catalog_item_attribute_values`) — assignation d'une
 *      valeur d'attribut à un article du catalogue. Clé primaire composite
 *      `(catalog_item_id, attribute_definition_id)`. La forme de `value`
 *      dépend du `value_type` de la définition.
 *
 * ⚠️ **`value_type` — 6 types supportés** :
 *    - `text`         → `value: string` (max 500 chars)
 *    - `number`       → `value: number`
 *    - `color`        → `value: string` (hex `#RRGGBB` — validé par le SERVICE)
 *    - `select`       → `value: string` (parmi `possible_values`)
 *    - `multiselect`  → `value: string[]` (sous-ensemble de `possible_values`)
 *    - `boolean`      → `value: boolean`
 *
 * ⚠️ **`value_type` IMMUABLE après création** — changer de type casse
 *    toutes les valeurs existantes :
 *      - `text` → `number` : `"rouge"` devient invalide
 *      - `select` → `text` : les valeurs hors `possible_values` deviennent orphelines
 *    Pour changer de type : soft-disable la définition + recréer + migrer
 *    les valeurs article par article. Exclus de
 *    `UpdateAttributeDefinitionSchema`.
 *
 * ⚠️ **`code` IMMUABLE après création** — référence stable dans :
 *      - `v_public_catalog_items.attributes` (map `{ code: value }`),
 *      - les webhooks (`invoices/issued` payload — `product.attributes`),
 *      - les exports CSV.
 *    Changer un `code` casserait ces références silencieusement. Exclus
 *    de `UpdateAttributeDefinitionSchema`.
 *
 * ⚠️ **`possible_values` — règles strictes** :
 *      - **Obligatoire** pour `select` / `multiselect` (CHECK DB
 *        `product_attribute_select_needs_values`).
 *      - **Interdit** (doit être `null`) pour les 4 autres types (CHECK DB
 *        `product_attribute_no_values_for_scalar`).
 *      - **Unicité** imposée par Zod (`refine`) — pas de doublon.
 *      - **Borné à 50 valeurs** (plafond UX + protection payload).
 *      - **Retirer une valeur ne nettoie PAS** les
 *        `catalog_item_attribute_values` existantes. Les valeurs déjà
 *        enregistrées restent conservées et doivent être corrigées sur les
 *        articles concernés si elles ne sont plus valides.
 *
 * ⚠️ **Validation sémantique de `value` — côté SERVICE, pas Zod** — Zod
 *    accepte les 4 formes possibles (string, number, boolean, string[])
 *    sans vérifier la correspondance avec le `value_type` de la définition.
 *    Cette vérification nécessite un SELECT de la définition ; elle est
 *    faite par le service **avant** l'INSERT/UPDATE :
 *      - `text`        → string (max 500 chars)
 *      - `number`      → number (non-NaN, fini)
 *      - `color`       → string matchant `HEX_COLOR_REGEX`
 *      - `select`      → string présent dans `possible_values`
 *      - `multiselect` → array de strings ⊆ `possible_values`
 *      - `boolean`     → boolean
 *    En cas de mismatch → **422 Unprocessable Entity**
 *    `attributes.value_type_mismatch`.
 *
 * ⚠️ **`is_required` — signal UI uniquement** — le backend n'impose PAS
 *    qu'un article ait une valeur pour chaque attribut requis. L'absence
 *    de valeur n'est PAS une erreur — c'est un signal pour l'admin
 *    (« cet article n'a pas de couleur définie »). La validation « tous
 *    les attributs requis sont remplis » est faite côté frontend au
 *    moment de la publication marketplace.
 *
 * ⚠️ **`value` — taille max 2048 octets JSON** — CHECK DB
 *    `pg_column_size(value) <= 2048`. Un `multiselect` avec 50 valeurs de
 *    100 chars = ~5000 octets → refusé. Zod impose la même limite via
 *    `.refine()` (fail-safe avant le SQL).
 *
 * ⚠️ **Portées HTTP** :
 *    - `GET /v1/marketplace/product-types/:code/attribute-definitions`
 *      résout le scope du type et expose les définitions actives de ce
 *      catalogue partagé aux formulaires.
 *    - Les créations et modifications passent par
 *      `/v1/marketplace/product-type-scopes/:scope/attribute-definitions`
 *      et sont réservées aux administrateurs de la plateforme.
 *    - `GET /v1/marketplace/catalog-items/:itemId/attributes` retourne les
 *      valeurs de l'article courant. Pas de pagination (nombre de valeurs
 *      borné par les définitions du type, typiquement < 20).
 *
 *    Les valeurs restent organisationnelles. Les définitions, elles, sont
 *    globales au scope produit et réutilisables par tous ses types.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (product_attribute_definitions +
 *     catalog_item_attribute_values)
 *   - `0021_rls_supabase_hardening` (RLS tenant_isolation)
 *   - `0024_organization_marketplace` (v_public_catalog_items agrège les
 *     valeurs en JSONB via `jsonb_object_agg(code, value)`)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsBooleanString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

import {
  PRODUCT_TYPE_SCOPES,
  type ProductTypeScope,
} from '../product-types/product-types.dto';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Enum PostgreSQL `product_attribute_value_type` (migration 0018).
 *
 * - `text`        — texte libre (max 500 chars)
 * - `number`      — nombre décimal
 * - `color`       — hex `#RRGGBB`
 * - `select`      — choix unique parmi `possible_values`
 * - `multiselect` — choix multiples parmi `possible_values`
 * - `boolean`     — vrai/faux
 *
 * ⚠️ **Immuable après création** — cf. JSDoc en tête de fichier.
 */
export const ATTRIBUTE_VALUE_TYPES = [
  'text',
  'number',
  'color',
  'select',
  'multiselect',
  'boolean',
] as const;
export type AttributeValueType = (typeof ATTRIBUTE_VALUE_TYPES)[number];

/**
 * Regex `code` d'une définition d'attribut — alignée sur
 * `product_attribute_definitions_code_check`
 * (`^[a-z][a-z0-9_]{1,40}$`).
 *
 * ⚠️ **Commence par une lettre** (contrairement au code catégorie qui
 *    accepte un chiffre en tête) — les `code` d'attributs sont utilisés
 *    comme clés JSON dans `v_public_catalog_items.attributes`, et un
 *    attribut nommé `"2024_special"` serait confus dans les exports.
 *
 * @example
 *   'color'          ✓
 *   'size'           ✓
 *   'material'       ✓
 *   '2color'         ✗ (commence par un chiffre)
 *   'Color'          ✗ (majuscule)
 *   'color-name'     ✗ (tiret)
 */
export const DEFINITION_CODE_REGEX = /^[a-z][a-z0-9_]{1,40}$/;
export const DEFINITION_CODE_MAX = 40;

/**
 * Bornes du `name` — alignées sur
 * `product_attribute_definitions_name_check`
 * (`char_length(btrim(name)) BETWEEN 1 AND 60`).
 *
 * ⚠️ 60 chars max (vs 100 pour les catégories) — les noms d'attributs
 *    sont plus courts par nature (`Couleur`, `Taille`, `Matière`).
 */
export const DEFINITION_NAME_MIN = 1;
export const DEFINITION_NAME_MAX = 60;

/**
 * Plafond de chaque valeur dans `possible_values` (ex. `"Extra Large"`,
 * `"#FF0000"`, `"coton bio"`).
 */
export const POSSIBLE_VALUE_MAX = 100;

/**
 * Plafond du nombre de valeurs dans `possible_values` — 50 valeurs
 * couvrent largement une échelle de tailles (XS–4XL = 8 valeurs) ou une
 * palette de couleurs (20 couleurs). Au-delà, c'est probablement une
 * erreur de modélisation (utiliser `text` à la place).
 *
 * ⚠️ Contrainte aussi appliquée par Zod (`.max(50)`) — pas de CHECK DB,
 *    mais aligné côté applicatif.
 */
export const POSSIBLE_VALUES_COUNT_MAX = 50;

/**
 * Bornes de `sortOrder` — smallint PostgreSQL (`-32768..32767`), mais
 * l'API restreint à `0..32767` (choix UX : ordre d'affichage positif,
 * plus petit = plus haut).
 */
export const ATTRIBUTE_SORT_ORDER_MIN = 0;
export const ATTRIBUTE_SORT_ORDER_MAX = 32767;

/**
 * Regex hex d'une couleur — **utilisée par le SERVICE**, pas par Zod
 * (Zod ne connaît pas le `value_type` de la définition au moment du
 * parse). Le service vérifie `value.match(HEX_COLOR_REGEX)` quand la
 * définition a `value_type = 'color'`, sinon → 422.
 *
 * Accepte majuscules et minuscules (`#FF0000` et `#ff0000` équivalents).
 * Refuse `#FFF` (3 digits) et `#FF00` (4 digits) — seul le format
 * `#RRGGBB` (6 digits) est accepté par cohérence avec le thème org
 * (`organizations_theme_check` utilise le même format).
 */
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

/**
 * Taille max d'une valeur en JSONB — alignée sur
 * `catalog_item_attribute_values_value_check`
 * (`pg_column_size(value) <= 2048`).
 *
 * ⚠️ **Vérifiée par Zod** via `.refine()` (approximation via
 *    `JSON.stringify(...).length`) — fail-fast avant le SQL.
 */
export const MAX_ATTRIBUTE_VALUE_BYTES = 2048;

/**
 * Longueur max d'une valeur scalaire (`text`, `color`, `select`) —
 * garde-fou Zod avant le byte-size refine. 500 chars couvrent
 * largement une description courte (`"coton bio certifié GOTS"`).
 */
export const MAX_ATTRIBUTE_VALUE_STRING_LENGTH = 500;

/**
 * Longueur max d'un élément d'array `multiselect` — 200 chars (une
 * valeur de multi-select est typiquement plus courte qu'un texte libre).
 */
export const MAX_MULTISELECT_ITEM_LENGTH = 200;

/**
 * Plafond du nombre d'éléments dans un array `multiselect` — même
 * valeur que `POSSIBLE_VALUES_COUNT_MAX` (on ne peut pas sélectionner
 * plus de valeurs qu'il n'en existe).
 */
export const MAX_MULTISELECT_COUNT = POSSIBLE_VALUES_COUNT_MAX;

/**
 * Plafonds de pagination — alignés sur les autres modules marketplace
 * (`catalog-items`, `categories`).
 */
export const ATTRIBUTE_DEFINITIONS_LIMIT_MAX = 100;
export const ATTRIBUTE_DEFINITIONS_LIMIT_DEFAULT = 50;

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — DÉFINITIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Array Zod pour `possible_values` — factorisé car utilisé dans Create
 * et Update :
 *   - 1 à 50 valeurs
 *   - chaque valeur 1–100 chars, trimmed
 *   - **pas de doublon** (refine sur unicité)
 */
const PossibleValuesArraySchema = z
  .array(z.string().trim().min(1).max(POSSIBLE_VALUE_MAX))
  .min(1)
  .max(POSSIBLE_VALUES_COUNT_MAX)
  .refine(
    (arr) => new Set(arr).size === arr.length,
    'Valeurs possibles en double interdites',
  );

/**
 * Corps de création d'une définition d'attribut globale au scope produit.
 * La définition est partagée par scope; sa disponibilité pour un type est
 * gérée séparément par `product_type_attribute_definitions`.
 */
export const CreateAttributeDefinitionSchema = z
  .object({
    /**
     * Code snake_case unique par scope produit (commence par une lettre,
     * 1–40 chars). **Immuable** après création.
     */
    code: z
      .string()
      .trim()
      .regex(
        DEFINITION_CODE_REGEX,
        'Code snake_case commençant par une lettre (1–40 chars)',
      )
      .max(DEFINITION_CODE_MAX),

    /** Nom affiché (1–60 chars, espaces de bord trimés). */
    name: z.string().trim().min(DEFINITION_NAME_MIN).max(DEFINITION_NAME_MAX),

    /**
     * Type de valeur. Détermine la forme autorisée pour `value` (cf.
     * JSDoc en tête). **Immuable** après création.
     */
    valueType: z.enum(ATTRIBUTE_VALUE_TYPES),

    /**
     * Valeurs possibles.
     *   - **Obligatoire** (1–50 valeurs uniques) pour `select`/`multiselect`.
     *   - **Interdit** (doit être `null`) pour les 4 autres types.
     *   - Validé par `.refine()` ci-dessous.
     */
    possibleValues: PossibleValuesArraySchema.nullable().optional(),

    /**
     * Signale à l'UI que ce champ doit être rempli pour chaque article.
     * Purement indicatif côté backend (cf. JSDoc en tête).
     */
    isRequired: z.boolean().optional(),

    /** Ordre d'affichage (0..32767, plus petit = plus haut). */
    sortOrder: z
      .number()
      .int()
      .min(ATTRIBUTE_SORT_ORDER_MIN)
      .max(ATTRIBUTE_SORT_ORDER_MAX)
      .optional(),

    /** Définition active dès la création (défaut DB `true`). */
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.valueType === 'select' || d.valueType === 'multiselect'
        ? d.possibleValues != null && d.possibleValues.length > 0
        : d.possibleValues == null,
    {
      message:
        '`possibleValues` est obligatoire pour select/multiselect et interdit sinon.',
      path: ['possibleValues'],
    },
  );

export type CreateAttributeDefinitionDto = z.infer<
  typeof CreateAttributeDefinitionSchema
>;

/**
 * Corps de `PATCH /v1/marketplace/product-type-scopes/:scope/attribute-definitions/:id` — mise à
 * jour partielle. Tous les champs optionnels.
 *
 * ⚠️ `code` et `valueType` **exclus** — immuables (cf. JSDoc en tête).
 *
 * ⚠️ **Retirer une valeur de `possible_values` ne nettoie PAS** les
 *    `catalog_item_attribute_values` déjà enregistrées. Les valeurs
 *    historiques sont conservées et doivent être corrigées sur les
 *    articles concernés si elles ne sont plus valides.
 */
export const UpdateAttributeDefinitionSchema = z
  .object({
    /** Nouveau nom (1–60 chars). */
    name: z
      .string()
      .trim()
      .min(DEFINITION_NAME_MIN)
      .max(DEFINITION_NAME_MAX)
      .optional(),

    /**
     * Nouvelles valeurs possibles. Si fourni, remplace **intégralement**
     * l'array (pas de merge). `null` autorisé uniquement si la définition
     * actuelle n'est pas `select`/`multiselect` (vérification côté
     * service, car le `valueType` n'est pas dans le body PATCH).
     */
    possibleValues: PossibleValuesArraySchema.nullable().optional(),

    /** Nouveau flag "requis" (indicatif UI). */
    isRequired: z.boolean().optional(),

    /** Nouvel ordre d'affichage. */
    sortOrder: z
      .number()
      .int()
      .min(ATTRIBUTE_SORT_ORDER_MIN)
      .max(ATTRIBUTE_SORT_ORDER_MAX)
      .optional(),

    /**
     * Soft-disable (`false`) ou réactivation (`true`). Une définition
     * désactivée n'est plus proposée pour de nouvelles assignations, mais
     * les valeurs existantes restent en base.
     */
    isActive: z.boolean().optional(),
  })
  .strict();

export type UpdateAttributeDefinitionDto = z.infer<
  typeof UpdateAttributeDefinitionSchema
>;

/**
 * Filtres des endpoints de lecture et d'administration des définitions
 * par scope de type produit.
 *
 * ⚠️ **`search`** — ILIKE sur `name` et `code`. Pas d'index trigram côté
 *    DB (nombre de définitions limité par scope), scan séquentiel acceptable.
 */
export const ListAttributeDefinitionsQuerySchema = z
  .object({
    /** Filtrer par type de valeur. */
    valueType: z.enum(ATTRIBUTE_VALUE_TYPES).optional(),

    /** Filtrer par état. `true` = actives, `false` = désactivées, absent = toutes. */
    isActive: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),

    /** Recherche ILIKE sur `name` et `code`. */
    search: z.string().trim().min(1).max(100).optional(),

    /** Curseur opaque base64url pour la page suivante. */
    cursor: z.string().max(500).optional(),

    /** Nombre max de résultats par page. */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(ATTRIBUTE_DEFINITIONS_LIMIT_MAX)
      .default(ATTRIBUTE_DEFINITIONS_LIMIT_DEFAULT),
  })
  .strict();

export type ListAttributeDefinitionsQuery = z.infer<
  typeof ListAttributeDefinitionsQuerySchema
>;

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — VALEURS D'ATTRIBUTS (ASSIGNATION À UN ARTICLE)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Union Zod acceptant les 4 formes scalaires/array de `value`.
 * Les bornes de taille préviennent les payloads abusifs avant le
 * byte-size refine final :
 *   - string : max 500 chars
 *   - array  : max 50 éléments, chaque élément max 200 chars
 *   - number / boolean : pas de borne (déjà bornés par IEEE 754)
 */
const AttributeValueUnion = z.union([
  z.string().max(MAX_ATTRIBUTE_VALUE_STRING_LENGTH),
  z.number().finite(),
  z.boolean(),
  z
    .array(z.string().max(MAX_MULTISELECT_ITEM_LENGTH))
    .max(MAX_MULTISELECT_COUNT),
]);

/**
 * Corps de `PUT /catalog-items/:itemId/attributes/:definitionId` — upsert
 * d'une valeur d'attribut sur un article du catalogue.
 *
 * ⚠️ `catalogItemId` et `attributeDefinitionId` sont dans l'**URL**, pas
 *    dans le body.
 *
 * ⚠️ `PUT` (idempotent) — un second appel avec la même valeur retourne
 *    200 sans modification. Pour supprimer une valeur :
 *    `DELETE /catalog-items/:itemId/attributes/:definitionId`.
 */
export const SetAttributeValueSchema = z
  .object({
    /**
     * Valeur de l'attribut. La forme doit correspondre au `value_type`
     * de la définition — vérification faite par le SERVICE (retourne
     * 422 en cas de mismatch).
     */
    value: AttributeValueUnion.refine(
      (v) =>
        Buffer.byteLength(JSON.stringify(v), 'utf8') <=
        MAX_ATTRIBUTE_VALUE_BYTES,
      `Valeur trop volumineuse (max ${MAX_ATTRIBUTE_VALUE_BYTES} octets JSON)`,
    ),
  })
  .strict();

export type SetAttributeValueDto = z.infer<typeof SetAttributeValueSchema>;

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Une définition d'attribut — ligne complète de
 * `product_attribute_definitions`, partagée dans son scope produit.
 */
export class AttributeDefinitionResponse {
  @ApiProperty({
    description: "UUID de la définition d'attribut.",
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  @ApiProperty({
    description:
      'Scope de type produit qui partage cette définition avec les autres ' +
      'types du même domaine.',
    enum: PRODUCT_TYPE_SCOPES,
    example: 'fashion',
  })
  productTypeScope!: ProductTypeScope;

  @ApiProperty({
    description:
      'Code snake_case unique par scope produit (commence par une ' +
      'lettre). **Immuable** après création (référence stable dans les ' +
      'webhooks et exports).',
    pattern: DEFINITION_CODE_REGEX.source,
    maxLength: DEFINITION_CODE_MAX,
    example: 'color',
  })
  code!: string;

  @ApiProperty({
    description: 'Nom affiché (1–60 chars).',
    minLength: DEFINITION_NAME_MIN,
    maxLength: DEFINITION_NAME_MAX,
    example: 'Couleur',
  })
  name!: string;

  @ApiProperty({
    description: 'Type de valeur. **Immuable** après création.',
    enum: ATTRIBUTE_VALUE_TYPES,
    example: 'color',
  })
  valueType!: AttributeValueType;

  @ApiPropertyOptional({
    description:
      'Valeurs possibles (uniquement `select`/`multiselect`). Array ' +
      'unique, 1–50 éléments, chaque élément 1–100 chars. `null` pour ' +
      'les 4 autres types.',
    type: [String],
    nullable: true,
    example: ['XS', 'S', 'M', 'L', 'XL'],
  })
  possibleValues!: string[] | null;

  @ApiProperty({
    description:
      'Indicatif UI — signal que ce champ doit être rempli pour chaque ' +
      'article. Pas de validation côté backend.',
    example: false,
  })
  isRequired!: boolean;

  @ApiProperty({
    description: "Ordre d'affichage (0..32767, plus petit = plus haut).",
    minimum: ATTRIBUTE_SORT_ORDER_MIN,
    maximum: ATTRIBUTE_SORT_ORDER_MAX,
    example: 10,
  })
  sortOrder!: number;

  @ApiProperty({
    description:
      'Définition active — proposée dans le formulaire de création ' +
      "d'article. Une définition désactivée n'est plus proposée mais les " +
      'valeurs existantes restent en base.',
    example: true,
  })
  isActive!: boolean;

  @ApiProperty({
    description: 'Date et heure de création (UTC).',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  createdAt!: string;

  @ApiProperty({
    description: 'Date et heure de la dernière modification (UTC).',
    format: 'date-time',
    example: '2026-03-15T10:30:00.000Z',
  })
  updatedAt!: string;
}

/**
 * Valeur d'attribut assignée à un article — ligne de
 * `catalog_item_attribute_values`.
 */
export class AttributeValueResponse {
  @ApiProperty({
    description: "UUID de l'article du catalogue concerné.",
    format: 'uuid',
    example: '3c2e6679-7425-40de-944b-e07fc1f90ae7',
  })
  catalogItemId!: string;

  @ApiProperty({
    description: "UUID de la définition d'attribut.",
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  attributeDefinitionId!: string;

  @ApiProperty({
    description: "UUID de l'organisation propriétaire (dénormalisé).",
    format: 'uuid',
  })
  organizationId!: string;

  @ApiProperty({
    description:
      'Valeur — forme dépendante du `value_type` de la définition : ' +
      'string pour text/color/select, number pour number, boolean pour ' +
      'boolean, string[] pour multiselect.',
    example: '#000000',
    oneOf: [
      { type: 'string', example: '#000000' },
      { type: 'number', example: 42 },
      { type: 'boolean', example: true },
      { type: 'array', items: { type: 'string' }, example: ['rouge', 'bleu'] },
    ],
  })
  value!: string | number | boolean | string[];
}

/**
 * Réponse paginée des définitions associées à un type de produit.
 */
export class ListAttributeDefinitionsResponseDto {
  @ApiProperty({
    description: 'Liste des définitions de la page courante.',
    type: [AttributeDefinitionResponse],
  })
  items!: AttributeDefinitionResponse[];

  /**
   * Curseur opaque base64url pour la page suivante. `null` si dernière page.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque base64url pour la page suivante. `null` si ' +
      'dernière page.',
    nullable: true,
    example: 'eyJzbyI6MTAsIm4iOiJDb3VsZXVyIiwiaSI6Ii4uLiJ9',
  })
  nextCursor!: string | null;
}

/**
 * Association entre un type de produit et une définition de son scope.
 */
export class ProductTypeAttributeLinkResponse {
  @ApiProperty({ example: 'tshirt' })
  productTypeCode!: string;

  @ApiProperty({ format: 'uuid' })
  attributeDefinitionId!: string;

  @ApiProperty({ enum: PRODUCT_TYPE_SCOPES })
  productTypeScope!: ProductTypeScope;

  @ApiProperty({
    description:
      'Override du caractère obligatoire; `null` hérite de la définition.',
    nullable: true,
    type: Boolean,
  })
  isRequiredOverride!: boolean | null;

  @ApiProperty({ minimum: 0, maximum: 32767 })
  sortOrder!: number;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

/** Associations configurées pour un type de produit. */
export class ListProductTypeAttributeLinksResponseDto {
  @ApiProperty({ type: [ProductTypeAttributeLinkResponse] })
  items!: ProductTypeAttributeLinkResponse[];
}

/**
 * Réponse de `GET /catalog-items/:itemId/attributes` — liste les valeurs
 * d'attributs assignées à un article.
 *
 * ⚠️ **Pas de pagination** — le nombre d'attributs par article est borné
 *    par le nombre de définitions actives du scope produit (typiquement
 *    < 20). Payload < 4 Ko même avec tous les attributs remplis.
 *
 * ⚠️ **Pas de JOIN sur les noms** — la réponse contient les UUIDs bruts.
 *    Le client fait un JOIN côté client avec
 *    `GET /product-types/:code/attribute-definitions`
 *    (endpoint léger, mis en cache). Évite les N+1 côté serveur.
 */
export class ListAttributeValuesForItemResponseDto {
  @ApiProperty({
    description: "Valeurs d'attributs assignées à l'article.",
    type: [AttributeValueResponse],
  })
  items!: AttributeValueResponse[];
}

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/marketplace/product-type-scopes/:scope/attribute-definitions` — miroir
 * de `CreateAttributeDefinitionSchema`.
 */
export class CreateAttributeDefinitionRequest {
  @ApiProperty({
    description:
      'Code snake_case unique par scope produit (commence par une ' +
      'lettre, 1–40 chars). **Immuable** après création.',
    pattern: DEFINITION_CODE_REGEX.source,
    maxLength: DEFINITION_CODE_MAX,
    example: 'color',
  })
  @IsString()
  @Matches(DEFINITION_CODE_REGEX)
  @MaxLength(DEFINITION_CODE_MAX)
  code!: string;

  @ApiProperty({
    description: 'Nom affiché (1–60 chars).',
    minLength: DEFINITION_NAME_MIN,
    maxLength: DEFINITION_NAME_MAX,
    example: 'Couleur',
  })
  @IsString()
  @MinLength(DEFINITION_NAME_MIN)
  @MaxLength(DEFINITION_NAME_MAX)
  name!: string;

  @ApiProperty({
    description:
      'Type de valeur. **Immuable** après création. Détermine la forme ' +
      'autorisée pour `value` sur les assignations.',
    enum: ATTRIBUTE_VALUE_TYPES,
    example: 'color',
  })
  @IsIn(ATTRIBUTE_VALUE_TYPES)
  valueType!: AttributeValueType;

  @ApiPropertyOptional({
    description:
      'Valeurs possibles (obligatoire pour `select`/`multiselect`, ' +
      'interdit sinon). Array unique, 1–50 éléments, chaque élément ' +
      '1–100 chars.',
    type: [String],
    nullable: true,
    example: ['XS', 'S', 'M', 'L', 'XL'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  possibleValues?: string[] | null;

  @ApiPropertyOptional({
    description:
      "Signale à l'UI que ce champ doit être rempli pour chaque " +
      'article. Pas de validation backend.',
    default: false,
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @ApiPropertyOptional({
    description: "Ordre d'affichage (0..32767, plus petit = plus haut).",
    minimum: ATTRIBUTE_SORT_ORDER_MIN,
    maximum: ATTRIBUTE_SORT_ORDER_MAX,
    default: 0,
    example: 10,
  })
  @IsOptional()
  @IsInt()
  @Min(ATTRIBUTE_SORT_ORDER_MIN)
  @Max(ATTRIBUTE_SORT_ORDER_MAX)
  sortOrder?: number;

  @ApiPropertyOptional({
    description: 'Définition active dès la création (défaut `true`).',
    default: true,
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Corps OpenAPI de `PATCH /v1/marketplace/product-type-scopes/:scope/attribute-definitions/:id` —
 * miroir de `UpdateAttributeDefinitionSchema`.
 *
 * ⚠️ `code` et `valueType` **exclus** — immuables après création.
 */
export class UpdateAttributeDefinitionRequest {
  @ApiPropertyOptional({
    description: 'Nouveau nom (1–60 chars).',
    minLength: DEFINITION_NAME_MIN,
    maxLength: DEFINITION_NAME_MAX,
  })
  @IsOptional()
  @IsString()
  @MinLength(DEFINITION_NAME_MIN)
  @MaxLength(DEFINITION_NAME_MAX)
  name?: string;

  @ApiPropertyOptional({
    description:
      "Nouvelles valeurs possibles (remplace intégralement l'array). " +
      'Array unique, 1–50 éléments. `null` autorisé uniquement pour les ' +
      'types non-select (vérification service).',
    type: [String],
    nullable: true,
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  possibleValues?: string[] | null;

  @ApiPropertyOptional({
    description: 'Nouveau flag "requis" (indicatif UI).',
  })
  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @ApiPropertyOptional({
    description: "Nouvel ordre d'affichage.",
    minimum: ATTRIBUTE_SORT_ORDER_MIN,
    maximum: ATTRIBUTE_SORT_ORDER_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(ATTRIBUTE_SORT_ORDER_MIN)
  @Max(ATTRIBUTE_SORT_ORDER_MAX)
  sortOrder?: number;

  @ApiPropertyOptional({
    description:
      "`false` = soft-disable (n'est plus proposée pour de nouvelles " +
      'assignations). `true` = réactiver.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Configuration optionnelle de l'association type-définition.
 * Les champs absents héritent des valeurs par défaut de la définition.
 */
export const SetProductTypeAttributeLinkSchema = z
  .object({
    isRequiredOverride: z.boolean().nullable().optional(),
    sortOrder: z.number().int().min(0).max(32767).optional(),
  })
  .strict();

export type SetProductTypeAttributeLinkDto = z.infer<
  typeof SetProductTypeAttributeLinkSchema
>;

/** Corps OpenAPI de PUT association type-définition. */
export class SetProductTypeAttributeLinkRequest {
  @ApiPropertyOptional({
    description:
      'Override du caractère obligatoire. `null` ou absent hérite de la définition.',
    nullable: true,
    type: Boolean,
  })
  @IsOptional()
  @IsBoolean()
  isRequiredOverride?: boolean | null;

  @ApiPropertyOptional({
    description: "Ordre d'affichage propre à ce type.",
    minimum: 0,
    maximum: 32767,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(32767)
  sortOrder?: number;
}

/**
 * Filtres OpenAPI des définitions par type de produit.
 */
export class ListAttributeDefinitionsQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer par type de valeur.',
    enum: ATTRIBUTE_VALUE_TYPES,
  })
  @IsOptional()
  @IsIn(ATTRIBUTE_VALUE_TYPES)
  valueType?: AttributeValueType;

  @ApiPropertyOptional({
    description:
      '`true` = actives seulement, `false` = désactivées seulement, ' +
      'absent = toutes.',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsBooleanString()
  isActive?: string;

  @ApiPropertyOptional({
    description: 'Recherche ILIKE sur `name` et `code` (1–100 chars).',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({
    description: 'Curseur opaque pour la page suivante.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Nombre max de résultats par page.',
    minimum: 1,
    maximum: ATTRIBUTE_DEFINITIONS_LIMIT_MAX,
    default: ATTRIBUTE_DEFINITIONS_LIMIT_DEFAULT,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(ATTRIBUTE_DEFINITIONS_LIMIT_MAX)
  limit?: number;
}

/**
 * Corps OpenAPI de `PUT /catalog-items/:itemId/attributes/:definitionId`
 * — miroir de `SetAttributeValueSchema`.
 *
 * ⚠️ La validation sémantique (type conforme au `value_type` de la
 *    définition) est faite par le SERVICE (retourne 422 en cas de
 *    mismatch). Zod vérifie uniquement la **forme** (string | number |
 *    boolean | string[]) et la **taille** (≤ 2048 octets JSON).
 */
export class SetAttributeValueRequest {
  @ApiProperty({
    description:
      "Valeur de l'attribut. La forme doit correspondre au `value_type` " +
      'de la définition — vérification faite par le service.\n\n' +
      '- `text` : string (max 500 chars)\n' +
      '- `number` : number (fini, non-NaN)\n' +
      '- `color` : string matchant `^#[0-9a-fA-F]{6}$`\n' +
      '- `select` : string ∈ `possible_values`\n' +
      '- `multiselect` : string[] ⊆ `possible_values` (max 50 éléments)\n' +
      '- `boolean` : boolean\n\n' +
      'Taille totale ≤ 2048 octets JSON.',
    example: '#000000',
    oneOf: [
      { type: 'string', maxLength: MAX_ATTRIBUTE_VALUE_STRING_LENGTH },
      { type: 'number' },
      { type: 'boolean' },
      {
        type: 'array',
        items: { type: 'string', maxLength: MAX_MULTISELECT_ITEM_LENGTH },
        maxItems: MAX_MULTISELECT_COUNT,
      },
    ],
  })
  value!: string | number | boolean | string[];
}
