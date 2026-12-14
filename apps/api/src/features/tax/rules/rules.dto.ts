/*** Rôle : contrats runtime et OpenAPI de l'administration plateforme des
 * règles fiscales versionnées.
 *
 * Une règle rattache un type d'obligation à un jeu de règles et conserve
 * l'applicabilité, la formule déclarative et la règle d'échéance en JSON.
 * Ces objets sont des données de configuration, jamais du code exécutable.
 * La forme interne des expressions est contrôlée par le tax-engine lors des
 * tests et par le workflow de validation avant publication.
 *
 * Les schémas sont stricts : les identifiants générés, les horodatages et les
 * champs de contexte ne sont pas modifiables par le client. Les bornes
 * métier de statut et d'immuabilité restent également imposées par le
 * service et les contraintes PostgreSQL.
 *
 * Ressources DB représentées : `tax_rules`, `tax_obligation_types`.
 * Migrations d'origine : `0005_tax_reference`, `0010_guards_views`,
 * `0013_cemac_multicountry`, `0047_tax_obligation_type_catalog`.
 */
import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { z } from 'zod';

/** JSON objet transmis au moteur fiscal; les fonctions et valeurs non JSON sont interdites. */
export const TaxJsonObjectSchema = z.record(z.string(), z.unknown());

/**
 * Portée déclarative d'une règle fiscale.
 *
 * `country_code` cible une juridiction; `regimeCodes` restreint la règle aux
 * régimes indiqués. `tax_type` et `transaction_type` précisent la nature
 * fiscale et l'opération concernée. Le contrat d'écriture reste strict: toute
 * nouvelle clé doit être ajoutée et interprétée avant d'être acceptée.
 */
export const TaxRuleApplicabilitySchema = z
  .object({
    country_code: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
    regimeCodes: z
      .array(z.string().regex(/^[a-z0-9_]+$/))
      .min(1)
      .max(100)
      .optional(),
    tax_type: z.string().trim().min(1).max(80).optional(),
    transaction_type: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

const TAX_RULE_APPLICABILITY_OPENAPI_PROPERTIES = {
  country_code: {
    type: 'string',
    pattern: '^[A-Z]{2}$',
    description: 'Code ISO 3166-1 alpha-2 du pays ciblé.',
  },
  regimeCodes: {
    type: 'array',
    minItems: 1,
    maxItems: 100,
    items: { type: 'string', pattern: '^[a-z0-9_]+$' },
    description: 'Codes de régimes autorisés; absent pour tous les régimes.',
  },
  tax_type: {
    type: 'string',
    minLength: 1,
    maxLength: 80,
    description: 'Nature fiscale ciblée, par exemple `patente`.',
  },
  transaction_type: {
    type: 'string',
    minLength: 1,
    maxLength: 80,
    description:
      'Nature de l’opération ciblée, par exemple `sale`, `income` ou `annual_result`.',
  },
} as const;

/** Règle d'échéance actuellement prise en charge par le générateur. */
export const TaxDueDateRuleSchema = z
  .object({
    type: z.literal('day_of_next_month'),
    day: z.number().int().min(1).max(28),
  })
  .strict();

/** Filtre strictement positif; les recherches sont bornées à 200 résultats. */
const PageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().min(1).max(2048).optional(),
});

/** Champs autorisés à la création d'une règle encore en brouillon. */
export const CreateRuleSchema = z
  .object({
    ruleSetId: z.uuid(),
    obligationTypeId: z.uuid(),
    applicability: TaxRuleApplicabilitySchema.optional().default({}),
    formula: TaxJsonObjectSchema,
    dueDateRule: TaxDueDateRuleSchema,
  })
  .strict();

/** Seuls les objets de définition d'une règle sont modifiables en brouillon. */
export const UpdateRuleSchema = z
  .object({
    applicability: TaxRuleApplicabilitySchema.optional(),
    formula: TaxJsonObjectSchema.optional(),
    dueDateRule: TaxDueDateRuleSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Au moins un champ doit être fourni.',
  });

