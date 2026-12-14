/**
 * Contrats Zod/OpenAPI des obligations fiscales générées.
 *
 * Une obligation est créée par le générateur à partir d'une affectation de
 * régime et d'une règle publiée; l'organisation ne peut ni choisir la règle
 * ni modifier son statut. Le statut `completed` est piloté par l'acceptation
 * d'une déclaration et `waived` demeure réservé aux workflows dédiés.
 *
 * Les lectures organisationnelles déduisent le tenant de la session. La
 * lecture plateforme est définie séparément et peut filtrer par
 * `organizationId` dans la query, jamais dans le chemin.
 *
 * Ressources DB représentées : `organization_obligations`,
 * `tax_obligation_types`, `declaration_cases`.
 * Migrations d'origine : `0005_tax_reference`, `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/** Statuts persistés de l'enum PostgreSQL `obligation_status`. */
export const ORGANIZATION_OBLIGATION_STATUSES = [
  'open',
  'completed',
  'waived',
] as const;

/** Statut d'une obligation persistée. */
export type OrganizationObligationStatus =
  (typeof ORGANIZATION_OBLIGATION_STATUSES)[number];

/** Paramètres de pagination et de filtre communs aux lectures d'obligations. */
const ListBaseObjectSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
    cursor: z.string().min(1).max(2048).optional(),
    status: z.enum(ORGANIZATION_OBLIGATION_STATUSES).optional(),
    dueFrom: z.iso.date().optional(),
    dueTo: z.iso.date().optional(),
    overdue: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    periodYear: z.coerce.number().int().min(1900).max(2200).optional(),
  })
  .strict();

/** Vérifie la cohérence des bornes d'échéance après la validation de forme. */
const ListBaseSchema = ListBaseObjectSchema.refine(
  (query) =>
    query.dueFrom === undefined ||
    query.dueTo === undefined ||
    query.dueFrom <= query.dueTo,
  { message: 'dueTo doit être égal ou postérieur à dueFrom.', path: ['dueTo'] },
);

/** Filtres autorisés pour l'organisation active de la session. */
export const ListOrganizationObligationsQuerySchema = ListBaseSchema;

/** Type inféré des paramètres organisationnels validés. */
export type ListOrganizationObligationsQuery = z.infer<
  typeof ListOrganizationObligationsQuerySchema
>;

/** Filtres plateforme, avec option de limitation à une organisation. */
export const ListPlatformObligationsQuerySchema = ListBaseObjectSchema.extend({
  organizationId: z.uuid().optional(),
})
  .strict()
  .refine(
    (query) =>
      query.dueFrom === undefined ||
      query.dueTo === undefined ||
      query.dueFrom <= query.dueTo,
    {
      message: 'dueTo doit être égal ou postérieur à dueFrom.',
      path: ['dueTo'],
    },
  );

/** Type inféré des paramètres plateforme validés. */
export type ListPlatformObligationsQuery = z.infer<
  typeof ListPlatformObligationsQuerySchema
>;

/** Filtre facultatif de tenant pour la consultation plateforme d'un détail. */
export const PlatformObligationScopeQuerySchema = z
  .object({ organizationId: z.uuid().optional() })
  .strict();

/** Type inféré de la query de portée plateforme d'un détail. */
export type PlatformObligationScopeQuery = z.infer<
  typeof PlatformObligationScopeQuerySchema
>;

