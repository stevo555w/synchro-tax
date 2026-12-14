/**
 * Contrats d'entrée runtime et modèles Swagger de `tax_obligation_types`.
 * Zod est la source de validation; les classes servent à produire un schéma
 * OpenAPI fidèle pour les consommateurs HTTP.
 *
 * Les dates d'application appartiennent aux jeux de règles versionnés. Ce
 * catalogue ne stocke que l'identité, la périodicité et les références
 * documentaires éventuellement fournies pour chaque type d'obligation. Leur
 * présence n'atteste pas leur validité juridique et ne publie pas de règles
 * fiscales.
 *
 * Dépend de :
 *   - `zod` pour la validation runtime des bodies et query strings ;
 *   - `class-validator` et `@nestjs/swagger` pour la description des contrats ;
 *   - `reference/tax-authorities/tax-authorities.dto.ts` pour le type
 *     d'administration référencée.
 *
 * Ressources DB représentées : `tax_obligation_types`, `tax_authorities`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0013_cemac_multicountry`,
 * `0047_tax_obligation_type_catalog`, `0049_update_obligations_type`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  IsUUID,
} from 'class-validator';
import { z } from 'zod';

import {
  TAX_AUTHORITY_KINDS,
  type TaxAuthorityKind,
} from '../../reference/tax-authorities/tax-authorities.dto';

/** Valeurs autorisées par l'enum PostgreSQL `tax_frequency`. */
export const TAX_OBLIGATION_FREQUENCIES = [
  'monthly',
  'quarterly',
  'annual',
  'one_off',
] as const;

/** Union de périodicités supportées par le moteur de règles fiscales. */
export type TaxObligationFrequency =
  (typeof TAX_OBLIGATION_FREQUENCIES)[number];

/** Format imposé aux codes métier stables du catalogue. */
const CODE_REGEX = /^[a-z0-9_]+$/;
/** Format ISO 3166-1 alpha-2 des codes pays connus du référentiel. */
const COUNTRY_CODE_REGEX = /^[A-Z]{2}$/;
/** Schéma d'une URL HTTPS absolue, utilisé pour les références documentaires. */
const HTTPS_URL = z
  .string()
  .url()
  .refine((value) => new URL(value).protocol === 'https:', {
    message: 'Une URL HTTPS est requise.',
  });
/** Variante facultative et nullable des liens de source officielle. */
const OPTIONAL_HTTPS_URL = HTTPS_URL.nullable().optional();

/** Filtres et pagination cursor-keyset de la liste de plateforme. */
export const ListTaxObligationTypesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).optional(),
    frequency: z.enum(TAX_OBLIGATION_FREQUENCIES).optional(),
    isActive: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

/** Type inféré des paramètres validés de la liste plateforme. */
export type ListTaxObligationTypesQuery = z.infer<
  typeof ListTaxObligationTypesQuerySchema
>;

/** Filtres organisationnels : le pays et l'état actif sont imposés côté API. */
export const ListOrganizationTaxObligationTypesQuerySchema =
  ListTaxObligationTypesQuerySchema.omit({
    countryCode: true,
    isActive: true,
  }).strict();

/** Type inféré des paramètres de liste organisationnelle. */
export type ListOrganizationTaxObligationTypesQuery = z.infer<
  typeof ListOrganizationTaxObligationTypesQuerySchema
>;

/**
 * Création d'un type global.
 *
 * Un type lié à une administration doit déclarer le même pays que celle-ci;
 * la FK composite PostgreSQL constitue la garantie finale.
 */
export const CreateTaxObligationTypeSchema = z
  .object({
    code: z.string().trim().min(1).max(60).regex(CODE_REGEX),
    label: z.string().trim().min(1).max(200),
    description: z.string().trim().max(2000).nullable().optional(),
    frequency: z.enum(TAX_OBLIGATION_FREQUENCIES),
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).nullable().optional(),
    authorityId: z.string().uuid().nullable().optional(),
    logoUrl: OPTIONAL_HTTPS_URL,
    sourceReference: z.string().trim().min(1).max(500).nullable().optional(),
    sourceUrl: OPTIONAL_HTTPS_URL,
    isActive: z.boolean().default(true),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.authorityId && !value.countryCode) {
      context.addIssue({
        code: 'custom',
        path: ['countryCode'],
        message:
          'Un pays est requis lorsqu’une administration est sélectionnée.',
      });
    }
  });

