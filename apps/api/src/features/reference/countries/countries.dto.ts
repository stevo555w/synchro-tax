/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator
 * (`@ApiProperty` pour OpenAPI) de la table `countries`. Référentiel
 * global (pas d'`organization_id`) extensible par les administrateurs
 * plateforme — les 6 pays CEMAC sont seedés mais de nouveaux pays
 * peuvent être ajoutés via l'API admin.
 *
 * ⚠️ **Module platform-managed** — la lecture est ouverte aux
 *    utilisateurs authentifiés (`GET /enabled` est même `@Public()`
 *    pour le formulaire d'inscription). Les **écritures** (create /
 *    update / delete) sont protégées par `PlatformRoleGuard` (local
 *    `@UseGuards`) — PAS par `PermissionsGuard` (no-op sur les routes
 *    plateforme, `ctx.membershipId = null`).
 *
 * ⚠️ **PK = `code` (ISO 3166-1 alpha-2)** — pas d'UUID. Le path param
 *    des routes CRUD est donc `:code` (2 lettres majuscules).
 *
 * ⚠️ **Immuabilité du `code`** — le code pays est la PK. Il n'est PAS
 *    modifiable via `UpdateCountrySchema` (exclu du schéma). Pour
 *    changer un code, supprimer + recréer.
 *
 * ⚠️ **DELETE = hard DELETE** — la contrainte FK `ON DELETE NO ACTION`
 *    bloque la suppression si le pays est référencé (organisations,
 *    exchange_rates, users, business_parties). Pour "retirer" un pays
 *    d'usage, préférer `PATCH { isEnabled: false }` (soft-disable).
 *    Le contrôleur traduit les erreurs FK en **409 Conflict** via le
 *    filtre global.
 *
 * ⚠️ **Pagination keyset sur `code ASC`** — la table n'a ni `created_at`
 *    ni `id`. Le curseur est simplement le dernier `code` de la page
 *    précédente (string ISO 3166-1, jamais encodé).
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
 * Migrations d'origine : `0004_reference_data` (seed), `0024_organization_marketplace`
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  IsUrl,
  IsIn,
  IsInt,
  Max,
  Min,
} from 'class-validator';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Regex d'un code pays ISO 3166-1 alpha-2 (2 lettres majuscules).
 * Alignée sur la contrainte `countries_code_check`.
 */
export const COUNTRY_CODE_REGEX = /^[A-Z]{2}$/;

/**
 * Devise ISO 4217 (3 lettres majuscules). Alignée sur `currencies_code_check`.
 */
export const CURRENCY_CODE_REGEX = /^[A-Z]{3}$/;

/**
 * Regex de locale ISO 639 (2–3 lettres minuscules). Alignée sur
 * `locales_code_check`.
 */
export const LOCALE_CODE_REGEX = /^[a-z]{2,3}$/;

/**
 * Indicatif téléphonique international (E.164 pays, ex. `+237`).
 * Aligné sur `countries_phone_prefix_check` : `^\+[0-9]{1,4}$`.
 */
export const PHONE_PREFIX_REGEX = /^\+[0-9]{1,4}$/;

/**
 * Pagination keyset sur `code ASC`. `limit` borné pour éviter les abus
 * (max 200 = plafond global du projet).
 */
const PAGINATION_SCHEMA = {
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
};

/**
 * Helper Zod : URL HTTPS obligatoire (les logos sont servis en HTTPS
 * uniquement, aligné sur `countries_logo_url_check`).
 */
