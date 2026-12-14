/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes OpenAPI de
 * `organization_identifiers` — identifiants officiels d'une organisation
 * (NIU, RCCM, etc.). Un seul `is_primary` actif par organisation (index
 * partiel `organization_identifiers_primary_key`).
 *
 * ⚠️ **`schemeCode`** doit référencer une ligne de `identifier_schemes`
 *    (FK). La validation de la FK est faite par PostgreSQL → 400
 *    `pg.foreign_key_violation` mappé par le filtre global. Zod ne
 *    connaît pas la liste des schémas disponibles (elle vit en base).
 *
 * ⚠️ **Unicité `(organization_authority_id, scheme_code)`** : un seul
 *    identifiant par schéma et rattachement d'autorité. L'index partiel
 *    impose également un seul identifiant primaire par organisation.
 *
 * ⚠️ **`active`** est piloté par le trigger
 *    `organizations_close_identifiers` — JAMAIS exposé en écriture. Il
 *    passe à `false` automatiquement quand l'organisation est clôturée.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine : `0003_organizations_access`,
 * `0057_organization_authorites`
 */

import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES (enums PostgreSQL)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Enum `verification_result` (migration 0003) — résultat d'une
 * vérification d'identifiant.
 *
 * - `pending` : en attente de contrôle.
 * - `verified` : vérifié — `verified_at` + `verification_source` non null.
 * - `failed` : contrôle en échec (valeur non reconnue côté administration).
 * - `unavailable` : service externe indisponible (à retenter plus tard).
 *
 * ⚠️ La contrainte `organization_identifiers_verified_trace` impose :
 *    `result='verified'` ⟺ (`verifiedAt` ET `verificationSource` non null).
 */
export const VERIFICATION_RESULTS = [
  'pending',
  'verified',
  'failed',
  'unavailable',
] as const;
export type VerificationResult = (typeof VERIFICATION_RESULTS)[number];

/**
 * Enum `verification_source` (migration 0003) — origine du résultat.
 *
 * - `manual_review` : revue humaine par un admin plateforme.
 * - `integration`   : résultat d'un appel d'API (DGI, registre du commerce).
 */
export const VERIFICATION_SOURCES = ['manual_review', 'integration'] as const;
export type VerificationSource = (typeof VERIFICATION_SOURCES)[number];

/**
 * Regex du `value` d'un identifiant — alignée sur
 * `organization_identifiers_value_check` (migration 0003).
 * Majuscules, chiffres, `./-` uniquement. 3 à 40 caractères.
 *
 * @example
 *   'P123456789012A'   ✓
 *   'CM-2020-12345'    ✓
 *   'p123456789012a'   ✗ (minuscules)
 */
