/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator
 * (`@ApiProperty` pour OpenAPI) de la table `currencies` (devises ISO
 * 4217). Référentiel global (pas d'`organization_id`) extensible par
 * les administrateurs plateforme — seule `XAF` est seedée au lancement
 * (D-019 : FCFA uniquement en V1, devise pivot EUR en lecture) mais de
 * nouvelles devises peuvent être ajoutées via l'API admin (EUR, USD,
 * etc. pour les paiements internationaux ou les imports comptables).
 *
 * ⚠️ **Module platform-managed** — la lecture est ouverte aux
 *    utilisateurs authentifiés (`GET /enabled` est même `@Public()`
 *    pour le formulaire d'inscription). Les **écritures** (create /
 *    update / delete) sont protégées par `PlatformRoleGuard` (local
 *    `@UseGuards`) — PAS par `PermissionsGuard` (no-op sur les routes
 *    plateforme, `ctx.membershipId = null`).
 *
 * ⚠️ **PK = `code` (ISO 4217 alpha-3)** — pas d'UUID. Le path param
 *    des routes CRUD est donc `:code` (3 lettres majuscules).
 *
 * ⚠️ **Immuabilité du `code`** — le code devise est la PK. Il n'est PAS
 *    modifiable via `UpdateCurrencySchema` (exclu du schéma). Pour
 *    changer un code, supprimer + recréer.
 *
 * ⚠️ **`is_enabled` défaut à `TRUE`** — contrairement à `countries`
 *    (défaut `FALSE`), une devise est activée par défaut à la création.
 *    Justification : ajouter une devise, c'est l'activer
 *    immédiatement (sinon aucun intérêt fonctionnel — aucun historique
 *    n'existe pour une devise fraîchement créée).
 *
 * ⚠️ **`minor_unit` (0–4)** — nombre de décimales pour l'arrondi après
 *    conversion (0 pour XAF/XOF, 2 pour EUR/USD, 3 pour BHD/KWD).
 *    Aligné sur `currencies_minor_unit_check`.
 *
 * ⚠️ **DELETE = hard DELETE** — la contrainte FK `ON DELETE NO ACTION`
 *    bloque la suppression si la devise est référencée (organisations,
 *    exchange_rates, accounting_entries, invoices, etc.). Pour
 *    "retirer" une devise d'usage, préférer `PATCH { isEnabled: false }`
 *    (soft-disable). Le contrôleur traduit les erreurs FK en **409
 *    Conflict** via le filtre global.
 *
 * ⚠️ **Pagination keyset sur `code ASC`** — la table n'a ni
 *    `created_at` ni `id`. Le curseur est simplement le dernier `code`
 *    de la page précédente (string ISO 4217, jamais encodé).
 *
 * ⚠️ **Zod est la source de vérité.** Les classes class-validator ne
 *    servent qu'à documenter OpenAPI (`@ApiBody`/`@ApiQuery`).
 *
 * Dépend de :
 *   - `zod` (validation runtime)
 *   - `@nestjs/swagger` (ApiProperty pour OpenAPI)
 *   - `class-validator` (validation déclarative pour OpenAPI)
 *   - `../countries/countries.dto.ts` (`CURRENCY_CODE_REGEX`)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine : `0004_reference_data` (seed XAF)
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

import { CURRENCY_CODE_REGEX } from '../countries/countries.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Plafond du nombre de décimales d'une devise. Aligné sur
 * `currencies_minor_unit_check` (`minor_unit BETWEEN 0 AND 4`).
 *
 * Valeurs connues :
 *   0 → XAF, XOF, JPY (pas de centime)
 *   2 → EUR, USD, GBP (centime)
 *   3 → BHD, KWD, OMR (millime)
 *   4 → CLF (unité de compte chilienne)
 */
export const MINOR_UNIT_MAX = 4;

/**
 * Pagination keyset sur `code ASC`. `limit` borné pour éviter les abus
 * (max 200 = plafond global du projet).
 */
const PAGINATION_SCHEMA = {
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
};

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source unique de vérité)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /reference/currencies`.
 *
 * Filtres :
 *   - `isEnabled` — devise activée (défaut : tous — l'admin voit tout,
 *                   le public doit utiliser `/enabled`)
 *   - `q` — recherche insensible à la casse sur le code ISO et le nom
 *   - `cursor` / `limit` — pagination keyset (tri `code ASC`)
 */
export const ListCurrenciesQuerySchema = z
  .object({
    limit: PAGINATION_SCHEMA.limit,
    cursor: PAGINATION_SCHEMA.cursor,
    q: z.string().trim().min(1).max(100).optional(),
    isEnabled: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
  })
  .strict();

export type ListCurrenciesQuery = z.infer<typeof ListCurrenciesQuerySchema>;

/**
 * Schéma de création d'une devise (`POST /reference/currencies`).
 *
 * ⚠️ **`code` fait partie du body** (pas d'UUID server-generated —
 *    la PK est le code ISO lui-même). Un `code` déjà existant →
 *    SQLSTATE 23505 → **409 Conflict** via le filtre global.
 *
 * ⚠️ **`isEnabled` défaut `TRUE`** — contrairement à `countries`. Une
 *    devise créée est immédiatement utilisable.
 */
export const CreateCurrencySchema = z
  .object({
    code: z
      .string()
      .regex(CURRENCY_CODE_REGEX, 'Code devise ISO 4217 requis (ex. EUR)'),
    name: z.string().trim().min(1).max(100),
    minorUnit: z
      .number()
      .int('Doit être un entier')
      .min(0, 'Minimum 0')
      .max(MINOR_UNIT_MAX, `Maximum ${MINOR_UNIT_MAX}`),
    isEnabled: z.boolean().default(true),
  })
  .strict();

export type CreateCurrencyDto = z.infer<typeof CreateCurrencySchema>;

/**
 * Schéma de mise à jour partielle d'une devise
 * (`PATCH /reference/currencies/:code`).
 *
 * ⚠️ **`code` est EXCLU** — la PK est immuable. Pour changer de code,
 *    supprimer (si non référencé) + recréer.
 *
 * Tous les champs sont optionnels — patch partiel. Un body vide est
 * accepté (retourne l'état courant — voir `CurrenciesRepository.update`).
 */
export const UpdateCurrencySchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    minorUnit: z.number().int().min(0).max(MINOR_UNIT_MAX).optional(),
    isEnabled: z.boolean().optional(),
  })
  .strict();

export type UpdateCurrencyDto = z.infer<typeof UpdateCurrencySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody({ type: ... })` et la génération OpenAPI.