const HTTPS_URL = z
  .string()
  .url('URL invalide')
  .regex(/^https:\/\//, 'URL HTTPS requise (http:// interdit)');

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source unique de vérité)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /reference/countries`.
 *
 * Filtres :
 *   - `isCemac`   — pays membre de la CEMAC (6 États)
 *   - `isOhada`   — pays membre de l'OHADA (17 États)
 *   - `isEnabled` — pays activé (défaut : tous — l'admin voit tout,
 *                   le public doit utiliser `/enabled`)
 *   - `q`         — recherche ILIKE sur `name_fr`/`name_en` (trigram)
 *   - `cursor` / `limit` — pagination keyset (tri `code ASC`)
 */
export const ListCountriesQuerySchema = z
  .object({
    limit: PAGINATION_SCHEMA.limit,
    cursor: PAGINATION_SCHEMA.cursor,
    isCemac: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    isOhada: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    isEnabled: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export type ListCountriesQuery = z.infer<typeof ListCountriesQuerySchema>;

/**
 * Schéma de création d'un pays (`POST /reference/countries`).
 *
 * ⚠️ **`code` fait partie du body** (pas d'UUID server-generated —
 *    la PK est le code ISO lui-même). Un `code` déjà existant →
 *    SQLSTATE 23505 → **409 Conflict** via le filtre global.
 *
 * ⚠️ **`isCemac` / `isOhada` / `isEnabled`** ont des defaults à `false`.
 *    Un nouveau pays est désactivé par défaut — il faut un `PATCH`
 *    explicite pour l'activer.
 */
export const CreateCountrySchema = z
  .object({
    code: z
      .string()
      .regex(COUNTRY_CODE_REGEX, 'Code ISO 3166-1 alpha-2 requis (ex. CM)'),
    nameFr: z.string().trim().min(1).max(100),
    nameEn: z.string().trim().min(1).max(100),
    phonePrefix: z
      .string()
      .regex(
        PHONE_PREFIX_REGEX,
        'Indicatif téléphonique international requis (ex. +237)',
      ),
    defaultCurrency: z
      .string()
      .regex(CURRENCY_CODE_REGEX, 'Code devise ISO 4217 requis (ex. XAF)'),
    defaultLocale: z
      .string()
      .regex(LOCALE_CODE_REGEX, 'Code langue ISO 639 requis (ex. fr)'),
    timezone: z.string().trim().min(1).max(64),
    logoUrl: HTTPS_URL.nullable().optional(),
    isCemac: z.boolean().default(false),
    isOhada: z.boolean().default(false),
    isEnabled: z.boolean().default(false),
  })
  .strict();

export type CreateCountryDto = z.infer<typeof CreateCountrySchema>;

/**
 * Schéma de mise à jour partielle d'un pays (`PATCH /reference/countries/:code`).
 *
 * ⚠️ **`code` est EXCLU** — la PK est immuable. Pour changer de code,
 *    supprimer (si non référencé) + recréer.
 *
 * Tous les champs sont optionnels — patch partiel. Un body vide est
 * accepté (retourne l'état courant — voir `CountriesRepository.update`).
 */
export const UpdateCountrySchema = z
  .object({
    nameFr: z.string().trim().min(1).max(100).optional(),
    nameEn: z.string().trim().min(1).max(100).optional(),
    phonePrefix: z.string().regex(PHONE_PREFIX_REGEX).optional(),
    defaultCurrency: z.string().regex(CURRENCY_CODE_REGEX).optional(),
    defaultLocale: z.string().regex(LOCALE_CODE_REGEX).optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    logoUrl: HTTPS_URL.nullable().optional(),
    isCemac: z.boolean().optional(),
    isOhada: z.boolean().optional(),
    isEnabled: z.boolean().optional(),
  })
  .strict();

export type UpdateCountryDto = z.infer<typeof UpdateCountrySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody({ type: ... })` et la génération OpenAPI.

/**
 * Réponse publique d'un pays (projection complète — la table ne
 * contient aucune donnée sensible).
 */
export class CountryResponse {
  @ApiProperty({
    description: 'Code pays ISO 3166-1 alpha-2.',
    example: 'CM',
    pattern: '^[A-Z]{2}$',
  })
  code!: string;

  @ApiProperty({ example: 'Cameroun' })
  nameFr!: string;

  @ApiProperty({ example: 'Cameroon' })
  nameEn!: string;

  @ApiProperty({
    description: 'Indicatif téléphonique international (E.164).',
    example: '+237',
  })
  phonePrefix!: string;

  @ApiProperty({
    description: 'Code devise ISO 4217 par défaut du pays.',
    example: 'XAF',
    pattern: '^[A-Z]{3}$',
  })
  defaultCurrency!: string;

  @ApiProperty({
    description: 'Code locale ISO 639 par défaut.',
    example: 'fr',
    pattern: '^[a-z]{2,3}$',
  })
  defaultLocale!: string;

  @ApiProperty({
    description: 'Fuseau horaire IANA.',
    example: 'Africa/Douala',
  })
  timezone!: string;

  /**
   * URL du logo associé. `null` si aucun logo n’est défini.
   */
  @ApiProperty({
    description: 'URL du logo associé. `null` si aucun logo n’est défini.',
    type: String,
    nullable: true,
    format: 'uri',
  })
  logoUrl!: string | null;

  @ApiProperty({ description: 'Pays membre de la CEMAC.', example: true })
  isCemac!: boolean;

  @ApiProperty({ description: 'Pays membre de l’OHADA.', example: true })
  isOhada!: boolean;

  @ApiProperty({
    description:
      'Pays activé pour l’inscription. Un pays désactivé ne peut pas ' +
      'être choisi à la création d’organisation.',
    example: true,
  })
  isEnabled!: boolean;
}

