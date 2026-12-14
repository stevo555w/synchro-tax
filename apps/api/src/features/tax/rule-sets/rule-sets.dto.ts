/**
 * Rôle : contrats runtime Zod et modèles OpenAPI des jeux versionnés de
 * règles fiscales.
 *
 * Un jeu identifie un catalogue par code/version et pays, documente la source
 * juridique et sa période de validité, puis suit un cycle contrôlé :
 * `draft → in_validation → validated → retired` (avec retour possible de
 * `in_validation` vers `draft`). Le statut n'est jamais fourni dans les corps
 * de création ou de modification : seules les opérations de workflow peuvent
 * le faire évoluer.
 *
 * `validDuring` représente une plage de dates semi-ouverte `[from, to)` ;
 * `to: null` indique une borne supérieure non définie. Les règles et les cas
 * de test sont gérés par leurs ressources dédiées et sont chargés par le
 * workflow serveur lors de la validation.
 *
 * Ressources DB représentées : `tax_rule_sets`, `tax_authorities`.
 * Migrations d'origine : `0005_tax_reference`, `0010_guards_views`,
 * `0013_cemac_multicountry`, `0048_tax_regime_catalog_and_assignments`.
 */
import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { z } from 'zod';

/** Statuts de cycle de vie créés par la migration `0005_tax_reference`. */
export const RULE_SET_STATUSES = [
  'draft',
  'in_validation',
  'validated',
  'retired',
] as const;

/** Schéma d'une période de validité `[from, to)`, conforme au `daterange`. */
export const RuleSetValiditySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date().nullable(),
  })
  .strict()
  .refine((value) => value.to === null || value.to > value.from, {
    message: 'La borne exclusive de fin doit être postérieure au début.',
    path: ['to'],
  });

/** Champs requis et optionnels à la création d'un jeu, toujours en draft. */
export const CreateRuleSetSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[a-z0-9_.-]+$/),
    version: z.number().int().min(1).max(2_147_483_647),
    name: z.string().trim().min(1).max(255),
    countryCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional()
      .default('CM'),
    authorityId: z.uuid().nullable().optional(),
    isDemonstration: z.boolean().optional().default(false),
    sourceReference: z.string().trim().min(1).max(1000).nullable().optional(),
    sourceUrl: z.url().max(2048).nullable().optional(),
    publishedOn: z.iso.date().nullable().optional(),
    validDuring: RuleSetValiditySchema.nullable().optional(),
  })
  .strict();

/** Champs descriptifs modifiables tant que le jeu est encore un brouillon. */
export const UpdateRuleSetSchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    authorityId: z.uuid().nullable().optional(),
    sourceReference: z.string().trim().min(1).max(1000).nullable().optional(),
    sourceUrl: z.url().max(2048).nullable().optional(),
    publishedOn: z.iso.date().nullable().optional(),
    validDuring: RuleSetValiditySchema.nullable().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Au moins un champ doit être fourni.',
  });

/** Filtres de recherche de l'administration plateforme. */
export const ListRuleSetsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
    cursor: z.string().min(1).max(2048).optional(),
    code: z.string().trim().min(1).max(120).optional(),
    countryCode: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
    status: z.enum(RULE_SET_STATUSES).optional(),
    isDemonstration: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    q: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

/** Commande de création validée avant insertion en base. */
export type CreateRuleSetDto = z.infer<typeof CreateRuleSetSchema>;
/** Patch descriptif validé pour un jeu en brouillon. */
export type UpdateRuleSetDto = z.infer<typeof UpdateRuleSetSchema>;
/** Filtres et paramètres de pagination valides. */
export type ListRuleSetsQuery = z.infer<typeof ListRuleSetsQuerySchema>;
/** Statut serveur de la machine d'état du jeu. */
export type RuleSetStatus = (typeof RULE_SET_STATUSES)[number];
/** Période semi-ouverte exposée au client sous forme de dates. */
export type RuleSetValidity = z.infer<typeof RuleSetValiditySchema>;

