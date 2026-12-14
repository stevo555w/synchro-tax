/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI) du **référentiel GLOBAL des types de produits**
 * (`product_types`, migration 0018).
 *
 * ⚠️ **Table PLATEFORME — PAS org-scoped** — partagée entre toutes les
 *    organisations. Aucune RLS `tenant_isolation` : lecture universelle.
 *    Le seed initial (28 types) est chargé par la migration 0018.
 *
 * ⚠️ **Lecture publique, écritures plateforme** :
 *    - `GET /product-types` et `GET /product-types/:code` restent
 *      publics afin d'alimenter les formulaires et vitrines.
 *    - `POST`, `PATCH` et `DELETE` logique sont réservés aux
 *      administrateurs plateforme (`platform.manage_marketplace`).
 *    - La désactivation logique préserve les références depuis
 *      `catalog_items.product_type_code`; elle est réversible via PATCH.
 *
 * ⚠️ **Endpoints `@Public()`** — aucune session requise. Utiles :
 *    1. **Formulaire de création d'article** — le frontend admin
 *       propose les types disponibles et charge ensuite leurs
 *       définitions via les associations de type.
 *    2. **Formulaire de suggestion IA** (`POST /suggestions`) — le
 *       client peut pré-sélectionner un type avant l'appel, ou
 *       post-traiter la réponse IA avec la liste des types valides.
 *    3. **Vitrine publique** — filtrage par type sur la marketplace
 *       (`?productTypeCode=tshirt`).
 *
 * ⚠️ **`scope` — 9 valeurs métier (enum DB `product_type_scope`)** :
 *    `fashion`, `footwear`, `electronics`, `food`, `home`, `beauty`,
 *    `service`, `digital`, `other`. Utilisé pour :
 *    - filtrage UI (`?scope=fashion` → t-shirts, robes, pantalons…),
 *    - catégorisation de la marketplace publique (sections par domaine),
 *    - analytics (répartition des articles par domaine).
 *
 * ⚠️ **Pas de pagination cursored** — `limit` + `offset` sont
 *    conservés pour ce référentiel global, avec un tri déterministe
 *    par `sort_order` puis `code`.
 *
 * ⚠️ **Code immuable** — `code` est la clé primaire référencée par les
 *    articles. Il est fourni à la création et exclu du schéma PATCH.
 *    Le scope peut être modifié; la migration d'administration retire
 *    alors les associations d'attributs qui ne correspondent plus.
 *
 * ⚠️ **`label` vs `name`** — la colonne s'appelle `label` (pas `name`)
 *    en DB. Ne pas confondre avec `product_attribute_definitions.name`
 *    (nom d'une définition globale rattachée à un type de produit). Un
 *    `product_type` a un `label` court (`"T-shirt"`), une
 *    `attribute_definition` a un `name` (`"Couleur"`).
 *
 * ⚠️ **`iconName` — bibliothèque frontend** — référence une icône de la
 *    bibliothèque utilisée côté web (`lucide-react`). Pas de validation
 *    serveur (le frontend fallback sur `shirt` si la clé est inconnue).
 *    Max 60 chars (CHECK DB).
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations concernées :
 *   - `0018_commerce_payroll` (create + seed 28 types)
 *   - `0021_rls_supabase_hardening` (privilèges initiaux en lecture seule)
 *   - `0044_product_types_admin_crud` (écritures plateforme)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBooleanString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { z } from 'zod';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Enum PostgreSQL `product_type_scope` (migration 0018) — catégorisation
 * métier large d'un type de produit.
 *
 * - `fashion`     — mode (t-shirts, robes, pantalons, vestes)
 * - `footwear`    — chaussures (baskets, sandales, bottes)
 * - `electronics` — électronique (téléphones, ordinateurs, casques)
 * - `food`        — alimentation (légumes, fruits, viandes, pains)
 * - `home`        — maison (meubles, ustensiles)
 * - `beauty`      — cosmétiques (crèmes, parfums)
 * - `service`     — prestations (heures, forfaits, journalier)
 * - `digital`     — biens numériques (fichiers, abonnements)
 * - `other`       — divers (fourre-tout)
 */
export const PRODUCT_TYPE_SCOPES = [
  'fashion',
  'footwear',
  'electronics',
  'food',
  'home',
  'beauty',
  'service',
  'digital',
  'other',
] as const;
export type ProductTypeScope = (typeof PRODUCT_TYPE_SCOPES)[number];
export const ProductTypeScopeSchema = z.enum(PRODUCT_TYPE_SCOPES);

/**
 * Labels français des scopes — utilisés par le frontend pour les
 * dropdowns et les sections de la marketplace publique. **Ne pas**
 * confondre avec `product_types.label` (nom du type, ex. `"T-shirt"`).
 *
 * Exporté pour éviter la duplication côté web (`apps/web/...`) — le
 * frontend peut importer cette constante depuis `@guc/contracts` (à
 * exposer V2) ou la répliquer. Une désynchronisation serait cosmétique
 * mais à éviter.
 */
export const PRODUCT_TYPE_SCOPE_LABELS: Readonly<
  Record<ProductTypeScope, string>
> = {
  fashion: 'Mode',
  footwear: 'Chaussures',
  electronics: 'Électronique',
  food: 'Alimentation',
  home: 'Maison',
  beauty: 'Beauté',
  service: 'Services',
  digital: 'Numérique',
  other: 'Autres',
} as const;

/**
 * Regex `code` d'un type de produit — alignée sur
 * `product_types_code_check` (`^[a-z][a-z0-9_]{1,40}$`).
 *
 * ⚠️ **Commence par une lettre** (comme `product_attribute_definitions.code`)
 *    — utilisé comme clé dans `catalog_items.product_type_code` (FK) et
 *    dans les payloads JSON de la marketplace. Un code commençant par un
 *    chiffre serait confus.
 *
 * ⚠️ **Snake_case minuscule** — pas de tiret (contrairement au slug
 *    d'article ou d'organisation). Les codes sont des **identifiants
 *    programmatiques** (référencés en SQL, dans les webhooks, dans les
 *    règles d'automatisation), pas des URL.
 *
 * @example
 *   'tshirt'          ✓
 *   'sneaker'         ✓
 *   'service_hour'    ✓
 *   'Tshirt'          ✗ (majuscule)
 *   'tshirt-blanc'    ✗ (tiret)
 *   '2tshirt'         ✗ (commence par un chiffre)
 */
export const PRODUCT_TYPE_CODE_REGEX = /^[a-z][a-z0-9_]{1,40}$/;
export const PRODUCT_TYPE_CODE_MAX = 40;

/**
 * Bornes du `label` — alignées sur `product_types_label_check`
 * (`char_length(btrim(label)) BETWEEN 1 AND 60`).
 *
 * ⚠️ 60 chars max (cohérent avec `attribute_definitions.name`).
 */
export const PRODUCT_TYPE_LABEL_MIN = 1;
export const PRODUCT_TYPE_LABEL_MAX = 60;

/**
 * Longueur max de `iconName` — alignée sur
 * `product_types_icon_name_check` (`icon_name IS NULL OR
 * char_length(icon_name) <= 60`).
 */
export const PRODUCT_TYPE_ICON_NAME_MAX = 60;

/**
 * Bornes de `sortOrder` — smallint PostgreSQL (`-32768..32767`), mais
 * l'API restreint à `0..32767` (choix UX : ordre d'affichage positif,
 * plus petit = plus haut).
 */
export const PRODUCT_TYPE_SORT_ORDER_MIN = 0;
export const PRODUCT_TYPE_SORT_ORDER_MAX = 32767;

/**
 * Plafonds de pagination — alignés sur les autres modules marketplace.
 * La pagination offset-based est conservée pour ce référentiel global.
 */
export const PRODUCT_TYPES_LIMIT_MAX = 100;
export const PRODUCT_TYPES_LIMIT_DEFAULT = 50;

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — QUERY
// ════════════════════════════════════════════════════════════════════════════

/**
 * Filtres de `GET /v1/marketplace/product-types` — liste paginée du
 * référentiel global.
 *
 * ⚠️ **Pagination simple `limit` + `offset`** — le tri reste
 *    déterministe par `sort_order` puis `code`.
 *
 * ⚠️ **`isActive` défaut = `true` (côté service)** — par défaut, seuls
 *    les types actifs sont proposés (les types désactivés sont retirés
 *    progressivement lors d'une migration V2). Le client peut passer
 *    `?isActive=false` pour lister les désactivés (admin uniquement,
 *    usage rare).
 */
export const ListProductTypesQuerySchema = z
  .object({
    /** Filtrer par scope métier (`fashion`, `food`, etc.). */
    scope: z.enum(PRODUCT_TYPE_SCOPES).optional(),

    /**
     * Filtrer par état. `true` = actifs seulement, `false` = désactivés,
     * absent = tous (le service applique `true` par défaut).
     */
    isActive: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),

    /**
     * Recherche ILIKE sur `label` et `code` — 1–100 chars.
     */
    search: z.string().trim().min(1).max(100).optional(),

    /** Nombre max de résultats par page (1–100). */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(PRODUCT_TYPES_LIMIT_MAX)
      .default(PRODUCT_TYPES_LIMIT_DEFAULT),

    /**
     * Décalage pour la pagination simple (`offset`).
     *
     * ⚠️ **Pas de curseur** — l'ordre est déterministe et la pagination
     *    reste compatible avec les listes existantes.
     */
    offset: z.coerce.number().int().min(0).default(0),
  })
  .strict();