/** Projection API d'une obligation et de son éventuel dossier de déclaration. */
export class OrganizationObligationResponse {
  @ApiProperty({
    format: 'uuid',
    description: 'Identifiant immuable de l’obligation.',
  })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Organisation propriétaire; exposée dans la vue plateforme.',
  })
  organizationId!: string;

  @ApiProperty({ format: 'uuid', description: 'Type d’obligation référencé.' })
  obligationTypeId!: string;

  @ApiProperty({ description: 'Code stable du type d’obligation.' })
  obligationCode!: string;

  @ApiProperty({ description: 'Libellé du type d’obligation.' })
  obligationLabel!: string;

  @ApiProperty({ enum: ['monthly', 'quarterly', 'annual', 'one_off'] })
  frequency!: string;

  @ApiProperty({
    format: 'date',
    description: 'Premier jour inclus de la période.',
  })
  periodStart!: string;

  @ApiProperty({
    format: 'date',
    description: 'Dernier jour inclus de la période.',
  })
  periodEnd!: string;

  @ApiProperty({
    format: 'date',
    description: 'Échéance déterminée par la règle publiée.',
  })
  dueDate!: string;

  @ApiProperty({ enum: ORGANIZATION_OBLIGATION_STATUSES })
  status!: OrganizationObligationStatus;

  @ApiProperty({
    format: 'date-time',
    description: 'Instant de génération UTC.',
  })
  generatedAt!: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  completedAt!: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Motif de dispense, uniquement si le statut est waived.',
  })
  waivedReason!: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  declarationCaseId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  declarationReference!: string | null;

  @ApiPropertyOptional({ nullable: true })
  declarationStatus!: string | null;

  @ApiProperty({
    description:
      'Nombre de jours entre aujourd’hui et l’échéance; peut être négatif.',
  })
  daysUntilDue!: number;

  @ApiProperty({
    description: 'Vrai si l’obligation ouverte est échue et non déclarée.',
  })
  isOverdue!: boolean;
}

/** Enveloppe paginée de la lecture organisationnelle. */
export class ListOrganizationObligationsResponseDto {
  @ApiProperty({ type: [OrganizationObligationResponse] })
  items!: OrganizationObligationResponse[];

  @ApiPropertyOptional({
    nullable: true,
    description: 'Curseur opaque pour lire la page suivante.',
  })
  nextCursor!: string | null;
}

/** Projection réduite exposée par la vue plateforme globale. */
export class PlatformOrganizationObligationResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Organisation propriétaire de l’obligation.',
  })
  organizationId!: string;

  @ApiProperty()
  obligationCode!: string;

  @ApiProperty()
  obligationLabel!: string;

  @ApiProperty({ enum: ['monthly', 'quarterly', 'annual', 'one_off'] })
  frequency!: string;

  @ApiProperty({ format: 'date' })
  periodStart!: string;

  @ApiProperty({ format: 'date' })
  periodEnd!: string;

  @ApiProperty({ format: 'date' })
  dueDate!: string;

  @ApiProperty({ enum: ORGANIZATION_OBLIGATION_STATUSES })
  status!: OrganizationObligationStatus;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  declarationCaseId!: string | null;

  @ApiPropertyOptional({ nullable: true })
  declarationReference!: string | null;

  @ApiPropertyOptional({ nullable: true })
  declarationStatus!: string | null;

  @ApiProperty()
  daysUntilDue!: number;

  @ApiProperty()
  isOverdue!: boolean;
}

/** Enveloppe paginée de la lecture globale plateforme. */
export class ListPlatformObligationsResponseDto {
  @ApiProperty({ type: [PlatformOrganizationObligationResponse] })
  items!: PlatformOrganizationObligationResponse[];

  @ApiPropertyOptional({
    nullable: true,
    description: 'Curseur opaque pour lire la page suivante.',
  })
  nextCursor!: string | null;
}

/** Modèle OpenAPI de la query organisationnelle; aucun organizationId n'est accepté. */
export class ListOrganizationObligationsQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur opaque émis par la page précédente.',
  })
  cursor?: string;

  @ApiPropertyOptional({ enum: ORGANIZATION_OBLIGATION_STATUSES })
  status?: OrganizationObligationStatus;

  @ApiPropertyOptional({ format: 'date' })
  dueFrom?: string;

  @ApiPropertyOptional({ format: 'date' })
  dueTo?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'] })
  overdue?: 'true' | 'false';

  @ApiPropertyOptional({ minimum: 1900, maximum: 2200 })
  periodYear?: number;
}

/** Modèle OpenAPI de la query plateforme, incluant le filtre tenant facultatif. */
export class ListPlatformObligationsQueryDto extends ListOrganizationObligationsQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Limite les résultats à une organisation; absent = toutes les organisations.',
  })
  organizationId?: string;
}

/** Modèle OpenAPI du filtre tenant pour une route de détail plateforme. */
export class PlatformObligationScopeQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Limite le détail à cette organisation.',
  })
  organizationId?: string;
}
