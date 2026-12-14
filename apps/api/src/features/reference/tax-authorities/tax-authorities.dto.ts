/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator
 * (`@ApiProperty` pour OpenAPI) de la table `tax_authorities`
 * (administrations fiscales par pays). Référentiel global (pas
 * d'`organization_id`) extensible par les administrateurs plateforme —
 * 6 administrations CEMAC seedées au lancement (DGI Cameroun, etc.)
 * mais de nouvelles administrations peuvent être ajoutées via l'API
 * admin (nouvelles juridictions, customs, social security, etc.).
 *
 * ⚠️ **Module platform-managed** — la lecture est ouverte aux
 *    utilisateurs authentifiés (rattachement fiscal d'une organisation,
 *    jeux de règles). Les **écritures** (create / update / delete)
 *    sont protégées par `PlatformRoleGuard` (local `@UseGuards`) —
 *    PAS par `PermissionsGuard` (no-op sur les routes plateforme,
 *    `ctx.membershipId = null`).
 *
 * ⚠️ **PK = `id` (UUID)** — contrairement à `countries` / `currencies`
 *    / `locales` qui ont `code` comme PK, cette table a un UUID
 *    server-generated. Le path param des routes CRUD est `:id`, pas
 *    `:code`. Le `code` est **unique global** (contrainte
 *    `tax_authorities_code` — pas de scope par pays) et modifiable
 *    sous réserve de conserver son unicité.
 *
 * ⚠️ **`country_code` est modifiable** — la relation étrangère est
 *    validée par la base; les rattachements d'organisations et centres
 *    restent stables car ils référencent l'UUID de l'administration.
 *
 * ⚠️ **Pas de `is_enabled`** — toutes les administrations sont
 *    "actives" par nature (référentiel de confiance). Une administration
 *    obsolète (fusion, dissolution) → DELETE (si non référencée) ou
 *    `PATCH` du `name` pour la marquer historiquement.
 *
 * ⚠️ **`kind`** est une énumération fermée alignée sur
 *    `tax_authorities_kind_check`. Toute évolution nécessite une
 *    migration (ALTER TABLE CHECK).
 *
 * ⚠️ **Pagination keyset `(createdAt DESC, id DESC)`** — cette table
 *    a un `created_at` et un `id` UUID. Le curseur est encodé via
 *    `encodeCursor`/`buildCursorClause` (contrairement aux 3 premiers
 *    référentiels qui paginent sur `code ASC`).
 *
 * ⚠️ **DELETE = hard DELETE** — la contrainte FK `ON DELETE NO ACTION`
 *    bloque la suppression si l'administration est référencée
 *    (`organization_authorities.authority_id`, `tax_centres.authority_id`,
 *    `tax_rule_sets.authority_id`). Pour "retirer" une administration
 *    d'usage, aucun soft-disable n'existe (pas de `is_enabled`) — il
 *    faut DELETE si possible, ou masquer côté UI via un flag applicatif
 *    (hors périmètre API).
 *
 * ⚠️ **Zod est la source de vérité.** Les classes class-validator ne
 *    servent qu'à documenter OpenAPI (`@ApiBody`/`@ApiQuery`).
 *
 * Dépend de :
 *   - `zod` (validation runtime)
 *   - `@nestjs/swagger` (ApiProperty pour OpenAPI)
 *   - `class-validator` (validation déclarative pour OpenAPI)
 *   - `../countries/countries.dto.ts` (`COUNTRY_CODE_REGEX`)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine : `0004_reference_data` (seed 6 administrations),
 * `0057_organization_authorites`
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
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

import { COUNTRY_CODE_REGEX } from '../countries/countries.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Énumération `kind` — alignée sur `tax_authorities_kind_check`.
 * Pas d'ENUM PostgreSQL natif (simple CHECK TEXT pour faciliter
 * les évolutions de seed sans migration ALTER TYPE).
 */
export const TAX_AUTHORITY_KINDS = [
  'tax',
  'customs',
  'social_security',
  'treasury',
  'other',
] as const;

export type TaxAuthorityKind = (typeof TAX_AUTHORITY_KINDS)[number];

/**
 * Regex du `code` technique (snake_case). Alignée sur
 * `tax_authorities_code_check` (`code ~ '^[a-z0-9_]+$'`).
 *
 * ⚠️ Le `code` est **unique global** (pas de scope par pays) — les
 *    seeds utilisent des préfixes pays (ex. `cm_dgi`, `ga_dgi`, `cg_dgi`).
 */
const TAX_AUTHORITY_CODE_REGEX = /^[a-z0-9_]+$/;

/**
 * Pagination keyset `(createdAt DESC, id DESC)`. `limit` borné pour
 * éviter les abus (max 200 = plafond global du projet).
 */
const PAGINATION_SCHEMA = {
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
};

/**
 * Helper Zod : URL HTTPS obligatoire (les logos et sites sont servis
 * en HTTPS uniquement, aligné sur `tax_authorities_logo_url_check`
 * et `tax_authorities_website_url_check`).
 */
