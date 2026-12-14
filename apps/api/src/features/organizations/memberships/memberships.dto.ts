/**
 * Rôle : Schémas Zod + classes OpenAPI de `organization_memberships` —
 * appartenance d'un utilisateur à une organisation (UC-08). **Une ligne
 * par couple (organization_id, user_id)** : l'historique de statut vit
 * dans `audit_events`, pas dans des lignes multiples.
 *
 * ⚠️ **Ce fichier ne contient AUCUN schéma de création**. La création
 *    passe exclusivement par `InviteMemberUseCase` + `AcceptInvitationUseCase`
 *    (Vague 4). Un `POST /memberships` direct contournerait le flux
 *    d'invitation (consentement RGPD absent, jeton non tracé, pas
 *    d'audit `invitation.accepted`).
 *
 * ⚠️ **Transitions de statut** (contrôlées par le service, PAS par la
 *    table — `organization_memberships` n'a pas de trigger
 *    `enforce_state_transition`) :
 *
 *      active    → suspended  (admin suspend, réversible)
 *      active    → revoked    (via `RevokeAccessUseCase` — terminal)
 *      suspended → active     (réactivation admin)
 *      suspended → revoked    (terminal)
 *      revoked   → ∅          (terminal — pas de résurrection)
 *
 * ⚠️ **Le dernier `org_owner` ne peut pas être révoqué** — le trigger
 *    `organization_memberships_keep_owner` (migration 0003) l'impose en
 *    base ; le service renvoie un 409 clair avant l'UPDATE.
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

import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES (enum PostgreSQL)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Enum `membership_status` (migration 0003).
 *
 * - `active` : membre actif, accès complet selon les `access_grants`.
 * - `suspended` : temporairement suspendu (impayé, congé, etc.). Réversible.
 * - `revoked` : **terminal** — le membre ne peut plus être réactivé
 *   (il faut une nouvelle invitation).
 */
export const MEMBERSHIP_STATUSES = ['active', 'suspended', 'revoked'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

/**
 * Statuts acceptés par `UpdateMembershipStatusSchema` — sous-ensemble
 * restreint du précédent (on ne « crée » jamais un membership en `revoked`
 * via un PATCH, mais c'est un état cible valide).
 */
export const MEMBERSHIP_STATUS_TARGETS = [
  'active',
  'suspended',
  'revoked',
] as const;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps de `PATCH /v1/organizations/:organizationId/memberships/:id/status`.
 *
 * Bascule le statut d'un membership existant. Une seule transition par
 * requête — les transitions multiples (`active → suspended → revoked`)
 * nécessitent deux appels.
 *
 * ⚠️ **`status='revoked'` exige `reason`** non null — le motif est
 *    journalisé dans `audit_events.metadata` (via
 *    `AuditInterceptor`) et complète `revoked_at` / `revoked_by` en
 *    base.
 */
export const UpdateMembershipStatusSchema = z
  .object({
    status: z.enum(MEMBERSHIP_STATUS_TARGETS),
    reason: z.string().trim().min(3).max(200).optional(),
  })
  .strict()
  .refine((d) => d.status !== 'revoked' || Boolean(d.reason), {
    message: '`reason` requis pour révoquer un membership',
    path: ['reason'],
  });

export type UpdateMembershipStatusDto = z.infer<
  typeof UpdateMembershipStatusSchema
>;

/**
 * Filtre de `GET /v1/organizations/:organizationId/memberships`.
 *
 * Par défaut, liste **tous** les memberships de l'org (actifs,
 * suspendus, révoqués). Passer `status=active` pour ne voir que les
 * actifs.
 */
export const ListMembershipsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.uuid().optional(),
    status: z.enum(MEMBERSHIP_STATUSES).optional(),
  })
  .strict();

export type ListMembershipsQuery = z.infer<typeof ListMembershipsQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — RÉPONSES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Réponse d'un membership d'organisation.
 *
 * ⚠️ Le champ `permissions` n'est PAS inclus ici — les permissions
 *    effectives sont exposées séparément par
 *    `GET /v1/me/permissions` (via `v_user_effective_permissions`),
 *    car elles dépendent des `access_grants` (multi-rôle) et pas
 *    seulement du membership.
 */
export class MembershipResponse {
  @ApiProperty({
    description: 'UUID du membership.',
    format: 'uuid',
  })
  id!: string;

  @ApiProperty({
    description: "UUID de l'organisation.",
    format: 'uuid',
  })
  organizationId!: string;

  @ApiProperty({
    description: "UUID de l'utilisateur membre.",
    format: 'uuid',
  })
  userId!: string;

  @ApiProperty({
    description: 'Statut du membership.',
    enum: MEMBERSHIP_STATUSES,
    example: 'active',
  })
  status!: MembershipStatus;

  @ApiProperty({
    description: "Date d'adhésion (UTC).",
    format: 'date-time',
    example: '2026-01-15T08:00:00.000Z',
  })
  joinedAt!: string;

  /**
   * Date de révocation (non null ssi `status = revoked`).
   */
  @ApiPropertyOptional({
    type: String,
    description: 'Date de révocation (non null ssi `status = revoked`).',
    format: 'date-time',
    nullable: true,
  })
  revokedAt!: string | null;

  /**
   * UUID de l'admin ayant révoqué (non null ssi `status = revoked`).
   */
  @ApiPropertyOptional({
    type: String,
    description:
      "UUID de l'admin ayant révoqué (non null ssi `status = revoked`).",
    format: 'uuid',
    nullable: true,
  })
  revokedBy!: string | null;

  @ApiProperty({
    description: 'Date et heure de création de la ligne (UTC).',
    format: 'date-time',
  })
  createdAt!: string;
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSES OPENAPI — CORPS DE REQUÊTE
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Corps OpenAPI de
 * `PATCH /v1/organizations/:organizationId/memberships/:id/status`.
 */
export class UpdateMembershipStatusRequest {
  @ApiProperty({
    description:
      'Nouveau statut. `revoked` est **terminal** — irréversible. ' +
      'Transitions valides : active↔suspended, active→revoked, ' +
      'suspended→revoked.',
    enum: MEMBERSHIP_STATUS_TARGETS,
    example: 'suspended',
  })
  @IsIn(MEMBERSHIP_STATUS_TARGETS)
  status!: (typeof MEMBERSHIP_STATUS_TARGETS)[number];

  @ApiPropertyOptional({
    description:
      'Motif de la transition (obligatoire si `status=revoked`). ' +
      '3 à 200 caractères. Journalisé dans `audit_events.metadata`.',
    minLength: 3,
    maxLength: 200,
    example: 'Retard de paiement > 60 jours',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

/**
 * Filtres OpenAPI de `GET /v1/organizations/:organizationId/memberships`.
 */
export class ListMembershipsQueryDto {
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
      'Filtrer par statut. Absent = tous les memberships (y compris révoqués).',
    enum: MEMBERSHIP_STATUSES,
    example: 'active',
  })
  @IsOptional()
  @IsIn(MEMBERSHIP_STATUSES)
  status?: MembershipStatus;
}

/**
 * Réponse paginée de `GET /v1/organizations/:organizationId/memberships`.
 */
export class ListMembershipsResponseDto {
  @ApiProperty({
    description: 'Liste des memberships de la page courante.',
    type: [MembershipResponse],
  })
  items!: MembershipResponse[];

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
