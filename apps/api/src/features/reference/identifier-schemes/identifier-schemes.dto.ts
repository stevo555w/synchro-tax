/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator
 * (`@ApiProperty` pour OpenAPI) de la table `identifier_schemes`
 * (types d'identifiants officiels : NIU, RCCM, CNI, etc.). Référentiel
 * global (pas d'`organization_id`) extensible par les administrateurs
 * plateforme — 6 schémas CEMAC seedés au lancement (D-012 :
 * `format_confirmed = FALSE` tant qu'un validateur fiscal n'a pas
 * confirmé le format).
 *
 * ⚠️ **Module platform-managed** — la lecture est ouverte aux
 *    utilisateurs authentifiés (validation des identifiants d'une
 *    organisation, affichage de la fiche). Les **écritures**
 *    (create / update / delete) sont protégées par `PlatformRoleGuard`
 *    (local `@UseGuards`) — PAS par `PermissionsGuard` (no-op sur les
 *    routes plateforme, `ctx.membershipId = null`).
 *
 * ⚠️ **PK = `code` (string, snake_case)** — comme `countries` /
 *    `currencies` / `locales`. Le path param des routes CRUD est
 *    `:code` (ex. `cm_niu`, `cm_rccm`). Le `code` est unique global.
 *
 * ⚠️ **`country_code` nullable** — un schéma peut être **global**
 *    (`country_code = NULL`, applicable à tous les pays — ex. `iban`)
 *    ou **national** (`country_code = 'CM'` — ex. `cm_niu`). FK
 *    `ON DELETE NO ACTION` vers `countries`.
 *
 * ⚠️ **`format_regex` conditionné par `format_confirmed`** — CHECK DB
 *    `identifier_schemes_regex_needs_confirmation` :
 *    `format_regex IS NULL OR format_confirmed = TRUE`.
 *    Conséquence : impossible de fournir un `formatRegex` sans
 *    `formatConfirmed = TRUE`. Cette règle est appliquée par Zod
 *    (`.refine()`) au create ET à l'update pour fail-fast avant la
 *    DB.
 *
 * ⚠️ **`is_enabled` défaut `TRUE`** — comme `currencies` / `locales`,
 *    un schéma est activé par défaut. Pour "retirer" un schéma
 *    d'usage, `PATCH { isEnabled: false }` (soft-disable — le schéma
 *    reste visible sur les organisations existantes).
 *
 * ⚠️ **DELETE = hard DELETE** — la contrainte FK `ON DELETE NO ACTION`
 *    bloque la suppression si le schéma est référencé
 *    (`organization_identifiers.scheme_code`,
 *    `business_parties.tax_identifier_scheme`). Pour "retirer" un
 *    schéma d'usage, préférer `PATCH { isEnabled: false }`. Le
 *    contrôleur traduit les erreurs FK en **409 Conflict** via le
 *    filtre global.
 *
 * ⚠️ **Pagination keyset sur `code ASC`** — la table n'a ni
 *    `created_at` ni `id`. Le curseur est simplement le dernier
 *    `code` de la page précédente (string snake_case, jamais encodé).
 *    `WHERE code > $cursor`.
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
 * Migrations d'origine : `0004_reference_data` (seed 6 schémas CEMAC)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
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

import { COUNTRY_CODE_REGEX } from '../countries/countries.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Énumération `kind` — alignée sur `identifier_schemes_kind_check`.
 * Pas d'ENUM PostgreSQL natif (simple CHECK TEXT pour faciliter les
 * évolutions sans migration ALTER TYPE).
 */
export const IDENTIFIER_SCHEME_KINDS = [
  'tax_id',
  'company_registry',
  'national_id',
  'social_security',
  'other',
] as const;

export type IdentifierSchemeKind = (typeof IDENTIFIER_SCHEME_KINDS)[number];

/**
 * Regex du `code` technique (snake_case). Alignée sur
 * `identifier_schemes_code_check` (`code ~ '^[a-z0-9_]+$'`).
 *
 * ⚠️ Convention : préfixe pays pour les schémas nationaux
 *    (`cm_niu`, `ga_rccm`), pas de préfixe pour les schémas globaux
 *    (`iban`, `swift`).
 */