/** Filtres de recherche du catalogue des règles, avec pagination keyset. */
export const ListRulesQuerySchema = PageQuerySchema.extend({
  ruleSetId: z.uuid().optional(),
  obligationTypeId: z.uuid().optional(),
  q: z.string().trim().min(1).max(120).optional(),
}).strict();

/** Commande validée pour créer une règle. */
export type CreateRuleDto = z.infer<typeof CreateRuleSchema>;
/** Commande validée pour modifier une règle en brouillon. */
export type UpdateRuleDto = z.infer<typeof UpdateRuleSchema>;
/** Filtres validés de la liste des règles. */
export type ListRulesQuery = z.infer<typeof ListRulesQuerySchema>;

/** Projection API d'une règle et du type d'obligation auquel elle s'applique. */
export class RuleResponse {
  @ApiProperty({
    format: 'uuid',
    description: 'Identifiant unique de la règle.',
  })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Jeu de règles contenant cette règle.',
  })
  ruleSetId!: string;

  @ApiProperty({ format: 'uuid', description: 'Type d’obligation ciblé.' })
  obligationTypeId!: string;

  @ApiProperty({ description: 'Code stable du type d’obligation.' })
  obligationCode!: string;

  @ApiProperty({ description: 'Libellé du type d’obligation.' })
  obligationLabel!: string;

  @ApiProperty({
    type: 'object',
    properties: TAX_RULE_APPLICABILITY_OPENAPI_PROPERTIES,
    additionalProperties: true,
    description:
      'Critères déclaratifs reconnus. Une réponse peut aussi conserver des champs historiques présents en base.',
  })
  applicability!: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Expression de calcul interprétée par tax-engine; aucun code arbitraire.',
  })
  formula!: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Expression structurée déterminant la date d’échéance.',
  })
  dueDateRule!: Record<string, unknown>;

  @ApiProperty({ format: 'date-time', description: 'Date de création UTC.' })
  createdAt!: string;
}

/** Réponse paginée de recherche des règles. */
export class ListRulesResponseDto {
  @ApiProperty({ type: [RuleResponse] })
  items!: RuleResponse[];

  @ApiPropertyOptional({
    type: String,
    description: 'Curseur opaque de la page suivante, ou null en fin de liste.',
    nullable: true,
  })
  nextCursor!: string | null;
}

/** Corps HTTP de création, conservé distinct du type runtime Zod. */
export class CreateRuleRequest extends OmitType(RuleResponse, [
  'id',
  'obligationCode',
  'obligationLabel',
  'createdAt',
] as const) {
  @ApiProperty({ format: 'uuid' })
  override ruleSetId!: string;

  @ApiProperty({ format: 'uuid' })
  override obligationTypeId!: string;

  @ApiPropertyOptional({
    type: 'object',
    properties: TAX_RULE_APPLICABILITY_OPENAPI_PROPERTIES,
    additionalProperties: false,
    default: {},
    description:
      'Critères d’applicabilité explicitement pris en charge par le générateur.',
  })
  override applicability!: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Formule déclarative sans code exécutable.',
  })
  override formula!: Record<string, unknown>;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Règle déclarative de calcul de l’échéance.',
  })
  override dueDateRule!: Record<string, unknown>;
}

/** Corps HTTP partiel de modification d'une règle en brouillon. */
export class UpdateRuleRequest extends PartialType(
  OmitType(RuleResponse, [
    'id',
    'ruleSetId',
    'obligationTypeId',
    'obligationCode',
    'obligationLabel',
    'createdAt',
  ] as const),
) {
  @ApiPropertyOptional({
    type: 'object',
    properties: TAX_RULE_APPLICABILITY_OPENAPI_PROPERTIES,
    additionalProperties: false,
    description:
      'Critères d’applicabilité explicitement pris en charge par le générateur.',
  })
  override applicability?: Record<string, unknown>;
}

/** Paramètres HTTP de liste, reflétant les filtres validés par Zod. */
export class ListRulesQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur opaque renvoyé par la page précédente.',
  })
  cursor?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  ruleSetId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  obligationTypeId?: string;

  @ApiPropertyOptional({
    maxLength: 120,
    description: 'Recherche dans le code ou le libellé de l’obligation.',
  })
  q?: string;
}