/** Type inféré des données de création validées. */
export type CreateTaxObligationTypeDto = z.infer<
  typeof CreateTaxObligationTypeSchema
>;

/** Champs modifiables par PATCH; les identifiants restent immuables. */
export const UpdateTaxObligationTypeSchema = z
  .object({
    label: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    frequency: z.enum(TAX_OBLIGATION_FREQUENCIES).optional(),
    countryCode: z.string().regex(COUNTRY_CODE_REGEX).nullable().optional(),
    authorityId: z.string().uuid().nullable().optional(),
    logoUrl: OPTIONAL_HTTPS_URL,
    sourceReference: z.string().trim().min(1).max(500).nullable().optional(),
    sourceUrl: OPTIONAL_HTTPS_URL,
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Au moins un champ doit être modifié.',
  })
  .describe('Champs modifiables d’un type, avec au moins une modification.');

/** Type inféré des modifications partielles validées. */
export type UpdateTaxObligationTypeDto = z.infer<
  typeof UpdateTaxObligationTypeSchema
>;

/** Métadonnées publiques de l'administration liée au type. */
export class TaxObligationTypeAuthorityDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Identifiant de l’administration fiscale.',
  })
  id!: string;

  @ApiProperty({
    example: 'cm_dgi',
    description: 'Code technique stable de l’administration.',
  })
  code!: string;

  @ApiProperty({
    example: 'Direction Générale des Impôts',
    description: 'Nom public de l’administration.',
  })
  name!: string;

  @ApiProperty({
    enum: TAX_AUTHORITY_KINDS,
    description: 'Nature administrative normalisée.',
  })
  kind!: TaxAuthorityKind;

  @ApiProperty({
    example: 'CM',
    description: 'Pays associé à l’administration.',
  })
  countryCode!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uri',
    description: 'URL du logo, si elle est renseignée.',
  })
  logoUrl!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uri',
    description: 'Site officiel de l’administration, si disponible.',
  })
  websiteUrl!: string | null;
}

/** Réponse complète d'un type d'obligation fiscale. */
export class TaxObligationTypeResponse {
  @ApiProperty({ format: 'uuid', description: 'Identifiant immuable du type.' })
  id!: string;

  @ApiProperty({
    example: 'vat_return',
    description: 'Code métier stable, unique et non modifiable.',
  })
  code!: string;

  @ApiProperty({
    example: 'Déclaration de TVA',
    description: 'Libellé destiné aux utilisateurs.',
  })
  label!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Description fonctionnelle, absente si non documentée.',
  })
  description!: string | null;

  @ApiProperty({
    enum: TAX_OBLIGATION_FREQUENCIES,
    description: 'Périodicité déclarative du type.',
  })
  frequency!: TaxObligationFrequency;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'CM',
    description: 'Code pays ISO 3166-1 alpha-2; null signifie supranational.',
  })
  countryCode!: string | null;

  @ApiProperty({
    type: TaxObligationTypeAuthorityDto,
    nullable: true,
    description: 'Administration compétente du même pays, si associée.',
  })
  authority!: TaxObligationTypeAuthorityDto | null;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uri',
    description: 'URL HTTPS du logo propre au type, si elle est renseignée.',
  })
  logoUrl!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Référence légale ou administrative documentée, si elle a été fournie; sa présence ne vaut pas validation juridique.',
  })
  sourceReference!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uri',
    description: 'Lien HTTPS vers la source officielle, si disponible.',
  })
  sourceUrl!: string | null;

  @ApiProperty({
    type: Boolean,
    description: 'Si false, le type n’est plus proposé aux organisations.',
  })
  isActive!: boolean;

  @ApiProperty({
    format: 'date-time',
    description: 'Date de création au format ISO 8601.',
  })
  createdAt!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Date de dernière modification au format ISO 8601.',
  })
  updatedAt!: string;
}

/** Enveloppe de pagination des types d'obligations. */
export class ListTaxObligationTypesResponseDto {
  @ApiProperty({
    type: [TaxObligationTypeResponse],
    description:
      'Types correspondant aux filtres, dans l’ordre du plus récent.',
  })
  items!: TaxObligationTypeResponse[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Curseur opaque de la page suivante.',
  })
  nextCursor!: string | null;
}

