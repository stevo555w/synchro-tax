/**
 * Rôle : Schémas Zod + classes OpenAPI de `fiscal_years` — exercices
 * fiscaux d'une organisation. Sans chevauchement (contrainte EXCLUDE
 * gist sur `period`). Un exercice clôturé refuse toute nouvelle
 * comptabilisation.
 *
 * ⚠️ **Pas de `PATCH`** : un exercice fiscal est **immuable une fois
 *    créé**. Seules deux actions : ouvrir (`POST`) et clôturer
 *    (`POST /:id/close`). Corriger un exercice clôturé passe par une
 *    écriture comptable de correction tracée, **pas** par une
 *    modification de la ligne fiscale.
 *
 * ⚠️ **`period` est un `daterange` PostgreSQL** — représenté en JSON
 *    comme `{ from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }`. **`to` est
 *    exclusif** (sémantique `daterange[)`). Exemple :
 *    `{ from: '2026-01-01', to: '2027-01-01' }` couvre l'année
 *    calendaire 2026 complète.
 *
 * ⚠️ **Chevauchement** : la contrainte `fiscal_years_no_overlap`
 *    (`EXCLUDE USING gist (organization_id WITH =, period WITH &&)`)
 *    renvoie SQLSTATE **23P01** (`exclusion_violation`) → mappé 409
 *    par le filtre global. Le service pré-vérifie via
 *    `repo.findOverlapping` pour retourner un message d'erreur clair
 *    AVANT l'INSERT.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *   - `class-transformer` (`@Type` pour `ValidateNested`)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine : `0013_cemac_multicountry`
 */

import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES (enum PostgreSQL)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Enum `period_status` (migration 0001). `closed` est **terminal** —
 * un exercice fiscal clôturé ne peut pas être réouvert (procédure de
 * correction comptable, pas de réouverture).
 */
export const FISCAL_YEAR_STATUSES = ['open', 'closed'] as const;
export type FiscalYearStatus = (typeof FISCAL_YEAR_STATUSES)[number];

/** Borne haute du `label` (CHECK `fiscal_years_label_check`). */
const FISCAL_YEAR_LABEL_MAX_LENGTH = 40;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Période d'exercice fiscal — `daterange` PostgreSQL sérialisé en JSON.
 *
 * ⚠️ **`to` est exclusif**. `from === to` produit un range vide
 *    (CHECK `fiscal_years_bounded` → 400). La validation Zod refuse
 *    déjà `to <= from` côté client.
 */
export const FiscalYearPeriodSchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
  })
  .strict()
  .refine((p) => new Date(p.to) > new Date(p.from), {
    message: '`to` doit être strictement postérieur à `from`',
    path: ['to'],
  });

export type FiscalYearPeriod = z.infer<typeof FiscalYearPeriodSchema>;

/**
 * Corps de `POST /v1/organizations/:organizationId/fiscal-years`.
 *
 * Crée un exercice fiscal en statut `open`. Le statut initial est
 * TOUJOURS `open` — pas de création directe en `closed`.
 *
 * ⚠️ `label` : texte libre ≤ 40 chars. Exemples : "2026", "Exercice
 *    2026-2027", "FY26". Ne doit PAS nécessairement correspondre au
 *    `period` (un label personnalisé est accepté).
 */
export const CreateFiscalYearSchema = z
  .object({
    label: z.string().trim().min(1).max(FISCAL_YEAR_LABEL_MAX_LENGTH),
    period: FiscalYearPeriodSchema,
  })
  .strict();

export type CreateFiscalYearDto = z.infer<typeof CreateFiscalYearSchema>;

/**
 * Corps de `POST /v1/organizations/:organizationId/fiscal-years/:id/close`.
 *
 * Aucun champ obligatoire — `closed_at` et `closed_by` sont posés par
 * le service à partir de `ctx.userId` et `now()`. `note` est optionnel
 * et journalisé dans `audit_events.metadata` (pas de colonne dédiée
 * en base).
 */
export const CloseFiscalYearSchema = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export type CloseFiscalYearDto = z.infer<typeof CloseFiscalYearSchema>;

/**
 * Filtre de `GET /v1/organizations/:organizationId/fiscal-years`.
 *
 * Tri par défaut : `created_at DESC, id DESC` (les exercices les plus
 * récents en tête). Passer `status=open` pour ne voir que les exercices
 * ouverts.
 */
export const ListFiscalYearsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.uuid().optional(),
    status: z.enum(FISCAL_YEAR_STATUSES).optional(),
  })
  .strict();