const IDENTIFIER_SCHEME_CODE_REGEX = /^[a-z0-9_]+$/;
const OPTIONAL_HTTPS_URL = z
  .string()
  .url()
  .refine((value) => new URL(value).protocol === 'https:', {
    message: 'Une URL HTTPS est requise.',
  })
  .nullable()
  .optional();

/**
 * Pagination keyset sur `code ASC`. `limit` borné pour éviter les
 * abus (max 200 = plafond global du projet).
 */
const PAGINATION_SCHEMA = {
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
};

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source unique de vérité)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /reference/identifier-schemes`.
 *
 * Filtres :
 *   - `countryCode` — schémas d'un pays donné (n'inclut PAS les
 *                     schémas globaux — passer `countryCode` absent
 *                     pour tout voir)
 *   - `kind`        — schémas d'un type donné
 *   - `isEnabled`   — schémas activés (défaut : tous — l'admin voit
 *                     tout, le frontend filtre via `isEnabled=true`)
 *   - `cursor` / `limit` — pagination keyset (tri `code ASC`)
 */
export const ListIdentifierSchemesQuerySchema = z
  .object({
    limit: PAGINATION_SCHEMA.limit,
    cursor: PAGINATION_SCHEMA.cursor,
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).optional(),
    kind: z.enum(IDENTIFIER_SCHEME_KINDS).optional(),
    isEnabled: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export type ListIdentifierSchemesQuery = z.infer<
  typeof ListIdentifierSchemesQuerySchema
>;

/**
 * Schéma de création d'un schéma d'identifiant
 * (`POST /reference/identifier-schemes`).
 *
 * ⚠️ **`code` fait partie du body** (pas d'UUID server-generated —
 *    la PK est le code technique lui-même). Un `code` déjà existant →
 *    SQLSTATE 23505 → **409 Conflict** via le filtre global.
 *
 * ⚠️ **`countryCode` nullable** — `null` (ou absent) crée un schéma
 *    **global** (applicable à tous les pays, ex. `iban`). Une valeur
 *    string crée un schéma national.
 *
 * ⚠️ **`formatRegex` conditionné par `formatConfirmed`** — CHECK DB
 *    `identifier_schemes_regex_needs_confirmation`. Le `.refine()`
 *    ci-dessous applique la règle côté Zod : impossible de fournir
 *    `formatRegex` (non null) sans `formatConfirmed = true`.
 *
 * ⚠️ **`isEnabled` défaut `TRUE`** — un schéma créé est immédiatement
 *    utilisable pour les nouveaux enregistrements d'identifiants.
 */
export const CreateIdentifierSchemeSchema = z
  .object({
    code: z
      .string()
      .regex(
        IDENTIFIER_SCHEME_CODE_REGEX,
        'Code technique requis (snake_case, ex. cm_niu)',
      )
      .max(40),
    countryCode: z
      .string()
      .regex(COUNTRY_CODE_REGEX, 'Code pays ISO 3166-1 alpha-2 requis')
      .nullable()
      .optional(),
    authorityId: z.uuid().nullable().optional(),
    logoUrl: OPTIONAL_HTTPS_URL,
    kind: z.enum(IDENTIFIER_SCHEME_KINDS),
    label: z.string().trim().min(1).max(200),
    exampleValue: z.string().trim().min(1).max(200).nullable().optional(),
    formatRegex: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .nullable()
      .optional()
      .describe(
        'Expression régulière du format. Nécessite `formatConfirmed = true` ' +
          '(CHECK DB).',
      ),
    formatConfirmed: z.boolean().default(false),
    isEnabled: z.boolean().default(true),
  })
  .strict()
  .refine((dto) => dto.formatRegex == null || dto.formatConfirmed === true, {
    message:
      'Si `formatRegex` est fourni, `formatConfirmed` doit être `true` ' +
      '(CHECK DB `identifier_schemes_regex_needs_confirmation`).',
    path: ['formatConfirmed'],
  });

export type CreateIdentifierSchemeDto = z.infer<
  typeof CreateIdentifierSchemeSchema
>;

/**
 * Schéma de mise à jour partielle d'un schéma d'identifiant
 * (`PATCH /reference/identifier-schemes/:code`).
 *
 * ⚠️ **`code` est EXCLU** — la PK est immuable.
 *
 * ⚠️ **`countryCode` est immuable** — changer le pays d'un schéma
 *    casserait la sémantique métier (identifiants déjà enregistrés
 *    sur les organisations, seed scripts). Exclu.
 *
 * ⚠️ **`formatRegex` / `formatConfirmed` — invariant à respecter** :
 *    Le `.refine()` ci-dessous impose :
 *      - si `formatRegex` est fourni ET non null → `formatConfirmed`
 *        DOIT être `true` dans le **même update** (le client doit
 *        l'envoyer explicitement)
 *      - si `formatConfirmed` est `false` dans le patch →
 *        `formatRegex` DOIT être explicitement `null` dans le **même
 *        update** (le client doit l'effacer explicitement, pas le
 *        laisser tel quel)
 *    Si ni l'un ni l'autre ne sont fournis, pas de changement.
 *
 * Tous les autres champs sont optionnels — patch partiel. Un body
 * vide est accepté (retourne l'état courant — voir
 * `IdentifierSchemesRepository.update`).
 */
export const UpdateIdentifierSchemeSchema = z
  .object({
    kind: z.enum(IDENTIFIER_SCHEME_KINDS).optional(),
    authorityId: z.uuid().nullable().optional(),
    logoUrl: OPTIONAL_HTTPS_URL,
    label: z.string().trim().min(1).max(200).optional(),
    exampleValue: z.string().trim().min(1).max(200).nullable().optional(),
    formatRegex: z.string().trim().min(1).max(500).nullable().optional(),
    formatConfirmed: z.boolean().optional(),
    isEnabled: z.boolean().optional(),
  })
  .strict()
  .refine(
    (dto) => {
      // Règle 1 : si formatRegex est fourni (non null), formatConfirmed
      // DOIT être true dans le même patch.
      if (dto.formatRegex !== undefined && dto.formatRegex !== null) {
        return dto.formatConfirmed === true;
      }
      // Règle 2 : si formatConfirmed est false, formatRegex DOIT être
      // explicitement null (effacer l'ancienne regex).
      if (dto.formatConfirmed === false) {
        return dto.formatRegex === null;
      }
      return true;
    },
    {
      message:
        'Si `formatRegex` est fourni (non null), `formatConfirmed` doit ' +
        'être `true` dans le même update. Si `formatConfirmed` passe à ' +
        '`false`, `formatRegex` doit être explicitement `null` dans le ' +
        'même update (CHECK DB `identifier_schemes_regex_needs_confirmation`).',
    },
  );

export type UpdateIdentifierSchemeDto = z.infer<
  typeof UpdateIdentifierSchemeSchema
>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody({ type: ... })` et la génération OpenAPI.

