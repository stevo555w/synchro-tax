/**
 * Rôle : source de vérité des contrats d'entrée et de sortie des propositions
 * `import_rows`.
 *
 * Les schémas Zod valident les filtres et les identifiants bigint; les classes
 * décorées avec `@ApiProperty` exposent les formes HTTP à OpenAPI. Les types
 * partagés par le repository, le service et le contrôleur sont déclarés dans
 * ce fichier, sans dépendance de retour vers les types du repository.
 *
 * Règles de la ressource :
 * - les lignes sont en lecture seule via cette API; leurs transitions sont
 *   effectuées pendant l'application du lot;
 * - chaque recherche de liste exige un UUID `batchId` pour rester limitée à
 *   un lot de l'organisation active;
 * - les identifiants PostgreSQL `bigint` sont des chaînes décimales positives,
 *   sans conversion en `number`;
 * - le curseur suit l'ordre croissant de l'identifiant bigint;
 * - `raw` contient les valeurs normalisées et peut varier selon le format
 *   d'import; les erreurs sont exposées par leurs codes stables et détails.
 *
 * Dépend de `zod` pour la validation runtime et de `@nestjs/swagger` pour
 * les modèles OpenAPI.
 * Ressources DB : `import_rows`, `import_batches`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Valide un identifiant bigint positif utilisé par le chemin et le curseur.
 *
 * La borne supérieure correspond au maximum signé de PostgreSQL `bigint`;
 * conserver le résultat comme chaîne évite toute perte de précision.
 */
export const ImportRowIdSchema = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine((value) => BigInt(value) <= 9_223_372_036_854_775_807n)
  .describe('Identifiant bigint positif transmis en chaîne décimale.');

/** Type runtime d'un identifiant bigint de ligne après validation Zod. */
export type ImportRowId = z.infer<typeof ImportRowIdSchema>;

/**
 * États persistés d'une proposition individuelle.
 *
 * `accepted` est éligible à l'application, `rejected` a été écarté et
 * `duplicate` correspond à une empreinte déjà importée.
 */
export const IMPORT_ROW_STATUSES = [
  'accepted',
  'rejected',
  'duplicate',
] as const;
/** Union fermée des états de ligne reconnus par Treasury. */
export type ImportRowStatus = (typeof IMPORT_ROW_STATUSES)[number];

/**
 * Valide le lot parent, la pagination et le filtre d'état optionnel.
 *
 * Le lot est obligatoire pour empêcher une énumération transversale des
 * lignes; son appartenance à l'organisation est vérifiée par le repository.
 */
export const ListImportRowsQuerySchema = z
  .object({
    /** UUID du lot parent obligatoire pour garder la liste bornée au lot. */
    batchId: z.uuid().describe('UUID du lot parent à consulter.'),
    /** Nombre maximal de lignes, entre 1 et 200. */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre maximal de lignes, de 1 à 200 (défaut 50).'),
    /** Curseur bigint opaque retourné par la page précédente. */
    cursor: z.string().optional().describe('Curseur bigint opaque de reprise.'),
    /** Filtre facultatif par état de proposition. */
    status: z
      .enum(IMPORT_ROW_STATUSES)
      .optional()
      .describe('Filtre facultatif par état de proposition.'),
  })
  .strict()
  .describe('Filtres de consultation paginée des lignes d’un lot.');

/** Type inféré des filtres après coercion et validation par Zod. */
export type ListImportRowsQuery = z.infer<typeof ListImportRowsQuerySchema>;

/**
 * Modèle OpenAPI des filtres de liste des propositions d'un lot.
 *
 * La query string `limit` est transformée et validée par Zod; `batchId` est
 * requis et aucun paramètre tenant n'est exposé.
 */
