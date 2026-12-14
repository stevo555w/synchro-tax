import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';
import { z } from 'zod';

/** JSON contract for the currently selected platform tax country. */
export class PlatformTaxScopeResponseDto {
  @ApiProperty({
    description: 'Pays actif de la session; null désigne tous les pays.',
    type: String,
    nullable: true,
    example: 'CM',
    required: true,
  })
  countryCode!: string | null;

  @ApiProperty({
    description:
      'Pays fixe de l’affectation du validateur; null signifie supranational.',
    type: String,
    nullable: true,
    example: 'CM',
    required: true,
  })
  assignedCountryCode!: string | null;

  @ApiProperty({
    description:
      'Code du rôle plateforme actif associé à cette portée fiscale.',
    example: 'rules_validator',
  })
  roleCode!: string;

  @ApiProperty({
    description:
      'Indique si l’utilisateur peut modifier le périmètre de cette session.',
    example: true,
  })
  canSelectCountry!: boolean;
}

/** Input for selecting one country or returning to the global view. */
export const SetPlatformTaxScopeSchema = z
  .object({
    countryCode: z
      .string()
      .regex(/^[A-Z]{2}$/, 'Le code pays doit être ISO alpha-2 majuscule.')
      .nullable(),
  })
  .strict();

export type SetPlatformTaxScopeDto = z.infer<typeof SetPlatformTaxScopeSchema>;

/** OpenAPI body contract for PATCH /v1/me/tax-scope. */
export class SetPlatformTaxScopeRequest {
  @ApiProperty({
    description:
      'Code pays ISO 3166-1 alpha-2, ou null pour rétablir le périmètre global.',
    type: String,
    nullable: true,
    minLength: 2,
    maxLength: 2,
    example: 'CM',
    required: true,
  })
  @IsOptional()
  @IsString()
  @Length(2, 2)
  countryCode!: string | null;
}
