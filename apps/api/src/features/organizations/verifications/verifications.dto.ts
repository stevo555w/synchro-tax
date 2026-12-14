/**
 * Rôle : Schémas Zod (source de vérité runtime) + classes OpenAPI de
 * `organization_verifications` — historique **append-only** des
 * vérifications d'identité, NIU et activité (UC-02).
 *
 * ⚠️ **Table append-only** — trigger `organization_verifications_append_only`
 *    (migration 0003) rejette toute mise à jour ou suppression. Pas de
 *    `PATCH`, pas de `DELETE` — le seul endpoint d'écriture est
 *    `POST /v1/organizations/:organizationId/verifications`.
 *
 * ⚠️ **`source='integration'`** ⟺ `checkedBy` NULL (CHECK
 *    `organization_verifications_actor`). Pour `source='manual_review'`,
 *    `checkedBy` est posé automatiquement par le use-case à partir de
 *    `ctx.userId`. **Ne PAS exposer `checkedBy` en écriture.**
 *
 * ⚠️ **`details`** : JSONB borné (≤ 20 000 chars sérialisés). Doit
 *    contenir uniquement les champs utiles au support (`provider`,
 *    `httpStatus`, `errorCode`) — **jamais** le payload complet d'un
 *    fournisseur, jamais d'URL signée, jamais de PII brute.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *   - `../identifiers/identifiers.dto.ts`
 *     (`VerificationResult`, `VerificationSource` — réutiliser les enums)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import {
  VERIFICATION_RESULTS,
  VERIFICATION_SOURCES,
  type VerificationResult,
  type VerificationSource,
} from '../identifiers/identifiers.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Types de contrôle vérifiables (CHECK `organization_verifications_check_type_check`,
 * migration 0003).
 *
 * - `niu` : vérification du numéro d'identifiant unique (numéro fiscal).
 * - `identity` : contrôle de l'identité du représentant légal.
 * - `activity` : contrôle d'existence de l'activité déclarée.
 */
export const VERIFICATION_CHECK_TYPES = [
  'niu',
  'identity',
  'activity',
] as const;
export type VerificationCheckType = (typeof VERIFICATION_CHECK_TYPES)[number];

/** Borne haute de `details` sérialisé (chars JSON). */
const DETAILS_MAX_SERIALIZED_LENGTH = 20_000;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/organizations/:organizationId/verifications`.
 *
 * Ajoute une ligne d'historique. Utilisé par :
 *   - `VerifyIdentifierUseCase` (Vague 4) — appel interne après mise à
 *     jour de `organization_identifiers`.
 *   - Un admin plateforme (`platform.manage_users`) — pour consigner une
 *     revue manuelle hors flux d'intégration.
 *
 * ⚠️ **Aucune transition de statut** de l'organisation ici — la
 *    vérification globale (`verificationStatus`) reste pilotée par
 *    `VerifyIdentifierUseCase`.
 */
export const CreateVerificationSchema = z
  .object({
    checkType: z.enum(VERIFICATION_CHECK_TYPES),
    result: z.enum(VERIFICATION_RESULTS),
    source: z.enum(VERIFICATION_SOURCES),
    externalReference: z.string().trim().max(200).nullable().optional(),
    details: z
      .record(z.string(), z.unknown())
      .refine(
        (v) => {
          try {
            return JSON.stringify(v).length <= DETAILS_MAX_SERIALIZED_LENGTH;
          } catch {
            return false;
          }
        },
        {
          message: `\`details\` dépasse ${DETAILS_MAX_SERIALIZED_LENGTH} caractères sérialisés`,
        },
      )
      .optional(),
  })
  .strict();

export type CreateVerificationDto = z.infer<typeof CreateVerificationSchema>;

/**
 * Filtre de `GET /v1/organizations/:organizationId/verifications`.
 *
 * La pagination keyset trie par `checked_at DESC, id DESC` (les
 * vérifications les plus récentes en tête).
 */
export const ListVerificationsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.uuid().optional(),
    checkType: z.enum(VERIFICATION_CHECK_TYPES).optional(),
    result: z.enum(VERIFICATION_RESULTS).optional(),
  })
  .strict();

export type ListVerificationsQuery = z.infer<
  typeof ListVerificationsQuerySchema
>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse d'une ligne d'historique de vérification.
 *
 * `checkedBy` est `null` si `source='integration'` — la vérification
 * a été faite par un service externe sans intervention humaine.
 */
export class VerificationResponse {
  @ApiProperty({
    description: 'UUID de la ligne de vérification.',
    format: 'uuid',
  })
  id!: string;

  @ApiProperty({
    description: "UUID de l'organisation concernée.",
    format: 'uuid',
  })
  organizationId!: string;

