/**
 * Contrats runtime Zod et modèles OpenAPI du référentiel `tax_regimes`.
 *
 * Un régime décrit une catégorie d’imposition à laquelle une organisation
 * peut être rattachée sur une période. Ce référentiel n’est pas un moteur de
 * calcul : les taux, conditions d’assujettissement et échéances juridiques
 * sont portés par les jeux de règles fiscaux versionnés et leurs sources
 * officielles. Aucun régime n’est préchargé ou déduit par ce module.
 *
 * Les régimes peuvent être globaux (`countryCode: null`) ou réservés à un
 * pays. Leur code et leur portée géographique sont immuables après création;
 * la désactivation conserve les liens historiques sans proposer le régime
 * pour de nouvelles affectations.
 *
 * Zod constitue la validation d’exécution. Les classes et décorateurs
 * `class-validator` décrivent le contrat OpenAPI uniquement.
 *
 * Dépend de :
 *   - `zod` pour la validation runtime des bodies et query strings ;
 *   - `class-validator` et `@nestjs/swagger` pour le contrat OpenAPI ;
 *   - `regimes.repository.ts` et `regimes.service.ts` pour les projections
 *     persistées et leur conversion vers les réponses HTTP.
 *
 * Ressources DB représentées : `tax_regimes`, `countries`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0013_cemac_multicountry`,
 * `0048_tax_regime_catalog_and_assignments`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { z } from 'zod';

import { TAX_AUTHORITY_KINDS } from '../../reference/tax-authorities/tax-authorities.dto';

/** Expression autorisée pour un code métier stable de régime fiscal. */
export const TAX_REGIME_CODE_PATTERN = /^[a-z0-9_]+$/;

/** Expression ISO 3166-1 alpha-2 des codes pays stockés par le référentiel. */
export const TAX_REGIME_COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;

/** Longueur maximale commune au libellé et à la description d’un régime. */
export const TAX_REGIME_LABEL_MAX_LENGTH = 200;
/** Longueur maximale de la description administrative. */
export const TAX_REGIME_DESCRIPTION_MAX_LENGTH = 2000;
/** Types d'administration auxquels le catalogue peut rattacher un régime. */
export const TAX_REGIME_AUTHORITY_KINDS = TAX_AUTHORITY_KINDS;
export type TaxRegimeAuthorityKind =
  (typeof TAX_REGIME_AUTHORITY_KINDS)[number];

const countryCodeSchema = z
  .string()
  .regex(
    TAX_REGIME_COUNTRY_CODE_PATTERN,
    'Le pays doit être un code ISO à deux lettres majuscules.',
  );

/**
 * Filtres de liste pour l’administration du référentiel plateforme.
 *
 * Le filtre `isGlobal` permet de distinguer explicitement les régimes sans
 * pays des régimes nationaux. `countryCode` sélectionne un pays précis; il ne
 * transforme pas une entrée globale en entrée nationale.
 */
export const ListTaxRegimesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
    countryCode: countryCodeSchema.optional(),
    authorityKind: z.enum(TAX_REGIME_AUTHORITY_KINDS).optional(),
    isGlobal: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    isActive: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict()
  .refine((query) => !(query.isGlobal === true && query.countryCode), {
    message: 'Un filtre pays ne peut pas être combiné avec isGlobal=true.',
    path: ['countryCode'],
  });

/** Paramètres validés de recherche plateforme. */
export type ListTaxRegimesQuery = z.infer<typeof ListTaxRegimesQuerySchema>;

/** Paramètres de lecture organisationnelle, sans filtre de pays contrôlé client. */
export const ListOrganizationTaxRegimesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
    authorityKind: z.enum(TAX_REGIME_AUTHORITY_KINDS).optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

/** Paramètres validés de lecture des régimes proposés à une organisation. */
export type ListOrganizationTaxRegimesQuery = z.infer<
  typeof ListOrganizationTaxRegimesQuerySchema
>;

/** Filtres non tenant-scoped des options de régime durant la création d'une organisation. */
export const ListTaxRegimeOptionsQuerySchema = z
  .object({
    countryCode: countryCodeSchema,
    authorityKind: z.enum(TAX_REGIME_AUTHORITY_KINDS),
    limit: z.coerce.number().int().min(1).max(200).default(200),
    cursor: z.string().optional(),
    q: z.string().trim().max(100).optional(),
  })
  .strict();

/** Filtres validés pour les régimes actifs d'un type d'administration. */
export type ListTaxRegimeOptionsQuery = z.infer<
  typeof ListTaxRegimeOptionsQuerySchema
>;