export const IDENTIFIER_VALUE_REGEX = /^[A-Z0-9./-]{3,40}$/;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/organizations/:organizationId/identifiers`.
 *
 * Ajoute un identifiant officiel à une organisation. Le `value` est
 * normalisé en MAJUSCULES.
 *
 * ⚠️ `isPrimary=true` sur un schéma alors qu'une autre ligne du même
 *    schéma existe déjà en primaire → SQLSTATE 23505 → 409.
 */
export const CreateIdentifierSchema = z
  .object({
    schemeCode: z.string().trim().min(1).max(60),
    value: z.string().trim().toUpperCase().regex(IDENTIFIER_VALUE_REGEX),
    isPrimary: z.boolean().default(false),
  })
  .strict();

export type CreateIdentifierDto = z.infer<typeof CreateIdentifierSchema>;

/**
 * Corps de `PATCH /v1/organizations/:organizationId/identifiers/:id`.
 *
 * Patch partiel. `schemeCode` **immuable** — pour changer de schéma,
 * désactiver l'ancien identifiant et en créer un nouveau.
 */
export const UpdateIdentifierSchema = z
  .object({
    value: z
      .string()
      .trim()
      .toUpperCase()
      .regex(IDENTIFIER_VALUE_REGEX)
      .optional(),
    isPrimary: z.boolean().optional(),
  })
  .strict();

export type UpdateIdentifierDto = z.infer<typeof UpdateIdentifierSchema>;

/**
 * Corps de `POST /v1/organizations/:organizationId/identifiers/:id/verify`.
 *
 * Enregistre le résultat d'une vérification (revue manuelle ou appel
 * d'intégration). Utilisé par `VerifyIdentifierUseCase` (Vague 4).
 *
 * ⚠️ `result='verified'` **exige `source`** (CHECK
 *    `organization_identifiers_verified_trace`).
 */
export const VerifyIdentifierSchema = z
  .object({
    result: z.enum(VERIFICATION_RESULTS),
    source: z.enum(VERIFICATION_SOURCES).nullable().optional(),
    externalReference: z.string().trim().max(200).nullable().optional(),
  })
  .strict()
  .refine((d) => d.result !== 'verified' || Boolean(d.source), {
    message: '`source` requis quand `result = verified`',
    path: ['source'],
  });

export type VerifyIdentifierDto = z.infer<typeof VerifyIdentifierSchema>;

/**
 * Filtre de `GET /v1/organizations/:organizationId/identifiers`.
 */
export const ListIdentifiersQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.uuid().optional(),
    schemeCode: z.string().trim().max(60).optional(),
    result: z.enum(VERIFICATION_RESULTS).optional(),
    activeOnly: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(true),
  })
  .strict();

export type ListIdentifiersQuery = z.infer<typeof ListIdentifiersQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse d'un identifiant d'organisation.
 *
 * `active` est positionné automatiquement à `false` par le trigger
 * `organizations_close_identifiers` quand l'organisation est clôturée.
 */
export class IdentifierResponse {
  @ApiProperty({
    description: "UUID de l'identifiant.",
    format: 'uuid',
  })
  id!: string;

  @ApiProperty({
    description: "UUID de l'organisation propriétaire.",
    format: 'uuid',
  })
  organizationId!: string;

  @ApiProperty({
    description:
      "Code du schéma d'identifiant (FK vers `identifier_schemes.code`). " +
      'Exemples : `cm_niu`, `cm_rccm`, `ga_niu`.',
    maxLength: 60,
    example: 'cm_niu',
  })
  schemeCode!: string;

  @ApiProperty({
    description:
      "Valeur de l'identifiant (MAJUSCULES, 3–40 chars). Format contrôlé " +
      'par `IDENTIFIER_VALUE_REGEX`.',
    pattern: IDENTIFIER_VALUE_REGEX.source,
    example: 'P123456789012A',
  })
  value!: string;

  @ApiProperty({
    description:
      'Résultat de la dernière vérification. `verified` ⟺ `verifiedAt` + ' +
      '`verificationSource` non null.',
    enum: VERIFICATION_RESULTS,
    example: 'verified',
  })
  verificationResult!: VerificationResult;

  @ApiPropertyOptional({
    description: 'Origine du résultat : revue manuelle ou intégration API.',
    enum: VERIFICATION_SOURCES,
    nullable: true,
    example: 'manual_review',
  })
  verificationSource!: VerificationSource | null;

  /**
   * Date de la vérification (non null ssi `verificationResult = verified`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Date de la vérification (non null ssi `verificationResult = verified`).',
    format: 'date-time',
    nullable: true,
    example: '2026-03-15T10:30:00.000Z',
  })
  verifiedAt!: string | null;

  @ApiProperty({
    description:
      "Vrai si c'est l'identifiant principal pour son schéma. " +
      'Un seul par (organisation, schéma).',
    example: false,
  })
  isPrimary!: boolean;

  @ApiProperty({
    description:
      "Vrai tant que l'organisation propriétaire n'est pas clôturée. " +
      'Positionné par le trigger `organizations_close_identifiers`.',
    example: true,
  })
  active!: boolean;

  @ApiProperty({
    description: 'Date et heure de création (UTC).',
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  createdAt!: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/organizations/:organizationId/identifiers`.
 */
