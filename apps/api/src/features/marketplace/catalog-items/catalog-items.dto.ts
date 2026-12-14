/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI) du catalogue produits/services (`catalog_items`).
 *
 * ⚠️ **Deux périmètres fonctionnels** :
 *
 *   1. **Admin org-scoped** (`/v1/marketplace/catalog-items`) — CRUD
 *      complet par l'admin de l'organisation authentifiée. Guards :
 *      `SessionGuard` + `OrganizationGuard` + `PermissionsGuard`
 *      (`MARKETPLACE_READ` / `MARKETPLACE_WRITE`).
 *
 *   2. **Public org-scoped** (`/v1/marketplace/organizations/:slug/catalog-items`)
 *      — lecture seule par n'importe quel visiteur sur la vitrine d'UNE
 *      organisation publiée. Guard : `@Public()` + RLS
 *      (`catalog_items_public_read`).
 *
 * ⚠️ **Aucun endpoint global** — pas de `GET /v1/marketplace/catalog-items`
 *    public. La marketplace est un **annuaire d'organisations**, pas un
 *    Amazon GUC. Un client qui visite `acme.guc.cm` ne voit que les
 *    articles d'ACME (le repository filtre toujours par `organization_id`).
 *
 * ⚠️ **Enrichi pour la marketplace** (vs version `accounting`) :
 *    - `slug`          → URL-safe unique par org, pour
 *                        `/organizations/:slug/catalog-items/:itemSlug`
 *    - `categoryId`    → FK `product_categories` (hiérarchie org)
 *    - `productTypeCode` → FK `product_types` (référentiel global)
 *    - `metadata`      → JSONB libre ≤ 8 Ko (attributs ad-hoc)
 *    - `tags[]`        → GIN index, recherche par étiquette
 *    - `isFeatured`    → mise en avant dans la vitrine de l'org
 *    - `stockQuantity` → inventaire optionnel
 *
 * ⚠️ **`kind` IMMUABLE** — un produit ne devient pas un service : la
 *    comptabilisation (`invoice_lines`) et le reporting diffèrent. Pour
 *    changer, désactiver (`isActive=false`) + recréer. Exclus de
 *    `UpdateCatalogItemSchema`.
 *
 * ⚠️ **`currency` IMMUABLE** — un article catalogué en XAF ne peut pas
 *    devenir EUR sans casser toutes les `invoice_lines` historiques (le
 *    prix catalogue est une **référence**, pas une conversion). Exclus
 *    de `UpdateCatalogItemSchema`. Pour changer de devise : désactiver +
 *    recréer.
 *
 * ⚠️ **`sku` insensible à la casse** — la colonne générée
 *    `sku_normalized` (upper+trim) porte l'unicité
 *    `(organization_id, sku_normalized) WHERE sku_normalized IS NOT NULL`.
 *    `"ABC-1"` et `"abc-1"` sont considérés identiques (409 Conflict via
 *    SQLSTATE 23505). Un SKU libéré par `softDisable` n'est **pas**
 *    réutilisable — l'unicité est permanente (SKUs = identifiants
 *    business stables).
 *
 * ⚠️ **`unitPrice` et `defaultTaxRatePercent` en STRING** —
 *    respectivement `NUMERIC(18,4)` et `NUMERIC(7,4)`. Sérialisation
 *    string préserve la précision au-delà de 2^53 unités. Le client
 *    parse s'il veut un `number`, mais l'API ne prend pas cette
 *    décision à sa place.
 *
 * ⚠️ **`imageUrl` (legacy) vs `images[]` (galerie)** — la colonne
 *    `catalog_items.image_url` est une **dénormalisation** maintenue
 *    automatiquement par le trigger `catalog_item_images_sync` (l'URL
 *    de l'image `is_primary=true`, ou NULL si aucune). Ne **jamais**
 *    la modifier directement via `PATCH /catalog-items/:id` — passer
 *    par `POST /catalog-items/:id/images` puis
 *    `POST /catalog-items/:id/images/:imageId/primary`.
 *
 * ⚠️ **`images[]` et `attributes{}` agrégés** — la vue
 *    `v_public_catalog_items` agrège les images (`catalog_item_images`)
 *    et les valeurs d'attributs (`catalog_item_attribute_values`) en
 *    JSONB. Une seule requête pour le détail, pas de N+1.
 *
 * ⚠️ **`isActive` = soft-disable uniquement** — pas de hard DELETE
 *    dans l'API. La FK `invoice_lines_catalog_item_id_organization_id_fkey`
 *    bloque la suppression si l'article est référencé (SQLSTATE 23503).
 *    Un article désactivé reste lisible (factures historiques) mais est
 *    exclu de `list` par défaut. La réactivation passe par
 *    `PATCH { isActive: true }`.
 *
 * ⚠️ **`metadata` — attention PII** — champ JSONB **client-managed**
 *    (aucune validation sémantique côté serveur, hormis le type objet
 *    et la taille). Ne **jamais** y stocker de données personnelles
 *    (email, téléphone, IBAN) ni de secrets. Les journaux d'audit et
 *    les webhooks propagent ce champ — traiter comme du contenu
 *    marketing/technique public.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create + enrichissement marketplace)
 *   - `0021_rls_supabase_hardening` (RLS tenant_isolation + REVOKE)
 *   - `0024_organization_marketplace` (vue publique `v_public_catalog_items`
 *     + policy `catalog_items_public_read` + trigger sync image_url)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsBooleanString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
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
 * Enum PostgreSQL `catalog_item_kind` (migration 0018) — nature de
 * l'article.
 *
 * - `product` : bien physique (stock, unité de vente tangible).
 * - `service` : prestation (main d'œuvre, abonnement, conseil).
 *
 * ⚠️ **Immuable après création** — cf. JSDoc en tête de fichier.
 */
export const CATALOG_ITEM_KINDS = ['product', 'service'] as const;
export type CatalogItemKind = (typeof CATALOG_ITEM_KINDS)[number];

/** Alias rétrocompatible pour les imports existants (`CatalogKind`). */
export const CATALOG_KINDS = CATALOG_ITEM_KINDS;
export type CatalogKind = CatalogItemKind;

/**
 * Regex d'un `sku` — alignée sur `catalog_items_sku_check`
 * (`^[A-Za-z0-9._-]{1,40}$`). Alphanumériques + `.` `_` `-`.
 *
 * ⚠️ **Insensible à la casse** — `sku_normalized` porte l'unicité.
 */
export const SKU_REGEX = /^[A-Za-z0-9._-]{1,40}$/;
export const SKU_MAX = 40;

/**
 * Bornes du `name` — alignées sur `catalog_items_name_check`
 * (`char_length(btrim(name)) BETWEEN 1 AND 200`).
 */
export const CATALOG_ITEM_NAME_MIN = 1;
export const CATALOG_ITEM_NAME_MAX = 200;

/**
 * Bornes applicatives (pas de contrainte DB stricte) pour `description`
 * et `unit`. Plafonds choisis pour éviter les payloads volumineux.
 *
 * ⚠️ **`description` étendue à 5000** (vs 2000 dans la version
 *    `accounting`) — la marketplace affiche la description longue du
 *    produit, souvent plus riche que la ligne de facture.
 */
export const CATALOG_ITEM_DESCRIPTION_MAX = 5000;
export const CATALOG_ITEM_UNIT_MAX = 30;

/**
 * Regex `unit_price` NUMERIC(18,4) — 14 chiffres entiers + 4 décimales
 * max, valeur ≥ 0 (CHECK DB `unit_price >= 0`).
 *
 * ⚠️ **`"0"` et `"0.0000"` acceptés** — un article gratuit (échantillon,
 *    service offert) est légitime. L'absence de prix (NULL) n'est
 *    **pas** autorisée par la DB — si tu veux un article "sans prix",
 *    mets `"0"`.
 */
export const UNIT_PRICE_REGEX = /^\d{1,14}(\.\d{1,4})?$/;

/**
 * Regex `default_tax_rate_percent` NUMERIC(7,4) — 3 chiffres entiers +
 * 4 décimales max. La plage `0 <= val <= 100` est vérifiée par
 * `.refine()` (CHECK DB `catalog_items_default_tax_rate_percent_check`).
 */
export const TAX_RATE_REGEX = /^\d{1,3}(\.\d{1,4})?$/;

/**
 * Regex d'un code devise ISO 4217 — 3 lettres majuscules.
 */
export const CURRENCY_CODE_REGEX = /^[A-Z]{3}$/;

/**
 * Regex d'une URL HTTPS — alignée sur `catalog_items_image_url_check`
 * (`image_url ~ '^https://'`). HTTP simple refusé (migration 0024).
 */
export const HTTPS_URL_REGEX = /^https:\/\//;

/**
 * Regex d'un slug d'article — alignée sur `catalog_items_slug_check`
 * (`slug = lower(slug) AND slug ~ '^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$'`).
 * Même format que le slug d'organisation (cohérence UI).
 */
export const CATALOG_SLUG_REGEX = /^[a-z0-9][a-z0-9-]{1,60}[a-z0-9]$/;

/**
 * Regex d'un tag — 1 à 50 caractères, aucun caractère de contrôle.
 * Les tags sont **trimmed** avant validation (via `.trim()` en Zod).
 */
const TAG_REGEX = /^[^\x00-\x1f\x7f]{1,50}$/;

/**
 * Regex d'un code de catégorie — snake_case minuscule (alignée sur
 * `product_categories_code_check`).
 */
const CATEGORY_CODE_REGEX = /^[a-z0-9_]{1,40}$/;

/**
 * Regex d'un code de type de produit — référentiel global
 * (`product_types.code`, CHECK `^[a-z][a-z0-9_]{1,40}$`).
 */
const PRODUCT_TYPE_CODE_REGEX = /^[a-z][a-z0-9_]{1,40}$/;

/**
 * Plafonds de pagination — l'admin peut lister jusqu'à 100 articles par
 * page (payload ~30 Ko), le public 50 (payload ~15 Ko — cache HTTP).
 */
export const CATALOG_LIMIT_MAX = 100;
export const CATALOG_LIMIT_DEFAULT = 50;
export const CATALOG_PUBLIC_LIMIT_MAX = 50;
export const CATALOG_PUBLIC_LIMIT_DEFAULT = 20;

/**
 * Nombre maximum de tags par article — **limite applicative**, pas de
 * contrainte DB. Choix UX : 20 tags couvrent largement un article
 * (matière, couleur, style, public, saison, etc.).
 */
const CATALOG_TAGS_MAX = 20;

/**
 * Taille maximale du JSONB `metadata` — alignée sur
 * `catalog_items_metadata_check` (`pg_column_size(metadata) <= 8192`).
 * Approximation côté Zod via `JSON.stringify(...).length`.
 */
const METADATA_MAX_BYTES = 8192;

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — ADMIN (org-scoped)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/marketplace/catalog-items` — création d'un article
 * par l'admin d'une organisation.
 *
 * ⚠️ `organizationId` n'est PAS dans le body — il est déduit de
 *    `ctx.organizationId` (posé par `OrganizationGuard`).
 *
 * ⚠️ `viewCount` n'est PAS dans le body — commence toujours à 0, jamais
 *    modifiable via l'API (analytics interne).
 */
export const CreateCatalogItemSchema = z
  .object({
    /** Nature : produit physique (`product`) ou prestation (`service`). */
    kind: z.enum(CATALOG_ITEM_KINDS),

    /** SKU — référence unique par org (nullable). Insensible à la casse. */
    sku: z.string().trim().regex(SKU_REGEX).nullable().optional(),

    /** Nom affiché (1–200 chars, espaces de bord trimés). */
    name: z
      .string()
      .trim()
      .min(CATALOG_ITEM_NAME_MIN)
      .max(CATALOG_ITEM_NAME_MAX),

    /** Slug URL-safe unique par org (nullable — généré côté service si absent). */
    slug: z.string().regex(CATALOG_SLUG_REGEX).nullable().optional(),

    /** Description marketing libre (max 5000 chars). */
    description: z
      .string()
      .trim()
      .max(CATALOG_ITEM_DESCRIPTION_MAX)
      .nullable()
      .optional(),

    /** Unité de vente (`pièce`, `kg`, `heure`, `forfait`, etc. — max 30). */
    unit: z.string().trim().max(CATALOG_ITEM_UNIT_MAX).nullable().optional(),

    /** Prix unitaire NUMERIC(18,4) — string, ≥ 0, 4 décimales max. */
    unitPrice: z
      .string()
      .regex(UNIT_PRICE_REGEX, 'Montant décimal (18,4) positif attendu'),

    /** Code devise ISO 4217 (3 lettres majuscules). Immuable après création. */
    currency: z.string().regex(CURRENCY_CODE_REGEX),

    /** URL HTTPS de l'image principale (legacy — préférer `/images`). */
    imageUrl: z.string().regex(HTTPS_URL_REGEX).nullable().optional(),

    /** Taux TVA par défaut (0–100, 4 décimales max) — string ou null. */
    defaultTaxRatePercent: z
      .string()
      .regex(TAX_RATE_REGEX, 'Taux décimal (7,4) attendu')
      .refine(
        (v) => {
          const n = parseFloat(v);
          return n >= 0 && n <= 100;
        },
        { message: 'Le taux doit être compris entre 0 et 100 (inclus)' },
      )
      .nullable()
      .optional(),

    /** UUID de la catégorie (FK `product_categories`, nullable). */
    categoryId: z.uuid().nullable().optional(),

    /** Code du type de produit (référentiel global `product_types`, nullable). */
    productTypeCode: z
      .string()
      .regex(PRODUCT_TYPE_CODE_REGEX)
      .nullable()
      .optional(),

    /** Métadonnées JSONB libres — max 8 Ko (approximation Zod). */
    metadata: z
      .record(z.string(), z.unknown())
      .refine(
        (m) => JSON.stringify(m).length <= METADATA_MAX_BYTES,
        `Métadonnées trop volumineuses (max ${METADATA_MAX_BYTES} octets)`,
      )
      .optional(),

    /** Tags de recherche (max 20, chaque tag 1–50 chars trimmed). */
    tags: z
      .array(z.string().trim().regex(TAG_REGEX))
      .max(CATALOG_TAGS_MAX)
      .optional(),

    /** Mise en avant dans la marketplace (default `false` DB). */
    isFeatured: z.boolean().optional(),

    /** Stock disponible (nullable — NULL si non suivi). */
    stockQuantity: z.number().int().nonnegative().nullable().optional(),

    /** Article actif dès la création (default `true` DB). */
    isActive: z.boolean().optional(),
  })
  .strict();

export type CreateCatalogItemDto = z.infer<typeof CreateCatalogItemSchema>;

/**
 * Corps de `PATCH /v1/marketplace/catalog-items/:id` — mise à jour
 * partielle. Tous les champs sont optionnels.
 *
 * ⚠️ `kind` **exclu** — immuable (cf. JSDoc en tête).
 * ⚠️ `currency` **exclu** — immuable (cf. JSDoc en tête).
 * ⚠️ `imageUrl` **accepté mais dénormalisé** — la valeur sera écrasée
 *    par le trigger `catalog_item_images_sync` dès le prochain
 *    changement de galerie. Préférer les endpoints `/images`.
 */
export const UpdateCatalogItemSchema = z
  .object({
    /** Nouveau SKU (`null` pour retirer). Unicité org si fourni. */
    sku: z.string().trim().regex(SKU_REGEX).nullable().optional(),

    /** Nouveau nom (1–200 chars). */
    name: z
      .string()
      .trim()
      .min(CATALOG_ITEM_NAME_MIN)
      .max(CATALOG_ITEM_NAME_MAX)
      .optional(),

    /** Nouveau slug (`null` pour retirer — l'article n'aura plus d'URL courte). */
    slug: z.string().regex(CATALOG_SLUG_REGEX).nullable().optional(),

    /** Nouvelle description (`null` pour effacer). */
    description: z
      .string()
      .trim()
      .max(CATALOG_ITEM_DESCRIPTION_MAX)
      .nullable()
      .optional(),

    /** Nouvelle unité (`null` pour effacer). */
    unit: z.string().trim().max(CATALOG_ITEM_UNIT_MAX).nullable().optional(),

    /** Nouveau prix (18,4 — string ≥ 0). */
    unitPrice: z.string().regex(UNIT_PRICE_REGEX).optional(),

    /** Nouvelle image principale legacy (`null` pour effacer). */
    imageUrl: z.string().regex(HTTPS_URL_REGEX).nullable().optional(),

    /** Nouveau taux TVA (`null` pour effacer). */
    defaultTaxRatePercent: z
      .string()
      .regex(TAX_RATE_REGEX)
      .refine(
        (v) => {
          const n = parseFloat(v);
          return n >= 0 && n <= 100;
        },
        { message: 'Le taux doit être compris entre 0 et 100 (inclus)' },
      )
      .nullable()
      .optional(),

    /** Nouvelle catégorie (`null` pour retirer). */
    categoryId: z.uuid().nullable().optional(),

    /** Nouveau type de produit (`null` pour retirer). */
    productTypeCode: z
      .string()
      .regex(PRODUCT_TYPE_CODE_REGEX)
      .nullable()
      .optional(),

    /** Remplace **intégralement** les métadonnées (pas de merge — passer l'objet complet). */
    metadata: z
      .record(z.string(), z.unknown())
      .refine(
        (m) => JSON.stringify(m).length <= METADATA_MAX_BYTES,
        `Métadonnées trop volumineuses (max ${METADATA_MAX_BYTES} octets)`,
      )
      .optional(),

    /** Remplace **intégralement** les tags (pas de merge). */
    tags: z
      .array(z.string().trim().regex(TAG_REGEX))
      .max(CATALOG_TAGS_MAX)
      .optional(),

    /** Mise en avant (`false` pour retirer). */
    isFeatured: z.boolean().optional(),

    /** Stock (`null` pour désactiver le suivi). */
    stockQuantity: z.number().int().nonnegative().nullable().optional(),

    /** Soft-disable (`false`) ou réactivation (`true`). */
    isActive: z.boolean().optional(),
  })
  .strict();

export type UpdateCatalogItemDto = z.infer<typeof UpdateCatalogItemSchema>;

/**
 * Filtres de `GET /v1/marketplace/catalog-items` (admin org-scoped).
 *
 * ⚠️ **`isActive` absent = tous** — l'admin veut voir les articles
 *    désactivés pour les réactiver. `true` = actifs seulement,
 *    `false` = désactivés seulement.
 */
export const ListCatalogItemsQuerySchema = z
  .object({
    /** Filtrer par nature (`product` | `service`). */
    kind: z.enum(CATALOG_ITEM_KINDS).optional(),

    /** Filtrer par UUID de catégorie. */
    categoryId: z.uuid().optional(),

    /** Filtrer par code de type de produit. */
    productTypeCode: z.string().regex(PRODUCT_TYPE_CODE_REGEX).optional(),

    /** Filtrer par état (`true`/`false`, absent = tous). */
    isActive: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),

    /** Recherche ILIKE sur `name` (index trigram activé). */
    search: z.string().trim().min(1).max(100).optional(),

    /** Curseur opaque base64url pour la page suivante. */
    cursor: z.string().max(500).optional(),

    /** Nombre max de résultats par page. */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(CATALOG_LIMIT_MAX)
      .default(CATALOG_LIMIT_DEFAULT),
  })
  .strict();

export type ListCatalogItemsQuery = z.infer<typeof ListCatalogItemsQuerySchema>;

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — PUBLIC (org-scoped, anonyme)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Filtres de `GET /v1/marketplace/organizations/:slug/catalog-items`
 * (public, org résolue par slug).
 *
 * ⚠️ **Pas de filtre `isActive`** — la vue `v_public_catalog_items`
 *    filtre déjà les articles actifs. Un article désactivé n'apparaît
 *    jamais côté public.
 *
 * ⚠️ **`categoryCode` (pas `categoryId`)** — le visiteur anonyme
 *    navigue par code lisible (`vetements`), pas par UUID. Le repo
 *    fait le JOIN sur `product_categories.code`.
 *
 * ⚠️ **`search`** — ILIKE trigram sur `name` uniquement (pas sur
 *    `description`).
 */
export const ListPublicCatalogItemsQuerySchema = z
  .object({
    /** Filtrer par code de catégorie (ex. `vetements`). */
    categoryCode: z.string().regex(CATEGORY_CODE_REGEX).optional(),

    /** Filtrer par code de type de produit (ex. `tshirt`). */
    productTypeCode: z.string().regex(PRODUCT_TYPE_CODE_REGEX).optional(),

    /** Filtrer par tag (exact match sur un élément de `tags[]`). */
    tag: z.string().trim().regex(TAG_REGEX).optional(),

    /** Restreindre aux articles mis en avant (`isFeatured=true`). */
    featured: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),

    /** Recherche ILIKE sur `name`. */
    search: z.string().trim().min(1).max(100).optional(),

    /** Curseur opaque pour la page suivante. */
    cursor: z.string().max(500).optional(),

    /** Nombre max de résultats par page. */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(CATALOG_PUBLIC_LIMIT_MAX)
      .default(CATALOG_PUBLIC_LIMIT_DEFAULT),
  })
  .strict();

export type ListPublicCatalogItemsQuery = z.infer<
  typeof ListPublicCatalogItemsQuerySchema
>;

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Image agrégée dans la réponse publique (le champ `images` de
 * `v_public_catalog_items` est un `jsonb_agg` ordonné par `position`).
 */
export class CatalogItemImageSummary {
  @ApiProperty({
    description: "URL HTTPS de l'image.",
    format: 'uri',
    example: 'https://cdn.guc.cm/items/tshirt-noir-m.jpg',
  })
  url!: string;

  /**
   * Texte alternatif (accessibilité, SEO).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Texte alternatif (accessibilité, SEO).',
    nullable: true,
    example: 'T-shirt coton noir vue de face',
  })
  altText!: string | null;

  @ApiProperty({
    description: "Position d'affichage (0 = première).",
    example: 0,
  })
  position!: number;

  @ApiProperty({
    description: "Vrai pour l'image principale (`is_primary=true`).",
    example: true,
  })
  isPrimary!: boolean;
}

/**
 * Article du catalogue — vue **admin** (toutes les colonnes de la table
 * `catalog_items` sauf `sku_normalized`, colonne générée interne).
 */
export class CatalogItemResponse {
  @ApiProperty({
    description: "UUID de l'article.",
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  @ApiProperty({
    description:
      "UUID de l'organisation propriétaire. Déduit de " +
      '`ctx.organizationId` à la création, immuable.',
    format: 'uuid',
  })
  organizationId!: string;

  @ApiProperty({
    description:
      'Nature : `product` (bien physique) ou `service` (prestation). ' +
      '**Immuable** après création.',
    enum: CATALOG_ITEM_KINDS,
    example: 'product',
  })
  kind!: CatalogItemKind;

  /**
   * SKU — référence unique par organisation quand fourni. `null` autorisé. Un SKU libéré par
   * soft-disable n'est **pas** réutilisable (unicité permanente).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'SKU — référence unique par organisation quand fourni. `null` ' +
      "autorisé. Un SKU libéré par soft-disable n'est **pas** " +
      'réutilisable (unicité permanente).',
    pattern: SKU_REGEX.source,
    nullable: true,
    example: 'TSHIRT-BLK-M',
  })
  sku!: string | null;

  @ApiProperty({
    description: 'Nom affiché (1–200 chars).',
    minLength: CATALOG_ITEM_NAME_MIN,
    maxLength: CATALOG_ITEM_NAME_MAX,
    example: 'T-shirt coton noir (M)',
  })
  name!: string;

  /**
   * Slug URL-safe unique par organisation (pour `/organizations/:slug/catalog-items/:itemSlug`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Slug URL-safe unique par organisation (pour ' +
      '`/organizations/:slug/catalog-items/:itemSlug`).',
    nullable: true,
    pattern: CATALOG_SLUG_REGEX.source,
    example: 'tshirt-noir-m',
  })
  slug!: string | null;

  /**
   * Description libre (max 5000 chars).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Description libre (max 5000 chars).',
    nullable: true,
  })
  description!: string | null;

  /**
   * Unité de vente (`pièce`, `kg`, `heure`, `forfait`).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Unité de vente (`pièce`, `kg`, `heure`, `forfait`).',
    nullable: true,
    example: 'pièce',
  })
  unit!: string | null;

  @ApiProperty({
    description:
      'Prix unitaire NUMERIC(18,4) — 4 décimales. Sérialisé en string ' +
      '(précision préservée au-delà de 2^53).',
    example: '12500.0000',
  })
  unitPrice!: string;

  @ApiProperty({
    description: 'Code devise ISO 4217. **Immuable** après création.',
    pattern: CURRENCY_CODE_REGEX.source,
    example: 'XAF',
  })
  currency!: string;

  /**
   * URL de l'image principale — dénormalisation maintenue par trigger `catalog_item_images_sync`.
   * Préférer `images[]` (endpoint dédié) pour la galerie complète.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL de l'image principale — dénormalisation maintenue par " +
      'trigger `catalog_item_images_sync`. Préférer `images[]` (endpoint ' +
      'dédié) pour la galerie complète.',
    format: 'uri',
    nullable: true,
    example: 'https://cdn.guc.cm/items/tshirt-noir-m.jpg',
  })
  imageUrl!: string | null;

  /**
   * Taux de TVA par défaut (0–100, 4 décimales). `null` = pas de taux par défaut (zone non assujettie,
   * export, exonération).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Taux de TVA par défaut (0–100, 4 décimales). `null` = pas de ' +
      'taux par défaut (zone non assujettie, export, exonération).',
    nullable: true,
    example: '19.2500',
  })
  defaultTaxRatePercent!: string | null;

  /**
   * UUID de la catégorie (FK `product_categories`).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'UUID de la catégorie (FK `product_categories`).',
    format: 'uuid',
    nullable: true,
  })
  categoryId!: string | null;

  /**
   * Code du type de produit (référentiel global `product_types`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Code du type de produit (référentiel global `product_types`).',
    nullable: true,
    example: 'tshirt',
  })
  productTypeCode!: string | null;

  @ApiProperty({
    description:
      'Métadonnées JSONB libres (≤ 8 Ko). Champ client-managed, ' +
      '**ne pas y stocker de PII ni de secrets**.',
    type: Object,
    example: { origine: 'Cameroun', matiere: 'coton' },
  })
  metadata!: Record<string, unknown>;

  @ApiProperty({
    description: 'Tags de recherche (max 20).',
    type: [String],
    example: ['coton', 'homme', 'noir'],
  })
  tags!: string[];

  @ApiProperty({
    description: "Mise en avant dans la marketplace de l'organisation.",
    example: false,
  })
  isFeatured!: boolean;

  @ApiProperty({
    description:
      'Compteur de vues (analytics internes). Jamais modifiable via ' +
      "l'API — incrémenté par un trigger ou un worker côté lecture " +
      'publique.',
    example: 0,
  })
  viewCount!: number;

  @ApiPropertyOptional({
    description:
      'Stock disponible (nullable — NULL si non suivi). Typiquement ' +
      'pertinent pour `kind=product`.',
    nullable: true,
    example: 100,
  })
  stockQuantity!: number | null;

  @ApiProperty({
    description:
      'Article actif — sélectionnable dans les nouvelles lignes de ' +
      'facture. Un article désactivé reste lisible (factures ' +
      'historiques) mais exclu de `list` par défaut.',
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
 * Article du catalogue — vue **publique résumée** (listes de la vitrine).
 *
 * ⚠️ **Champs exclus par rapport à `CatalogItemResponse`** :
 *    `organizationId` (implicite — le client connaît l'org par le slug),
 *    `description` (fiche détail), `defaultTaxRatePercent` (info fiscale
 *    réservée à l'admin), `metadata` (fiche détail), `viewCount`
 *    (analytics internes), `createdAt`/`updatedAt` (métadonnées).
 */
export class PublicCatalogItemSummary {
  @ApiProperty({
    description: "UUID de l'article.",
    format: 'uuid',
    example: '3c2e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  /**
   * Slug URL-safe (permet un lien profond direct vers la fiche).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Slug URL-safe (permet un lien profond direct vers la fiche).',
    nullable: true,
    pattern: CATALOG_SLUG_REGEX.source,
    example: 'tshirt-noir-m',
  })
  slug!: string | null;

  @ApiProperty({
    description: 'Nom affiché.',
    example: 'T-shirt coton noir (M)',
  })
  name!: string;

  @ApiProperty({
    description: 'Nature : `product` (bien physique) ou `service`.',
    enum: CATALOG_ITEM_KINDS,
    example: 'product',
  })
  kind!: CatalogItemKind;

  /**
   * Unité de vente.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Unité de vente.',
    nullable: true,
    example: 'pièce',
  })
  unit!: string | null;

  @ApiProperty({
    description: 'Prix unitaire NUMERIC(18,4) sérialisé en string.',
    example: '12500.0000',
  })
  unitPrice!: string;

  @ApiProperty({
    description: 'Code devise ISO 4217.',
    pattern: CURRENCY_CODE_REGEX.source,
    example: 'XAF',
  })
  currency!: string;

  /**
   * URL HTTPS de l'image principale.
   */
  @ApiPropertyOptional({
    type: String,
    description: "URL HTTPS de l'image principale.",
    format: 'uri',
    nullable: true,
  })
  primaryImageUrl!: string | null;

  /**
   * Code de la catégorie principale.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Code de la catégorie principale.',
    nullable: true,
    example: 'vetements',
  })
  categoryCode!: string | null;

  /**
   * Code du type de produit (référentiel global).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Code du type de produit (référentiel global).',
    nullable: true,
    example: 'tshirt',
  })
  productTypeCode!: string | null;

  @ApiProperty({
    description: 'Tags de recherche.',
    type: [String],
    example: ['coton', 'homme', 'noir'],
  })
  tags!: string[];

  @ApiProperty({
    description: "Mise en avant dans la marketplace de l'organisation.",
    example: false,
  })
  isFeatured!: boolean;
}

/**
 * Article du catalogue — vue **publique détaillée** (fiche article).
 * Ajoute galerie, attributs structurés, description longue, stock.
 */
export class PublicCatalogItemDetails extends PublicCatalogItemSummary {
  /**
   * Description marketing (markdown, max 5000 chars).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Description marketing (markdown, max 5000 chars).',
    nullable: true,
  })
  description!: string | null;

  /**
   * Taux de TVA par défaut (0–100, 4 décimales) — informatif, le taux réellement appliqué dépend de la
   * facture.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Taux de TVA par défaut (0–100, 4 décimales) — informatif, ' +
      'le taux réellement appliqué dépend de la facture.',
    nullable: true,
    example: '19.2500',
  })
  defaultTaxRatePercent!: string | null;

  /**
   * Nom de la catégorie principale.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nom de la catégorie principale.',
    nullable: true,
    example: 'Vêtements',
  })
  categoryName!: string | null;

  /**
   * URL HTTPS de l'image de couverture de la catégorie principale.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL HTTPS de l'image de couverture de la catégorie principale.",
    format: 'uri',
    nullable: true,
  })
  categoryImageUrl!: string | null;

  @ApiProperty({
    description:
      'Métadonnées JSONB libres — attributs ad-hoc non couverts par ' +
      'les définitions structurées.',
    type: Object,
    example: { origine: 'Cameroun' },
  })
  metadata!: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Stock disponible (NULL = non suivi). Typiquement pertinent ' +
      'pour `kind=product`.',
    nullable: true,
    example: 100,
  })
  stockQuantity!: number | null;

  @ApiProperty({
    description: 'Galerie complète ordonnée par position.',
    type: [CatalogItemImageSummary],
  })
  images!: CatalogItemImageSummary[];

  @ApiProperty({
    description:
      "Valeurs d'attributs structurés — objet `{ code_definition: valeur }`. " +
      'La forme de `valeur` dépend du `value_type` de la définition ' +
      '(string, number, boolean, ou string[] pour multiselect).',
    type: Object,
    example: { color: '#000000', size: 'M' },
  })
  attributes!: Record<string, unknown>;
}

/**
 * Réponse paginée admin de `GET /v1/marketplace/catalog-items`.
 */
export class ListCatalogItemsResponseDto {
  @ApiProperty({
    description: 'Liste des articles de la page courante.',
    type: [CatalogItemResponse],
  })
  items!: CatalogItemResponse[];

  /**
   * Curseur opaque base64url pour la page suivante. `null` si dernière page.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque base64url pour la page suivante. `null` si ' +
      'dernière page.',
    nullable: true,
    example: 'eyJjIjoiMjAyNi0wMS0xNVQwODowMDowMFoiLCJpIjoiLi4uIn0',
  })
  nextCursor!: string | null;
}

/**
 * Réponse paginée publique de
 * `GET /v1/marketplace/organizations/:slug/catalog-items`.
 */
export class ListPublicCatalogItemsResponseDto {
  @ApiProperty({
    description: 'Liste des articles de la page courante.',
    type: [PublicCatalogItemSummary],
  })
  items!: PublicCatalogItemSummary[];

  /**
   * Curseur opaque pour la page suivante. `null` si dernière page.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Curseur opaque pour la page suivante. `null` si dernière page.',
    nullable: true,
  })
  nextCursor!: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/marketplace/catalog-items` — miroir de
 * `CreateCatalogItemSchema`.
 */
export class CreateCatalogItemRequest {
  @ApiProperty({
    description: 'Nature : `product` (bien physique) ou `service`.',
    enum: CATALOG_ITEM_KINDS,
    example: 'product',
  })
  @IsIn(CATALOG_ITEM_KINDS)
  kind!: CatalogItemKind;

  /**
   * SKU — référence unique par organisation. Alphanumérique + `.` `_` `-`, 1–40 caractères, insensible à
   * la casse.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'SKU — référence unique par organisation. Alphanumérique + ' +
      '`.` `_` `-`, 1–40 caractères, insensible à la casse.',
    pattern: SKU_REGEX.source,
    maxLength: SKU_MAX,
    nullable: true,
    example: 'TSHIRT-BLK-M',
  })
  @IsOptional()
  @IsString()
  @Matches(SKU_REGEX)
  @MaxLength(SKU_MAX)
  sku?: string | null;

  @ApiProperty({
    description: 'Nom affiché (1–200 chars).',
    minLength: CATALOG_ITEM_NAME_MIN,
    maxLength: CATALOG_ITEM_NAME_MAX,
    example: 'T-shirt coton noir (M)',
  })
  @IsString()
  @MinLength(CATALOG_ITEM_NAME_MIN)
  @MaxLength(CATALOG_ITEM_NAME_MAX)
  name!: string;

  /**
   * Slug URL-safe unique par organisation. `null` = pas d'URL courte (fiche accessible par UUID
   * uniquement).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Slug URL-safe unique par organisation. `null` = pas d'URL " +
      'courte (fiche accessible par UUID uniquement).',
    pattern: CATALOG_SLUG_REGEX.source,
    nullable: true,
    example: 'tshirt-noir-m',
  })
  @IsOptional()
  @IsString()
  @Matches(CATALOG_SLUG_REGEX)
  slug?: string | null;

  /**
   * Description marketing (max 5000 chars).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Description marketing (max 5000 chars).',
    maxLength: CATALOG_ITEM_DESCRIPTION_MAX,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_ITEM_DESCRIPTION_MAX)
  description?: string | null;

  /**
   * Unité de vente (`pièce`, `kg`, `heure`, `forfait`).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Unité de vente (`pièce`, `kg`, `heure`, `forfait`).',
    maxLength: CATALOG_ITEM_UNIT_MAX,
    nullable: true,
    example: 'pièce',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_ITEM_UNIT_MAX)
  unit?: string | null;

  @ApiProperty({
    description:
      'Prix unitaire NUMERIC(18,4) — chaîne décimale, ≥ 0, 4 décimales max.',
    example: '12500.0000',
  })
  @IsString()
  @Matches(UNIT_PRICE_REGEX)
  unitPrice!: string;

  @ApiProperty({
    description:
      'Code devise ISO 4217 (3 lettres majuscules). **Immuable** ' +
      'après création.',
    pattern: CURRENCY_CODE_REGEX.source,
    example: 'XAF',
  })
  @IsString()
  @Matches(CURRENCY_CODE_REGEX)
  currency!: string;

  /**
   * URL HTTPS de l'image principale (legacy). Préférer l'endpoint `/images` pour gérer la galerie.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "URL HTTPS de l'image principale (legacy). Préférer l'endpoint " +
      '`/images` pour gérer la galerie.',
    format: 'uri',
    nullable: true,
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'] })
  imageUrl?: string | null;

  /**
   * Taux TVA par défaut (0–100, 4 décimales) — string ou null.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Taux TVA par défaut (0–100, 4 décimales) — string ou null.',
    nullable: true,
    example: '19.2500',
  })
  @IsOptional()
  @IsString()
  @Matches(TAX_RATE_REGEX)
  defaultTaxRatePercent?: string | null;

  /**
   * UUID de la catégorie (FK `product_categories`).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'UUID de la catégorie (FK `product_categories`).',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  /**
   * Code du type de produit (référentiel global `product_types`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Code du type de produit (référentiel global `product_types`).',
    nullable: true,
    example: 'tshirt',
  })
  @IsOptional()
  @IsString()
  @Matches(PRODUCT_TYPE_CODE_REGEX)
  productTypeCode?: string | null;

  @ApiPropertyOptional({
    description:
      'Métadonnées JSONB libres (≤ 8 Ko). Ne pas y stocker de PII ' +
      'ni de secrets.',
    type: Object,
    example: { origine: 'Cameroun', matiere: 'coton' },
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Tags de recherche (max 20, chaque tag 1–50 chars).',
    type: [String],
    example: ['coton', 'homme', 'noir'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({
    description: "Mise en avant dans la marketplace de l'organisation.",
    default: false,
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({
    description:
      'Stock disponible (nullable — NULL si non suivi). Typiquement ' +
      'pour `kind=product`.',
    nullable: true,
    minimum: 0,
    example: 100,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  stockQuantity?: number | null;

  @ApiPropertyOptional({
    description:
      'Article actif dès la création (défaut `true`). Un article ' +
      "inactif n'est pas proposé dans les nouvelles lignes de facture.",
    default: true,
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Corps OpenAPI de `PATCH /v1/marketplace/catalog-items/:id` — miroir
 * de `UpdateCatalogItemSchema`.
 *
 * ⚠️ `kind` et `currency` **exclus** — immuables après création.
 */
export class UpdateCatalogItemRequest {
  /**
   * Nouveau SKU (`null` pour retirer). Unicité org si fourni.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouveau SKU (`null` pour retirer). Unicité org si fourni.',
    pattern: SKU_REGEX.source,
    maxLength: SKU_MAX,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @Matches(SKU_REGEX)
  @MaxLength(SKU_MAX)
  sku?: string | null;

  @ApiPropertyOptional({
    description: 'Nouveau nom (1–200 chars).',
    minLength: CATALOG_ITEM_NAME_MIN,
    maxLength: CATALOG_ITEM_NAME_MAX,
  })
  @IsOptional()
  @IsString()
  @MinLength(CATALOG_ITEM_NAME_MIN)
  @MaxLength(CATALOG_ITEM_NAME_MAX)
  name?: string;

  /**
   * Nouveau slug (`null` pour retirer).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouveau slug (`null` pour retirer).',
    pattern: CATALOG_SLUG_REGEX.source,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @Matches(CATALOG_SLUG_REGEX)
  slug?: string | null;

  /**
   * Nouvelle description (`null` pour effacer).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouvelle description (`null` pour effacer).',
    maxLength: CATALOG_ITEM_DESCRIPTION_MAX,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_ITEM_DESCRIPTION_MAX)
  description?: string | null;

  /**
   * Nouvelle unité (`null` pour effacer).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouvelle unité (`null` pour effacer).',
    maxLength: CATALOG_ITEM_UNIT_MAX,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @MaxLength(CATALOG_ITEM_UNIT_MAX)
  unit?: string | null;

  @ApiPropertyOptional({
    description: 'Nouveau prix unitaire NUMERIC(18,4).',
  })
  @IsOptional()
  @IsString()
  @Matches(UNIT_PRICE_REGEX)
  unitPrice?: string;

  /**
   * Nouvelle image principale legacy (`null` pour effacer).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouvelle image principale legacy (`null` pour effacer).',
    format: 'uri',
    nullable: true,
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'] })
  imageUrl?: string | null;

  /**
   * Nouveau taux TVA (`null` pour effacer).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouveau taux TVA (`null` pour effacer).',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @Matches(TAX_RATE_REGEX)
  defaultTaxRatePercent?: string | null;

  /**
   * Nouvelle catégorie (`null` pour retirer).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouvelle catégorie (`null` pour retirer).',
    format: 'uuid',
    nullable: true,
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string | null;

  /**
   * Nouveau type de produit (`null` pour retirer).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouveau type de produit (`null` pour retirer).',
    nullable: true,
  })
  @IsOptional()
  @IsString()
  @Matches(PRODUCT_TYPE_CODE_REGEX)
  productTypeCode?: string | null;

  @ApiPropertyOptional({
    description:
      'Remplace **intégralement** les métadonnées JSONB (pas de merge).',
    type: Object,
  })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Remplace **intégralement** les tags (pas de merge).',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({
    description: 'Mise en avant (`false` pour retirer).',
  })
  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({
    description: 'Stock (`null` pour désactiver le suivi).',
    nullable: true,
    minimum: 0,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  stockQuantity?: number | null;

  @ApiPropertyOptional({
    description:
      '`false` = soft-disable (retirer des nouvelles lignes de ' +
      'facture). `true` = réactiver.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Filtres OpenAPI admin de `GET /v1/marketplace/catalog-items`.
 */
export class ListCatalogItemsQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer par nature.',
    enum: CATALOG_ITEM_KINDS,
  })
  @IsOptional()
  @IsIn(CATALOG_ITEM_KINDS)
  kind?: CatalogItemKind;

  @ApiPropertyOptional({
    description: 'Filtrer par UUID de catégorie.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par code de type de produit.',
    example: 'tshirt',
  })
  @IsOptional()
  @IsString()
  @Matches(PRODUCT_TYPE_CODE_REGEX)
  productTypeCode?: string;

  @ApiPropertyOptional({
    description:
      '`true` = actifs seulement, `false` = désactivés seulement, ' +
      'absent = tous.',
    enum: ['true', 'false'],
  })
  @IsOptional()
  @IsBooleanString()
  isActive?: string;

  @ApiPropertyOptional({
    description: 'Recherche ILIKE sur `name` (1–100 chars).',
    minLength: 1,
    maxLength: 100,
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
    description: 'Nombre max de résultats par page.',
    minimum: 1,
    maximum: CATALOG_LIMIT_MAX,
    default: CATALOG_LIMIT_DEFAULT,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(CATALOG_LIMIT_MAX)
  limit?: number;
}

/**
 * Filtres OpenAPI public de
 * `GET /v1/marketplace/organizations/:slug/catalog-items`.
 */
export class ListPublicCatalogItemsQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer par code de catégorie (ex. `vetements`).',
    example: 'vetements',
  })
  @IsOptional()
  @IsString()
  @Matches(CATEGORY_CODE_REGEX)
  categoryCode?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par code de type de produit (ex. `tshirt`).',
    example: 'tshirt',
  })
  @IsOptional()
  @IsString()
  @Matches(PRODUCT_TYPE_CODE_REGEX)
  productTypeCode?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par tag (exact match sur un élément de `tags[]`).',
    example: 'coton',
  })
  @IsOptional()
  @IsString()
  @Matches(TAG_REGEX)
  tag?: string;

  @ApiPropertyOptional({
    description: 'Restreindre aux articles mis en avant.',
    enum: ['true', 'false'],
    default: 'false',
  })
  @IsOptional()
  @IsBooleanString()
  featured?: string;

  @ApiPropertyOptional({
    description: 'Recherche ILIKE sur `name` (1–100 chars).',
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
    maximum: CATALOG_PUBLIC_LIMIT_MAX,
    default: CATALOG_PUBLIC_LIMIT_DEFAULT,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(CATALOG_PUBLIC_LIMIT_MAX)
  limit?: number;
}
