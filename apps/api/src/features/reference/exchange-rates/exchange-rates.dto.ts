/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator
 * (`@ApiProperty` pour OpenAPI) de la table `exchange_rates` (taux de
 * change historisés), **append-only strict** (trigger DB
 * `exchange_rates_append_only` refuse UPDATE et DELETE). Contient
 * aussi les schémas de conversion (`ConvertAmount`) et de
 * synchronisation worker (`SyncExchangeRates`).
 *
 * ⚠️ **Append-only — AUCUN schéma CRUD d'écriture utilisateur** :
 *    - Pas de `CreateExchangeRateSchema` exposé en HTTP
 *    - Pas de `UpdateExchangeRateSchema` (impossible par design — la
 *      DB rejette UPDATE)
 *    - Pas de `DeleteExchangeRateSchema` (idem)
 *    L'unique insertion passe par `ExchangeRatesRepository.insert()`,
 *    appelé **exclusivement** par `SyncExchangeRatesUseCase` (worker
 *    cron, Vague 7). Les corrections passent par l'INSERT d'un
 *    nouveau taux à une `rate_date` différente.
 *
 * ⚠️ **Pagination keyset `(rateDate DESC, id DESC)`** — la table peut
 *    grossir vite (1 ligne par paire × jour × source). Le curseur est
 *    **opaque** (base64url de `{rateDate, id}`) — PAS le `code` brut
 *    comme les 4 premiers référentiels. Cette différence est due à la
 *    clé composite (date + UUID).
 *
 * ⚠️ **`ConvertAmount`** — pure lecture (SELECT du taux le plus récent
 *    ≤ date + multiplication). Aucune écriture. Exposé en HTTP
 *    (`POST /reference/exchange-rates/convert`) car il est utile côté
 *    frontend et aux autres features.
 *
 * ⚠️ **`SyncExchangeRates`** — schéma du **worker**, pas exposé en
 *    HTTP direct. Le contrôleur admin plateforme (Vague 5bis) peut
 *    l'exposer en option (`POST /platform/reference/exchange-rates/sync`).
 *
 * ⚠️ **`z.iso.date()` et `z.iso.datetime()`** — syntaxe
 *    Zod 3.x, cohérente avec le reste du codebase. **NE PAS** utiliser
 *    `z.iso.date()` (Zod 4.x) qui casserait le runtime.
 *
 * Dépend de :
 *   - `zod` (validation runtime)
 *   - `@nestjs/swagger` (ApiProperty pour OpenAPI)
 *   - `class-validator` (validation déclarative pour OpenAPI)
 *   - `../countries/countries.dto.ts` (`CURRENCY_CODE_REGEX`)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine : `0004_reference_data` (seed EUR→XAF fixe),
 *   `0011_row_level_security`
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
} from 'class-validator';
import { z } from 'zod';

import { CURRENCY_CODE_REGEX } from '../countries/countries.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Énumération `source` — alignée sur `CREATE TYPE exchange_rate_source`
 * (migration 0004).
 *
 * - `fixed_parity` : parité officielle fixe (ex. EUR ↔ XAF, 655.957)
 * - `central_bank` : taux publié par la banque centrale
 * - `provider`     : taux d'un fournisseur externe (OpenExchange, etc.)
 * - `manual`       : saisie manuelle par un admin plateforme
 */
export const EXCHANGE_RATE_SOURCES = [
  'fixed_parity',
  'central_bank',
  'provider',
  'manual',
] as const;

export type ExchangeRateSource = (typeof EXCHANGE_RATE_SOURCES)[number];

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source unique de vérité)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Filtres + pagination de `GET /reference/exchange-rates`.
 *
 * Filtres :
 *   - `baseCurrency` / `quoteCurrency` — paire de devises
 *   - `rateDateFrom` / `rateDateTo`    — plage de dates (bornes incluses)
 *   - `source`                        — origine du taux
 *   - `cursor` / `limit`              — pagination keyset
 *     (tri `rate_date DESC, id DESC`, curseur opaque base64url)
 *
 * ⚠️ Le `.refine()` impose `rateDateTo >= rateDateFrom` quand les deux
 *    sont fournis — sinon 400 avec `path: ['rateDateTo']`.
 */