/** Représentation complète d'une version de règles fiscales. */
export class RuleSetResponse {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'Code stable du catalogue versionné.' })
  code!: string;

  @ApiProperty({ minimum: 1 })
  version!: number;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: RULE_SET_STATUSES })
  status!: RuleSetStatus;

  @ApiProperty({ description: 'Code pays ISO 3166-1 alpha-2 du jeu.' })
  countryCode!: string;

  @ApiProperty({
    description: 'Vrai pour un jeu de démonstration non publiable.',
  })
  isDemonstration!: boolean;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  authorityId!: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 })
  sourceReference!: string | null;

  @ApiPropertyOptional({ type: String, format: 'uri', nullable: true })
  sourceUrl!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date', nullable: true })
  publishedOn!: string | null;

  @ApiPropertyOptional({
    type: 'object',
    nullable: true,
    properties: {
      from: { type: 'string', format: 'date' },
      to: { type: 'string', format: 'date', nullable: true },
    },
    description: 'Période de validité semi-ouverte [from, to).',
  })
  validDuring!: RuleSetValidity | null;

  @ApiProperty({
    format: 'uuid',
    description: 'Utilisateur ayant créé le brouillon.',
  })
  createdBy!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Nom d’affichage du créateur, sans données de profil supplémentaires.',
  })
  createdByName!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  validatedBy!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  validatedAt!: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  retiredAt!: string | null;
}

/** Réponse paginée de la consultation plateforme. */
export class ListRuleSetsResponseDto {
  @ApiProperty({ type: [RuleSetResponse] })
  items!: RuleSetResponse[];

  @ApiPropertyOptional({
    type: String,
    description: 'Curseur opaque de la page suivante, ou null en fin de liste.',
    nullable: true,
  })
  nextCursor!: string | null;
}

/** Résultat synthétique d'un scénario exécuté par tax-engine. */
export class RuleSetTestResultDto {
  @ApiProperty({ format: 'uuid' })
  ruleId!: string;

  @ApiProperty({ format: 'uuid' })
  testCaseId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  passed!: boolean;

  @ApiProperty({ pattern: '^-?\\d+(?:\\.\\d+)?$' })
  expectedAmount!: string;

  @ApiProperty({ pattern: '^-?\\d+(?:\\.\\d+)?$' })
  actualAmount!: string;
}

/** Compteurs et détails minimaux issus de la validation des scénarios. */
export class RuleSetValidationSummaryDto {
  @ApiProperty({ minimum: 1 })
  total!: number;

  @ApiProperty({ minimum: 1 })
  passed!: number;

  @ApiProperty({ minimum: 0 })
  failed!: number;

  @ApiProperty({ type: [RuleSetTestResultDto] })
  results!: RuleSetTestResultDto[];
}

/** Reçu de validation retourné après publication réussie. */
export class PublishRuleSetResultDto {
  @ApiProperty({ type: RuleSetResponse })
  ruleSet!: RuleSetResponse;

  @ApiProperty({ type: RuleSetValidationSummaryDto })
  validation!: RuleSetValidationSummaryDto;
}

/** Corps HTTP de création; aucun état, auteur ni validateur n'est accepté. */
export class CreateRuleSetRequest extends OmitType(RuleSetResponse, [
  'id',
  'status',
  'createdBy',
  'createdByName',
  'createdAt',
  'validatedBy',
  'validatedAt',
  'retiredAt',
] as const) {
  @ApiProperty({
    description: 'Code minuscule stable (lettres, chiffres, _, ., -).',
  })
  override code!: string;

  @ApiProperty({ minimum: 1 })
  override version!: number;

  @ApiProperty()
  override name!: string;

  @ApiPropertyOptional({ default: 'CM', pattern: '^[A-Z]{2}$' })
  override countryCode!: string;

  @ApiPropertyOptional({ default: false })
  override isDemonstration!: boolean;
}

/** Corps HTTP de modification d'un brouillon; identité et état exclus. */
export class UpdateRuleSetRequest extends PartialType(
  OmitType(RuleSetResponse, [
    'id',
    'code',
    'version',
    'status',
    'countryCode',
    'isDemonstration',
    'createdBy',
    'createdByName',
    'createdAt',
    'validatedBy',
    'validatedAt',
    'retiredAt',
  ] as const),
) {}

/** Paramètres OpenAPI de filtrage du catalogue des jeux de règles. */
export class ListRuleSetsQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  limit?: number;

  @ApiPropertyOptional({ description: 'Curseur opaque de la page précédente.' })
  cursor?: string;

  @ApiPropertyOptional({ maxLength: 120 })
  code?: string;

  @ApiPropertyOptional({ pattern: '^[A-Z]{2}$' })
  countryCode?: string;

  @ApiPropertyOptional({ enum: RULE_SET_STATUSES })
  status?: RuleSetStatus;

  @ApiPropertyOptional()
  isDemonstration?: boolean;

  @ApiPropertyOptional({
    maxLength: 120,
    description: 'Recherche dans le code ou le nom.',
  })
  q?: string;
}