/**
 * Réponse publique d'un schéma d'identifiant.
 */
export class IdentifierSchemeResponse {
  @ApiProperty({
    description: 'Code technique (unique global, snake_case).',
    example: 'cm_niu',
    pattern: '^[a-z0-9_]+$',
  })
  code!: string;

  /**
   * Code pays ISO 3166-1 alpha-2. `null` pour un schéma global (applicable à tous les pays, ex. `iban`).
   */
  @ApiProperty({
    type: String,
    description:
      'Code pays ISO 3166-1 alpha-2. `null` pour un schéma global ' +
      '(applicable à tous les pays, ex. `iban`).',
    nullable: true,
    pattern: '^[A-Z]{2}$',
  })
  countryCode!: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Administration fiscale associée au schéma, si applicable.',
  })
  authorityId!: string | null;

  @ApiProperty({
    type: String,
    format: 'uri',
    nullable: true,
    description:
      'Logo propre au schéma, affiché avant celui de son administration.',
  })
  logoUrl!: string | null;

  @ApiProperty({
    type: () => IdentifierSchemeAuthorityResponse,
    nullable: true,
    description: 'Administration fiscale résolue avec son logo de repli.',
  })
  authority!: IdentifierSchemeAuthorityResponse | null;

  @ApiProperty({
    description:
      'Type d’identifiant. `tax_id` = identifiant fiscal (NIU), ' +
      '`company_registry` = registre du commerce (RCCM), ' +
      '`national_id` = pièce d’identité nationale (CNI), ' +
      '`social_security` = sécurité sociale, `other` = autre.',
    enum: IDENTIFIER_SCHEME_KINDS,
    example: 'tax_id',
  })
  kind!: IdentifierSchemeKind;

  @ApiProperty({
    description: 'Libellé affiché.',
    example: 'Numéro d’Identifiant Unique (NIU)',
  })
  label!: string;

  /**
   * Exemple fictif qui illustre le format attendu. Ne doit pas contenir de
   * donnée personnelle réelle.
   */
  @ApiProperty({
    type: String,
    description:
      'Exemple fictif de valeur pour illustrer le format attendu. ' +
      'Ne pas utiliser de donnée personnelle réelle.',
    nullable: true,
    maxLength: 200,
    example: 'M000000000000X',
  })
  exampleValue!: string | null;

  /**
   * Regex de validation du format. **Non null uniquement si `formatConfirmed = true`** (CHECK DB
   * `identifier_schemes_regex_needs_confirmation`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Regex de validation du format. **Non null uniquement si ' +
      '`formatConfirmed = true`** (CHECK DB ' +
      '`identifier_schemes_regex_needs_confirmation`).',
    nullable: true,
    example: '^[A-Z]\\d{12}[A-Z]$',
  })
  formatRegex!: string | null;

  @ApiProperty({
    description:
      'Le format a été confirmé par une source officielle. Tant que ' +
      'faux, aucune validation de format n’est appliquée côté serveur ' +
      '(saisie libre, mais traçée).',
    example: false,
  })
  formatConfirmed!: boolean;

  @ApiProperty({
    description:
      'Schéma activé pour les nouveaux enregistrements. Un schéma ' +
      'désactivé reste visible sur les organisations existantes mais ' +
      'n’est plus proposé aux nouvelles saisies.',
    example: true,
  })
  isEnabled!: boolean;
}

/** Informations publiques de l’administration associée au schéma. */
export class IdentifierSchemeAuthorityResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ pattern: '^[A-Z]{2}$' })
  countryCode!: string;

  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true })
  logoUrl!: string | null;
}