export const ListExchangeRatesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
    baseCurrency: z.string().regex(CURRENCY_CODE_REGEX).optional(),
    quoteCurrency: z.string().regex(CURRENCY_CODE_REGEX).optional(),
    rateDateFrom: z.iso.date().optional(),
    rateDateTo: z.iso.date().optional(),
    source: z.enum(EXCHANGE_RATE_SOURCES).optional(),
  })
  .strict()
  .refine(
    (q) =>
      !q.rateDateFrom ||
      !q.rateDateTo ||
      new Date(q.rateDateTo) >= new Date(q.rateDateFrom),
    {
      message: '`rateDateTo` doit être >= `rateDateFrom`',
      path: ['rateDateTo'],
    },
  );

export type ListExchangeRatesQuery = z.infer<
  typeof ListExchangeRatesQuerySchema
>;

/**
 * Query params de `GET /reference/exchange-rates/rate`.
 *
 * Récupère **le taux le plus récent ≤ `date`** pour la paire
 * `(base, quote)`. Utilise le même fallback « dernier taux connu » que
 * `ConvertAmountUseCase` (repo `findByCurrencyPairAndDate`).
 *
 * ⚠️ **`date`** — optionnel, défaut `today` (calculé côté contrôleur).
 *    Le repo cherche `rate_date <= $3`, donc un taux publié il y a 3
 *    jours reste valide tant qu’aucun nouveau n’est publié.
 *
 * ⚠️ **`base` / `quote`** — codes ISO 4217 3 lettres majuscules.
 *    `base === quote` n’a pas de sens métier (une devise vaut toujours
 *    1 d’elle-même) — mais le repo retournerait `null` (aucun taux
 *    stocké `EUR/EUR`), donc 404 naturel. Pas de validation croisée
 *    Zod nécessaire.
 */
export const GetRateQuerySchema = z
  .object({
    base: z
      .string()
      .regex(CURRENCY_CODE_REGEX, 'Code devise ISO 4217 requis (ex. EUR)'),
    quote: z
      .string()
      .regex(CURRENCY_CODE_REGEX, 'Code devise ISO 4217 requis (ex. XAF)'),
    date: z.iso.date().optional(),
  })
  .strict();

export type GetRateQuery = z.infer<typeof GetRateQuerySchema>;

/**
 * Query params de `GET /reference/exchange-rates/pairs`.
 *
 * La date est optionnelle; le contrôleur utilise aujourd’hui par défaut.
 */
export const ListAvailableExchangeRatePairsQuerySchema = z
  .object({
    date: z.iso.date().optional(),
  })
  .strict();

export type ListAvailableExchangeRatePairsQuery = z.infer<
  typeof ListAvailableExchangeRatePairsQuerySchema
>;

/**
 * Corps de `POST /reference/exchange-rates/convert`.
 *
 * ⚠️ **`amount`** est un **number** JSON — le use-case
 *    `ConvertAmountUseCase` le convertit en `string` (Decimal) côté
 *    service pour préserver la précision, avant multiplication.
 *    Arrondi final selon `currencies.minor_unit` de la devise cible.
 *
 * ⚠️ **`date`** optionnel — défaut `today`. Utilise le taux le plus
 *    récent ≤ cette date (fallback « dernier taux connu »).
 */
export const ConvertAmountSchema = z
  .object({
    from: z
      .string()
      .regex(CURRENCY_CODE_REGEX, 'Code devise ISO 4217 requis')
      .describe('Devise source'),
    to: z
      .string()
      .regex(CURRENCY_CODE_REGEX, 'Code devise ISO 4217 requis')
      .describe('Devise cible'),
    amount: z
      .number()
      .positive('Le montant doit être strictement positif')
      .describe('Montant à convertir'),
    date: z.iso.date().optional(),
  })
  .strict();

export type ConvertAmountDto = z.infer<typeof ConvertAmountSchema>;

/**
 * Corps de `POST /platform/reference/exchange-rates/sync` (Vague 5bis —
 * contrôleur admin plateforme optionnel, si le worker n'est pas
 * retenu comme unique voie).
 *
 * ⚠️ **Worker only recommandé** — le sync est déclenché par un cron
 *    (`apps/api/src/workers/sync-exchange-rates.cron.ts` à créer en Vague 7).
 *    Ce schéma existe pour le contrôleur admin optionnel.
 */
export const SyncExchangeRatesSchema = z
  .object({
    providers: z.array(z.string().min(1).max(40)).optional(),
    date: z.iso.date().optional(),
  })
  .strict();