export class CreateIdentifierRequest {
  @ApiProperty({
    description:
      'Code du schéma (FK vers `identifier_schemes.code`). ' +
      'Exemples : `cm_niu`, `cm_rccm`.',
    minLength: 1,
    maxLength: 60,
    example: 'cm_niu',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  schemeCode!: string;

  @ApiProperty({
    description:
      "Valeur de l'identifiant (3–40 chars, MAJUSCULES + chiffres + `./-`). " +
      'Normalisée en MAJUSCULES côté serveur.',
    pattern: IDENTIFIER_VALUE_REGEX.source,
    example: 'P123456789012A',
  })
  @IsString()
  @Matches(IDENTIFIER_VALUE_REGEX)
  value!: string;

  @ApiPropertyOptional({
    description:
      'Marquer comme identifiant principal pour son schéma. ' +
      'Un seul par (organisation, schéma).',
    default: false,
    example: false,
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

/**
 * Corps OpenAPI de `PATCH /v1/organizations/:organizationId/identifiers/:id`.
 */
export class UpdateIdentifierRequest {
  @ApiPropertyOptional({
    description: 'Nouvelle valeur (3–40 chars, MAJUSCULES + chiffres + `./-`).',
    pattern: IDENTIFIER_VALUE_REGEX.source,
    example: 'P123456789012B',
  })
  @IsOptional()
  @IsString()
  @Matches(IDENTIFIER_VALUE_REGEX)
  value?: string;

  @ApiPropertyOptional({
    description:
      'Marquer comme identifiant principal. Si une autre ligne du même ' +
      'schéma est déjà primaire, la contrainte unique renvoie 409.',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

/**
 * Corps OpenAPI de `POST /v1/organizations/:organizationId/identifiers/:id/verify`.
 */
export class VerifyIdentifierRequest {
  @ApiProperty({
    description:
      'Résultat de la vérification. `verified` exige `source` non null.',
    enum: VERIFICATION_RESULTS,
    example: 'verified',
  })
  @IsIn(VERIFICATION_RESULTS)
  result!: VerificationResult;

  @ApiPropertyOptional({
    description: 'Origine du résultat. Requis si `result = verified`.',
    enum: VERIFICATION_SOURCES,
    nullable: true,
    example: 'manual_review',
  })
  @IsOptional()
  @IsIn(VERIFICATION_SOURCES)
  source?: VerificationSource | null;

  /**
   * Référence externe attribuée par l'administration (numéro d'accusé, ID de dossier, etc.).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Référence externe attribuée par l'administration (numéro d'accusé, " +
      'ID de dossier, etc.).',
    nullable: true,
    maxLength: 200,
    example: 'DGI-2026-001234',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  externalReference?: string | null;
}

/**
 * Filtres OpenAPI de `GET /v1/organizations/:organizationId/identifiers`.
 */
export class ListIdentifiersQueryDto {
  @ApiPropertyOptional({
    description: 'Nombre maximum de résultats par page (1–200).',
    minimum: 1,
    maximum: 200,
    default: 50,
    example: 50,
  })
  @IsOptional()
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur opaque pour la page suivante.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  cursor?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par code de schéma.',
    maxLength: 60,
    example: 'cm_niu',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  schemeCode?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par résultat de vérification.',
    enum: VERIFICATION_RESULTS,
    example: 'verified',
  })
  @IsOptional()
  @IsIn(VERIFICATION_RESULTS)
  result?: VerificationResult;

  @ApiPropertyOptional({
    description:
      '`true` = identifiants actifs uniquement (défaut). `false` = inclure ' +
      "les identifiants désactivés par la clôture de l'organisation.",
    enum: ['true', 'false'],
    default: 'true',
    example: 'true',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  activeOnly?: string;
}

/**
 * Réponse paginée de `GET /v1/organizations/:organizationId/identifiers`.
 */
export class ListIdentifiersResponseDto {
  @ApiProperty({
    description: 'Liste des identifiants de la page courante.',
    type: [IdentifierResponse],
  })
  items!: IdentifierResponse[];

  /**
   * Curseur opaque pour la page suivante, ou `null`.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Curseur opaque pour la page suivante, ou `null`.',
    nullable: true,
    format: 'uuid',
  })
  nextCursor!: string | null;
}