export type ListProductTypesQuery = z.infer<typeof ListProductTypesQuerySchema>;

/**
 * Paramètre de path de `GET /v1/marketplace/product-types/:code` —
 * récupération d'un type par son code.
 *
 * ⚠️ **`code` = clé primaire** de `product_types`. Un code inconnu
 *    retourne 404 `product_types.not_found`.
 */
export const GetProductTypeByCodeParamSchema = z
  .object({
    /** Code snake_case du type (`tshirt`, `sneaker`, etc.). */
    code: z
      .string()
      .trim()
      .regex(PRODUCT_TYPE_CODE_REGEX, 'Code snake_case attendu')
      .max(PRODUCT_TYPE_CODE_MAX),
  })
  .strict();

export type GetProductTypeByCodeParam = z.infer<
  typeof GetProductTypeByCodeParamSchema
>;

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — ÉCRITURE ADMIN PLATEFORME
// ════════════════════════════════════════════════════════════════════════════

/**
 * Création d'un type dans le référentiel global.
 *
 * Le code est immuable après création, car il est référencé par les
 * articles. Les valeurs par défaut de tri et d'état sont matérialisées
 * ici afin que l'API et PostgreSQL appliquent le même contrat.
 */
export const CreateProductTypeSchema = z
  .object({
    /** Clé primaire snake_case référencée par `catalog_items`. */
    code: z
      .string()
      .trim()
      .regex(PRODUCT_TYPE_CODE_REGEX, 'Code snake_case attendu')
      .max(PRODUCT_TYPE_CODE_MAX),
    /** Libellé affiché du type de produit. */
    label: z
      .string()
      .trim()
      .min(PRODUCT_TYPE_LABEL_MIN)
      .max(PRODUCT_TYPE_LABEL_MAX),
    /** Scope métier et enum PostgreSQL associé. */
    scope: ProductTypeScopeSchema,
    /** Icône Lucide facultative; `null` laisse le frontend choisir son fallback. */
    iconName: z
      .string()
      .trim()
      .max(PRODUCT_TYPE_ICON_NAME_MAX)
      .nullable()
      .optional()
      .transform((value) => (value === '' ? null : (value ?? null))),
    /** Ordre d'affichage; les petites valeurs sont affichées en premier. */
    sortOrder: z
      .number()
      .int()
      .min(PRODUCT_TYPE_SORT_ORDER_MIN)
      .max(PRODUCT_TYPE_SORT_ORDER_MAX)
      .optional()
      .default(0),
    /** État initial; désactivé exclut le type de la liste publique par défaut. */
    isActive: z.boolean().optional().default(true),
  })
  .strict();