const HTTPS_URL = z
  .string()
  .url('URL invalide')
  .regex(/^https:\/\//, 'URL HTTPS requise (http:// interdit)');

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source unique de vérité)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /reference/tax-authorities`.
 *
 * Filtres :
 *   - `countryCode` — restreindre à un pays (ex. `CM`)
 *   - `kind`        — restreindre à un type d'administration
 *   - `q`           — recherche textuelle insensible à la casse sur le nom et le code
 *   - `cursor` / `limit` — pagination keyset
 *     (tri `created_at DESC, id DESC`)
 */
export const ListTaxAuthoritiesQuerySchema = z
  .object({
    limit: PAGINATION_SCHEMA.limit,
    cursor: PAGINATION_SCHEMA.cursor,
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).optional(),
    kind: z.enum(TAX_AUTHORITY_KINDS).optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export type ListTaxAuthoritiesQuery = z.infer<
  typeof ListTaxAuthoritiesQuerySchema
>;

/**
 * Schéma de création d'une administration fiscale
 * (`POST /reference/tax-authorities`).
 *
 * ⚠️ **`id` est server-generated** (pas dans le body — `gen_random_uuid()`).
 *
 * ⚠️ **`code` unique global** — un `code` déjà existant → SQLSTATE
 *    23505 → **409 Conflict** via le filtre global.
 *
 * ⚠️ **`countryCode` FK** — doit exister dans `countries`, sinon
 *    SQLSTATE 23503 → **400/409** via le filtre global.
 */
export const CreateTaxAuthoritySchema = z
  .object({
    countryCode: z
      .string()
      .regex(
        COUNTRY_CODE_REGEX,
        'Code pays ISO 3166-1 alpha-2 requis (ex. CM)',
      ),
    code: z
      .string()
      .regex(
        TAX_AUTHORITY_CODE_REGEX,
        'Code technique requis (snake_case, ex. cm_dgi)',
      )
      .max(40),
    name: z.string().trim().min(1).max(200),
    kind: z.enum(TAX_AUTHORITY_KINDS),
    logoUrl: HTTPS_URL.nullable().optional(),
    websiteUrl: HTTPS_URL.nullable().optional(),
  })
  .strict();

export type CreateTaxAuthorityDto = z.infer<typeof CreateTaxAuthoritySchema>;

/**
 * Schéma de mise à jour partielle d'une administration fiscale
 * (`PATCH /reference/tax-authorities/:id`). Les références étrangères
 * restent stables via l'UUID; le code doit rester unique globalement.
 */
export const UpdateTaxAuthoritySchema = z
  .object({
    countryCode: z
      .string()
      .regex(COUNTRY_CODE_REGEX, 'Code pays ISO 3166-1 alpha-2 requis (ex. CM)')
      .optional(),
    code: z
      .string()
      .regex(
        TAX_AUTHORITY_CODE_REGEX,
        'Code technique requis (snake_case, ex. cm_dgi)',
      )
      .max(40)
      .optional(),
    name: z.string().trim().min(1).max(200).optional(),
    kind: z.enum(TAX_AUTHORITY_KINDS).optional(),
    logoUrl: HTTPS_URL.nullable().optional(),
    websiteUrl: HTTPS_URL.nullable().optional(),
  })
  .strict();

export type UpdateTaxAuthorityDto = z.infer<typeof UpdateTaxAuthoritySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody({ type: ... })` et la génération OpenAPI.

/**
 * Réponse publique d'une administration fiscale.
 */
export class TaxAuthorityResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    description: 'Code pays ISO 3166-1 alpha-2.',
    example: 'CM',
    pattern: '^[A-Z]{2}$',
  })
  countryCode!: string;

  @ApiProperty({
    description: 'Code technique (unique global, snake_case).',
    example: 'cm_dgi',
    pattern: '^[a-z0-9_]+$',
  })
  code!: string;

  @ApiProperty({
    description: 'Nom officiel de l’administration.',
    example: 'Direction Générale des Impôts (Cameroun)',
  })
  name!: string;

  @ApiProperty({
    description:
      'Type d’administration. `tax` = impôts, `customs` = douanes, ' +
      '`social_security` = sécurité sociale, `treasury` = trésor, ' +
      '`other` = autre.',
    enum: TAX_AUTHORITY_KINDS,
    example: 'tax',
  })
  kind!: TaxAuthorityKind;

  /**
   * URL du logo associé. `null` si aucun logo n’est défini.
   */
  @ApiPropertyOptional({
    description: 'URL du logo associé. `null` si aucun logo n’est défini.',
    type: String,
    nullable: true,
    format: 'uri',
  })
  logoUrl!: string | null;

  /**
   * URL officielle du site web de l’administration. `null` si aucun site n’est renseigné.
   */
  @ApiPropertyOptional({
    description:
      'URL officielle du site web de l’administration. `null` si aucun site n’est renseigné.',
    type: String,
    nullable: true,
    format: 'uri',
  })
  websiteUrl!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;
}

