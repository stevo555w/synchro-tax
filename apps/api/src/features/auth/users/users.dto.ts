/**
 * Rôle : Schémas Zod (validation runtime) + DTO class-validator
 * (`@ApiProperty` pour OpenAPI) de la table `users`. Aucune logique
 * métier — les CHECK de la base restent la référence, ces schémas
 * refusent plus tôt et documentent l'API.
 *
 * Dépend de :
 *   - `zod` (validation runtime — source unique de vérité)
 *   - `@nestjs/swagger` (ApiProperty pour OpenAPI)
 *   - `class-validator` (validation déclarative pour @ApiBody)
 *
 * Ressources DB touchées : AUCUNE (ce fichier ne fait pas de SQL).
 *
 * À respecter :
 *   - **Zod est la source de vérité.** Les classes class-validator ne
 *     servent qu'à documenter OpenAPI (`@ApiBody({ type: ... })`).
 *     Les pipes `ZodValidationPipe` valident réellement avec Zod.
 *   - Ne JAMAIS exposer dans les schémas d'écriture : `id`,
 *     `password_hash`, `created_at`, `updated_at`, `email_verified_at`,
 *     `phone_verified_at`, `failed_login_count`, `locked_until`,
 *     `last_login_at`, `anonymized_at`, `identity_provider`,
 *     `identity_subject` — ces colonnes sont gérées par le serveur.
 *   - `locale` respecte `^[a-z]{2,3}$` (contrainte `locales_code_check`).
 *   - `email` DOIT être en minuscules (contrainte `users_email_check`).
 *   - `phone_e164` DOIT respecter E.164 (contrainte `users_phone_e164_check`).
 *   - `status` n'est PAS modifiable via `UpdateUserSchema` — il existe
 *     un endpoint dédié (`POST /:id/status`) qui applique les
 *     transitions validées par le service.
 *
 * Migrations d'origine : 0002_identity, 0013_cemac_multicountry
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

import { PLATFORM_ROLE_CODES } from '../../access/roles/roles.dto';

// ══════════════════════════════════════════════════════════════════════════════
// CONSTANTES PARTAGÉES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Énumération `user_status` — alignée sur `CREATE TYPE user_status`
 * (migration 0001). Toute évolution du type doit être répercutée ici.
 */
export const USER_STATUSES = [
  'pending_verification',
  'active',
  'locked',
  'disabled',
  'anonymized',
] as const;

export type UserStatus = (typeof USER_STATUSES)[number];

/**
 * Statuts vers lesquels un administrateur peut transiter via l'endpoint
 * `POST /v1/platform/users/:id/status`. `pending_verification` est exclu
 * (c'est l'état initial après inscription, jamais une cible admin) ;
 * `anonymized` a son propre endpoint dédié (`POST /:id/anonymize`).
 */
export const ADMIN_STATUS_TARGETS = ['active', 'locked', 'disabled'] as const;

export type AdminStatusTarget = (typeof ADMIN_STATUS_TARGETS)[number];

/**
 * Portées admises par le filtre de rôles de la liste des utilisateurs.
 *
 * `none` désigne un compte sans attribution plateforme ni grant
 * d'organisation actuellement effectif.
 */
export const USER_ROLE_SCOPE_FILTERS = [
  'platform',
  'organization',
  'none',
] as const;

/** Portée sélectionnable dans le filtre des rôles des utilisateurs. */
export type UserRoleScopeFilter = (typeof USER_ROLE_SCOPE_FILTERS)[number];

/** Regex code locale (alignée `locales_code_check`). */
const LOCALE_REGEX = /^[a-z]{2,3}$/;