/**
 * Corps de `POST /reference/countries`.
 *
 * Représentation OpenAPI uniquement — voir `CreateCountrySchema` pour
 * la validation réelle.
 */
export class CreateCountryRequest {
  @ApiProperty({
    description: 'Code pays ISO 3166-1 alpha-2 (2 lettres majuscules).',
    example: 'GA',
    pattern: '^[A-Z]{2}$',
  })
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  code!: string;

  @ApiProperty({ example: 'Gabon', minLength: 1, maxLength: 100 })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nameFr!: string;

  @ApiProperty({ example: 'Gabon', minLength: 1, maxLength: 100 })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nameEn!: string;

  @ApiProperty({
    description: 'Indicatif téléphonique international.',
    example: '+241',
    pattern: '^\\+[0-9]{1,4}$',
  })
  @IsString()
  @Matches(PHONE_PREFIX_REGEX)
  phonePrefix!: string;

  @ApiProperty({ example: 'XAF', pattern: '^[A-Z]{3}$' })
  @IsString()
  @Matches(CURRENCY_CODE_REGEX)
  defaultCurrency!: string;

  @ApiProperty({ example: 'fr', pattern: '^[a-z]{2,3}$' })
  @IsString()
  @Matches(LOCALE_CODE_REGEX)
  defaultLocale!: string;

  @ApiProperty({ example: 'Africa/Libreville', minLength: 1, maxLength: 64 })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  timezone!: string;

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

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isCemac?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isOhada?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

/**
 * Corps de `PATCH /reference/countries/:code`.
 *
 * Représentation OpenAPI uniquement — voir `UpdateCountrySchema` pour
 * la validation réelle. `code` n'est pas dans le body (immuable).
 */
export class UpdateCountryRequest {
  @ApiPropertyOptional({ example: 'Gabon', minLength: 1, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nameFr?: string;

  @ApiPropertyOptional({ example: 'Gabon', minLength: 1, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nameEn?: string;

  @ApiPropertyOptional({ example: '+241', pattern: '^\\+[0-9]{1,4}$' })
  @IsOptional()
  @IsString()
  @Matches(PHONE_PREFIX_REGEX)
  phonePrefix?: string;

  @ApiPropertyOptional({ example: 'XAF', pattern: '^[A-Z]{3}$' })
  @IsOptional()
  @IsString()
  @Matches(CURRENCY_CODE_REGEX)
  defaultCurrency?: string;

  @ApiPropertyOptional({ example: 'fr', pattern: '^[a-z]{2,3}$' })
  @IsOptional()
  @IsString()
  @Matches(LOCALE_CODE_REGEX)
  defaultLocale?: string;

  @ApiPropertyOptional({
    example: 'Africa/Libreville',
    minLength: 1,
    maxLength: 64,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  timezone?: string;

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

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isCemac?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isOhada?: boolean;

  @ApiPropertyOptional({
    description:
      'Pays activé pour l’inscription. Utiliser `false` pour ' +
      '« retirer » un pays sans le supprimer (soft-disable).',
  })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class ListCountriesResponseDto {
  @ApiProperty({ type: [CountryResponse] })
  items!: CountryResponse[];

  /**
   * Code ISO du dernier pays de la page (curseur keyset). `null` si dernière page.
   */
  @ApiProperty({
    type: String,
    description:
      'Code ISO du dernier pays de la page (curseur keyset). `null` si ' +
      'dernière page.',
    nullable: true,
    example: 'GA',
  })
  nextCursor!: string | null;
}

/**
 * Query params documentaires de `GET /reference/countries`.
 *
 * ⚠️ **OpenAPI uniquement** — le `ZodValidationPipe` valide la query
 *    avec `ListCountriesQuerySchema`. Cette classe ne sert qu'à
 *    `@ApiQuery({ type: ListCountriesQueryDto })` pour générer la
 *    section Swagger. Les decorators class-validator ne sont **pas**
 *    exécutés au runtime (aucun `ValidationPipe` n'est appliqué sur
 *    les query params).
 */
export class ListCountriesQueryDto {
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
      'Curseur keyset — code ISO du dernier pays de la page ' +
      'précédente. `null` si première page.',
    example: 'GA',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Filtrer les pays membres de la CEMAC.',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isCemac?: 'true' | 'false';

  @ApiPropertyOptional({
    description: 'Filtrer les pays membres de l’OHADA.',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isOhada?: 'true' | 'false';

  @ApiPropertyOptional({
    description: 'Filtrer les pays activés.',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isEnabled?: 'true' | 'false';

  @ApiPropertyOptional({
    description: 'Recherche ILIKE sur `name_fr` et `name_en`.',
    maxLength: 100,
    example: 'camer',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
