/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator
 * (`@ApiProperty` pour OpenAPI) de la table `locales` (langues
 * d'interface disponibles, ISO 639). Référentiel global (pas
 * d'`organization_id`) extensible par les administrateurs plateforme
 * — 5 locales seedées au lancement (`fr`, `en`, `es`, `pt`, `ar`)
 * mais de nouvelles locales peuvent être ajoutées via l'API admin.
 *
 * ⚠️ **Module platform-managed** — **TOUS les endpoints sont
 *    `@Public()`** (les pages de login et d'inscription doivent lister
 *    les langues AVANT qu'un utilisateur n'ait une session). Les
 *    **écritures** (create / update / delete) sont protégées par
 *    `PlatformRoleGuard` (local `@UseGuards`) — PAS par
 *    `PermissionsGuard` (no-op sur les routes plateforme,
 *    `ctx.membershipId = null`).
 *
 * ⚠️ **PK = `code` (ISO 639 alpha-2/3, minuscules)** — pas d'UUID. Le
 *    path param des routes CRUD est donc `:code` (2 ou 3 lettres
 *    minuscules, ex. `fr`, `ar`, `swa`).
 *
 * ⚠️ **Immuabilité du `code`** — le code langue est la PK. Il n'est
 *    PAS modifiable via `UpdateLocaleSchema` (exclu du schéma). Pour
 *    changer un code, supprimer (si non référencé) + recréer.
 *
 * ⚠️ **`is_enabled` défaut DB `TRUE`** — comme `currencies`, une
 *    locale est activée par défaut (contrairement à `countries`). Une
 *    nouvelle locale est immédiatement sélectionnable à l'inscription.
 *
 * ⚠️ **`is_rtl`** — direction d'écriture droite-à-gauche (`ar`). Utilisé
 *    côté frontend pour basculer `dir="rtl"` sur la page HTML. Pas de
 *    validation croisée DB (`ar` n'est pas forcé à `is_rtl=true` — le
 *    champ est piloté par l'admin).
 *
 * ⚠️ **DELETE = hard DELETE** — la contrainte FK `ON DELETE NO ACTION`
 *    bloque la suppression si la locale est référencée (`users.locale`,
 *    `countries.default_locale`, `message_templates.locale`). Pour
 *    "retirer" une locale d'usage, préférer `PATCH { isEnabled: false }`
 *    (soft-disable). Le contrôleur traduit les erreurs FK en **409
 *    Conflict** via le filtre global.
 *
 * ⚠️ **Pagination keyset sur `code ASC`** — la table n'a ni
 *    `created_at` ni `id`. Le curseur est simplement le dernier `code`
 *    de la page précédente (string ISO 639, jamais encodé).
 *
 * ⚠️ **Zod est la source de vérité.** Les classes class-validator ne
 *    servent qu'à documenter OpenAPI (`@ApiBody`/`@ApiQuery`).
 *
 * Dépend de :
 *   - `zod` (validation runtime)
 *   - `@nestjs/swagger` (ApiProperty pour OpenAPI)
 *   - `class-validator` (validation déclarative pour OpenAPI)
 *   - `../countries/countries.dto.ts` (`LOCALE_CODE_REGEX`)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine : `0004_reference_data` (seed 5 locales)
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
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

import { LOCALE_CODE_REGEX } from '../countries/countries.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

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
 * uniquement, aligné sur `locales_logo_url_check`).
 */
const HTTPS_URL = z
  .string()
  .url('URL invalide')
  .regex(/^https:\/\//, 'URL HTTPS requise (http:// interdit)');

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source unique de vérité)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /reference/locales`.
 *
 * Filtres :
 *   - `isEnabled` — locale activée (défaut : tous — l'admin voit tout,
 *                   le public doit utiliser `/enabled` ou passer
 *                   `isEnabled=true`)
 *   - `isRtl`     — locales à écriture droite-à-gauche (arabe)
 *   - `q`         — recherche insensible à la casse sur le code et le nom
 *   - `cursor` / `limit` — pagination keyset (tri `code ASC`)
 */
export const ListLocalesQuerySchema = z
  .object({
    limit: PAGINATION_SCHEMA.limit,
    cursor: PAGINATION_SCHEMA.cursor,
    q: z.string().trim().min(1).max(100).optional(),
    isEnabled: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    isRtl: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
  })
  .strict();

export type ListLocalesQuery = z.infer<typeof ListLocalesQuerySchema>;

/**
 * Schéma de création d'une locale (`POST /reference/locales`).
 *
 * ⚠️ **`code` fait partie du body** (pas d'UUID server-generated —
 *    la PK est le code ISO 639 lui-même). Un `code` déjà existant →
 *    SQLSTATE 23505 → **409 Conflict** via le filtre global.
 *
 * ⚠️ **`isEnabled` défaut `TRUE`** — une locale créée est immédiatement
 *    sélectionnable à l'inscription. Pour la désactiver, passer
 *    `isEnabled: false` ou `PATCH` après création.
 */
export const CreateLocaleSchema = z
  .object({
    code: z
      .string()
      .regex(
        LOCALE_CODE_REGEX,
        'Code langue ISO 639 requis (2–3 lettres minuscules, ex. fr)',
      ),
    name: z.string().trim().min(1).max(100),
    logoUrl: HTTPS_URL.nullable().optional(),
    isRtl: z.boolean().default(false),
    isEnabled: z.boolean().default(true),
  })
  .strict();

export type CreateLocaleDto = z.infer<typeof CreateLocaleSchema>;

/**
 * Schéma de mise à jour partielle d'une locale
 * (`PATCH /reference/locales/:code`).
 *
 * ⚠️ **`code` est EXCLU** — la PK est immuable. Pour changer de code,
 *    supprimer (si non référencé) + recréer.
 *
 * Tous les champs sont optionnels — patch partiel. Un body vide est
 * accepté (retourne l'état courant — voir `LocalesRepository.update`).
 */
export const UpdateLocaleSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    logoUrl: HTTPS_URL.nullable().optional(),
    isRtl: z.boolean().optional(),
    isEnabled: z.boolean().optional(),
  })
  .strict();

export type UpdateLocaleDto = z.infer<typeof UpdateLocaleSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody({ type: ... })` et la génération OpenAPI.

/**
 * Réponse publique d'une locale.
 */
export class LocaleResponse {
  @ApiProperty({
    description: 'Code locale ISO 639 (2–3 lettres minuscules).',
    example: 'fr',
    pattern: '^[a-z]{2,3}$',
  })
  code!: string;

  @ApiProperty({ example: 'Français' })
  name!: string;

  /**
   * URL HTTPS du logo (drapeau stylisé).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'URL HTTPS du logo (drapeau stylisé).',
    nullable: true,
    format: 'uri',
  })
  logoUrl!: string | null;

  @ApiProperty({
    description:
      'La langue s’écrit de droite à gauche (arabe). Utilisé par le ' +
      'frontend pour basculer `dir="rtl"` sur la page HTML.',
    example: false,
  })
  isRtl!: boolean;

  @ApiProperty({
    description:
      'Locale activée pour les nouveaux enregistrements. Une locale ' +
      'désactivée reste lisible (historique) mais n’est plus proposée ' +
      'aux nouveaux utilisateurs.',
    example: true,
  })
  isEnabled!: boolean;
}

/**
 * Corps de `POST /reference/locales`.
 *
 * Représentation OpenAPI uniquement — voir `CreateLocaleSchema` pour
 * la validation réelle.
 */
export class CreateLocaleRequest {
  @ApiProperty({
    description:
      'Code locale ISO 639 (2–3 lettres minuscules, ex. `fr`, `ar`, `swa`).',
    example: 'swa',
    pattern: '^[a-z]{2,3}$',
  })
  @IsString()
  @Matches(LOCALE_CODE_REGEX)
  code!: string;

  @ApiProperty({
    description: 'Nom de la langue dans sa propre graphie (endonyme).',
    example: 'Kiswahili',
    minLength: 1,
    maxLength: 100,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  /**
   * URL HTTPS du logo (drapeau stylisé).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'URL HTTPS du logo (drapeau stylisé).',
    nullable: true,
    format: 'uri',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  logoUrl?: string | null;

  @ApiPropertyOptional({
    description:
      'Langue à écriture droite-à-gauche (arabe, hébreu, persan). ' +
      'Défaut : `false`.',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isRtl?: boolean;

  @ApiPropertyOptional({
    description: 'Locale activée dès la création (défaut : `true`).',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

/**
 * Corps de `PATCH /reference/locales/:code`.
 *
 * Représentation OpenAPI uniquement — voir `UpdateLocaleSchema` pour
 * la validation réelle. `code` n'est pas dans le body (immuable).
 */
export class UpdateLocaleRequest {
  @ApiPropertyOptional({ example: 'Kiswahili', minLength: 1, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  /**
   * URL HTTPS du logo. `null` pour retirer le logo.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'URL HTTPS du logo. `null` pour retirer le logo.',
    nullable: true,
    format: 'uri',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  logoUrl?: string | null;

  @ApiPropertyOptional({
    description: 'Langue à écriture droite-à-gauche.',
  })
  @IsOptional()
  @IsBoolean()
  isRtl?: boolean;

  @ApiPropertyOptional({
    description:
      'Locale activée. Utiliser `false` pour « retirer » une locale ' +
      'sans la supprimer (soft-disable).',
  })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class ListLocalesResponseDto {
  @ApiProperty({ type: [LocaleResponse] })
  items!: LocaleResponse[];

  /**
   * Code ISO du dernier locale de la page (curseur keyset). `null` si dernière page.
   */
  @ApiProperty({
    type: String,
    description:
      'Code ISO du dernier locale de la page (curseur keyset). ' +
      '`null` si dernière page.',
    nullable: true,
    example: 'pt',
  })
  nextCursor!: string | null;
}

/**
 * Query params documentaires de `GET /reference/locales`.
 * (Voir `ListCountriesQueryDto` pour la note « OpenAPI uniquement ».)
 */
export class ListLocalesQueryDto {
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
      'Curseur keyset — code ISO du dernier item de la page précédente.',
    example: 'en',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    description:
      'Recherche ILIKE sur `code` et `name` (insensible à la casse). ' +
      '1-100 caractères.',
    minLength: 1,
    maxLength: 100,
    example: 'fran',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    description: 'Filtrer les locales activées.',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isEnabled?: 'true' | 'false';

  @ApiPropertyOptional({
    description: 'Filtrer les locales à écriture droite-à-gauche (arabe).',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isRtl?: 'true' | 'false';
}