export type CreateProductTypeDto = z.infer<typeof CreateProductTypeSchema>;

/**
 * Mise à jour partielle d'un type existant.
 *
 * `code` est volontairement absent : les articles stockent ce code
 * comme clé étrangère. Un corps vide est accepté et retourne l'état courant.
 */
export const UpdateProductTypeSchema = z
  .object({
    /** Nouveau libellé affiché. */
    label: z
      .string()
      .trim()
      .min(PRODUCT_TYPE_LABEL_MIN)
      .max(PRODUCT_TYPE_LABEL_MAX)
      .optional(),
    /**
     * Nouveau scope métier. Changer de scope supprime les associations
     * d'attributs de l'ancien scope via le trigger de base de données.
     */
    scope: ProductTypeScopeSchema.optional(),
    /** Icône Lucide facultative; `null` supprime l'icône personnalisée. */
    iconName: z
      .string()
      .trim()
      .max(PRODUCT_TYPE_ICON_NAME_MAX)
      .nullable()
      .optional()
      .transform((value) => (value === '' ? null : value)),
    /** Nouvel ordre d'affichage. */
    sortOrder: z
      .number()
      .int()
      .min(PRODUCT_TYPE_SORT_ORDER_MIN)
      .max(PRODUCT_TYPE_SORT_ORDER_MAX)
      .optional(),
    /** Active ou désactive le type sans supprimer les références existantes. */
    isActive: z.boolean().optional(),
  })
  .strict();

