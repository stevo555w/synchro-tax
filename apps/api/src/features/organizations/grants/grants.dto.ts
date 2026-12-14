/**
 * Rôle : Schémas Zod + classes OpenAPI de `access_grants` — rôle attribué
 * à un membre, avec périmètre de période (comptable limité à une période)
 * et durée de validité (UC-08). Un membre peut avoir plusieurs grants
 * actifs simultanément (multi-rôle).
 *
 * ⚠️ **Idempotence stricte** : l'index
 *    `access_grants_active_key`
 *    (membership_id, role_id, COALESCE(period_from, '-infinity'::date), COALESCE(period_to, 'infinity'::date))
 *    UNIQUE WHERE status='active' interdit les doublons exacts. Créer
 *    un grant sur une période déjà couverte (mêmes bornes) → 409.
 *
 * ⚠️ **Garde-fou dernier owner** : le service
 *    (`AccessGrantsService.revoke`) refuse de révoquer le dernier
 *    `org_owner` actif. Le trigger `access_grants_keep_owner`
 *    (migration 0003) l'impose aussi en base — la suppression
 *    silencieuse d'un rôle critique est interdite.
 *
 * ⚠️ **`roleId` scope** : seul un rôle **scope=organization** de cette
 *    org OU un rôle **système** (organization_id IS NULL, is_system=TRUE)
 *    peut être attribué ici. Un rôle `platform` (platform_admin, etc.)
 *    déclenche une erreur claire (CHECK `access_grants_scope`).
 *
 * Dépend de :
 *   - `zod` (validation runtime — source de vérité)
 *   - `@nestjs/swagger` (ApiProperty / ApiPropertyOptional — OpenAPI)
 *   - `class-validator` (validation déclarative OpenAPI uniquement)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * Migrations d'origine : `0003_organizations_access`
 */

