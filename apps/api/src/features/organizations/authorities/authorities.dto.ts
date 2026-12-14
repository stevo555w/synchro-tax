/**
 * Contrats runtime et OpenAPI de la ressource relationnelle
 * `organization_authorities`.
 *
 * Une ligne relie une organisation à une administration de référence.
 * Les identifiants officiels et les régimes sont rattachés à cette ligne,
 * afin de conserver leur portée et leur historique par administration.
 *
 * Zod valide les entrées HTTP à l'exécution; les classes décorées
 * décrivent les schémas OpenAPI consommés par le SDK.
 */
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

import {
  CreateIdentifierRequest,
  CreateIdentifierSchema,
  IdentifierResponse,
  VERIFICATION_RESULTS,
} from '../identifiers/identifiers.dto';
import {
  AssignedTaxRegimeSummary,
  CreateOrganizationRegimeAssignmentRequest,
  CreateOrganizationRegimeAssignmentSchema,
  ORGANIZATION_REGIME_ASSIGNMENT_SOURCES,
  type OrganizationRegimeAssignmentPeriod,
  type OrganizationRegimeAssignmentSource,
} from '../../tax/regime-assignments/regime-assignments.dto';
import { TAX_AUTHORITY_KINDS } from '../../reference/tax-authorities/tax-authorities.dto';

/** États possibles d'un rattachement entre organisation et administration. */
export const ORGANIZATION_AUTHORITY_STATUSES = [
  'active',
  'suspended',
  'deregistered',
] as const;
export type OrganizationAuthorityStatus =
  (typeof ORGANIZATION_AUTHORITY_STATUSES)[number];

/** Filtres, recherche et pagination des rattachements administratifs. */
export const ListOrganizationAuthoritiesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().min(1).max(500).optional(),
    status: z.enum(ORGANIZATION_AUTHORITY_STATUSES).optional(),
    kind: z.enum(TAX_AUTHORITY_KINDS).optional(),
    isPrimary: z.enum(['true', 'false']).optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

export type ListOrganizationAuthoritiesQuery = z.infer<
  typeof ListOrganizationAuthoritiesQuerySchema
>;

/** Miroir OpenAPI des filtres de rattachements administratifs. */
export class ListOrganizationAuthoritiesQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur opaque de pagination keyset.',
  })
  cursor?: string;

  @ApiPropertyOptional({ enum: ORGANIZATION_AUTHORITY_STATUSES })
  status?: OrganizationAuthorityStatus;

  @ApiPropertyOptional({ enum: TAX_AUTHORITY_KINDS })
  kind?: (typeof TAX_AUTHORITY_KINDS)[number];

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  isPrimary?: 'true' | 'false';

  @ApiPropertyOptional({
    description:
      "Recherche sur l'administration, son code, son centre, ses identifiants et ses régimes.",
    maxLength: 100,
  })
  q?: string;
}

/** Résumé stable de l'administration liée à l'organisation. */
export class OrganizationAuthorityReference {
  @ApiProperty({ format: 'uuid', description: 'UUID de l’administration.' })
  id!: string;

  @ApiProperty({ description: 'Code de référence de l’administration.' })
  code!: string;

  @ApiProperty({ description: 'Nom officiel de l’administration.' })
  name!: string;

  @ApiProperty({
    description: 'Pays ISO 3166-1 alpha-2 de l’administration.',
    example: 'CM',
  })
  countryCode!: string;

  @ApiProperty({
    enum: TAX_AUTHORITY_KINDS,
    description: 'Nature de l’administration dans le référentiel.',
  })
  kind!: (typeof TAX_AUTHORITY_KINDS)[number];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'URL du logo de l’administration.',
  })
  logoUrl!: string | null;
}

/** Résumé du centre local rattaché à une administration, s'il existe. */
export class OrganizationAuthorityCentre {
  @ApiProperty({ format: 'uuid', description: 'UUID du centre.' })
  id!: string;

  @ApiProperty({ description: 'Code de référence du centre.' })
  code!: string;

  @ApiProperty({ description: 'Nom officiel du centre.' })
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Ville du centre, si elle est renseignée.',
  })
  city!: string | null;
}

/** Résumé retourné avec la fiche d'organisation. */
export class OrganizationAuthoritySummary {
  @ApiProperty({ format: 'uuid', description: 'UUID du rattachement.' })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'UUID de l’organisation propriétaire.',
  })
  organizationId!: string;

  @ApiProperty({
    type: OrganizationAuthorityReference,
    description: 'Administration de référence.',
  })
  authority!: OrganizationAuthorityReference;

  @ApiProperty({
    type: OrganizationAuthorityCentre,
    nullable: true,
    description: 'Centre local rattaché, ou null si aucun centre.',
  })
  centre!: OrganizationAuthorityCentre | null;

  @ApiProperty({
    description: 'Administration principale utilisée par défaut.',
  })
  isPrimary!: boolean;

  @ApiProperty({
    enum: ORGANIZATION_AUTHORITY_STATUSES,
    description: 'État du rattachement administratif.',
  })
  status!: OrganizationAuthorityStatus;

  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Date d’affiliation, ou null si elle est inconnue.',
  })
  registeredAt!: string | null;

  @ApiProperty({
    format: 'date-time',
    description: 'Création du rattachement.',
  })
  createdAt!: string;

  @ApiProperty({ format: 'date-time', description: 'Dernière mise à jour.' })
  updatedAt!: string;
}