export type UpdateProductTypeDto = z.infer<typeof UpdateProductTypeSchema>;

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Un type de produit — ligne complète de `product_types`.
 *
 * ⚠️ **Table globale** — pas de `organizationId` (référentiel partagé).
 */
export class ProductTypeResponse {
  @ApiProperty({
    description:
      'Code snake_case unique (clé primaire). Utilisé comme FK dans ' +
      '`catalog_items.product_type_code` et comme clé dans les ' +
      'payloads de webhooks.',
    pattern: PRODUCT_TYPE_CODE_REGEX.source,
    maxLength: PRODUCT_TYPE_CODE_MAX,
    example: 'tshirt',
  })
  code!: string;

  @ApiProperty({
    description:
      'Libellé affiché (1–60 chars, français). Le frontend peut ' +
      "traduire côté client si d'autres langues sont nécessaires " +
      '(V2 — table `product_type_translations`).',
    minLength: PRODUCT_TYPE_LABEL_MIN,
    maxLength: PRODUCT_TYPE_LABEL_MAX,
    example: 'T-shirt',
  })
  label!: string;

  @ApiProperty({
    description:
      'Catégorisation métier large. Utilisée pour filtrer et grouper ' +
      'dans la marketplace publique.',
    enum: PRODUCT_TYPE_SCOPES,
    example: 'fashion',
  })
  scope!: ProductTypeScope;