// ══════════════════════════════════════════════════════════════════════════════
// SCHÉMAS ZOD (source unique de vérité)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Schéma de mise à jour d'un utilisateur (self-service via
 * `PATCH /v1/me`).
 *
 * ⚠️ **`email` et `phoneE164` NE SONT PLUS modifiables ici** — depuis
 *    la refonte "contact change sécurisé", le changement de contact
 *    passe par un flow de vérification dédié :
 *      `POST /v1/me/contact-change/request` (étape 1)
 *      `POST /v1/me/contact-change/verify` (étape 2)
 *      `POST /v1/auth/contact-change/cancel` (annulation via lien mail)
 *
 *    **Raison** — un attaquant avec un session token volé (XSS,
 *    malware, device oublié) pouvait changer l'email/phone SANS
 *    confirmation, verrouillant l'utilisateur légitime hors de son
 *    compte. Le nouveau flow exige :
 *      1. `currentPassword` (si le compte en a un) ;
 *      2. une demande de livraison du code au NOUVEAU contact
 *         (email → `email-change-verify.html` / SMS via gateway) ;
 *      3. un mail de notification à l'ANCIEN contact (avec lien
 *         d'annulation, `email-change-notify.html` /
 *         `phone-change-notify.html`).
 *
 * ⚠️ **Breaking change API** — un `PATCH /v1/me` contenant `email` ou
 *    `phoneE164` est rejeté 400 (`unrecognized key`). Le frontend
 *    DOIT migrer vers les nouveaux endpoints. **Coordination
 *    obligatoire** — cf. section "Avant Phase B".
 *
 * ⚠️ **Champs restants** — `fullName` (nom affiché) et `locale`
 *    (langue des emails/notifications). Ces champs ne sont PAS
 *    critiques pour la sécurité — pas besoin de vérification.
 *    Un attaquant qui les change cause un désagrément cosmétique,
 *    pas une prise de contrôle.
 */
export const UpdateUserSchema = z
  .object({
    fullName: z.string().trim().min(2).max(200).optional(),
    locale: z.string().regex(LOCALE_REGEX).optional(),
  })
  .strict();

export type UpdateUserDto = z.infer<typeof UpdateUserSchema>;

/**
 * Schéma de changement de statut (admin).
 *
 * Seules les transitions autorisées par le service sont acceptées. Le
 * service vérifie `user.status` actuel avant d'appliquer (`active` →
 * `locked` ok, `anonymized` → `locked` refusé, etc.).
 */
export const ChangeUserStatusSchema = z
  .object({
    status: z.enum(ADMIN_STATUS_TARGETS),
    reason: z.string().trim().min(3).max(500).optional(),
  })
  .strict();

export type ChangeUserStatusDto = z.infer<typeof ChangeUserStatusSchema>;

/**
 * Schéma d'anonymisation (RGPD / droit à l'effacement).
 *
 * ⚠️ Irréversible. Efface `email`, `phone_e164`, `password_hash`,
 *    `identity_provider`, `identity_subject` et passe le statut à
 *    `anonymized` (contrainte `users_anonymized_is_cleared`).
 */
export const AnonymizeUserSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(10, 'Motif obligatoire (≥ 10 caractères, journalisé)')
      .max(500),
  })
  .strict();

export type AnonymizeUserDto = z.infer<typeof AnonymizeUserSchema>;

/**
 * Schéma de liste paginée (admin).
 *
 * Filtres :
 *   - `status`          — égalité sur user_status
 *   - `roleCode`        — code de rôle actif, ou `none` si aucun rôle
 *   - `roleScopeKind`   — attribution plateforme, grant d'organisation,
 *                         ou absence de rôle effectif
 *   - `search`          — ILIKE sur full_name/email/phone (trigram)
 *   - `hasEmail`        — email IS NOT NULL
 *   - `hasPhone`        — phone_e164 IS NOT NULL
 *   - `emailVerified`   — email present and verification state matches
 *   - `phoneVerified`   — phone present and verification state matches
 *   - `locale`          — égalité
 *   - `createdAfter` / `createdBefore` — range timestamptz
 *   - `cursor` / `limit` — pagination keyset (created_at, id)
 *
 * ⚠️ `search` est lent sur de gros volumes (pas d'index trigram sur
 *    `users`). Pour un admin B2B < 100 k users, acceptable.
 */
export const ListUsersQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
    status: z.enum(USER_STATUSES).optional(),
    roleCode: z
      .union([z.string().trim().min(1).max(100), z.literal('none')])
      .optional(),
    roleScopeKind: z.enum(USER_ROLE_SCOPE_FILTERS).optional(),
    search: z.string().trim().min(1).max(200).optional(),
    hasEmail: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    hasPhone: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    emailVerified: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    phoneVerified: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .optional(),
    locale: z.string().regex(LOCALE_REGEX).optional(),
    createdAfter: z.iso.datetime().optional(),
    createdBefore: z.iso.datetime().optional(),
  })
  .strict();

export type ListUsersQuery = z.infer<typeof ListUsersQuerySchema>;

