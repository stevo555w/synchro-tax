/**
 * Rôle : contrats de lecture des ressources d'organisation pour
 * l'administration plateforme. Chaque liste est limitée à l'organisation
 * indiquée dans le chemin.
 *
 * Dépend de :
 *   - `zod` pour la validation runtime des filtres ;
 *   - `@nestjs/swagger` et `class-validator` pour le contrat OpenAPI ;
 *   - les enums canoniques des DTO de chaque ressource.
 *
 * Utilisé par :
 *   - `./platform.controller.ts` pour les cinq endpoints d'audit par org.
 *
 * Ressources DB touchées : aucune (contrats uniquement).
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

import {
  VERIFICATION_CHECK_TYPES,
  type VerificationCheckType,
} from './verifications/verifications.dto';
import {
  VERIFICATION_SOURCES,
  VERIFICATION_RESULTS,
  type VerificationResult,
  type VerificationSource,
} from './identifiers/identifiers.dto';
import {
  MEMBERSHIP_STATUSES,
  type MembershipStatus,
} from './memberships/memberships.dto';
import {
  INVITATION_KINDS,
  INVITATION_STATUSES,
  type InvitationKind,
  type InvitationStatus,
} from './invitations/invitations.dto';
import {
  FISCAL_YEAR_STATUSES,
  type FiscalYearStatus,
  FiscalYearResponse,
} from './fiscal-years/fiscal-years.dto';
import { IdentifierResponse } from './identifiers/identifiers.dto';
import { MembershipResponse } from './memberships/memberships.dto';
import { InvitationResponse } from './invitations/invitations.dto';
import { VerificationResponse } from './verifications/verifications.dto';
import { OrganizationResponse } from './organizations.dto';

/**
 * Organisation enrichie pour l'annuaire plateforme uniquement.
 * Les réponses standard et la création ne contiennent pas les références jointes.
 */
export class PlatformOrganizationResponseDto extends OrganizationResponse {
  @ApiProperty({ type: String, nullable: true })
  createdByName!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  createdByAvatarUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  closedByName!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  closedByAvatarUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  taxAuthorityName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  taxAuthorityCode!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  taxAuthorityLogoUrl!: string | null;

  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  taxAuthorityWebsiteUrl!: string | null;

  @ApiProperty({ type: String, nullable: true })
  taxCentreName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  taxCentreCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  accountPlanName!: string | null;

  @ApiProperty({ type: String, nullable: true })
  accountPlanCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  accountPlanVersion!: string | null;
}

/** Page complète de l'annuaire plateforme avec références jointes. */
export class PlatformListOrganizationsResponseDto {
  @ApiProperty({ type: [PlatformOrganizationResponseDto] })
  items!: PlatformOrganizationResponseDto[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}

const PLATFORM_ORGANIZATION_LIST_LIMIT = 50;
const PLATFORM_ORGANIZATION_LIST_MAX_LIMIT = 200;

const platformOrganizationListBase = {
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PLATFORM_ORGANIZATION_LIST_MAX_LIMIT)
    .default(PLATFORM_ORGANIZATION_LIST_LIMIT),
  cursor: z.string().min(1).max(512).optional(),
};