  /**
   * Nom d'icône (bibliothèque frontend `lucide-react`). Max 60 chars. `null` = pas d'icône spécifique
   * (le frontend utilise une icône par défaut du scope).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Nom d'icône (bibliothèque frontend `lucide-react`). Max 60 " +
      "chars. `null` = pas d'icône spécifique (le frontend utilise " +
      'une icône par défaut du scope).',
    nullable: true,
    maxLength: PRODUCT_TYPE_ICON_NAME_MAX,
    example: 'shirt',
  })
  iconName!: string | null;

  @ApiProperty({
    description:
      'Codes des définitions actives explicitement associées au type.',
    type: [String],
    example: ['size', 'color'],
  })
  attributeDefinitionCodes!: string[];

  @ApiProperty({
    description:
      'Nombre de définitions actives associées à ce type de produit.',
    minimum: 0,
    example: 4,
  })
  attributeDefinitionCount!: number;

  @ApiProperty({
    description:
      'Type actif — proposé dans les formulaires de sélection. Un type ' +
      "désactivé n'apparaît plus dans `GET /product-types` par " +
      'défaut mais reste résolu si un article historique le ' +
      'référence.',
    example: true,
  })
  isActive!: boolean;

  @ApiProperty({
    description:
      "Ordre d'affichage au sein d'une liste (petites valeurs d'abord, " +
      'plage 0..32767).',
    minimum: PRODUCT_TYPE_SORT_ORDER_MIN,
    maximum: PRODUCT_TYPE_SORT_ORDER_MAX,
    example: 10,
  })
  sortOrder!: number;

  @ApiProperty({
    description: 'Date et heure de création (UTC).',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  createdAt!: string;
}

/**
 * Réponse paginée de `GET /v1/marketplace/product-types`.
 *
 * ⚠️ **Pagination simple** — `total` + `limit` + `offset` (pas de
 *    curseur). Le total couvre les filtres avant pagination.
 */
export class ListProductTypesResponseDto {
  @ApiProperty({
    description: 'Liste des types de produits de la page courante.',
    type: [ProductTypeResponse],
  })
  items!: ProductTypeResponse[];

  @ApiProperty({
    description:
      'Nombre total de types correspondant aux filtres (sans pagination). ' +
      'Nombre de types correspondant aux filtres avant pagination.',
    example: 40,
  })
  total!: number;

  @ApiProperty({
    description: 'Nombre max de résultats par page (echo de la requête).',
    example: PRODUCT_TYPES_LIMIT_DEFAULT,
  })
  limit!: number;