/**
 * Corps de `POST /reference/identifier-schemes`.
 *
 * Représentation OpenAPI uniquement — voir
 * `CreateIdentifierSchemeSchema` pour la validation réelle.
 */
export class CreateIdentifierSchemeRequest {
  @ApiProperty({
    description: 'Code technique (snake_case, unique global).',
    example: 'ga_niu',
    pattern: '^[a-z0-9_]+$',
    maxLength: 40,
  })
  @IsString()
  @Matches(IDENTIFIER_SCHEME_CODE_REGEX)
  @MaxLength(40)
  code!: string;

  /**
   * Code pays ISO 3166-1 alpha-2. `null` pour un schéma global.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Code pays ISO 3166-1 alpha-2. `null` pour un schéma global.',
    nullable: true,
    pattern: '^[A-Z]{2}$',
    example: 'GA',
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Administration fiscale associée au schéma, si applicable.',
  })
  @IsOptional()
  @IsString()
  authorityId?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uri',
    nullable: true,
    description: 'URL HTTPS du logo propre au schéma.',
  })
  @IsOptional()
  @IsString()
  logoUrl?: string | null;

  @ApiProperty({
    enum: IDENTIFIER_SCHEME_KINDS,
    example: 'tax_id',
  })
  @IsIn(IDENTIFIER_SCHEME_KINDS)
  kind!: IdentifierSchemeKind;

  @ApiProperty({
    example: 'Numéro d’Identifiant Unique (NIU)',
    minLength: 1,
    maxLength: 200,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label!: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'Exemple fictif de valeur pour illustrer le format attendu. ' +
      'Ne pas utiliser de donnée personnelle réelle.',
    nullable: true,
    maxLength: 200,
    example: 'M000000000000X',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  exampleValue?: string | null;

  /**
   * Regex de validation. Nécessite `formatConfirmed = true`.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Regex de validation. Nécessite `formatConfirmed = true`.',
    nullable: true,
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  formatRegex?: string | null;

  @ApiPropertyOptional({
    description:
      'Format confirmé par une source officielle. Si `formatRegex` est ' +
      'fourni (non null), ce champ DOIT être `true`.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  formatConfirmed?: boolean;

  @ApiPropertyOptional({
    description: 'Schéma activé dès la création (défaut : `true`).',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

/**
 * Corps de `PATCH /reference/identifier-schemes/:code`.
 *
 * Représentation OpenAPI uniquement — voir
 * `UpdateIdentifierSchemeSchema` pour la validation réelle. `code`
 * et `countryCode` ne sont pas dans le body (immuables).
 */
export class UpdateIdentifierSchemeRequest {
  @ApiPropertyOptional({ enum: IDENTIFIER_SCHEME_KINDS })
  @IsOptional()
  @IsIn(IDENTIFIER_SCHEME_KINDS)
  kind?: IdentifierSchemeKind;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsString()
  authorityId?: string | null;

  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true })
  @IsOptional()
  @IsString()
  logoUrl?: string | null;

  @ApiPropertyOptional({
    example: 'Numéro d’Identifiant Unique (NIU)',
    minLength: 1,
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label?: string;

  @ApiPropertyOptional({
    type: String,
    description:
      'Exemple fictif de valeur pour illustrer le format attendu. ' +
      'Ne pas utiliser de donnée personnelle réelle.',
    nullable: true,
    maxLength: 200,
    example: 'M000000000000X',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  exampleValue?: string | null;

  /**
   * Regex de validation. Si fourni (non null), `formatConfirmed` DOIT être `true` dans le même update.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Regex de validation. Si fourni (non null), `formatConfirmed` ' +
      'DOIT être `true` dans le même update.',
    nullable: true,
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  formatRegex?: string | null;

  @ApiPropertyOptional({
    description:
      'Format confirmé. Si passe à `false`, `formatRegex` DOIT être ' +
      'explicitement `null` dans le même update.',
  })
  @IsOptional()
  @IsBoolean()
  formatConfirmed?: boolean;

  @ApiPropertyOptional({
    description:
      'Schéma activé. Utiliser `false` pour « retirer » un schéma ' +
      'd’usage sans le supprimer (soft-disable).',
  })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class ListIdentifierSchemesResponseDto {
  @ApiProperty({ type: [IdentifierSchemeResponse] })
  items!: IdentifierSchemeResponse[];

  /**
   * Code technique du dernier schéma de la page (curseur keyset). `null` si dernière page.
   */
  @ApiProperty({
    type: String,
    description:
      'Code technique du dernier schéma de la page (curseur keyset). ' +
      '`null` si dernière page.',
    nullable: true,
    example: 'ga_niu',
  })
  nextCursor!: string | null;
}

/**
 * Query params documentaires de `GET /reference/identifier-schemes`.
 * (Voir `ListCountriesQueryDto` dans `countries.dto.ts` pour la note
 * « OpenAPI uniquement » — le ZodValidationPipe valide avec
 * `ListIdentifierSchemesQuerySchema`, cette classe ne sert qu'à
 * `@ApiQuery({ type: ListIdentifierSchemesQueryDto })`.)
 */
export class ListIdentifierSchemesQueryDto {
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
      'Curseur keyset — code technique du dernier item de la page précédente.',
    example: 'cm_niu',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    description:
      'Restreindre aux schémas nationaux d’un pays (les schémas globaux ' +
      '`country_code = NULL` ne sont pas inclus).',
    example: 'CM',
    pattern: '^[A-Z]{2}$',
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string;

  @ApiPropertyOptional({
    description: 'Restreindre à un type d’identifiant.',
    enum: IDENTIFIER_SCHEME_KINDS,
    example: 'tax_id',
  })
  @IsOptional()
  @IsIn(IDENTIFIER_SCHEME_KINDS)
  kind?: IdentifierSchemeKind;

  @ApiPropertyOptional({
    description: 'Filtrer les schémas activés.',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isEnabled?: 'true' | 'false';

  @ApiPropertyOptional({
    description:
      'Recherche textuelle libre (label + code, insensible à la casse). Max 100 chars.',
    example: 'niu',
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