/**
 * Corps de création d’un régime par un validateur plateforme.
 *
 * Les métadonnées de source légale restent dans les jeux de règles, où la
 * validation à deux personnes et les dates d’application sont déjà modélisées.
 * La création d’un régime ne prétend donc pas certifier une règle fiscale.
 */
export const CreateTaxRegimeSchema = z
  .object({
    code: z.string().trim().min(1).max(60).regex(TAX_REGIME_CODE_PATTERN),
    label: z.string().trim().min(1).max(TAX_REGIME_LABEL_MAX_LENGTH),
    description: z
      .string()
      .trim()
      .max(TAX_REGIME_DESCRIPTION_MAX_LENGTH)
      .nullable()
      .optional(),
    countryCode: countryCodeSchema.nullable().optional(),
    authorityKind: z.enum(TAX_REGIME_AUTHORITY_KINDS).default('tax'),
    isActive: z.boolean().default(true),
  })
  .strict();

/** Données de création après validation Zod. */
export type CreateTaxRegimeDto = z.infer<typeof CreateTaxRegimeSchema>;

/**
 * Corps de modification partielle d’un régime.
 *
 * Le code et le pays sont exclus du schéma : ils forment l’identité stable
 * de la référence et ne peuvent pas être modifiés par PATCH.
 */
export const UpdateTaxRegimeSchema = z
  .object({
    label: z.string().trim().min(1).max(TAX_REGIME_LABEL_MAX_LENGTH).optional(),
    description: z
      .string()
      .trim()
      .max(TAX_REGIME_DESCRIPTION_MAX_LENGTH)
      .nullable()
      .optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Au moins un champ modifiable doit être fourni.',
  });

/** Données modifiables après validation Zod. */
export type UpdateTaxRegimeDto = z.infer<typeof UpdateTaxRegimeSchema>;

/** Réponse HTTP d’un régime fiscal, sans les règles de calcul versionnées. */
export class TaxRegimeResponse {
  @ApiProperty({
    format: 'uuid',
    description: 'Identifiant immuable du régime fiscal.',
  })
  id!: string;

  @ApiProperty({
    example: 'regime_reel_normal',
    maxLength: 60,
    pattern: TAX_REGIME_CODE_PATTERN.source,
    description: 'Code métier unique et immuable du régime.',
  })
  code!: string;

  @ApiProperty({
    example: 'Régime réel normal',
    maxLength: TAX_REGIME_LABEL_MAX_LENGTH,
    description: 'Libellé administratif du régime.',
  })
  label!: string;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: TAX_REGIME_DESCRIPTION_MAX_LENGTH,
    description:
      'Description non normative; les conditions fiscales vérifiées restent dans les jeux de règles.',
  })
  description!: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'CM',
    pattern: TAX_REGIME_COUNTRY_CODE_PATTERN.source,
    description:
      'Pays ISO associé; null signifie que le référentiel est global ou supranational.',
  })
  countryCode!: string | null;

  @ApiProperty({
    enum: TAX_REGIME_AUTHORITY_KINDS,
    description: 'Type d’administration auquel ce régime est applicable.',
  })
  authorityKind!: TaxRegimeAuthorityKind;

  @ApiProperty({
    type: Boolean,
    description:
      'Indique si le régime est proposé pour les nouvelles affectations.',
  })
  isActive!: boolean;

  @ApiProperty({
    format: 'date-time',
    description: 'Horodatage de création au format ISO 8601.',
  })
  createdAt!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Horodatage de la dernière modification au format ISO 8601.',
  })
  updatedAt!: string;
}

/** Enveloppe paginée commune aux lectures plateforme et organisationnelles. */
export class ListTaxRegimesResponseDto {
  @ApiProperty({
    type: [TaxRegimeResponse],
    description: 'Régimes correspondant aux filtres, triés du plus récent.',
  })
  items!: TaxRegimeResponse[];

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Curseur opaque à fournir pour obtenir la page suivante, ou null en fin de liste.',
  })
  nextCursor!: string | null;
}

/** Modèle OpenAPI des filtres et de la pagination plateforme. */
export class ListTaxRegimesQueryDto {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’entrées demandé; maximum 200.',
  })
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur opaque renvoyé par la page précédente.',
  })
  cursor?: string;

  @ApiPropertyOptional({
    pattern: TAX_REGIME_COUNTRY_CODE_PATTERN.source,
    example: 'CM',
    description: 'Filtre sur un pays précis.',
  })
  countryCode?: string;

  @ApiPropertyOptional({
    enum: TAX_REGIME_AUTHORITY_KINDS,
    description: 'Filtre le type d’administration auquel le régime s’applique.',
  })
  authorityKind?: TaxRegimeAuthorityKind;

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    description:
      'true pour les régimes globaux; false pour les régimes associés à un pays.',
  })
  isGlobal?: 'true' | 'false';

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    description: 'Filtre sur l’activation du régime.',
  })
  isActive?: 'true' | 'false';

  @ApiPropertyOptional({
    maxLength: 100,
    description:
      'Recherche textuelle dans le code, le libellé et la description.',
  })
  q?: string;
}