/**
 * Corps de `POST /reference/tax-authorities`.
 *
 * Représentation OpenAPI uniquement — voir `CreateTaxAuthoritySchema`
 * pour la validation réelle.
 */
export class CreateTaxAuthorityRequest {
  @ApiProperty({
    description: 'Code pays ISO 3166-1 alpha-2.',
    example: 'GA',
    pattern: '^[A-Z]{2}$',
  })
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode!: string;

  @ApiProperty({
    description: 'Code technique (snake_case, unique global).',
    example: 'ga_dgi',
    pattern: '^[a-z0-9_]+$',
    maxLength: 40,
  })
  @IsString()
  @Matches(TAX_AUTHORITY_CODE_REGEX)
  @MaxLength(40)
  code!: string;

  @ApiProperty({
    example: 'Direction Générale des Impôts (Gabon)',
    minLength: 1,
    maxLength: 200,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name!: string;

  @ApiProperty({
    enum: TAX_AUTHORITY_KINDS,
    example: 'tax',
  })
  @IsIn(TAX_AUTHORITY_KINDS)
  kind!: TaxAuthorityKind;

  /**
   * URL du logo associé. `null` si aucun logo n’est défini.
   */
  @ApiPropertyOptional({
    description: 'URL du logo associé. `null` si aucun logo n’est défini.',
    type: String,
    nullable: true,
    format: 'uri',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  logoUrl?: string | null;

  /**
   * URL officielle du site web de l’administration. `null` si aucun site n’est renseigné.
   */
  @ApiPropertyOptional({
    description:
      'URL officielle du site web de l’administration. `null` si aucun site n’est renseigné.',
    type: String,
    nullable: true,
    format: 'uri',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  websiteUrl?: string | null;
}

/**
 * Corps de `PATCH /reference/tax-authorities/:id`.
 *
 * Représentation OpenAPI uniquement — voir `UpdateTaxAuthoritySchema`
 * pour la validation réelle. L’UUID n’est pas dans le body; le code
 * technique et le pays peuvent être modifiés.
 */
export class UpdateTaxAuthorityRequest {
  @ApiPropertyOptional({
    description:
      'Code pays ISO 3166-1 alpha-2. Le code doit correspondre à un pays existant.',
    example: 'CM',
    pattern: '^[A-Z]{2}$',
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string;

  @ApiPropertyOptional({
    description: 'Code technique unique global (snake_case).',
    example: 'cm_dgi',
    pattern: '^[a-z0-9_]+$',
    maxLength: 40,
  })
  @IsOptional()
  @IsString()
  @Matches(TAX_AUTHORITY_CODE_REGEX)
  @MaxLength(40)
  code?: string;

  @ApiPropertyOptional({
    example: 'Direction Générale des Impôts (Gabon)',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ enum: TAX_AUTHORITY_KINDS })
  @IsOptional()
  @IsIn(TAX_AUTHORITY_KINDS)
  kind?: TaxAuthorityKind;

  /**
   * URL du logo associé. `null` si aucun logo n’est défini.
   */
  @ApiPropertyOptional({
    description: 'URL du logo associé. `null` si aucun logo n’est défini.',
    type: String,
    nullable: true,
    format: 'uri',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  logoUrl?: string | null;

  /**
   * URL officielle du site web de l’administration. `null` si aucun site n’est renseigné.
   */
  @ApiPropertyOptional({
    description:
      'URL officielle du site web de l’administration. `null` si aucun site n’est renseigné.',
    type: String,
    nullable: true,
    format: 'uri',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  websiteUrl?: string | null;
}

export class ListTaxAuthoritiesResponseDto {
  @ApiProperty({ type: [TaxAuthorityResponse] })
  items!: TaxAuthorityResponse[];

  /**
   * Curseur opaque (base64url) pour la page suivante. `null` si dernière page.
   */
  @ApiProperty({
    type: String,
    description:
      'Curseur opaque (base64url) pour la page suivante. `null` si ' +
      'dernière page.',
    nullable: true,
  })
  nextCursor!: string | null;
}

/**
 * Query params documentaires de `GET /reference/tax-authorities`.
 * (Voir `ListCountriesQueryDto` pour la note « OpenAPI uniquement ».)
 */
export class ListTaxAuthoritiesQueryDto {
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
    description: 'Curseur keyset opaque base64url.',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Restreindre à un pays (ISO 3166-1 alpha-2).',
    example: 'CM',
    pattern: '^[A-Z]{2}$',
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string;

  @ApiPropertyOptional({
    description: 'Restreindre à un type d’administration.',
    enum: TAX_AUTHORITY_KINDS,
    example: 'tax',
  })
  @IsOptional()
  @IsIn(TAX_AUTHORITY_KINDS)
  kind?: TaxAuthorityKind;

  @ApiPropertyOptional({
    description:
      'Recherche textuelle libre sur le nom et le code, insensible à la casse. Maximum 100 caractères.',
    example: 'direction',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