/** Code d'un rôle attribuable au niveau global du compte. */
export type PlatformRoleCode = (typeof PLATFORM_ROLE_CODES)[number];

// ══════════════════════════════════════════════════════════════════════════════
// CLASS-VALIDATOR DTOs (uniquement pour OpenAPI)
// ══════════════════════════════════════════════════════════════════════════════
//
// ⚠️ Ces classes NE SONT PAS utilisées pour la validation runtime. Le
// `ZodValidationPipe` valide avec les schémas Zod ci-dessus. Les classes
// n'existent que pour `@ApiBody({ type: ... })` et la génération OpenAPI.

/**
 * Corps de `PATCH /v1/platform/users/:id` (et `PATCH /v1/me` pour les
 * champs self).
 *
 * ⚠️ **`email` et `phoneE164` retirés** — le changement de contact
 * passe par `/v1/me/contact-change/request` (vérification en 2
 * étapes). Voir `RequestContactChangeSchema` dans `auth.dto.ts`.
 *
 * Représentation OpenAPI uniquement — voir `UpdateUserSchema` pour la
 * validation réelle.
 */
export class UpdateUserRequest {
  @ApiPropertyOptional({
    description: 'Nom complet (2 à 200 caractères, espaces superflus retirés).',
    example: 'Amina Fotso',
    minLength: 2,
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  fullName?: string;

  @ApiPropertyOptional({
    description:
      'Code langue ISO 639 (2–3 lettres, doit exister dans `locales`).',
    example: 'fr',
    pattern: '^[a-z]{2,3}$',
  })
  @IsOptional()
  @IsString()
  @Matches(LOCALE_REGEX)
  locale?: string;
}

/**
 * Corps de `POST /v1/platform/users/:id/status`.
 */
export class ChangeUserStatusRequest {
  @ApiProperty({
    description:
      'Statut cible. Les transitions sont validées par le service ' +
      '(`active` ↔ `locked`/`disabled`, pas de retour depuis `anonymized`).',
    enum: ADMIN_STATUS_TARGETS,
    example: 'locked',
  })
  @IsEnum(ADMIN_STATUS_TARGETS)
  status!: AdminStatusTarget;

  @ApiPropertyOptional({
    description: 'Motif journalisé dans `audit_events`.',
    example: 'Compte compromis (ticket SUP-1042).',
    minLength: 3,
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason?: string;
}

/**
 * Corps de `POST /v1/platform/users/:id/anonymize`.
 */
export class AnonymizeUserRequest {
  @ApiProperty({
    description:
      'Motif de l’effacement (RGPD / demande explicite). Journalisé dans ' +
      '`audit_events`.',
    example: 'Demande RGPD #DR-2026-001 (droit à l’effacement).',
    minLength: 10,
    maxLength: 500,
  })
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  reason!: string;
}

/**
 * Réponse publique d'un utilisateur.
 *
 * ⚠️ Ne contient AUCUN champ sensible : pas de `password_hash`, pas de
 * `failed_login_count`, pas de `locked_until`, pas de `identity_provider`/
 * `identity_subject`.
 */
export class UserResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Amina Fotso' })
  fullName!: string;

  /**
   * Adresse e-mail de l’utilisateur. `null` si le compte a été créé uniquement avec un numéro de
   * téléphone.
   */
  @ApiProperty({
    description:
      'Adresse e-mail de l’utilisateur. `null` si le compte a été créé uniquement avec un numéro de téléphone.',
    type: String,
    nullable: true,
    format: 'email',
  })
  email!: string | null;

  /** URL de l’avatar de l’utilisateur. `null` si aucun avatar n’a été défini. */
  @ApiProperty({
    description:
      'URL de l’avatar de l’utilisateur. `null` si aucun avatar n’a été défini.',
    type: String,
    nullable: true,
    format: 'uri',
  })
  avatarUrl!: string | null;

  /**
   * Date et heure de vérification de l’adresse e-mail (UTC). `null` si aucune adresse e-mail n’a été
   * vérifiée.
   */
  @ApiProperty({
    description:
      'Date et heure de vérification de l’adresse e-mail (UTC). `null` si aucune adresse e-mail n’a été vérifiée.',
    type: String,
    nullable: true,
    format: 'date-time',
  })
  emailVerifiedAt!: string | null;

  /**
   * Numéro de téléphone de l’utilisateur au format E.164. `null` si le compte a été créé uniquement avec
   * une adresse e-mail.
   */
  @ApiProperty({
    description:
      'Numéro de téléphone de l’utilisateur au format E.164. `null` si le compte a été créé uniquement avec une adresse e-mail.',
    type: String,
    nullable: true,
    example: '+237655000000',
  })
  phoneE164!: string | null;

  /**
   * Date et heure de vérification du numéro de téléphone (UTC). `null` si aucun numéro n’a été vérifié.
   */
  @ApiProperty({
    description:
      'Date et heure de vérification du numéro de téléphone (UTC). `null` si aucun numéro n’a été vérifié.',
    type: String,
    nullable: true,
    format: 'date-time',
  })
  phoneVerifiedAt!: string | null;

  @ApiProperty({ enum: USER_STATUSES })
  status!: UserStatus;

  @ApiProperty({ example: 'fr' })
  locale!: string;

  /**
   * Date et heure de la dernière connexion réussie (UTC). `null` si l’utilisateur ne s’est jamais
   * connecté.
   */
  @ApiProperty({
    description:
      'Date et heure de la dernière connexion réussie (UTC). `null` si l’utilisateur ne s’est jamais connecté.',
    type: String,
    nullable: true,
    format: 'date-time',
  })
  lastLoginAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  /**
   * Date et heure de l’anonymisation RGPD (UTC). `null` tant que le compte n’a pas été anonymisé.
   */
  @ApiProperty({
    description:
      'Date et heure de l’anonymisation RGPD (UTC). `null` tant que le compte n’a pas été anonymisé.',
    type: String,
    nullable: true,
    format: 'date-time',
  })
  anonymizedAt!: string | null;
}

/**
 * Ligne retournée exclusivement par la liste administrative des comptes,
 * enrichie des rôles actuellement effectifs dans les deux scopes.
 */
export class PlatformUserListItemResponse extends UserResponse {
  @ApiProperty({
    description: 'Codes des rôles globaux actuellement attribués au compte.',
    type: [String],
    enum: PLATFORM_ROLE_CODES,
  })
  platformRoles!: PlatformRoleCode[];

  @ApiProperty({
    description:
      'Rôles actuellement accordés par les grants effectifs des organisations ' +
      'auxquelles le compte appartient.',
    type: () => [PlatformOrganizationRoleResponse],
  })
  organizationRoles!: PlatformOrganizationRoleResponse[];
}

/**
 * Fiche d'administration d'un utilisateur, avec ses rôles plateforme et
 * organisation actuellement effectifs.
 */
export class PlatformUserDetailResponse extends UserResponse {
  @ApiProperty({
    description: 'Codes des rôles globaux actuellement attribués au compte.',
    type: [String],
    enum: PLATFORM_ROLE_CODES,
  })
  platformRoles!: PlatformRoleCode[];

  @ApiProperty({
    description:
      'Rôles actuellement accordés par les grants effectifs des organisations ' +
      'auxquelles le compte appartient.',
    type: () => [PlatformOrganizationRoleResponse],
  })
  organizationRoles!: PlatformOrganizationRoleResponse[];
}

/**
 * Rôle d'organisation actuellement effectif sur le compte.
 *
 * Le rôle est associé au nom de l'organisation pour ne jamais confondre
 * des codes identiques provenant de tenants différents.
 */
export class PlatformOrganizationRoleResponse {
  /** Code métier du rôle. */
  @ApiProperty({ description: 'Code métier du rôle attribué.' })
  roleCode!: string;

  /** Libellé de rôle configuré dans le catalogue. */
  @ApiProperty({ description: 'Libellé du rôle dans le catalogue.' })
  roleLabel!: string;

  /** UUID de l'organisation qui porte le grant. */
  @ApiProperty({
    description: 'UUID de l’organisation concernée.',
    format: 'uuid',
  })
  organizationId!: string;

  /** Nom d'affichage de l'organisation. */
  @ApiProperty({ description: 'Nom d’affichage de l’organisation.' })
  organizationName!: string;
}

/**
 * Description lisible d'une permission accordée par un rôle effectif.
 */
export class UserRolePermissionResponse {
  /** Code stable de la permission. */
  @ApiProperty({ description: 'Code stable de la permission.' })
  code!: string;

  /** Description lisible du droit accordé. */
  @ApiProperty({ description: 'Description lisible du droit accordé.' })
  description!: string;
}

/**
 * Attribution de rôle effective et permissions qu'elle accorde.
 *
 * La source distingue les assignations plateforme des grants associés à
 * un membership d'organisation. Seules les attributions actuellement
 * effectives sont retournées.
 */
export class UserRolePermissionAssignmentResponse {
  /** UUID de la ligne d'attribution ou du grant. */
  @ApiProperty({
    description: 'UUID de l’attribution de rôle.',
    format: 'uuid',
  })
  assignmentId!: string;

  /** Origine du rôle. */
  @ApiProperty({
    description: 'Origine de l’attribution.',
    enum: ['platform', 'organization'],
  })
  source!: 'platform' | 'organization';

  /** UUID du rôle attribué. */
  @ApiProperty({ description: 'UUID du rôle attribué.', format: 'uuid' })
  roleId!: string;

  /** Code métier du rôle attribué. */
  @ApiProperty({ description: 'Code métier du rôle attribué.' })
  roleCode!: string;

  /** Libellé du rôle attribué. */
  @ApiProperty({ description: 'Libellé du rôle attribué.' })
  roleLabel!: string;

  /** UUID du membership pour un grant d'organisation, sinon `null`. */
  @ApiProperty({
    description:
      'UUID du membership concerné; `null` pour une attribution plateforme.',
    type: String,
    format: 'uuid',
    nullable: true,
  })
  membershipId!: string | null;

  /** UUID de l'organisation pour un grant d'organisation, sinon `null`. */
  @ApiProperty({
    description:
      'UUID de l’organisation concernée; `null` pour une attribution plateforme.',
    type: String,
    format: 'uuid',
    nullable: true,
  })
  organizationId!: string | null;

  /** Nom de l'organisation concernée, ou `null` pour une attribution plateforme. */
  @ApiProperty({
    description:
      'Nom de l’organisation concernée; `null` pour une attribution plateforme.',
    type: String,
    nullable: true,
  })
  organizationName!: string | null;

  /** Motif d'attribution plateforme, ou `null` pour un grant d'organisation. */
  @ApiProperty({
    description:
      'Motif d’attribution plateforme; `null` pour un grant d’organisation.',
    type: String,
    nullable: true,
  })
  reason!: string | null;

  /** UUID de la personne ayant accordé le rôle. */
  @ApiProperty({
    description: 'UUID de la personne ayant accordé le rôle.',
    format: 'uuid',
  })
  grantedBy!: string;

  /** Nom affiché de la personne ayant accordé le rôle. */
  @ApiProperty({
    description: 'Nom affiché de la personne ayant accordé le rôle.',
  })
  grantedByFullName!: string;

  /** Date d'attribution du rôle. */
  @ApiProperty({
    description: 'Date et heure d’attribution (UTC).',
    format: 'date-time',
  })
  grantedAt!: string;

  /** Début de période du grant organisationnel, si défini. */
  @ApiProperty({
    description: 'Début de période du grant, `null` si sans limite.',
    type: String,
    format: 'date',
    nullable: true,
  })
  periodFrom!: string | null;

  /** Fin de période du grant organisationnel, si définie. */
  @ApiProperty({
    description: 'Fin de période du grant, `null` si sans limite.',
    type: String,
    format: 'date',
    nullable: true,
  })
  periodTo!: string | null;

  /** Date d'expiration du grant organisationnel, si définie. */
  @ApiProperty({
    description: 'Expiration du grant, `null` si sans limite.',
    type: String,
    format: 'date-time',
    nullable: true,
  })
  validUntil!: string | null;

  /** Permissions et descriptions héritées de ce rôle. */
  @ApiProperty({
    description: 'Permissions héritées du rôle, avec leurs descriptions.',
    type: () => [UserRolePermissionResponse],
  })
  permissions!: UserRolePermissionResponse[];
}

/**
 * Réponse de `GET /v1/platform/users/:id/permissions`.
 */
export class PlatformUserPermissionsResponse {
  /** Attributions effectives et permissions résultantes du compte. */
  @ApiProperty({
    description: 'Attributions de rôle effectives et permissions associées.',
    type: () => [UserRolePermissionAssignmentResponse],
  })
  items!: UserRolePermissionAssignmentResponse[];
}
