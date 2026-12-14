/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator
 * (`@ApiProperty` pour OpenAPI) de la table `tax_centres` (centres de
 * rattachement d'une administration fiscale — centre des grandes
 * entreprises, centre des impôts, etc.). Référentiel global (pas
 * d'`organization_id`) extensible par les administrateurs plateforme
 * — **vide au lancement** (D-007) mais de nouveaux centres peuvent
 * être ajoutés via l'API admin dès que le validateur fiscal les
 * aura confirmés.
 *
 * ⚠️ **Module platform-managed** — la lecture est ouverte aux
 *    utilisateurs authentifiés (rattachement fiscal d'une organisation).
 *    Les **écritures** (create / update / delete) sont protégées par
 *    `PlatformRoleGuard` (local `@UseGuards`) — PAS par
 *    `PermissionsGuard` (no-op sur les routes plateforme,
 *    `ctx.membershipId = null`).
 *
 * ⚠️ **PK = `id` (UUID)** — comme `tax_authorities`. Le path param des
 *    routes CRUD est `:id`. Le `code` est **unique par administration**
 *    (contrainte `tax_centres_authority_id_code_key`), PAS unique
 *    global — deux administrations peuvent avoir un centre de même
 *    code (`cge_douala` pour DGI CM et douanes CM). L'unicité
 *    composite `(authority_id, code)` est la vraie clé métier.
 *
 * ⚠️ **`authority_id` est immuable** — un centre appartient à une
 *    administration donnée. Changer l'administration d'un centre
 *    existant casserait la sémantique de
 *    `organization_authorities.centre_id` (composite FK vers
 *    `(centre_id, authority_id)`). Exclu de
 *    `UpdateTaxCentreSchema`.
 *
 * ⚠️ **`code` est immuable** — stable technical code, référencé par
 *    la convention `(authority_id, code)` et par les scripts de seed.
 *    Le changer casserait les seed scripts. Exclu de
 *    `UpdateTaxCentreSchema`.
 *
 * ⚠️ **`is_active` défaut DB `TRUE`** — un centre est actif par défaut
 *    à la création. Un centre obsolète (fusion de centres, dissolution)
 *    doit être `PATCH { isActive: false }` (soft-disable) pour préserver
 *    la sémantique des organisations rattachées.
 *
 * ⚠️ **Pas de `created_at`** — cette table n'a NI `created_at` NI
 *    `updated_at` NI `row_version` (contrairement à `tax_authorities`).
 *    La liste générale est plafonnée (`limit`, défaut 200, max 500).
 *    La liste d'une administration utilise le `code`, unique dans ce
 *    périmètre, comme curseur keyset stable.
 *
 * ⚠️ **DELETE = hard DELETE** — la contrainte FK `ON DELETE NO ACTION`
 *    bloque la suppression si le centre est référencé par une
 *    rattachement d'organisation (`organization_authorities.centre_id`). Pour "retirer" un
 *    centre d'usage, préférer `PATCH { isActive: false }`
 *    (soft-disable). Le contrôleur traduit les erreurs FK en **409
 *    Conflict** via le filtre global.
 *
 * ⚠️ **Zod est la source de vérité.** Les classes class-validator ne
 *    servent qu'à documenter OpenAPI (`@ApiBody`/`@ApiQuery`).
 *
 * Dépend de :
 *   - `zod` (validation runtime)
 *   - `@nestjs/swagger` (ApiProperty pour OpenAPI)
 *   - `class-validator` (validation déclarative pour OpenAPI)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine : `0004_reference_data` (table vide, D-007),
 * `0057_organization_authorites`
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Regex du `code` technique (snake_case). Alignée sur
 * `tax_centres_code_check` (`code ~ '^[a-z0-9_]+$'`).
 */
const TAX_CENTRE_CODE_REGEX = /^[a-z0-9_]+$/;

/**
 * Plafond de sécurité pour `list()`. Puisque la table n'a pas de
 * `created_at`, on ne peut pas paginer avec un curseur stable. On
 * plafonne à 500 lignes pour éviter une requête qui retourne tout
 * accidentellement. Documenté dans la JSDoc du repo.
 */
const LIST_MAX_LIMIT = 500;
const LIST_DEFAULT_LIMIT = 200;

/**
 * Schéma de pagination simple (limit uniquement — pas de curseur).
 * Voir la JSDoc du module pour la justification.
 */
const PAGINATION_SCHEMA = {
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(LIST_MAX_LIMIT)
    .default(LIST_DEFAULT_LIMIT),
};

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source unique de vérité)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + limite de `GET /reference/tax-centres`.
 *
 * Filtres :
 *   - `authorityId` — restreindre à une administration fiscale
 *   - `isActive`    — centres actifs uniquement (défaut : tous —
 *                     l'admin voit tout, le public doit passer
 *                     `isActive=true`)
 *   - `limit`       — plafond de sécurité (défaut 200, max 500) —
 *                     **PAS de pagination curseur** (pas de
 *                     `created_at` sur cette table)
 */
export const ListTaxCentresQuerySchema = z
  .object({
    limit: PAGINATION_SCHEMA.limit,
    authorityId: z.uuid().optional(),
    isActive: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
  })
  .strict();

export type ListTaxCentresQuery = z.infer<typeof ListTaxCentresQuerySchema>;

/** Filtres et pagination de GET /reference/tax-centres/authority/:authorityId. */
export const FindTaxCentresByAuthorityQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export type FindTaxCentresByAuthorityQuery = z.infer<
  typeof FindTaxCentresByAuthorityQuerySchema
>;

/**
 * Schéma de création d'un centre fiscal
 * (`POST /reference/tax-centres`).
 *
 * ⚠️ **`id` est server-generated** (pas dans le body —
 *    `gen_random_uuid()`).
 *
 * ⚠️ **`authorityId` FK** — doit exister dans `tax_authorities`,
 *    sinon SQLSTATE 23503 → **400/409** via le filtre global.
 *
 * ⚠️ **Unicité composite `(authorityId, code)`** — un même `code` peut
 *    exister pour deux administrations différentes, mais pas deux
 *    fois pour la même. Doublon → SQLSTATE 23505 → **409** via le
 *    filtre global.
 *
 * ⚠️ **`isActive` défaut `TRUE`** — un centre créé est immédiatement
 *    sélectionnable pour le rattachement fiscal d'une organisation.
 */
export const CreateTaxCentreSchema = z
  .object({
    authorityId: z.uuid('UUID d’administration fiscale requis'),
    code: z
      .string()
      .regex(
        TAX_CENTRE_CODE_REGEX,
        'Code technique requis (snake_case, ex. cge_douala)',
      )
      .max(40),
    name: z.string().trim().min(1).max(200),
    category: z.string().trim().min(1).max(100).nullable().optional(),
    city: z.string().trim().min(1).max(100).nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .strict();

export type CreateTaxCentreDto = z.infer<typeof CreateTaxCentreSchema>;

/**
 * Schéma de mise à jour partielle d'un centre fiscal
 * (`PATCH /reference/tax-centres/:id`).
 *
 * ⚠️ **`authorityId` est EXCLU** — immuable (sémantique FK composite
 *    `organization_authorities.centre_id`).
 *
 * ⚠️ **`code` est EXCLU** — stable technical code, référencé par la
 *    convention `(authorityId, code)` et les seed scripts.
 *
 * Tous les champs sont optionnels — patch partiel. Un body vide est
 * accepté (retourne l'état courant — voir
 * `TaxCentresRepository.update`).
 */
export const UpdateTaxCentreSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    category: z.string().trim().min(1).max(100).nullable().optional(),
    city: z.string().trim().min(1).max(100).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export type UpdateTaxCentreDto = z.infer<typeof UpdateTaxCentreSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody({ type: ... })` et la génération OpenAPI.

/**
 * Réponse publique d'un centre fiscal.
 */
export class TaxCentreResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  authorityId!: string;

  @ApiProperty({
    description:
      'Code technique (unique par administration — pas globalement).',
    example: 'cge_douala',
    pattern: '^[a-z0-9_]+$',
  })
  code!: string;

  @ApiProperty({
    description: 'Nom officiel du centre.',
    example: 'Centre des Grandes Entreprises de Douala',
  })
  name!: string;

  /**
   * Catégorie libre (ex. `CGE`, `CDI`, `CIME`).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Catégorie libre (ex. `CGE`, `CDI`, `CIME`).',
    nullable: true,
    example: 'CGE',
  })
  category!: string | null;

  /**
   * Ville du centre (donnée personnelle potentielle).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Ville du centre (donnée personnelle potentielle).',
    nullable: true,
    example: 'Douala',
  })
  city!: string | null;

  @ApiProperty({
    description:
      'Centre actif. Un centre inactif n’est plus proposé pour le ' +
      'rattachement fiscal d’une nouvelle organisation, mais reste ' +
      'référencé par les organisations existantes.',
    example: true,
  })
  isActive!: boolean;
}

/**
 * Corps de `POST /reference/tax-centres`.
 *
 * Représentation OpenAPI uniquement — voir `CreateTaxCentreSchema`
 * pour la validation réelle.
 */
export class CreateTaxCentreRequest {
  @ApiProperty({
    description: 'UUID de l’administration fiscale parente.',
    format: 'uuid',
  })
  @IsUUID()
  authorityId!: string;

  @ApiProperty({
    description: 'Code technique (snake_case, unique par administration).',
    example: 'cge_douala',
    pattern: '^[a-z0-9_]+$',
    maxLength: 40,
  })
  @IsString()
  @Matches(TAX_CENTRE_CODE_REGEX)
  @MaxLength(40)
  code!: string;

  @ApiProperty({
    example: 'Centre des Grandes Entreprises de Douala',
    minLength: 1,
    maxLength: 200,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  /**
   * Catégorie libre (`CGE`, `CDI`, `CIME`).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Catégorie libre (`CGE`, `CDI`, `CIME`).',
    nullable: true,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string | null;

  /**
   * Ville où se trouve le centre des impôts. `null` si aucune ville n’est renseignée.
   */
  @ApiPropertyOptional({
    description:
      'Ville où se trouve le centre des impôts. `null` si aucune ville n’est renseignée.',
    type: String,
    nullable: true,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ApiPropertyOptional({
    description: 'Centre actif dès la création (défaut : `true`).',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Corps de `PATCH /reference/tax-centres/:id`.
 *
 * Représentation OpenAPI uniquement — voir `UpdateTaxCentreSchema`
 * pour la validation réelle. `id`, `authorityId` et `code` ne sont
 * pas dans le body (immuables).
 */
export class UpdateTaxCentreRequest {
  @ApiPropertyOptional({
    example: 'Centre des Grandes Entreprises de Douala (MAJ)',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  /**
   * Catégorie administrative du centre des impôts (ex. `CGE`, `CDI`, `CIME`). `null` si aucune catégorie
   * n’est renseignée.
   */
  @ApiPropertyOptional({
    description:
      'Catégorie administrative du centre des impôts (ex. `CGE`, `CDI`, `CIME`). `null` si aucune catégorie n’est renseignée.',
    type: String,
    nullable: true,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string | null;

  /**
   * Ville où se trouve le centre des impôts. `null` si aucune ville n’est renseignée.
   */
  @ApiPropertyOptional({
    description:
      'Ville où se trouve le centre des impôts. `null` si aucune ville n’est renseignée.',
    type: String,
    nullable: true,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ApiPropertyOptional({
    description:
      'Centre actif. Utiliser `false` pour « retirer » un centre ' +
      'd’usage sans le supprimer (soft-disable).',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/**
 * Réponse plafonnée de la liste générale des centres fiscaux.
 *
 * La pagination par curseur est exposée séparément par
 * `TaxCentresByAuthorityResponseDto`.
 */
export class ListTaxCentresResponseDto {
  @ApiProperty({ type: [TaxCentreResponse] })
  items!: TaxCentreResponse[];

  @ApiProperty({
    description:
      'Nombre de résultats retournés (borné par `limit`). Si égal à ' +
      '`limit`, il se peut qu’il y ait d’autres résultats — affiner ' +
      'le filtre `authorityId` pour voir le reste.',
    example: 15,
  })
  count!: number;
}

/**
 * Query params documentaires de `GET /reference/tax-centres`.
 * (Voir `ListCountriesQueryDto` pour la note « OpenAPI uniquement ».)
 */
export class ListTaxCentresQueryDto {
  @ApiPropertyOptional({
    description: 'Nombre max de résultats (1–500).',
    default: 200,
    minimum: 1,
    maximum: 500,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Restreindre à une administration fiscale.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  authorityId?: string;

  @ApiPropertyOptional({
    description: 'Filtrer les centres actifs.',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isActive?: 'true' | 'false';
}

export class FindTaxCentresByAuthorityQueryDto {
  @ApiPropertyOptional({
    description: 'Nombre max de résultats (1–200).',
    default: 50,
    minimum: 1,
    maximum: 200,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @ApiPropertyOptional({
    description:
      'Curseur keyset : code du dernier centre de la page précédente.',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    description:
      'Recherche textuelle insensible à la casse sur le code, le nom, la catégorie et la ville.',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class TaxCentresByAuthorityResponseDto {
  @ApiProperty({ type: [TaxCentreResponse] })
  items!: TaxCentreResponse[];

  @ApiProperty({
    type: String,
    description:
      'Code du dernier centre de la page courante, à envoyer comme curseur. `null` si dernière page.',
    nullable: true,
  })
  nextCursor!: string | null;
}