/**
 * Réponse publique d'une devise.
 */
export class CurrencyResponse {
  @ApiProperty({
    description: 'Code devise ISO 4217.',
    example: 'XAF',
    pattern: '^[A-Z]{3}$',
  })
  code!: string;

  @ApiProperty({ example: 'Franc CFA (BEAC)' })
  name!: string;

  @ApiProperty({
    description:
      'Nombre de décimales (0 pour XAF/XOF, 2 pour EUR/USD). Utilisé ' +
      'pour arrondir les montants après conversion.',
    example: 0,
    minimum: 0,
    maximum: MINOR_UNIT_MAX,
  })
  minorUnit!: number;

  @ApiProperty({
    description:
      'Devise activée pour les nouveaux enregistrements. Une devise ' +
      'désactivée reste lisible (historique).',
    example: true,
  })
  isEnabled!: boolean;
}

/**
 * Corps de `POST /reference/currencies`.
 *
 * Représentation OpenAPI uniquement — voir `CreateCurrencySchema` pour
 * la validation réelle.
 */
export class CreateCurrencyRequest {
  @ApiProperty({
    description: 'Code devise ISO 4217 (3 lettres majuscules).',
    example: 'EUR',
    pattern: '^[A-Z]{3}$',
  })
  @IsString()
  @Matches(CURRENCY_CODE_REGEX)
  code!: string;

  @ApiProperty({
    description: 'Nom ou libellé de la devise.',
    example: 'Euro',
    minLength: 1,
    maxLength: 100,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @ApiProperty({
    description:
      'Nombre de décimales (0 = pas de centime, 2 = centime, 3 = millime).',
    example: 2,
    minimum: 0,
    maximum: MINOR_UNIT_MAX,
  })
  @IsInt()
  @Min(0)
  @Max(MINOR_UNIT_MAX)
  minorUnit!: number;

  @ApiPropertyOptional({
    description: 'Devise activée dès la création (défaut : `true`).',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

/**
 * Corps de `PATCH /reference/currencies/:code`.
 *
 * Représentation OpenAPI uniquement — voir `UpdateCurrencySchema` pour
 * la validation réelle. `code` n'est pas dans le body (immuable).
 */
export class UpdateCurrencyRequest {
  @ApiPropertyOptional({ example: 'Euro (UE)', minLength: 1, maxLength: 100 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({
    description: 'Nombre de décimales (0–4).',
    minimum: 0,
    maximum: MINOR_UNIT_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MINOR_UNIT_MAX)
  minorUnit?: number;

  @ApiPropertyOptional({
    description:
      'Devise activée. Utiliser `false` pour « retirer » une devise ' +
      'sans la supprimer (soft-disable).',
  })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class ListCurrenciesResponseDto {
  @ApiProperty({ type: [CurrencyResponse] })
  items!: CurrencyResponse[];

  /**
   * Code ISO du dernier currency de la page (curseur keyset). `null` si dernière page.
   */
  @ApiProperty({
    type: String,
    description:
      'Code ISO du dernier currency de la page (curseur keyset). ' +
      '`null` si dernière page.',
    nullable: true,
    example: 'XAF',
  })
  nextCursor!: string | null;
}

/**
 * Query params documentaires de `GET /reference/currencies`.
 * (Voir `ListCountriesQueryDto` pour la note « OpenAPI uniquement ».)
 */
export class ListCurrenciesQueryDto {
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
    example: 'XOF',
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
    example: 'franc',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    description: 'Filtrer les devises activées.',
    enum: ['true', 'false'],
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  isEnabled?: 'true' | 'false';
}
