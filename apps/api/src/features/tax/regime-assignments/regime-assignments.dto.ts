/**
 * Contrats d'entrée runtime et modèles OpenAPI des affectations fiscales
 * d'une organisation.
 *
 * Une affectation enregistre le rattachement déclaré d'une organisation à
 * un régime sur une période `[from, to)`. Une borne `to` nulle représente
 * une borne supérieure infinie. La base interdit tout chevauchement des
 * périodes d'une même organisation. Les affectations sont historiques et
 * immuables via l'API : une correction est une nouvelle période non
 * chevauchante, pas la réécriture silencieuse d'une déclaration existante.
 *
 * Une création organisationnelle porte toujours la source
 * `declared_by_user`, définie côté serveur. Les valeurs
 * `determined_by_rules` et `official_confirmation` ne sont pas déclarables
 * par le client; aucun calcul ni contrôle officiel n'est simulé par cet
 * endpoint.
 *
 * Zod constitue la validation d'exécution. Les classes et décorateurs
 * `class-validator` décrivent le contrat OpenAPI uniquement.
 *
 * Dépend de :
 *   - `zod` pour valider dates, UUIDs et filtres de requête à l'exécution ;
 *   - `class-validator` et `@nestjs/swagger` pour décrire les contrats HTTP ;
 *   - `regime-assignments.repository.ts` et
 *     `regime-assignments.service.ts` pour la projection et le mapping API.
 *
 * Ressources DB représentées : `organization_regime_assignments`,
 * `organization_authorities`, `tax_regimes`, `organizations`, `users`.
 *
 * Migrations d'origine : `0005_tax_reference`,
 * `0048_tax_regime_catalog_and_assignments`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
} from 'class-validator';
import { z } from 'zod';

/** Origines d'affectation conservées dans le modèle et la réponse API. */
export const ORGANIZATION_REGIME_ASSIGNMENT_SOURCES = [
  'declared_by_user',
  'determined_by_rules',
  'official_confirmation',
] as const;

/**
 * Union des sources enregistrées par le modèle historique.
 *
 * L'API organisationnelle crée exclusivement `declared_by_user`; les deux
 * autres valeurs décrivent des processus de règles ou une confirmation
 * officielle qui ne sont pas implémentés par cette ressource.
 */
export type OrganizationRegimeAssignmentSource =
  (typeof ORGANIZATION_REGIME_ASSIGNMENT_SOURCES)[number];

/** Représentation HTTP d'une période PostgreSQL `daterange`. */
export interface OrganizationRegimeAssignmentPeriod {
  /** Borne inférieure incluse, au format ISO `YYYY-MM-DD`. */
  from: string;
  /** Borne supérieure exclue, ou `null` pour une période sans date de fin. */
  to: string | null;
}

/** Schéma d'une période d'affectation avec fin facultative non bornée. */
const assignmentPeriodSchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date().nullable(),
  })
  .strict()
  .refine((period) => period.to === null || period.to > period.from, {
    message:
      'La date de fin exclusive doit être postérieure à la date de début.',
    path: ['to'],
  });

/**
 * Corps de création d'une affectation déclarée par l'utilisateur.
 *
 * Le schéma n'accepte ni organizationId, ni source, ni assignedBy : ces
 * valeurs sont fixées à partir du contexte d'authentification et de la
 * session active, jamais du corps fourni par le client.
 */
export const CreateOrganizationRegimeAssignmentSchema = z
  .object({
    regimeId: z.uuid(),
    validDuring: assignmentPeriodSchema,
  })
  .strict();

/** Données de création après validation runtime. */
export type CreateOrganizationRegimeAssignmentDto = z.infer<
  typeof CreateOrganizationRegimeAssignmentSchema
>;

/**
 * Filtre et pagination de l'historique des affectations organisationnelles.
 *
 * `effectiveOn` utilise la sémantique `[from, to)` de PostgreSQL. `q` est
 * appliqué au code et au libellé du régime joint.
 */
export const ListOrganizationRegimeAssignmentsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
    effectiveOn: z.iso.date().optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