/** Modèle OpenAPI de lecture organisationnelle des régimes applicables. */
export class ListOrganizationTaxRegimesQueryDto {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’entrées demandé; maximum 200.',
  })
  limit?: number;

  @ApiPropertyOptional({
    description: 'Curseur opaque renvoyé par la page précédente.',
  })
  cursor?: string;

  @ApiPropertyOptional({
    enum: TAX_REGIME_AUTHORITY_KINDS,
    description: 'Filtre le type d’administration auquel le régime s’applique.',
  })
  authorityKind?: TaxRegimeAuthorityKind;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Recherche dans le code et le libellé des régimes.',
  })
  q?: string;
}

/** Modèle OpenAPI des filtres d'options de régime durant la création. */
export class ListTaxRegimeOptionsQueryDto {
  @ApiProperty({
    example: 'CM',
    pattern: TAX_REGIME_COUNTRY_CODE_PATTERN.source,
    description: 'Pays de la nouvelle organisation.',
  })
  countryCode!: string;

  @ApiProperty({
    enum: TAX_REGIME_AUTHORITY_KINDS,
    description: 'Type d’administration sélectionnée.',
  })
  authorityKind!: TaxRegimeAuthorityKind;

  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 200 })
  limit?: number;

  @ApiPropertyOptional({ description: 'Curseur opaque de la page précédente.' })
  cursor?: string;

  @ApiPropertyOptional({ maxLength: 100, description: 'Recherche textuelle.' })
  q?: string;
}

/** Modèle OpenAPI du corps de création plateforme. */
export class CreateTaxRegimeRequest {
  @ApiProperty({
    type: String,
    maxLength: 60,
    minLength: 1,
    pattern: TAX_REGIME_CODE_PATTERN.source,
    example: 'regime_reel_normal',
    description:
      'Code technique unique, en minuscules; il est immuable après création.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  @Matches(TAX_REGIME_CODE_PATTERN)
  code!: string;

  @ApiProperty({
    type: String,
    maxLength: TAX_REGIME_LABEL_MAX_LENGTH,
    minLength: 1,
    example: 'Régime réel normal',
    description:
      'Libellé descriptif du régime, sans valeur normative implicite.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(TAX_REGIME_LABEL_MAX_LENGTH)
  label!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: TAX_REGIME_DESCRIPTION_MAX_LENGTH,
    description:
      'Description facultative. Les règles juridiques restent documentées dans leurs jeux de règles.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(TAX_REGIME_DESCRIPTION_MAX_LENGTH)
  description?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    pattern: TAX_REGIME_COUNTRY_CODE_PATTERN.source,
    example: 'CM',
    description:
      'Code pays ISO 3166-1 alpha-2; null ou absent pour un régime global.',
  })
  @IsOptional()
  @IsString()
  @Matches(TAX_REGIME_COUNTRY_CODE_PATTERN)
  countryCode?: string | null;

  @ApiPropertyOptional({
    enum: TAX_REGIME_AUTHORITY_KINDS,
    default: 'tax',
    description: 'Type d’administration auquel le régime s’applique.',
  })
  @IsOptional()
  authorityKind?: TaxRegimeAuthorityKind;

  @ApiPropertyOptional({
    type: Boolean,
    default: true,
    description:
      'Activation initiale. Un régime inactif reste consultable par la plateforme mais ne peut pas être affecté.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

/** Modèle OpenAPI du corps de modification plateforme. */
export class UpdateTaxRegimeRequest {
  @ApiPropertyOptional({
    maxLength: TAX_REGIME_LABEL_MAX_LENGTH,
    minLength: 1,
    description: 'Nouveau libellé; le code stable ne peut pas être modifié.',
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(TAX_REGIME_LABEL_MAX_LENGTH)
  label?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: TAX_REGIME_DESCRIPTION_MAX_LENGTH,
    description: 'Nouvelle description; null efface la description existante.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(TAX_REGIME_DESCRIPTION_MAX_LENGTH)
  description?: string | null;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Désactive ou réactive la proposition du régime sans supprimer les affectations historiques.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