/** Filtres de recherche des organisations actives pour les sélecteurs plateforme. */
export const PlatformListOrganizationOptionsQuerySchema = z
  .object({
    limit: platformOrganizationListBase.limit,
    cursor: platformOrganizationListBase.cursor,
    q: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

/** Type inféré des paramètres de recherche d'options organisationnelles. */
export type PlatformListOrganizationOptionsQuery = z.infer<
  typeof PlatformListOrganizationOptionsQuerySchema
>;

/** Paramètres OpenAPI du sélecteur d'organisations plateforme. */
export class PlatformListOrganizationOptionsQueryDto {
  @ApiPropertyOptional({
    description: 'Nombre maximum de résultats par page (1–200).',
    minimum: 1,
    maximum: PLATFORM_ORGANIZATION_LIST_MAX_LIMIT,
    default: PLATFORM_ORGANIZATION_LIST_LIMIT,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(PLATFORM_ORGANIZATION_LIST_MAX_LIMIT)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur keyset opaque de la page précédente.',
    maxLength: 512,
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    description: "Recherche dans les noms et la description de l'organisation.",
    minLength: 1,
    maxLength: 120,
  })
  @IsOptional()
  @IsString()
  q?: string;
}

/** Option minimale retournée aux sélecteurs plateforme. */
export class PlatformOrganizationOptionResponseDto {
  @ApiProperty({ description: 'UUID de l’organisation.', format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Dénomination légale de l’organisation.' })
  legalName!: string;

  @ApiPropertyOptional({
    description: 'Enseigne de l’organisation, si elle est renseignée.',
    nullable: true,
  })
  tradeName!: string | null;
}

/** Page de résultats légère du sélecteur d'organisations plateforme. */
export class PlatformListOrganizationOptionsResponseDto {
  @ApiProperty({
    description: 'Organisations actives correspondantes à la recherche.',
    type: [PlatformOrganizationOptionResponseDto],
  })
  items!: PlatformOrganizationOptionResponseDto[];

  @ApiProperty({
    description: 'Curseur keyset de la page suivante, ou null.',
    nullable: true,
    type: String,
  })
  nextCursor!: string | null;
}

/** Filtres partagés et limites des listes plateforme scoppées par organisation. */
export class PlatformOrganizationListQueryDto {
  @ApiPropertyOptional({
    description: 'Nombre maximum de résultats par page (1–200).',
    minimum: 1,
    maximum: PLATFORM_ORGANIZATION_LIST_MAX_LIMIT,
    default: PLATFORM_ORGANIZATION_LIST_LIMIT,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(PLATFORM_ORGANIZATION_LIST_MAX_LIMIT)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur keyset opaque de la page précédente.',
    maxLength: 512,
  })
  @IsOptional()
  @IsString()
  cursor?: string;
}

/** Filtres de la liste des rôles personnalisés d'une organisation. */
export const PlatformListOrganizationRolesQuerySchema = z
  .object({
    ...platformOrganizationListBase,
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export type PlatformListOrganizationRolesQuery = z.infer<
  typeof PlatformListOrganizationRolesQuerySchema
>;

/** Query OpenAPI des rôles personnalisés par organisation. */
export class PlatformListOrganizationRolesQueryDto extends PlatformOrganizationListQueryDto {
  @ApiPropertyOptional({
    description: 'Recherche dans le code ou le libellé du rôle.',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  q?: string;
}

/** Filtres de l'historique des vérifications d'une organisation. */
export const PlatformListOrganizationVerificationsQuerySchema = z
  .object({
    ...platformOrganizationListBase,
    checkType: z.enum(VERIFICATION_CHECK_TYPES).optional(),
    result: z.enum(VERIFICATION_RESULTS).optional(),
    source: z.enum(VERIFICATION_SOURCES).optional(),
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export type PlatformListOrganizationVerificationsQuery = z.infer<
  typeof PlatformListOrganizationVerificationsQuerySchema
>;

/** Query OpenAPI des vérifications par organisation. */
export class PlatformListOrganizationVerificationsQueryDto extends PlatformOrganizationListQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer par type de contrôle.',
    enum: VERIFICATION_CHECK_TYPES,
  })
  @IsOptional()
  @IsIn(VERIFICATION_CHECK_TYPES)
  checkType?: VerificationCheckType;

  @ApiPropertyOptional({
    description: 'Filtrer par résultat du contrôle.',
    enum: VERIFICATION_RESULTS,
  })
  @IsOptional()
  @IsIn(VERIFICATION_RESULTS)
  result?: VerificationResult;

  @ApiPropertyOptional({
    description: 'Filtrer par origine du contrôle.',
    enum: VERIFICATION_SOURCES,
  })
  @IsOptional()
  @IsIn(VERIFICATION_SOURCES)
  source?: VerificationSource;

  @ApiPropertyOptional({
    description: 'Rechercher dans le type, la source ou la référence externe.',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

/** Filtres des identifiants officiels d'une organisation. */
export const PlatformListOrganizationIdentifiersQuerySchema = z
  .object({
    ...platformOrganizationListBase,
    schemeCode: z.string().trim().min(1).max(60).optional(),
    result: z.enum(VERIFICATION_RESULTS).optional(),
    q: z.string().trim().min(1).max(100).optional(),
    activeOnly: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((value) => value === true || value === 'true')
      .default(false),
  })
  .strict();

export type PlatformListOrganizationIdentifiersQuery = z.infer<
  typeof PlatformListOrganizationIdentifiersQuerySchema
>;

/** Query OpenAPI des identifiants par organisation. */
export class PlatformListOrganizationIdentifiersQueryDto extends PlatformOrganizationListQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer par code de schéma.',
    maxLength: 60,
  })
  @IsOptional()
  @IsString()
  schemeCode?: string;

  @ApiPropertyOptional({
    description: 'Filtrer par résultat de vérification.',
    enum: VERIFICATION_RESULTS,
  })
  @IsOptional()
  @IsIn(VERIFICATION_RESULTS)
  result?: VerificationResult;

  @ApiPropertyOptional({
    description: 'Rechercher dans le schéma ou la valeur de l’identifiant.',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    description:
      'true = identifiants actifs uniquement; défaut false pour inclure l’historique.',
    enum: ['true', 'false'],
    default: 'false',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  activeOnly?: string;
}

/** Filtres des appartenances d'une organisation. */
export const PlatformListOrganizationMembershipsQuerySchema = z
  .object({
    ...platformOrganizationListBase,
    status: z.enum(MEMBERSHIP_STATUSES).optional(),
    memberSearch: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export type PlatformListOrganizationMembershipsQuery = z.infer<
  typeof PlatformListOrganizationMembershipsQuerySchema
>;

/** Query OpenAPI des memberships par organisation. */
export class PlatformListOrganizationMembershipsQueryDto extends PlatformOrganizationListQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer par statut; absent = actifs, suspendus et révoqués.',
    enum: MEMBERSHIP_STATUSES,
  })
  @IsOptional()
  @IsIn(MEMBERSHIP_STATUSES)
  status?: MembershipStatus;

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

/** Filtres des invitations émises par une organisation. */
export const PlatformListOrganizationInvitationsQuerySchema = z
  .object({
    ...platformOrganizationListBase,
    kind: z.enum(INVITATION_KINDS).optional(),
    status: z.enum(INVITATION_STATUSES).optional(),
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export type PlatformListOrganizationInvitationsQuery = z.infer<
  typeof PlatformListOrganizationInvitationsQuerySchema
>;

/** Query OpenAPI des invitations par organisation. */
export class PlatformListOrganizationInvitationsQueryDto extends PlatformOrganizationListQueryDto {
  @ApiPropertyOptional({
    description: "Filtrer par nature d'invitation.",
    enum: INVITATION_KINDS,
  })
  @IsOptional()
  @IsIn(INVITATION_KINDS)
  kind?: InvitationKind;

  @ApiPropertyOptional({
    description: 'Filtrer par statut calculé.',
    enum: INVITATION_STATUSES,
  })
  @IsOptional()
  @IsIn(INVITATION_STATUSES)
  status?: InvitationStatus;

  @ApiPropertyOptional({
    description: 'Rechercher dans le contact de l’invité ou le code du rôle.',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

/** Filtres des exercices fiscaux d'une organisation. */
export const PlatformListOrganizationFiscalYearsQuerySchema = z
  .object({
    ...platformOrganizationListBase,
    status: z.enum(FISCAL_YEAR_STATUSES).optional(),
    q: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export type PlatformListOrganizationFiscalYearsQuery = z.infer<
  typeof PlatformListOrganizationFiscalYearsQuerySchema
>;

/** Query OpenAPI des exercices fiscaux par organisation. */
export class PlatformListOrganizationFiscalYearsQueryDto extends PlatformOrganizationListQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrer par statut; absent = ouverts et clôturés.',
    enum: FISCAL_YEAR_STATUSES,
  })
  @IsOptional()
  @IsIn(FISCAL_YEAR_STATUSES)
  status?: FiscalYearStatus;

  @ApiPropertyOptional({
    description: 'Rechercher dans le libellé de l’exercice fiscal.',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

/**
 * Vérification enrichie avec le nom lisible de l'organisation propriétaire.
 */
export class PlatformVerificationResponse extends VerificationResponse {
  @ApiProperty({
    description:
      "Nom légal ou commercial de l'organisation propriétaire, selon disponibilité.",
  })
  organizationName!: string;
}

/** Page de vérifications pour l'audit inter-organisations. */
export class PlatformListVerificationsResponseDto {
  @ApiProperty({
    description:
      'Vérifications de la page courante, avec contexte organisation.',
    type: [PlatformVerificationResponse],
  })
  items!: PlatformVerificationResponse[];

  @ApiProperty({
    description: 'Curseur keyset opaque de la page suivante, ou null.',
    nullable: true,
    type: String,
  })
  nextCursor!: string | null;
}

/** Identifiant enrichi avec le nom lisible de l'organisation propriétaire. */
export class PlatformIdentifierResponse extends IdentifierResponse {
  @ApiProperty({
    description: "Nom légal ou commercial de l'organisation propriétaire.",
  })
  organizationName!: string;
}

/** Page d'identifiants pour l'audit inter-organisations. */
export class PlatformListIdentifiersResponseDto {
  @ApiProperty({
    description:
      'Identifiants de la page courante, avec contexte organisation.',
    type: [PlatformIdentifierResponse],
  })
  items!: PlatformIdentifierResponse[];

  @ApiProperty({
    description: 'Curseur keyset opaque de la page suivante, ou null.',
    nullable: true,
    type: String,
  })
  nextCursor!: string | null;
}

/** Rôle actuellement effectif pour le membre dans cette organisation. */
export class PlatformMembershipRoleResponse {
  @ApiProperty({ description: 'Code du rôle attribué.' })
  roleCode!: string;

  @ApiProperty({ description: 'Libellé du rôle attribué.' })
  roleLabel!: string;
}

/** Membership enrichi avec les références lisibles de son organisation et de ses rôles. */
export class PlatformMembershipResponse extends MembershipResponse {
  @ApiProperty({
    description: "Nom légal ou commercial de l'organisation propriétaire.",
  })
  organizationName!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      "Autre nom connu de l'organisation, lorsqu'il diffère du nom affiché.",
  })
  organizationSecondaryName!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: "URL du logo de l'organisation.",
  })
  organizationLogoUrl!: string | null;

  @ApiProperty({
    type: () => [PlatformMembershipRoleResponse],
    description:
      "Rôles actuellement effectifs pour ce membre dans l'organisation.",
  })
  organizationRoles!: PlatformMembershipRoleResponse[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Nom complet du membre, résolu côté serveur.',
  })
  userFullName!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Avatar du membre, résolu côté serveur.',
  })
  userAvatarUrl!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Adresse e-mail du membre, résolue côté serveur.',
  })
  userEmail!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Nom complet de l’utilisateur ayant révoqué le membership.',
  })
  revokerFullName!: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Avatar de l’utilisateur ayant révoqué le membership.',
  })
  revokerAvatarUrl!: string | null;
}

/** Page de memberships pour l'audit inter-organisations. */
export class PlatformListMembershipsResponseDto {
  @ApiProperty({
    description: 'Memberships de la page courante, avec contexte organisation.',
    type: [PlatformMembershipResponse],
  })
  items!: PlatformMembershipResponse[];

  @ApiProperty({
    description: 'Curseur keyset opaque de la page suivante, ou null.',
    nullable: true,
    type: String,
  })
  nextCursor!: string | null;
}

/** Invitation enrichie avec contexte organisation et statut calculé en base. */
export class PlatformInvitationResponse extends InvitationResponse {
  @ApiProperty({
    description: "Nom légal ou commercial de l'organisation propriétaire.",
  })
  organizationName!: string;

  @ApiProperty({
    description:
      'Statut calculé à la lecture depuis accepted_at, revoked_at et expires_at.',
    enum: INVITATION_STATUSES,
  })
  status!: InvitationStatus;
}

/** Page d'invitations pour l'audit inter-organisations. */
export class PlatformListInvitationsResponseDto {
  @ApiProperty({
    description: 'Invitations de la page courante, sans hash de jeton.',
    type: [PlatformInvitationResponse],
  })
  items!: PlatformInvitationResponse[];

  @ApiProperty({
    description: 'Curseur keyset opaque de la page suivante, ou null.',
    nullable: true,
    type: String,
  })
  nextCursor!: string | null;
}

/** Exercice enrichi avec le nom lisible de l'organisation propriétaire. */
export class PlatformFiscalYearResponse extends FiscalYearResponse {
  @ApiProperty({
    description: "Nom légal ou commercial de l'organisation propriétaire.",
  })
  organizationName!: string;
}

/** Page d'exercices fiscaux pour l'audit inter-organisations. */
export class PlatformListFiscalYearsResponseDto {
  @ApiProperty({
    description:
      'Exercices fiscaux de la page courante, avec contexte organisation.',
    type: [PlatformFiscalYearResponse],
  })
  items!: PlatformFiscalYearResponse[];

  @ApiProperty({
    description: 'Curseur keyset opaque de la page suivante, ou null.',
    nullable: true,
    type: String,
  })
  nextCursor!: string | null;
}