import {
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  IsIn,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES (enum PostgreSQL)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Enum `grant_status` (migration 0003). Un grant révoqué est **terminal** —
 * les permissions effectives sont recalculées par
 * `v_user_effective_permissions` (filtre les grants révoqués, expirés,
 * hors-période).
 */
export const GRANT_STATUSES = ['active', 'revoked'] as const;
export type GrantStatus = (typeof GRANT_STATUSES)[number];

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `POST /v1/organizations/:organizationId/memberships/:membershipId/grants`.
 *
 * Attribue un rôle supplémentaire à un membre.
 *
 * ⚠️ `periodFrom` / `periodTo` : restreignent la période comptable
 *    accessible. Utilisé pour les comptables externes (accès limité à
 *    l'exercice en cours d'audit). `null` des deux = accès illimité
 *    dans le temps.
 *
 * ⚠️ `validUntil` : expiration de l'accès **indépendante** de la
 *    période de données. Typiquement `null` (jusqu'à révocation), mais
 *    utile pour les missions temporaires (audit externe 30 jours,
 *    prestation ponctuelle).
 */
export const CreateAccessGrantSchema = z
  .object({
    roleId: z.uuid(),
    periodFrom: z.iso.date().nullable().optional(),
    periodTo: z.iso.date().nullable().optional(),
    validUntil: z.iso.datetime().nullable().optional(),
  })
  .strict()
  .refine(
    (d) =>
      !d.periodFrom ||
      !d.periodTo ||
      new Date(d.periodTo) >= new Date(d.periodFrom),
    {
      message: '`periodTo` doit être ≥ `periodFrom`',
      path: ['periodTo'],
    },
  );

export type CreateAccessGrantDto = z.infer<typeof CreateAccessGrantSchema>;

/**
 * Corps de `DELETE /v1/organizations/:organizationId/grants/:id`.
 *
 * Le motif est journalisé dans `audit_events.metadata` via
 * `AuditInterceptor`. **Non stocké** en base (pas de colonne
 * `revocation_reason` sur `access_grants`).
 */
export const RevokeAccessGrantSchema = z
  .object({
    reason: z.string().trim().min(3).max(200),
  })
  .strict();

export type RevokeAccessGrantDto = z.infer<typeof RevokeAccessGrantSchema>;

/**
 * Filtre de `GET /v1/organizations/:organizationId/grants`.
 *
 * Permet de lister les grants d'un membre précis (`membershipId`) ou
 * tous les grants de l'org. Filtrable par rôle et statut.
 */
export const ListAccessGrantsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.uuid().optional(),
    membershipId: z.uuid().optional(),
    roleId: z.uuid().optional(),
    status: z.enum(GRANT_STATUSES).optional(),
    memberSearch: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export type ListAccessGrantsQuery = z.infer<typeof ListAccessGrantsQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse d'un access grant.
 *
 * `periodFrom` / `periodTo` sont des **dates** (pas des datetime) —
 * PostgreSQL `date`, sérialisé en `YYYY-MM-DD`.
 */
export class AccessGrantResponse {
  @ApiProperty({
    description: 'UUID du grant.',
    format: 'uuid',
  })
  id!: string;

  @ApiProperty({
    description: 'UUID du membership auquel le grant est rattaché.',
    format: 'uuid',
  })
  membershipId!: string;

  @ApiProperty({
    description: 'UUID du rôle attribué.',
    format: 'uuid',
  })
  roleId!: string;

  @ApiProperty({
    description: 'Statut du grant (terminal = `revoked`).',
    enum: GRANT_STATUSES,
    example: 'active',
  })
  status!: GrantStatus;

  /**
   * Début de la période comptable accessible. `null` signifie sans
   * limite basse.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Début de la période comptable accessible. `null` = pas de limite.',
    format: 'date',
    nullable: true,
    example: '2026-01-01',
  })
  periodFrom!: string | null;

  /**
   * Fin de la période comptable accessible. `null` signifie sans limite
   * haute.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Fin de la période comptable accessible. `null` = pas de limite.',
    format: 'date',
    nullable: true,
    example: '2026-12-31',
  })
  periodTo!: string | null;

  /**
   * Date d'expiration de l'accès. `null` signifie qu'il reste valide
   * jusqu'à révocation.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Date d'expiration de l'accès (indépendante de la période " +
      "de données). `null` = jusqu'à révocation.",
    format: 'date-time',
    nullable: true,
  })
  validUntil!: string | null;

  @ApiProperty({
    description: "UUID de l'admin ayant accordé le grant.",
    format: 'uuid',
  })
  grantedBy!: string;

  @ApiProperty({
    description: "Date d'octroi (UTC).",
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  grantedAt!: string;

  /**
   * Date de révocation. `null` tant que le grant n'est pas révoqué.
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Date de révocation (non null ssi `status = revoked`).',
    format: 'date-time',
    nullable: true,
  })
  revokedAt!: string | null;

  /**
   * UUID de l'administrateur ayant révoqué le grant. `null` tant qu'il
   * n'est pas révoqué.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "UUID de l'admin ayant révoqué (non null ssi `status = revoked`).",
    format: 'uuid',
    nullable: true,
  })
  revokedBy!: string | null;
}

/** Identité résolue du membre attaché à un grant dans l'audit plateforme. */
export class PlatformGrantMembershipReference {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ type: String, nullable: true })
  userFullName!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'email' })
  userEmail!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  userAvatarUrl!: string | null;
}

/** Rôle résolu du grant dans l'audit plateforme. */
export class PlatformGrantRoleReference {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  label!: string;

  @ApiProperty({ enum: ['organization', 'platform'] })
  scopeKind!: 'organization' | 'platform';

  @ApiProperty()
  isSystem!: boolean;
}

/** Identité résolue d'un acteur d'audit, ou null si le compte manque. */
export class PlatformGrantActorReference {
  @ApiProperty({ type: String, nullable: true })
  fullName!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'email' })
  email!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  avatarUrl!: string | null;
}

/** Grant plateforme enrichi en une seule lecture SQL, sans lookup par ligne. */
export class PlatformAccessGrantResponse extends AccessGrantResponse {
  @ApiProperty({ type: PlatformGrantMembershipReference })
  membership!: PlatformGrantMembershipReference;