export class ListImportRowsQueryDto {
  /** UUID du lot parent dont les propositions doivent être consultées. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID du lot parent.',
  })
  batchId!: string;

  /** Taille de page; la chaîne HTTP est convertie en entier par Zod. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments demandé (1–200, défaut 50).',
  })
  limit?: number;

  /** Curseur opaque de continuation utilisant l'identifiant bigint. */
  @ApiPropertyOptional({
    type: String,
    description: 'Curseur keyset bigint opaque de continuation.',
  })
  cursor?: string;

  /** Filtre facultatif sur l'état de la proposition. */
  @ApiPropertyOptional({
    enum: IMPORT_ROW_STATUSES,
    description: 'Filtre par état de proposition.',
  })
  status?: ImportRowStatus;
}

/**
 * Modèle OpenAPI et contrat partagé d'une proposition importée.
 *
 * Les champs `raw` reflètent les données normalisées du parseur. Les
 * identifiants bigint restent des chaînes et les champs de cible restent nuls
 * tant que le lot n'a pas été appliqué.
 */
export class ImportRowResponseDto {
  /** Identifiant bigint décimal sérialisé en chaîne. */
  @ApiProperty({
    type: String,
    pattern: '^[1-9][0-9]{0,18}$',
    example: '101',
    description:
      'Identifiant bigint décimal sérialisé sans perte de précision.',
  })
  id!: ImportRowId;

  /** UUID de l'organisation propriétaire, dérivé du contexte authentifié. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID de l’organisation propriétaire.',
  })
  organizationId!: string;

  /** UUID du lot parent. */
  @ApiProperty({ format: 'uuid', description: 'UUID du lot parent.' })
  batchId!: string;

  /** Position de la proposition dans le document source, à partir de 1. */
  @ApiProperty({
    type: Number,
    minimum: 1,
    description: 'Position de la ligne dans le relevé, à partir de 1.',
  })
  rowNumber!: number;

  /** État de validation ou de déduplication de la proposition. */
  @ApiProperty({
    enum: IMPORT_ROW_STATUSES,
    description: 'État de validation ou déduplication de la proposition.',
  })
  status!: ImportRowStatus;

  /** Empreinte stable de déduplication, ou null si indisponible. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Empreinte de déduplication, ou null si indisponible.',
  })
  fingerprint!: string | null;

  /** Champs normalisés de la ligne source; la forme dépend du type de relevé. */
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Valeurs normalisées de la ligne source, dépendantes du format.',
  })
  raw!: Record<string, unknown>;

  /** Code stable de rejet/déduplication, ou null si la ligne est valide. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Code d’erreur stable, ou null si la ligne est valide.',
  })
  errorCode!: string | null;

  /** Explication lisible de l'erreur, ou null sans erreur. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Détail lisible de l’erreur, ou null.',
  })
  errorDetail!: string | null;

  /** Type de l'entité éventuellement créée après application, ou null. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Type d’entité créée après application, ou null.',
  })
  targetType!: string | null;

  /** Identifiant de l'entité cible, ou null avant application. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Identifiant de l’entité cible, ou null avant application.',
  })
  targetId!: string | null;
}

/**
 * Enveloppe HTTP paginée des propositions d'un lot.
 */
export class ImportRowsPageResponseDto {
  /** Propositions et erreurs incluses dans la page courante. */
  @ApiProperty({
    type: [ImportRowResponseDto],
    description: 'Lignes incluses dans la page courante.',
  })
  items!: ImportRowResponseDto[];

  /** Curseur de continuation, ou null lorsque la page est terminale. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Curseur de continuation, ou null si la page est terminale.',
  })
  nextCursor!: string | null;
}

/**
 * Résultat de liste partagé entre le repository, le service et le contrôleur.
 *
 * Le contrôleur convertit `rows` en `items` pour suivre le contrat HTTP
 * `ImportRowsPageResponseDto`.
 */
export interface ImportRowsListResultDto {
  /** Propositions de la page courante, déjà bornées au lot demandé. */
  rows: ImportRowResponseDto[];
  /** Curseur bigint de continuation, ou null en fin de liste. */
  nextCursor: string | null;
}