/** Résumé d'un identifiant avec sa portée administrative explicite. */
export class OrganizationAuthorityIdentifierSummary {
  @ApiProperty({ format: 'uuid', description: 'UUID de l’identifiant.' })
  id!: string;

  @ApiProperty({ description: 'Code du schéma d’identifiant.' })
  schemeCode!: string;

  @ApiProperty({ description: 'Valeur normalisée de l’identifiant.' })
  value!: string;

  @ApiProperty({
    enum: VERIFICATION_RESULTS,
    enumName: 'IdentifierVerificationResult',
    description: 'Résultat du dernier contrôle de l’identifiant.',
  })
  verificationResult!: IdentifierResponse['verificationResult'];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Source de vérification, si une vérification a eu lieu.',
  })
  verificationSource!: IdentifierResponse['verificationSource'];

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Date de la dernière vérification.',
  })
  verifiedAt!: string | null;

  @ApiProperty({
    description: 'Identifiant principal de cette administration.',
  })
  isPrimary!: boolean;

  @ApiProperty({ description: 'Identifiant encore actif.' })
  active!: boolean;

  @ApiProperty({ format: 'date-time', description: 'Date de création.' })
  createdAt!: string;
}

/** Résumé d'un régime et de sa période pour un rattachement administratif. */
export class OrganizationAuthorityRegimeAssignmentSummary {
  @ApiProperty({ format: 'uuid', description: 'UUID de l’affectation.' })
  id!: string;

  @ApiProperty({
    type: AssignedTaxRegimeSummary,
    description: 'Régime affecté à cette administration.',
  })
  regime!: AssignedTaxRegimeSummary;

  @ApiProperty({
    type: 'object',
    description: 'Période de validité semi-ouverte `[from, to)`.',
    properties: {
      from: { type: 'string', format: 'date' },
      to: { type: 'string', format: 'date', nullable: true },
    },
  })
  validDuring!: OrganizationRegimeAssignmentPeriod;

  @ApiProperty({
    enum: ORGANIZATION_REGIME_ASSIGNMENT_SOURCES,
    description: 'Origine de l’affectation.',
  })
  source!: OrganizationRegimeAssignmentSource;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Utilisateur déclarant, ou null pour une importation.',
  })
  assignedBy!: string | null;

  @ApiProperty({ format: 'date-time', description: 'Date de création.' })
  createdAt!: string;
}

/** Fiche complète d'un rattachement avec ses ressources dépendantes. */
export class OrganizationAuthorityResponse extends OrganizationAuthoritySummary {
  @ApiProperty({
    type: [OrganizationAuthorityIdentifierSummary],
    description: 'Identifiants officiels rattachés à cette administration.',
  })
  identifiers!: OrganizationAuthorityIdentifierSummary[];

  @ApiProperty({
    type: [OrganizationAuthorityRegimeAssignmentSummary],
    description: 'Historique des régimes affectés à cette administration.',
  })
  regimeAssignments!: OrganizationAuthorityRegimeAssignmentSummary[];
}

/** Enveloppe de liste des rattachements administratifs. */
export class ListOrganizationAuthoritiesResponse {
  @ApiProperty({
    type: [OrganizationAuthorityResponse],
    description: 'Rattachements actifs et historiques de l’organisation.',
  })
  items!: OrganizationAuthorityResponse[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Curseur opaque de la page suivante, ou null sur la dernière page.',
  })
  nextCursor!: string | null;
}

/**
 * Données d'une autorité à créer, utilisables aussi dans le payload initial
 * de création d'organisation.
 */
export const CreateOrganizationAuthoritySchema = z
  .object({
    authorityId: z.uuid(),
    centreId: z.uuid().nullable().optional(),
    isPrimary: z.boolean().default(false),
    registeredAt: z.iso.date().nullable().optional(),
    identifiers: z.array(CreateIdentifierSchema).max(50).default([]),
    regimes: z
      .array(CreateOrganizationRegimeAssignmentSchema)
      .max(100)
      .default([]),
  })
  .strict()
  .superRefine((input, ctx) => {
    const primaryIdentifiers = input.identifiers.filter(
      (identifier) => identifier.isPrimary,
    );
    if (primaryIdentifiers.length > 1) {
      ctx.addIssue({
        code: 'custom',
        path: ['identifiers'],
        message:
          'Un seul identifiant peut être principal pour cette administration.',
      });
    }

    const schemes = new Set<string>();
    input.identifiers.forEach((identifier, index) => {
      if (schemes.has(identifier.schemeCode)) {
        ctx.addIssue({
          code: 'custom',
          path: ['identifiers', index, 'schemeCode'],
          message:
            'Un schéma d’identifiant ne peut apparaître qu’une fois par administration.',
        });
      }
      schemes.add(identifier.schemeCode);
    });
  });