  @ApiProperty({ type: PlatformGrantRoleReference })
  role!: PlatformGrantRoleReference;

  @ApiProperty({ type: PlatformGrantActorReference, nullable: true })
  grantedByUser!: PlatformGrantActorReference | null;

  @ApiProperty({ type: PlatformGrantActorReference, nullable: true })
  revokedByUser!: PlatformGrantActorReference | null;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de
 * `POST /v1/organizations/:organizationId/memberships/:membershipId/grants`.
 */
export class CreateAccessGrantRequest {
  @ApiProperty({
    description:
      'UUID du rôle à attribuer. Doit être un rôle scope=organization de ' +
      'cette org OU un rôle système (organization_id IS NULL).',
    format: 'uuid',
    example: '9c4e6679-7425-40de-944b-e07fc1f90ae7',
  })
  @IsUUID()
  roleId!: string;

  /**
   * Début de la période comptable accessible. `null` signifie sans
   * limite basse.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Début de la période comptable accessible. `null` = pas de limite.',
    format: 'date',
    nullable: true,
    example: '2026-01-01',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  periodFrom?: string | null;

  /**
   * Fin de la période comptable accessible. `null` signifie sans limite
   * haute.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      'Fin de la période comptable accessible. `null` = pas de limite. ' +
      'Doit être ≥ `periodFrom` si les deux fournis.',
    format: 'date',
    nullable: true,
    example: '2026-12-31',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  periodTo?: string | null;

  /**
   * Date d'expiration de l'accès. `null` signifie qu'il reste valide
   * jusqu'à révocation.
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "Date d'expiration de l'accès (datetime ISO 8601). " +
      "`null` = jusqu'à révocation.",
    format: 'date-time',
    nullable: true,
    example: '2026-03-31T23:59:59.000Z',
  })
  @IsOptional()
  @IsISO8601({ strict: true })
  validUntil?: string | null;
}

/**
 * Corps OpenAPI de
 * `DELETE /v1/organizations/:organizationId/grants/:id`.
 */
export class RevokeAccessGrantRequest {
  @ApiProperty({
    description:
      'Motif de la révocation (3–200 chars). Journalisé dans ' +
      '`audit_events.metadata`, non stocké sur le grant.',
    minLength: 3,
    maxLength: 200,
    example: 'Mission audit terminée',
  })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  reason!: string;
}

/**
 * Filtres OpenAPI de `GET /v1/organizations/:organizationId/grants`.
 */
export class ListAccessGrantsQueryDto {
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
      "Filtrer par membership. Utile pour afficher tous les rôles d'un " +
      'membre donné.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  membershipId?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par rôle.',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID()
  roleId?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par statut (actifs ou révoqués).',
    enum: GRANT_STATUSES,
    example: 'active',
  })
  @IsOptional()
  @IsIn(GRANT_STATUSES)
  status?: GrantStatus;
  @ApiPropertyOptional({
    description: 'Rechercher un membre par nom, e-mail ou identifiant.',
    minLength: 1,
    maxLength: 120,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  memberSearch?: string;
}

/**
 * Réponse paginée de `GET /v1/organizations/:organizationId/grants`.
 */
export class ListAccessGrantsResponseDto {
  @ApiProperty({
    description: 'Liste des grants de la page courante.',
    type: [AccessGrantResponse],
  })
  items!: AccessGrantResponse[];

  /**
   * Curseur opaque de la page suivante. `null` indique qu’il n’y a plus
   * de page à parcourir.
   */
  @ApiProperty({
    description: 'Curseur opaques pour la page suivante, ou `null`.',
    nullable: true,
    type: String,
    format: 'uuid',
  })
  nextCursor!: string | null;
}

/** Page de grants plateforme enrichis sans requête N+1 côté navigateur. */
export class PlatformListAccessGrantsResponseDto {
  @ApiProperty({ type: [PlatformAccessGrantResponse] })
  items!: PlatformAccessGrantResponse[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