export type ListFiscalYearsQuery = z.infer<typeof ListFiscalYearsQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse d'un exercice fiscal.
 *
 * `period` est exposé comme `{ from, to }` — `to` est **exclusif**
 * (sémantique `daterange[)` PostgreSQL).
 */
export class FiscalYearResponse {
  @ApiProperty({
    description: "UUID de l'exercice fiscal.",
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
      'Libellé libre (1–40 chars). Exemples : "2026", "Exercice 2026-2027".',
    minLength: 1,
    maxLength: FISCAL_YEAR_LABEL_MAX_LENGTH,
    example: '2026',
  })
  label!: string;

  @ApiProperty({
    description:
      "Période de l'exercice (`to` **exclusif**). Exemple : " +
      "`{ from: '2026-01-01', to: '2027-01-01' }` couvre l'année 2026.",
    example: { from: '2026-01-01', to: '2027-01-01' },
  })
  period!: { from: string; to: string };

  @ApiProperty({
    description: "Statut de l'exercice (`closed` est terminal).",
    enum: FISCAL_YEAR_STATUSES,
    example: 'open',
  })
  status!: FiscalYearStatus;

  /**
   * Date de clôture (non null ssi `status = closed`).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Date de clôture (non null ssi `status = closed`).',
    format: 'date-time',
    nullable: true,
    example: '2026-12-31T23:59:59.000Z',
  })
  closedAt!: string | null;

  /**
   * UUID de l'admin ayant clôturé (non null ssi `status = closed`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "UUID de l'admin ayant clôturé (non null ssi `status = closed`).",
    format: 'uuid',
    nullable: true,
  })
  closedBy!: string | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Période OpenAPI — miroir de `FiscalYearPeriodSchema`.
 *
 * `to` est **exclusif** : `{ from: '2026-01-01', to: '2027-01-01' }`
 * couvre du 1er janvier 2026 inclus au 31 décembre 2026 inclus (fin
 * exclusive → 1er janvier 2027 exclu).
 */
export class FiscalYearPeriodRequest {
  @ApiProperty({
    description: 'Début de la période (inclus).',
    format: 'date',
    example: '2026-01-01',
  })
  @IsISO8601({ strict: true })
  from!: string;

  @ApiProperty({
    description:
      'Fin de la période (**exclusif**). Doit être strictement ' +
      'postérieur à `from`.',
    format: 'date',
    example: '2027-01-01',
  })
  @IsISO8601({ strict: true })
  to!: string;
}

/**
 * Corps OpenAPI de `POST /v1/organizations/:organizationId/fiscal-years`.
 */
export class CreateFiscalYearRequest {
  @ApiProperty({
    description:
      'Libellé libre (1–40 chars). Exemples : "2026", "Exercice 2026-2027".',
    minLength: 1,
    maxLength: FISCAL_YEAR_LABEL_MAX_LENGTH,
    example: '2026',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(FISCAL_YEAR_LABEL_MAX_LENGTH)
  label!: string;

  @ApiProperty({
    description:
      "Période de l'exercice. `to` est **exclusif** (voir " +
      '`FiscalYearPeriodRequest`). Le chevauchement avec un exercice ' +
      'existant renvoie 409.',
    type: FiscalYearPeriodRequest,
  })
  @ValidateNested()
  @Type(() => FiscalYearPeriodRequest)
  period!: FiscalYearPeriodRequest;
}

/**
 * Corps OpenAPI de
 * `POST /v1/organizations/:organizationId/fiscal-years/:id/close`.
 */
export class CloseFiscalYearRequest {
  @ApiPropertyOptional({
    description:
      'Note optionnelle (≤ 500 chars). Journalisée dans ' +
      '`audit_events.metadata` — pas de colonne dédiée en base.',
    maxLength: 500,
    example: "Clôture exercice 2026 — validée par le conseil d'administration.",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

/**
 * Filtres OpenAPI de `GET /v1/organizations/:organizationId/fiscal-years`.
 */
export class ListFiscalYearsQueryDto {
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
    description:
      'Filtrer par statut. Absent = tous les exercices (ouverts + clôturés).',
    enum: FISCAL_YEAR_STATUSES,
    example: 'open',
  })
  @IsOptional()
  @IsIn(FISCAL_YEAR_STATUSES)
  status?: FiscalYearStatus;
}

/**
 * Réponse paginée de `GET /v1/organizations/:organizationId/fiscal-years`.
 */
export class ListFiscalYearsResponseDto {
  @ApiProperty({
    description: 'Liste des exercices (plus récents en tête).',
    type: [FiscalYearResponse],
  })
  items!: FiscalYearResponse[];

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