/** Données validées d'un rattachement et de ses ressources initiales. */
export type CreateOrganizationAuthorityDto = z.infer<
  typeof CreateOrganizationAuthoritySchema
>;

/** Corps OpenAPI de création d'un rattachement administratif. */
export class CreateOrganizationAuthorityRequest {
  @ApiProperty({
    format: 'uuid',
    description: 'UUID actif de l’administration dans le référentiel.',
  })
  @IsUUID()
  authorityId!: string;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'UUID du centre appartenant à cette administration.',
  })
  @IsOptional()
  @IsUUID()
  centreId?: string | null;

  @ApiPropertyOptional({
    default: false,
    description:
      'Désigne l’administration principale de l’organisation. Une seule peut l’être.',
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Date d’affiliation administrative.',
  })
  @IsOptional()
  @IsDateString()
  registeredAt?: string | null;

  @ApiPropertyOptional({
    type: [CreateIdentifierRequest],
    description:
      'Identifiants à créer atomiquement sous ce rattachement, par schéma.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CreateIdentifierRequest)
  identifiers?: CreateIdentifierRequest[];

  @ApiPropertyOptional({
    type: [CreateOrganizationRegimeAssignmentRequest],
    description:
      'Régimes et périodes à déclarer atomiquement sous ce rattachement.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => CreateOrganizationRegimeAssignmentRequest)
  regimes?: CreateOrganizationRegimeAssignmentRequest[];
}

/** Patch partiel d'un rattachement sans réécriture de son historique. */
export const UpdateOrganizationAuthoritySchema = z
  .object({
    centreId: z.uuid().nullable().optional(),
    isPrimary: z.boolean().optional(),
    status: z.enum(ORGANIZATION_AUTHORITY_STATUSES).optional(),
    registeredAt: z.iso.date().nullable().optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: 'Au moins un champ doit être fourni.',
  })
  .refine(
    (input) =>
      input.status === undefined ||
      input.status === 'active' ||
      input.isPrimary !== true,
    {
      path: ['isPrimary'],
      message: 'Un rattachement non actif ne peut pas être principal.',
    },
  );

/** Données validées d'une mise à jour de rattachement. */
export type UpdateOrganizationAuthorityDto = z.infer<
  typeof UpdateOrganizationAuthoritySchema
>;

/** Corps OpenAPI de mise à jour partielle du rattachement. */
export class UpdateOrganizationAuthorityRequest {
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Nouveau centre local, ou null pour retirer le centre.',
  })
  @IsOptional()
  @IsUUID()
  centreId?: string | null;

  @ApiPropertyOptional({
    description: 'Nouvelle valeur de l’indicateur principal.',
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;

  @ApiPropertyOptional({
    enum: ORGANIZATION_AUTHORITY_STATUSES,
    description:
      'État du rattachement. `deregistered` conserve les identifiants et régimes historiques.',
  })
  @IsOptional()
  @IsIn(ORGANIZATION_AUTHORITY_STATUSES)
  status?: OrganizationAuthorityStatus;

  @ApiPropertyOptional({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Date d’affiliation, ou null si elle est inconnue.',
  })
  @IsOptional()
  @IsDateString()
  registeredAt?: string | null;
}

/** Liste d'entrées à créer avec une organisation, sans données client libres. */
export const CreateOrganizationAuthoritiesSchema = z
  .array(CreateOrganizationAuthoritySchema)
  .max(50)
  .superRefine((authorities, ctx) => {
    const authorityIds = new Set<string>();
    let primaryCount = 0;

    authorities.forEach((authority, index) => {
      if (authorityIds.has(authority.authorityId)) {
        ctx.addIssue({
          code: 'custom',
          path: [index, 'authorityId'],
          message:
            'Une même administration ne peut être rattachée qu’une fois.',
        });
      }
      authorityIds.add(authority.authorityId);
      if (authority.isPrimary) primaryCount += 1;
    });

    if (authorities.length > 0 && primaryCount !== 1) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message:
          'Une liste non vide doit désigner exactement une administration principale.',
      });
    }
  });

/** Rattachements initiaux validés lors de la création d'une organisation. */
export type CreateOrganizationAuthoritiesDto = z.infer<
  typeof CreateOrganizationAuthoritiesSchema
>;