/** Documentation OpenAPI de la query-string plateforme. */
export class ListTaxObligationTypesQueryDto {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre maximal de lignes retournées.',
  })
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur opaque émis par la page précédente.',
  })
  cursor?: string;

  @ApiPropertyOptional({
    pattern: COUNTRY_CODE_REGEX.source,
    example: 'CM',
    description: 'Filtre exact par pays; omis pour inclure tous les pays.',
  })
  countryCode?: string;

  @ApiPropertyOptional({
    enum: TAX_OBLIGATION_FREQUENCIES,
    description: 'Filtre exact par périodicité.',
  })
  frequency?: TaxObligationFrequency;

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    description: 'Filtre exact sur l’activation du type.',
  })
  isActive?: 'true' | 'false';

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Recherche dans le code et le libellé.',
  })
  q?: string;
}

/**
 * Contrat OpenAPI des lectures organisationnelles.
 *
 * Aucun filtre de pays ou d'activation n'est exposé : le backend dérive le
 * pays depuis l'organisation et limite toujours le résultat aux types actifs.
 */
export class ListOrganizationTaxObligationTypesQueryDto {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre maximal de lignes retournées.',
  })
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur opaque émis par la page précédente.',
  })
  cursor?: string;

  @ApiPropertyOptional({
    enum: TAX_OBLIGATION_FREQUENCIES,
    description: 'Filtre exact par périodicité.',
  })
  frequency?: TaxObligationFrequency;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Recherche dans le code et le libellé.',
  })
  q?: string;
}

/** Documentation OpenAPI du corps de création. */
export class CreateTaxObligationTypeRequest {
  @ApiProperty({
    type: String,
    maxLength: 60,
    pattern: CODE_REGEX.source,
    example: 'vat_return',
    description:
      'Code technique unique et stable. Une fois créé, il ne peut plus être modifié.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  @Matches(CODE_REGEX)
  code!: string;

  @ApiProperty({
    type: String,
    maxLength: 200,
    example: 'Déclaration de TVA',
    description: 'Libellé affiché aux organisations.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 2000,
    description: 'Description fonctionnelle facultative.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiProperty({
    enum: TAX_OBLIGATION_FREQUENCIES,
    description: 'Périodicité déclarative du type.',
  })
  @IsIn(TAX_OBLIGATION_FREQUENCIES)
  frequency!: TaxObligationFrequency;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    pattern: COUNTRY_CODE_REGEX.source,
    example: 'CM',
    description:
      'Pays ISO alpha-2; null définit un type supranational. Une administration impose un pays.',
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      'Administration compétente, nécessairement dans le pays choisi.',
  })
  @IsOptional()
  @IsUUID()
  authorityId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uri',
    pattern: '^https://',
    description: 'URL HTTPS du logo propre au type d’obligation.',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  logoUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 500,
    description:
      'Citation légale ou administrative documentaire; sa présence ne vaut pas validation juridique.',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  sourceReference?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uri',
    pattern: '^https://',
    description: 'URL HTTPS vers la source officielle.',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  sourceUrl?: string | null;

  @ApiPropertyOptional({
    default: true,
    description: 'Active le type pour les lectures organisationnelles.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** Documentation OpenAPI du corps PATCH. */
export class UpdateTaxObligationTypeRequest {
  @ApiPropertyOptional({
    maxLength: 200,
    description: 'Nouveau libellé affiché aux organisations.',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 2000,
    description: 'Nouvelle description; null efface la description actuelle.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @ApiPropertyOptional({
    enum: TAX_OBLIGATION_FREQUENCIES,
    description: 'Nouvelle périodicité déclarative.',
  })
  @IsOptional()
  @IsIn(TAX_OBLIGATION_FREQUENCIES)
  frequency?: TaxObligationFrequency;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    pattern: COUNTRY_CODE_REGEX.source,
    description:
      'Nouveau pays ISO alpha-2; null signifie supranational et nécessite de retirer l’administration associée.',
  })
  @IsOptional()
  @IsString()
  @Matches(COUNTRY_CODE_REGEX)
  countryCode?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description: 'Nouvelle administration; null retire l’association actuelle.',
  })
  @IsOptional()
  @IsUUID()
  authorityId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uri',
    pattern: '^https://',
    description:
      'Nouvelle URL HTTPS du logo; null retire le logo propre au type.',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  logoUrl?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 500,
    description:
      'Nouvelle citation légale ou administrative documentaire; sa présence ne vaut pas validation juridique.',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  sourceReference?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uri',
    pattern: '^https://',
    description: 'Nouvelle URL HTTPS; null efface la référence web.',
  })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  sourceUrl?: string | null;

  @ApiPropertyOptional({
    description: 'Désactive ou réactive le type sans supprimer son historique.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