export type SyncExchangeRatesDto = z.infer<typeof SyncExchangeRatesSchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (OpenAPI uniquement)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody({ type: ... })` et la génération OpenAPI.

/**
 * Réponse publique d'un taux de change.
 */
export class ExchangeRateResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    description: 'Devise de base.',
    example: 'EUR',
    pattern: '^[A-Z]{3}$',
  })
  baseCurrency!: string;

  @ApiProperty({
    description: 'Devise de cotation.',
    example: 'XAF',
    pattern: '^[A-Z]{3}$',
  })
  quoteCurrency!: string;

  @ApiProperty({
    description:
      'Taux : 1 unité de base = `rate` unités de cotation. Sérialisé ' +
      'en string pour préserver la précision NUMERIC(20,10).',
    example: '655.9570000000',
  })
  rate!: string;

  @ApiProperty({
    description: 'Date de validité du taux (YYYY-MM-DD).',
    example: '2026-01-15',
  })
  rateDate!: string;

  @ApiProperty({ enum: EXCHANGE_RATE_SOURCES })
  source!: ExchangeRateSource;

  @ApiProperty({
    description: 'Référence officielle de la source (BEAC, contrat…).',
    example: 'BEAC — parité fixe FCFA/EUR',
  })
  sourceReference!: string;

  @ApiProperty({
    description:
      'Parité officielle fixe (ex. EUR/XAF). Dérivé de la source : ' +
      '`isFixed = (source === "fixed_parity")`.',
    example: true,
  })
  isFixed!: boolean;

  /**
   * Utilisateur qui a enregistré le taux. `null` si enregistré par un automatisme (worker sync, seed).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Utilisateur qui a enregistré le taux. `null` si enregistré ' +
      'par un automatisme (worker sync, seed).',
    format: 'uuid',
    nullable: true,
  })
  recordedBy!: string | null;

  @ApiProperty({ format: 'date-time' })
  recordedAt!: string;
}

export class ListExchangeRatesResponseDto {
  @ApiProperty({ type: [ExchangeRateResponse] })
  items!: ExchangeRateResponse[];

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
 * Corps de `POST /reference/exchange-rates/convert`.
 */
export class ConvertAmountRequest {
  @ApiProperty({
    description: 'Devise source (ISO 4217).',
    example: 'EUR',
    pattern: '^[A-Z]{3}$',
  })
  @Matches(CURRENCY_CODE_REGEX)
  from!: string;

  @ApiProperty({
    description: 'Devise cible (ISO 4217).',
    example: 'XAF',
    pattern: '^[A-Z]{3}$',
  })
  @Matches(CURRENCY_CODE_REGEX)
  to!: string;

  @ApiProperty({
    description:
      'Montant à convertir. Le use-case le sérialise en string côté ' +
      'serveur pour préserver la précision NUMERIC(18,2).',
    example: 100,
    minimum: 0.01,
  })
  @IsNumber()
  @IsPositive()
  amount!: number;

  @ApiPropertyOptional({
    description:
      'Date de référence (YYYY-MM-DD). Défaut : aujourd’hui. Utilise ' +
      'le taux le plus récent ≤ cette date.',
    example: '2026-01-15',
    format: 'date',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  date?: string;
}

/**
 * Réponse de conversion.
 */
export class ConvertAmountResponse {
  @ApiProperty({
    description: 'Montant source (inchangé).',
    example: 100,
  })
  amount!: number;

  @ApiProperty({ example: 'EUR' })
  from!: string;

  @ApiProperty({ example: 'XAF' })
  to!: string;

  @ApiProperty({
    description:
      'Taux appliqué (1 unité de `from` = `rate` unités de `to`). ' +
      '`1` si `from === to`.',
    example: '655.9570000000',
  })
  rate!: string;

  @ApiProperty({
    description: 'Date du taux appliqué.',
    example: '2026-01-15',
  })
  rateDate!: string;

  @ApiProperty({
    description:
      'Montant converti (Decimal sérialisé en string pour éviter les ' +
      'pertes de précision JSON).',
    example: '65595.70',
  })
  converted!: string;

  @ApiPropertyOptional({
    description:
      'Source du taux appliqué. `null` si `from === to` (pas de ' +
      'conversion nécessaire).',
    enum: [...EXCHANGE_RATE_SOURCES, null],
    nullable: true,
  })
  rateSource!: ExchangeRateSource | null;

  @ApiProperty({
    description: 'Le taux appliqué est une parité fixe officielle.',
    example: true,
  })
  isFixed!: boolean;
}

/**
 * Corps de `POST /platform/reference/exchange-rates/sync`.
 */
export class SyncExchangeRatesRequest {
  @ApiPropertyOptional({
    description:
      'Providers à interroger. Vide = tous les providers configurés. ' +
      'Exemples : `beac`, `openexchange`, `coingecko`.',
    type: [String],
    example: ['beac'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  providers?: string[];

  @ApiPropertyOptional({
    description: 'Date de synchronisation (YYYY-MM-DD). Défaut : aujourd’hui.',
    example: '2026-01-15',
    format: 'date',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  date?: string;
}

/**
 * Réponse du sync.
 */
export class SyncExchangeRatesResponse {
  @ApiProperty({ example: 2 })
  inserted!: number;

  @ApiProperty({
    description: 'Toujours 0 — la table est append-only.',
    example: 0,
  })
  updated!: number;

  @ApiProperty({
    description: 'Taux déjà présents pour cette date (pas réinsérés).',
    example: 1,
  })
  skipped!: number;

  @ApiProperty({
    description: 'Erreurs par provider/pair (n’interrompt pas le sync).',
    type: 'array',
    items: {
      type: 'object',
      properties: {
        provider: { type: 'string' },
        pair: { type: 'string', example: 'EUR→XAF' },
        message: { type: 'string' },
      },
    },
  })
  errors!: Array<{ provider: string; pair: string; message: string }>;
}

/**
 * Query params documentaires de `GET /reference/exchange-rates`.
 * (Voir `ListCountriesQueryDto` pour la note « OpenAPI uniquement ».)
 */
export class ListExchangeRatesQueryDto {
  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur keyset opaque base64url.',
  })
  cursor?: string;

  @ApiPropertyOptional({ example: 'EUR', pattern: '^[A-Z]{3}$' })
  baseCurrency?: string;

  @ApiPropertyOptional({ example: 'XAF', pattern: '^[A-Z]{3}$' })
  quoteCurrency?: string;

  @ApiPropertyOptional({
    description: 'Borne basse de rateDate (incluse, YYYY-MM-DD).',
    example: '2026-01-01',
  })
  rateDateFrom?: string;

  @ApiPropertyOptional({
    description: 'Borne haute de rateDate (incluse, YYYY-MM-DD).',
    example: '2026-12-31',
  })
  rateDateTo?: string;

  @ApiPropertyOptional({
    enum: EXCHANGE_RATE_SOURCES,
    example: 'fixed_parity',
  })
  source?: ExchangeRateSource;
}

/**
 * Query params documentaires de `GET /reference/exchange-rates/rate`.
 * (Voir `ListCountriesQueryDto` pour la note « OpenAPI uniquement ».)
 */
export class GetRateQueryDto {
  @ApiProperty({
    description: 'Devise de base (ISO 4217).',
    example: 'EUR',
    pattern: '^[A-Z]{3}$',
  })
  base!: string;

  @ApiProperty({
    description: 'Devise de cotation (ISO 4217).',
    example: 'XAF',
    pattern: '^[A-Z]{3}$',
  })
  quote!: string;

  @ApiPropertyOptional({
    description:
      'Date de référence (YYYY-MM-DD). Défaut : aujourd’hui. ' +
      'Retourne le taux le plus récent ≤ cette date.',
    example: '2026-01-15',
    format: 'date',
  })
  date?: string;
}

/** Query params documentaires de `GET /reference/exchange-rates/pairs`. */
export class ListAvailableExchangeRatePairsQueryDto {
  @ApiPropertyOptional({
    description:
      'Date de référence (YYYY-MM-DD). Seuls les taux applicables à cette date sont utilisés.',
    example: '2026-01-15',
    format: 'date',
  })
  date?: string;
}

/** Paire source/cible convertible à la date demandée. */
export class AvailableExchangeRatePairDto {
  @ApiProperty({
    description: 'Code ISO 4217 de la devise source.',
    example: 'EUR',
  })
  base!: string;

  @ApiProperty({
    description: 'Code ISO 4217 de la devise cible.',
    example: 'XAF',
  })
  quote!: string;
}
