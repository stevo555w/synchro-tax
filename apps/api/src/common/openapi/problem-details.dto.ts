import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ProblemFieldErrorResponse {
  @ApiProperty({
    description: 'Chemin du champ invalide, en notation pointée.',
    example: 'email',
  })
  path!: string;

  @ApiProperty({
    description: 'Code de validation stable.',
    example: 'invalid_format',
  })
  code!: string;

  @ApiProperty({
    description: 'Message de validation traduit dans la langue demandée.',
    example: 'Vérifiez le format de la valeur saisie.',
  })
  message!: string;
}

export class ProblemDetailsResponse {
  @ApiProperty({
    description: 'URI stable identifiant le type d’erreur.',
    example: 'https://guc.cm/errors/validation-failed',
  })
  type!: string;

  @ApiProperty({
    description: 'Titre de l’erreur, traduit selon Accept-Language.',
    example: 'Données invalides',
  })
  title!: string;

  @ApiProperty({ description: 'Code HTTP.', example: 400 })
  status!: number;

  @ApiPropertyOptional({
    description: 'Détail de l’erreur, traduit selon Accept-Language.',
    example: 'Un ou plusieurs champs sont invalides.',
  })
  detail?: string;

  @ApiPropertyOptional({
    description: 'URL de la requête concernée.',
    example: '/v1/auth/register',
  })
  instance?: string;

  @ApiPropertyOptional({
    description: 'Code métier stable, non traduit.',
    example: 'auth.contact_required',
  })
  code?: string;

  @ApiPropertyOptional({
    description: 'Identifiant de corrélation de la requête.',
    example: '01a1a933-4d37-7dd6-a78b-0b61abc1f3a7',
  })
  correlationId?: string;

  @ApiPropertyOptional({
    description: 'Détails de validation Zod, un élément par erreur de champ.',
    type: [ProblemFieldErrorResponse],
  })
  errors?: ProblemFieldErrorResponse[];
}
