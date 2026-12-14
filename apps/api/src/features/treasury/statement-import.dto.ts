import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

import { ImportBatchResponseDto } from './import-batches/import-batches.dto';

/**
 * Rôle : contrat d'entrée et modèles OpenAPI de l'analyse de relevés.
 *
 * Le fichier est transmis en base64 à un service externe de parsing. Il n'est
 * pas conservé par cette ressource; seules les propositions normalisées sont
 * persistées dans un lot d'import à valider avant toute création de mouvement.
 */
/** Types MIME admis pour un relevé bancaire. */
export const STATEMENT_IMPORT_MIME_TYPES = [
  'text/csv',
  'application/csv',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
] as const;

/** Union des types MIME autorisés pour un relevé bancaire. */
export type StatementImportMimeType =
  (typeof STATEMENT_IMPORT_MIME_TYPES)[number];

/** Ordres de date disponibles pour lever une ambiguïté dans le relevé. */
export const STATEMENT_DATE_FORMATS = ['DMY', 'MDY', 'YMD'] as const;

/** Union des ordres de date interprétables par le parseur. */
export type StatementDateFormat = (typeof STATEMENT_DATE_FORMATS)[number];

/** Formats de fichier que le parseur peut détecter. */
export const PARSED_STATEMENT_FORMATS = ['csv', 'xlsx', 'pdf'] as const;

/** Union fermée des formats de relevé retournés par le parseur. */
export type ParsedStatementFormat = (typeof PARSED_STATEMENT_FORMATS)[number];

/** Valide le fichier et le compte cible avant tout appel au parseur externe. */
export const ParseStatementImportSchema = z
  .object({
    /** Compte financier ouvert appartenant à l'organisation courante. */
    financialAccountId: z.uuid(),
    /** Nom de fichier source, sans chemin local. */
    filename: z.string().trim().min(1).max(255),
    /** Type MIME exact correspondant au format téléversé. */
    mimeType: z.enum(STATEMENT_IMPORT_MIME_TYPES),
    /** Fichier base64 (taille encodée bornée à environ 10 Mio). */
    contentBase64: z
      .string()
      .min(4)
      .max(14_000_000)
      .regex(
        /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/,
      ),
    /** Ordre des dates, si le format du relevé ne peut pas être détecté. */
    dateFormat: z.enum(STATEMENT_DATE_FORMATS).optional(),
  })
  .strict()
  .describe('Fichier de relevé à analyser et compte financier de destination.');

/** Type inféré du corps accepté après validation runtime du fichier. */
export type ParseStatementImportDto = z.infer<
  typeof ParseStatementImportSchema
>;

/** Corps HTTP documenté pour l'analyse d'un relevé bancaire. */
export class ParseStatementImportBodyDto {
  /** UUID du compte financier destinataire des mouvements proposés. */
  @ApiProperty({
    format: 'uuid',
    description:
      'Compte financier de destination, ouvert et appartenant au tenant.',
  })
  financialAccountId!: string;

  /** Nom de fichier transmis au parseur, limité à 255 caractères. */
  @ApiProperty({
    minLength: 1,
    maxLength: 255,
    example: 'releve.csv',
    description: 'Nom du fichier sans chemin local.',
  })
  filename!: string;

  /** Type MIME exact du fichier à analyser. */
  @ApiProperty({
    enum: STATEMENT_IMPORT_MIME_TYPES,
    example: 'text/csv',
    description: 'Type MIME exact correspondant au contenu téléversé.',
  })
  mimeType!: StatementImportMimeType;

  /** Contenu du fichier encodé en base64; le fichier brut n'est pas persisté. */
  @ApiProperty({
    type: String,
    format: 'byte',
    minLength: 4,
    maxLength: 14_000_000,
    description:
      'Fichier complet encodé en base64, limité à 14 000 000 caractères.',
  })
  contentBase64!: string;

  /** Format de date à privilégier lorsque les dates du fichier sont ambiguës. */
  @ApiPropertyOptional({
    enum: STATEMENT_DATE_FORMATS,
    description: 'Ordre de date à utiliser si le relevé reste ambigu.',
  })
  dateFormat?: StatementDateFormat;
}

/** Résultat HTTP d'analyse : lot en attente et aperçu des propositions. */
export class ParseStatementImportResponseDto {
  /** Lot créé à l'état `uploaded`, sans mouvement appliqué. */
  @ApiProperty({
    type: ImportBatchResponseDto,
    description: 'Lot créé à l’état uploaded, sans mouvement appliqué.',
  })
  batch!: ImportBatchResponseDto;

  /** Format détecté dans le fichier transmis. */
  @ApiProperty({
    enum: PARSED_STATEMENT_FORMATS,
    description: 'Format reconnu par le parseur.',
  })
  detectedFormat!: ParsedStatementFormat;

  /** Nombre de lignes proposées pour revue. */
  @ApiProperty({
    type: Number,
    minimum: 0,
    description: 'Nombre de lignes proposées pour revue.',
  })
  proposalCount!: number;

  /** Avertissements de parsing associés à la proposition. */
  @ApiProperty({
    type: [String],
    description: 'Avertissements de parsing associés au lot.',
  })
  warnings!: string[];
}