  @ApiProperty({
    description: 'Type de contrôle effectué.',
    enum: VERIFICATION_CHECK_TYPES,
    example: 'niu',
  })
  checkType!: VerificationCheckType;

  @ApiProperty({
    description: 'Résultat du contrôle.',
    enum: VERIFICATION_RESULTS,
    example: 'verified',
  })
  result!: VerificationResult;

  @ApiProperty({
    description:
      'Origine du contrôle. `integration` = appel API, `manual_review` = ' +
      'revue humaine (checkedBy non null dans ce cas).',
    enum: VERIFICATION_SOURCES,
    example: 'manual_review',
  })
  source!: VerificationSource;

  /**
   * Référence externe attribuée par l'administration ou le fournisseur (numéro de dossier, ID d'accusé).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Référence externe attribuée par l'administration ou le fournisseur " +
      "(numéro de dossier, ID d'accusé).",
    nullable: true,
    maxLength: 200,
  })
  externalReference!: string | null;

  /**
   * UUID de l'admin ayant effectué le contrôle (null pour `integration`). Posé automatiquement par le
   * use-case à partir de `ctx.userId`.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "UUID de l'admin ayant effectué le contrôle (null pour `integration`). " +
      'Posé automatiquement par le use-case à partir de `ctx.userId`.',
    format: 'uuid',
    nullable: true,
  })
  checkedBy!: string | null;

  @ApiProperty({
    description: 'Date et heure du contrôle (UTC).',
    format: 'date-time',
    example: '2026-03-15T10:30:00.000Z',
  })
  checkedAt!: string;

  @ApiProperty({
    description:
      'Détails structurés (JSONB) — champs utiles au support uniquement ' +
      '(`provider`, `httpStatus`, `errorCode`).',
    type: Object,
    example: { provider: 'cm_dgi_atom', httpStatus: 200 },
  })
  details!: Record<string, unknown>;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de `POST /v1/organizations/:organizationId/verifications`.
 */
export class CreateVerificationRequest {
  @ApiProperty({
    description: 'Type de contrôle effectué.',
    enum: VERIFICATION_CHECK_TYPES,
    example: 'niu',
  })
  @IsIn(VERIFICATION_CHECK_TYPES)
  checkType!: VerificationCheckType;

  @ApiProperty({
    description: 'Résultat du contrôle.',
    enum: VERIFICATION_RESULTS,
    example: 'verified',
  })
  @IsIn(VERIFICATION_RESULTS)
  result!: VerificationResult;

  @ApiProperty({
    description:
      "Origine du contrôle. `manual_review` implique que l'appelant est " +
      'un admin plateforme (checkedBy posé automatiquement).',
    enum: VERIFICATION_SOURCES,
    example: 'manual_review',
  })
  @IsIn(VERIFICATION_SOURCES)
  source!: VerificationSource;

  /**
   * Référence externe (numéro de dossier, ID d'accusé).
   */
  @ApiPropertyOptional({
    type: String,
    description: "Référence externe (numéro de dossier, ID d'accusé).",
    nullable: true,
    maxLength: 200,
    example: 'DGI-2026-001234',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  externalReference?: string | null;

  @ApiPropertyOptional({
    description:
      'Détails structurés (JSONB). ≤ 20 000 chars sérialisés. ' +
      'Ne PAS inclure de secrets ni de PII brutes.',
    type: Object,
    example: { provider: 'cm_dgi_atom', httpStatus: 200 },
  })
  @IsOptional()
  @IsObject()
  details?: Record<string, unknown>;
}

/**
 * Filtres OpenAPI de `GET /v1/organizations/:organizationId/verifications`.
 */
export class ListVerificationsQueryDto {
  @ApiPropertyOptional({
    description: 'Nombre maximum de résultats par page (1–200).',
    minimum: 1,
    maximum: 200,
    default: 50,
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
    description: 'Filtrer par type de contrôle.',
    enum: VERIFICATION_CHECK_TYPES,
  })
  @IsOptional()
  @IsIn(VERIFICATION_CHECK_TYPES)
  checkType?: VerificationCheckType;

  @ApiPropertyOptional({
    description: 'Filtrer par résultat.',
    enum: VERIFICATION_RESULTS,
  })
  @IsOptional()
  @IsIn(VERIFICATION_RESULTS)
  result?: VerificationResult;
}

/**
 * Réponse paginée de `GET /v1/organizations/:organizationId/verifications`.
 */
export class ListVerificationsResponseDto {
  @ApiProperty({
    description: 'Liste des vérifications (plus récentes en tête).',
    type: [VerificationResponse],
  })
  items!: VerificationResponse[];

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