/** Paramètres validés de recherche et de pagination. */
export type ListOrganizationRegimeAssignmentsQuery = z.infer<
  typeof ListOrganizationRegimeAssignmentsQuerySchema
>;

/** Métadonnées de régime intégrées à une affectation historique. */
export class AssignedTaxRegimeSummary {
  @ApiProperty({ format: 'uuid', description: 'UUID du régime fiscal.' })
  id!: string;

  @ApiProperty({
    example: 'regime_reel_normal',
    description: 'Code métier stable du régime.',
  })
  code!: string;

  @ApiProperty({
    example: 'Régime réel normal',
    description: 'Libellé actuel du régime dans le catalogue.',
  })
  label!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'CM',
    description: 'Pays associé au régime, ou null pour une référence globale.',
  })
  countryCode!: string | null;
}

/** Représentation API complète d'une affectation organisationnelle. */
export class OrganizationRegimeAssignmentResponse {
  @ApiProperty({
    format: 'uuid',
    description: 'Identifiant immuable de l’affectation.',
  })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Organisation propriétaire, déterminée par le contexte de session.',
  })
  organizationId!: string;

  @ApiProperty({
    type: AssignedTaxRegimeSummary,
    description: 'Référence du régime choisi pour la période.',
  })
  regime!: AssignedTaxRegimeSummary;

  @ApiProperty({
    type: 'object',
    description:
      'Période `[from, to)`; `from` est inclusif et `to` exclusif. `to: null` signifie sans borne supérieure.',
    example: { from: '2026-01-01', to: null },
    properties: {
      from: { type: 'string', format: 'date' },
      to: { type: 'string', format: 'date', nullable: true },
    },
  })
  validDuring!: OrganizationRegimeAssignmentPeriod;

  @ApiProperty({
    enum: ORGANIZATION_REGIME_ASSIGNMENT_SOURCES,
    description:
      'Origine enregistrée. Les clients organisationnels ne peuvent créer que `declared_by_user`.',
  })
  source!: OrganizationRegimeAssignmentSource;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      'Utilisateur ayant soumis la déclaration; null pour les données importées sans acteur.',
  })
  assignedBy!: string | null;

  @ApiProperty({
    format: 'date-time',
    description: 'Date et heure de création de l’affectation.',
  })
  createdAt!: string;
}

/** Enveloppe paginée de l'historique des affectations. */
export class ListOrganizationRegimeAssignmentsResponse {
  @ApiProperty({
    type: [OrganizationRegimeAssignmentResponse],
    description: 'Affectations classées de la plus récente à la plus ancienne.',
  })
  items!: OrganizationRegimeAssignmentResponse[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Curseur opaque de la page suivante, ou null en fin de liste.',
  })
  nextCursor!: string | null;
}

/** Modèle OpenAPI du corps de création d'une déclaration de régime. */
export class CreateOrganizationRegimeAssignmentRequest {
  @ApiProperty({
    format: 'uuid',
    description:
      'Identifiant d’un régime actif global ou applicable au pays de l’organisation.',
  })
  @IsUUID()
  regimeId!: string;

  @ApiProperty({
    type: 'object',
    description:
      'Période de rattachement `[from, to)`. `to` est exclusive; null ouvre la période sans borne supérieure.',
    example: { from: '2026-01-01', to: null },
    properties: {
      from: { type: 'string', format: 'date' },
      to: { type: 'string', format: 'date', nullable: true },
    },
  })
  @IsObject()
  validDuring!: OrganizationRegimeAssignmentPeriod;
}

/** Modèle OpenAPI des filtres d'historique organisationnel. */
export class ListOrganizationRegimeAssignmentsQueryDto {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’entrées demandé; maximum 200.',
  })
  @IsOptional()
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur opaque renvoyé par la page précédente.',
  })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({
    format: 'date',
    description:
      'Filtre pour ne retourner que l’affectation valable à cette date.',
  })
  @IsOptional()
  @IsDateString()
  effectiveOn?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Recherche dans le code ou le libellé du régime affecté.',
  })
  @IsOptional()
  @IsString()
  q?: string;
}