  @ApiProperty({
    description: 'Décalage de la page courante (echo de la requête).',
    example: 0,
  })
  offset!: number;
}

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — QUERY DTO
// ════════════════════════════════════════════════════════════════════════════

/**
 * Filtres OpenAPI de `GET /v1/marketplace/product-types`.
 */
export class ListProductTypesQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer par scope métier.',
    enum: PRODUCT_TYPE_SCOPES,
    example: 'fashion',
  })
  @IsOptional()
  @IsIn(PRODUCT_TYPE_SCOPES)
  scope?: ProductTypeScope;

  @ApiPropertyOptional({
    description:
      '`true` = actifs seulement, `false` = désactivés seulement, ' +
      'absent = tous (le service applique `true` par défaut).',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsBooleanString()
  isActive?: string;

  @ApiPropertyOptional({
    description: 'Recherche ILIKE sur `label` et `code` (1–100 chars).',
    minLength: 1,
    maxLength: 100,
    example: 'shirt',
  })
  @IsOptional()
  @IsString()
  @Matches(/^.{1,100}$/s)
  search?: string;

  @ApiPropertyOptional({
    description: 'Nombre max de résultats par page (1–100).',
    minimum: 1,
    maximum: PRODUCT_TYPES_LIMIT_MAX,
    default: PRODUCT_TYPES_LIMIT_DEFAULT,
    example: 50,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(PRODUCT_TYPES_LIMIT_MAX)
  limit?: number;

  @ApiPropertyOptional({
    description:
      'Décalage pour la pagination simple (`offset`). Pas de curseur.',
    minimum: 0,
    default: 0,
    example: 0,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  offset?: number;
}

/**
 * Paramètre de path OpenAPI de
 * `GET /v1/marketplace/product-types/:code`.
 *
 * ⚠️ Pas de body, pas de query — le `code` est dans l'URL. Ce DTO
 *    documente uniquement le paramètre pour Swagger.
 */
export class GetProductTypeByCodeParamDto {
  @ApiProperty({
    description:
      'Code snake_case du type de produit (`tshirt`, `sneaker`, ' +
      '`service_hour`, etc.). Un code inconnu retourne 404 ' +
      '`product_types.not_found`.',
    pattern: PRODUCT_TYPE_CODE_REGEX.source,
    maxLength: PRODUCT_TYPE_CODE_MAX,
    example: 'tshirt',
  })
  code!: string;
}

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — ÉCRITURE ADMIN PLATEFORME
// ════════════════════════════════════════════════════════════════════════════

/**
 * Body OpenAPI de `POST /v1/marketplace/product-types`.
 *
 * La validation runtime est assurée par `CreateProductTypeSchema`;
 * les décorateurs décrivent le contrat Swagger.
 */
export class CreateProductTypeBodyDto {
  @ApiProperty({
    description:
      'Code snake_case unique et immuable, référencé par les articles.',
    pattern: PRODUCT_TYPE_CODE_REGEX.source,
    maxLength: PRODUCT_TYPE_CODE_MAX,
    example: 'coffee_beans',
  })
  code!: string;

  @ApiProperty({
    description: 'Libellé affiché du type de produit (1 à 60 caractères).',
    minLength: PRODUCT_TYPE_LABEL_MIN,
    maxLength: PRODUCT_TYPE_LABEL_MAX,
    example: 'Grains de café',
  })
  label!: string;

  @ApiProperty({
    description:
      'Scope métier du type; doit correspondre à un enum PostgreSQL.',
    enum: PRODUCT_TYPE_SCOPES,
    example: 'food',
  })
  scope!: ProductTypeScope;

  @ApiPropertyOptional({
    description:
      'Nom d’icône Lucide facultatif. `null` utilise l’icône par défaut du scope.',
    type: String,
    nullable: true,
    maxLength: PRODUCT_TYPE_ICON_NAME_MAX,
    example: 'coffee',
  })
  iconName?: string | null;

  @ApiPropertyOptional({
    description: 'Ordre d’affichage, de 0 à 32767; défaut 0.',
    minimum: PRODUCT_TYPE_SORT_ORDER_MIN,
    maximum: PRODUCT_TYPE_SORT_ORDER_MAX,
    default: 0,
    example: 20,
  })
  sortOrder?: number;

  @ApiPropertyOptional({
    description:
      'État initial du type. Un type inactif est exclu des listes actives; défaut true.',
    default: true,
    example: true,
  })
  isActive?: boolean;
}

/**
 * Body OpenAPI de `PATCH /v1/marketplace/product-types/:code`.
 *
 * Seuls les champs fournis sont modifiés; `code` n’est pas éditable.
 */
export class UpdateProductTypeBodyDto {
  @ApiPropertyOptional({
    description: 'Nouveau libellé affiché (1 à 60 caractères).',
    minLength: PRODUCT_TYPE_LABEL_MIN,
    maxLength: PRODUCT_TYPE_LABEL_MAX,
    example: 'Café en grains',
  })
  label?: string;

  @ApiPropertyOptional({
    description:
      'Nouveau scope métier. Son changement retire les associations ' +
      'd’attributs de l’ancien scope.',
    enum: PRODUCT_TYPE_SCOPES,
    example: 'food',
  })
  scope?: ProductTypeScope;

  @ApiPropertyOptional({
    description:
      'Nom d’icône Lucide facultatif; `null` retire l’icône personnalisée.',
    type: String,
    nullable: true,
    maxLength: PRODUCT_TYPE_ICON_NAME_MAX,
    example: 'coffee',
  })
  iconName?: string | null;

  @ApiPropertyOptional({
    description: 'Nouvel ordre d’affichage (0 à 32767).',
    minimum: PRODUCT_TYPE_SORT_ORDER_MIN,
    maximum: PRODUCT_TYPE_SORT_ORDER_MAX,
    example: 20,
  })
  sortOrder?: number;

  @ApiPropertyOptional({
    description:
      'Active ou désactive le type sans supprimer les articles associés.',
    example: false,
  })
  isActive?: boolean;
}
