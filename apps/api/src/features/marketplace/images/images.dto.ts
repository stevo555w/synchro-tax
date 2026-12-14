/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes class-validator
 * (documentation OpenAPI) de la **galerie multi-images** par article
 * (`catalog_item_images`, migration 0018).
 *
 * ⚠️ **Une seule image `is_primary=true` par article** — index unique
 *    partiel `catalog_item_images_primary_key WHERE is_primary`. Un
 *    second `POST` avec `isPrimary=true` sur le même article → SQLSTATE
 *    23505 → **409 `images.primary_already_set`**.
 *
 *    Pour changer d'image principale :
 *    `POST /catalog-items/:itemId/images/:id/primary` (endpoint dédié
 *    qui désactive l'ancienne primaire **puis** active la nouvelle, dans
 *    une **seule transaction** — si la 2ᵉ UPDATE échoue, la 1ʳᵉ est
 *    rollbackée).
 *
 * ⚠️ **Trigger `catalog_item_images_sync`** — maintient
 *    `catalog_items.image_url` aligné sur l'URL de l'image
 *    `is_primary=true` (ou `NULL` si aucune image primaire). **Ne jamais**
 *    modifier `catalog_items.image_url` directement via
 *    `PATCH /catalog-items/:id` — la valeur sera écrasée par le trigger
 *    au prochain changement de galerie.
 *
 * ⚠️ **Positions uniques par article** — contrainte
 *    `(catalog_item_id, position)` UNIQUE. Plage **0–20** (max 21 images
 *    par article, CHECK DB `position >= 0 AND position <= 20`).
 *
 *    - `POST` avec une position déjà prise → **409 `images.position_taken`**.
 *    - `PATCH position` sur une position déjà prise → **409
 *      `images.position_taken`**.
 *
 *    ⚠️ **Swaps impossibles via `PATCH`** — pour échanger les positions
 *    de deux images (A:0 ↔ B:1), un `PATCH B { position: 0 }` échoue
 *    car la position 0 est déjà occupée par A. Il faut utiliser
 *    `PUT /catalog-items/:itemId/images/reorder` qui traite l'opération
 *    atomiquement.
 *
 * ⚠️ **`PUT /reorder` — implémentation service requise** — PostgreSQL
 *    n'autorise pas la mise à jour simultanée de deux positions dans une
 *    même transaction (contrainte UNIQUE **non DEFERRABLE** par défaut).
 *    Deux approches côté service :
 *
 *    **Option A (recommandée)** — ajouter une migration pour rendre la
 *    contrainte `DEFERRABLE INITIALLY IMMEDIATE` :
 *      ```sql
 *      ALTER TABLE catalog_item_images
 *        DROP CONSTRAINT catalog_item_images_catalog_item_id_position_key;
 *      ALTER TABLE catalog_item_images
 *        ADD CONSTRAINT catalog_item_images_catalog_item_id_position_key
 *        UNIQUE (catalog_item_id, position) DEFERRABLE INITIALLY IMMEDIATE;
 *      ```
 *    Puis dans la transaction de reorder :
 *      ```sql
 *      SET CONSTRAINTS catalog_item_images_catalog_item_id_position_key DEFERRED;
 *      -- exécuter tous les UPDATE position
 *      -- COMMIT → vérifie l'unicité à la fin
 *      ```
 *
 *    **Option B (fallback, sans migration)** — si l'article a **au moins
 *    un slot libre** parmi 0..20 (typiquement < 21 images), faire un
 *    shuffle en 2 phases :
 *      1. Déplacer toutes les images à réindexer vers des slots libres
 *         (ou des slots > max occupé).
 *      2. Déplacer vers les positions finales.
 *    Ne fonctionne PAS si 21 slots sont occupés (max atteint).
 *
 * ⚠️ **URL HTTPS obligatoire** — CHECK DB `url ~ '^https://'`. Upload
 *    via **Supabase Storage** → URL signée retournée par le client après
 *    upload. Jamais de base64 dans le body (payload volumineux, pas
 *    d'optimisation serveur, pas de CDN).
 *
 * ⚠️ **`width`/`height` — remplis côté CLIENT** — après upload, le
 *    frontend lit les dimensions natives (`naturalWidth`/`naturalHeight`)
 *    et les envoie. Le serveur ne les extrait **pas** (pas de `sharp`,
 *    pas de `image-size` — coût CPU + surface d'attaque). Utiles pour
 *    éviter le CLS (Cumulative Layout Shift) côté navigateur.
 *
 * ⚠️ **Pas de pagination sur `GET /images`** — le nombre d'images par
 *    article est borné par 21 (`position 0..20`). La liste est toujours
 *    retournée en entier. Pas de `cursor`, pas de `nextCursor`.
 *
 * ⚠️ **`DELETE /images/:id`** — retourne **204 No Content** (aucun corps).
 *    Aucun DTO. Si l'image supprimée était `is_primary=true`, le trigger
 *    `catalog_item_images_sync` met `catalog_items.image_url = NULL`
 *    (aucune nouvelle primaire n'est auto-promue — le client doit
 *    explicitement appeler `/primary` sur une autre image s'il en reste).
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (catalog_item_images)
 *   - `0021_rls_supabase_hardening` (RLS tenant_isolation)
 *   - `0024_organization_marketplace` (trigger catalog_item_images_sync)
 *
 * Migration future requise (V2 pour `/reorder`) :
 *   - `ALTER TABLE catalog_item_images ... CONSTRAINT ... DEFERRABLE`
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { z } from 'zod';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES CANONIQUES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Regex URL HTTPS — alignée sur `catalog_item_images_url_check`
 * (`url ~ '^https://'`).
 *
 * ⚠️ **HTTP simple refusé** — les images transitent par Supabase Storage
 *    (toujours HTTPS) et sont affichées sur la marketplace publique
 *    (contexte HTTPS). Un lien HTTP casserait le mixed-content blocking
 *    du navigateur.
 */
export const HTTPS_URL_REGEX = /^https:\/\//;

/**
 * Longueur max du texte alternatif — alignée sur
 * `catalog_item_images_alt_text_check`
 * (`alt_text IS NULL OR char_length(alt_text) <= 200`).
 *
 * ⚠️ **Obligatoire à terme** pour l'accessibilité WCAG 2.1 (niveau AA).
 *    Optionnel V1 — l'UI admin affiche un warning mais n'empêche pas
 *    l'upload sans `altText`.
 */
export const MAX_ALT_TEXT_LENGTH = 200;

/**
 * Position max dans la galerie — alignée sur
 * `catalog_item_images_position_check` (`position >= 0 AND position <= 20`).
 *
 * ⚠️ **21 slots maximum** (0 à 20 inclus). Un article ne peut pas avoir
 *    plus de 21 images. Choix UX — au-delà, l'admin doit créer une
 *    "galerie étendue" (V2) ou découper en variantes.
 */
export const MAX_POSITION = 20;

/**
 * Nombre max d'images par article (= `MAX_POSITION + 1`).
 * Utilisé pour les validations d'array (`reorder`).
 */
export const IMAGES_PER_ITEM_MAX = MAX_POSITION + 1;

/**
 * Largeur max d'une image en pixels — borne haute pragmatique (8K UHD =
 * 7680 px, on laisse de la marge pour les rushes 12K). Un dépassement
 * signifie probablement un bug côté client (métadonnées corrompues) ou
 * une tentative de DoS (réserver de la mémoire au rendu).
 */
export const MAX_WIDTH = 20000;

/**
 * Hauteur max d'une image en pixels — même borne que `MAX_WIDTH`.
 */
export const MAX_HEIGHT = 20000;

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — CRÉATION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/marketplace/catalog-items/:itemId/images` — ajout
 * d'une image à la galerie d'un article.
 *
 * ⚠️ `catalogItemId` et `organizationId` ne sont PAS dans le body —
 *    déduits du path (`:itemId`) et de `ctx.organizationId`
 *    (`OrganizationGuard`).
 *
 * ⚠️ **`position` obligatoire** — le client DOIT fournir un slot libre
 *    parmi 0..20. Le service rejette les doublons par SQLSTATE 23505
 *    (409 `images.position_taken`). Pas d'auto-assign serveur (race
 *    condition entre deux clients qui créent simultanément — le client
 *    doit re-fetcher la galerie en cas de 409).
 */
export const CreateImageSchema = z
  .object({
    /** URL HTTPS de l'image (Supabase Storage — URL signée). */
    url: z.string().regex(HTTPS_URL_REGEX),

    /** Texte alternatif (accessibilité, SEO) — max 200 chars. */
    altText: z.string().trim().max(MAX_ALT_TEXT_LENGTH).nullable().optional(),

    /**
     * Position d'affichage (0..20). Doit être **libre** dans la galerie
     * de l'article — sinon 409 `images.position_taken`.
     */
    position: z.number().int().min(0).max(MAX_POSITION),

    /**
     * Vrai pour l'image principale. Au plus une image `is_primary=true`
     * par article (index unique partiel) — un second POST avec `true` →
     * 409 `images.primary_already_set`. Pour changer : utiliser
     * `POST /images/:id/primary`.
     */
    isPrimary: z.boolean().optional(),

    /**
     * Largeur en pixels (remplie par le client après upload — optionnel).
     * Utile pour éviter le CLS côté frontend.
     */
    width: z.number().int().positive().max(MAX_WIDTH).nullable().optional(),

    /**
     * Hauteur en pixels (remplie par le client après upload — optionnel).
     */
    height: z.number().int().positive().max(MAX_HEIGHT).nullable().optional(),
  })
  .strict();

export type CreateImageDto = z.infer<typeof CreateImageSchema>;

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — MISE À JOUR
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `PATCH /v1/marketplace/catalog-items/:itemId/images/:id` —
 * mise à jour partielle d'une image.
 *
 * ⚠️ **`isPrimary` exclu** — pour changer d'image principale, utiliser
 *    l'endpoint dédié `POST /images/:id/primary` (transactionnel — swap
 *    de la primaire en une seule opération).
 *
 * ⚠️ **`position` — risque de 409** — si la position cible est déjà
 *    occupée par une autre image, l'UPDATE échoue avec SQLSTATE 23505
 *    → 409 `images.position_taken`. Pour un swap (échange de deux
 *    positions), utiliser `PUT /images/reorder`.
 */
export const UpdateImageSchema = z
  .object({
    /** Nouvelle URL HTTPS (re-upload). */
    url: z.string().regex(HTTPS_URL_REGEX).optional(),

    /** Nouveau texte alt (`null` pour effacer). */
    altText: z.string().trim().max(MAX_ALT_TEXT_LENGTH).nullable().optional(),

    /**
     * Nouvelle position (0..20). **Peut échouer avec 409** si la
     * position cible est déjà prise — utiliser `/reorder` pour les
     * swaps.
     */
    position: z.number().int().min(0).max(MAX_POSITION).optional(),

    /** Nouvelle largeur (`null` pour effacer). */
    width: z.number().int().positive().max(MAX_WIDTH).nullable().optional(),

    /** Nouvelle hauteur (`null` pour effacer). */
    height: z.number().int().positive().max(MAX_HEIGHT).nullable().optional(),
  })
  .strict();

export type UpdateImageDto = z.infer<typeof UpdateImageSchema>;

// ════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD — RÉORDONNANCEMENT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Un item de la requête de réordonnancement — `{ id, position }`.
 */
const ReorderItemSchema = z.object({
  /** UUID de l'image à repositionner. */
  id: z.uuid(),

  /** Nouvelle position cible (0..20). */
  position: z.number().int().min(0).max(MAX_POSITION),
});

/**
 * Corps de `PUT /v1/marketplace/catalog-items/:itemId/images/reorder` —
 * réordonnancement **atomique** d'une partie ou de la totalité des
 * images d'un article.
 *
 * ⚠️ **Contrat** :
 *    - La liste contient au moins 1 item, au plus `IMAGES_PER_ITEM_MAX`.
 *    - Chaque `id` doit correspondre à une image de l'article (validation
 *      service — 404 `images.not_found` si l'un des IDs est inconnu).
 *    - Les `id` sont **uniques** dans la liste (sinon 400 Zod).
 *    - Les `position` sont **uniques** dans la liste (sinon 400 Zod).
 *    - Les positions cibles sont **libres** ou occupées **par un autre
 *      item de la même requête** (résolution atomique côté service).
 *
 * ⚠️ **Réponse** — la galerie complète dans son état final
 *    (`ListImagesResponseDto`). Le client n'a pas besoin de re-fetcher.
 *
 * ⚠️ **Implémentation service** — PostgreSQL n'autorise pas deux UPDATE
 *    simultanés de positions dans une même transaction (contrainte
 *    UNIQUE **non DEFERRABLE** par défaut). Cf. JSDoc en tête de fichier
 *    pour les options A (migration DEFERRABLE) et B (shuffle 2 phases).
 */
export const ReorderImagesSchema = z
  .object({
    /** Liste des réaffectations de position (id → nouvelle position). */
    items: z
      .array(ReorderItemSchema)
      .min(1)
      .max(IMAGES_PER_ITEM_MAX)
      .refine(
        (items) => new Set(items.map((i) => i.id)).size === items.length,
        { message: 'Les IDs doivent être uniques' },
      )
      .refine(
        (items) => new Set(items.map((i) => i.position)).size === items.length,
        { message: 'Les positions cibles doivent être uniques' },
      ),
  })
  .strict();

export type ReorderImagesDto = z.infer<typeof ReorderImagesSchema>;

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Une image de la galerie — ligne complète de `catalog_item_images`
 * (hors `created_at` conservé pour le tri et l'affichage "ajoutée le").
 */
export class ImageResponse {
  @ApiProperty({
    description: "UUID de l'image.",
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  id!: string;

  @ApiProperty({
    description: "UUID de l'organisation propriétaire (dénormalisé).",
    format: 'uuid',
  })
  organizationId!: string;

  @ApiProperty({
    description: "UUID de l'article du catalogue concerné.",
    format: 'uuid',
    example: '3c2e6679-7425-40de-944b-e07fc1f90ae7',
  })
  catalogItemId!: string;

  @ApiProperty({
    description:
      "URL HTTPS de l'image (Supabase Storage — URL signée avec " +
      'expiration ou publique selon la config).',
    format: 'uri',
    example: 'https://cdn.guc.cm/items/tshirt-noir-1.jpg',
  })
  url!: string;

  /**
   * Texte alternatif (accessibilité, SEO) — max 200 chars.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Texte alternatif (accessibilité, SEO) — max 200 chars.',
    nullable: true,
    maxLength: MAX_ALT_TEXT_LENGTH,
    example: 'T-shirt coton noir vue de face',
  })
  altText!: string | null;

  @ApiProperty({
    description:
      "Position d'affichage (0 = première, plus petite = plus haut).",
    minimum: 0,
    maximum: MAX_POSITION,
    example: 0,
  })
  position!: number;

  @ApiProperty({
    description:
      "Vrai pour l'image principale. Au plus une par article. " +
      'Synchronise `catalog_items.image_url` via trigger.',
    example: true,
  })
  isPrimary!: boolean;

  @ApiPropertyOptional({
    description:
      'Largeur en pixels (métadonnée client) — utile pour éviter le ' +
      'CLS (Cumulative Layout Shift).',
    nullable: true,
    minimum: 1,
    maximum: MAX_WIDTH,
    example: 800,
  })
  width!: number | null;

  @ApiPropertyOptional({
    description: 'Hauteur en pixels (métadonnée client).',
    nullable: true,
    minimum: 1,
    maximum: MAX_HEIGHT,
    example: 800,
  })
  height!: number | null;

  @ApiProperty({
    description: 'Date et heure de création (UTC).',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  createdAt!: string;
}

/**
 * Réponse de `GET /v1/marketplace/catalog-items/:itemId/images` — la
 * galerie **complète** de l'article (pas de pagination, bornée à 21
 * items par `MAX_POSITION`).
 *
 * ⚠️ **Utilisée aussi comme réponse de `/reorder` et `/primary`** —
 *    pour que le client voie l'état final complet après un swap ou un
 *    réordonnancement (évite un round-trip supplémentaire).
 */
export class ListImagesResponseDto {
  @ApiProperty({
    description:
      "Galerie complète de l'article, triée par `position` croissante.",
    type: [ImageResponse],
  })
  items!: ImageResponse[];
}

// ════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/marketplace/catalog-items/:itemId/images` —
 * miroir de `CreateImageSchema`.
 */
export class CreateImageRequest {
  @ApiProperty({
    description:
      "URL HTTPS de l'image (Supabase Storage). HTTP simple refusé " +
      '(mixed-content).',
    format: 'uri',
    example: 'https://cdn.guc.cm/items/tshirt-noir-1.jpg',
  })
  @IsString()
  @Matches(HTTPS_URL_REGEX)
  url!: string;

  /**
   * Texte alternatif (accessibilité, SEO) — max 200 chars.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Texte alternatif (accessibilité, SEO) — max 200 chars.',
    nullable: true,
    maxLength: MAX_ALT_TEXT_LENGTH,
    example: 'T-shirt coton noir vue de face',
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_ALT_TEXT_LENGTH)
  altText?: string | null;

  @ApiProperty({
    description:
      "Position d'affichage (0..20). Doit être **libre** dans la " +
      'galerie — sinon 409 `images.position_taken`.',
    minimum: 0,
    maximum: MAX_POSITION,
    example: 0,
  })
  @IsInt()
  @Min(0)
  @Max(MAX_POSITION)
  position!: number;

  @ApiPropertyOptional({
    description:
      "Vrai pour l'image principale (au plus une par article). " +
      'Pour changer : `POST /images/:id/primary`.',
    default: false,
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional({
    description:
      'Largeur en pixels (métadonnée client, optionnel) — évite le CLS.',
    nullable: true,
    minimum: 1,
    maximum: MAX_WIDTH,
    example: 800,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_WIDTH)
  width?: number | null;

  @ApiPropertyOptional({
    description: 'Hauteur en pixels (métadonnée client, optionnel).',
    nullable: true,
    minimum: 1,
    maximum: MAX_HEIGHT,
    example: 800,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_HEIGHT)
  height?: number | null;
}

/**
 * Corps OpenAPI de
 * `PATCH /v1/marketplace/catalog-items/:itemId/images/:id` — miroir de
 * `UpdateImageSchema`.
 *
 * ⚠️ `isPrimary` **exclu** — utiliser `POST /images/:id/primary`.
 */
export class UpdateImageRequest {
  @ApiPropertyOptional({
    description: 'Nouvelle URL HTTPS (re-upload).',
    format: 'uri',
  })
  @IsOptional()
  @IsString()
  @Matches(HTTPS_URL_REGEX)
  url?: string;

  /**
   * Nouveau texte alt (`null` pour effacer).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Nouveau texte alt (`null` pour effacer).',
    nullable: true,
    maxLength: MAX_ALT_TEXT_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(MAX_ALT_TEXT_LENGTH)
  altText?: string | null;

  @ApiPropertyOptional({
    description:
      'Nouvelle position (0..20). **Peut échouer avec 409** si la ' +
      'position est occupée — utiliser `/reorder` pour les swaps.',
    minimum: 0,
    maximum: MAX_POSITION,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_POSITION)
  position?: number;

  @ApiPropertyOptional({
    description: 'Nouvelle largeur (`null` pour effacer).',
    nullable: true,
    minimum: 1,
    maximum: MAX_WIDTH,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_WIDTH)
  width?: number | null;

  @ApiPropertyOptional({
    description: 'Nouvelle hauteur (`null` pour effacer).',
    nullable: true,
    minimum: 1,
    maximum: MAX_HEIGHT,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_HEIGHT)
  height?: number | null;
}

/**
 * Un item du réordonnancement — miroir de `ReorderItemSchema`.
 */
export class ReorderItemDto {
  @ApiProperty({
    description: "UUID de l'image à repositionner.",
    format: 'uuid',
    example: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @IsUUID()
  id!: string;

  @ApiProperty({
    description: 'Nouvelle position cible (0..20).',
    minimum: 0,
    maximum: MAX_POSITION,
    example: 2,
  })
  @IsInt()
  @Min(0)
  @Max(MAX_POSITION)
  position!: number;
}

/**
 * Corps OpenAPI de
 * `PUT /v1/marketplace/catalog-items/:itemId/images/reorder` — miroir
 * de `ReorderImagesSchema`.
 *
 * ⚠️ Les `id` et `position` doivent être **uniques** dans la liste
 *    (validé par Zod refine). Le service vérifie en plus que chaque `id`
 *    appartient bien à l'article (`404` sinon).
 */
export class ReorderImagesRequest {
  @ApiProperty({
    description:
      'Liste des réaffectations de position (id → nouvelle position). ' +
      "IDs uniques, positions uniques, chaque ID ∈ galerie de l'article.",
    type: [ReorderItemDto],
    minItems: 1,
    maxItems: IMAGES_PER_ITEM_MAX,
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReorderItemDto)
  items!: ReorderItemDto[];
}
