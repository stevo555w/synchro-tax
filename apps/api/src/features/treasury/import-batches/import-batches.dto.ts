/**
 * Rôle : source de vérité des contrats d'entrée, de sortie et des états de
 * `import_batches`.
 *
 * Les schémas Zod valident les filtres et sélections à l'exécution; les
 * classes décorées avec `@ApiProperty` décrivent les mêmes formes dans
 * OpenAPI. Les types de liste partagés par le repository, le service et le
 * contrôleur sont déclarés dans ce fichier plutôt que déduits d'un repository.
 *
 * Cycle de vie :
 * - `uploaded` : propositions conservées et en attente de sélection;
 * - `validated` : sélection appliquée aux lignes, avant création finale;
 * - `applied` : application transactionnelle terminée;
 * - `failed` : traitement échoué;
 * - `cancelled` : lot annulé sans application.
 *
 * Invariants :
 * - les identifiants PostgreSQL `bigint` sont transmis en chaînes décimales;
 * - l'organisation et l'acteur viennent du contexte authentifié;
 * - seul un lot `bank_statement` peut créer des mouvements Treasury;
 * - les états et compteurs de réponse sont contrôlés par le repository;
 * - une application sélectionne au plus 5 000 propositions et est atomique.
 *
 * Dépend de `zod` pour la validation runtime et de `@nestjs/swagger` pour
 * les métadonnées des modèles OpenAPI.
 * Ressources DB : `import_batches`, `import_rows`, `financial_accounts`,
 * `account_transactions`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Natures de lots persistées dans `import_batches.kind`.
 *
 * `bank_statement` est la seule nature actuellement appliquée par le workflow
 * Treasury; les autres valeurs représentent les intégrations prévues par le
 * schéma global.
 */
export const IMPORT_KINDS = [
  'bank_statement',
  'accounting_entries',
  'parties',
  'invoices',
] as const;
/** Union fermée des types de lots connus par la base. */
export type ImportKind = (typeof IMPORT_KINDS)[number];

/** États possibles d'un lot durant son cycle de vie. */
export const IMPORT_STATUSES = [
  'uploaded',
  'validated',
  'applied',
  'failed',
  'cancelled',
] as const;
/**
 * Union TypeScript des statuts persistés dans `import_batches.status`.
 */
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

/**
 * Valide les filtres et la pagination keyset des lots de l'organisation.
 *
 * Les query strings numériques sont converties par Zod; les propriétés
 * inconnues sont rejetées.
 */
export const ListImportBatchesQuerySchema = z
  .object({
    /** Nombre maximal de lignes, entre 1 et 200. */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre maximal de lots retournés, de 1 à 200 (défaut 50).'),
    /** Curseur keyset opaque de continuation. */
    cursor: z.string().optional().describe('Curseur keyset opaque.'),
    /** Filtre facultatif par type d'import. */
    kind: z
      .enum(IMPORT_KINDS)
      .optional()
      .describe('Filtre facultatif par nature du lot.'),
    /** Filtre facultatif par état du lot. */
    status: z
      .enum(IMPORT_STATUSES)
      .optional()
      .describe('Filtre facultatif par état du cycle de vie.'),
  })
  .strict()
  .describe('Filtres de pagination et recherche des lots d’import.');

/**
 * Valide la sélection des propositions à appliquer pour un relevé bancaire.
 *
 * Chaque ID doit être un entier `bigint` positif représentable par
 * PostgreSQL. L'unicité de la sélection est contrôlée par le repository afin
 * de renvoyer une erreur métier explicite.
 */
export const ApplyImportSchema = z
  .object({
    /** Identifiants bigint en chaînes décimales pour éviter la perte de précision. */
    acceptedRowIds: z
      .array(
        z
          .string()
          .regex(/^[1-9]\d{0,18}$/)
          .refine((value) => BigInt(value) <= 9_223_372_036_854_775_807n)
          .describe('Identifiant bigint positif d’une ligne de proposition.'),
      )
      .max(5000)
      .describe('Jusqu’à 5 000 identifiants de propositions acceptées.'),
  })
  .strict()
  .describe('Lignes acceptées à appliquer atomiquement pour un lot.');

/** Type inféré des paramètres après coercion des valeurs de query string. */
export type ListImportBatchesQuery = z.infer<
  typeof ListImportBatchesQuerySchema
>;
/** Type inféré de la liste de lignes bigint après validation de Zod. */
export type ApplyImportDto = z.infer<typeof ApplyImportSchema>;

/**
 * Modèle OpenAPI des paramètres de recherche paginée des lots d'import.
 *
 * La valeur `limit` est exposée en nombre dans Swagger et convertie depuis la
 * query string par `ListImportBatchesQuerySchema`.
 */
export class ListImportBatchesQueryDto {
  /** Nombre de lignes demandé; la chaîne HTTP est convertie par Zod. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments demandé (1–200, défaut 50).',
  })
  limit?: number;

  /** Curseur opaque retourné par la page précédente. */
  @ApiPropertyOptional({ type: String, description: 'Curseur keyset opaque.' })
  cursor?: string;

  /** Type de lot à inclure dans les résultats. */
  @ApiPropertyOptional({
    enum: IMPORT_KINDS,
    description: 'Filtre par nature d’import.',
  })
  kind?: ImportKind;

  /** État de lot à inclure dans les résultats. */
  @ApiPropertyOptional({
    enum: IMPORT_STATUSES,
    description: 'Filtre par état du lot.',
  })
  status?: ImportStatus;
}

/**
 * Modèle OpenAPI du corps d'application d'un lot de relevé.
 *
 * Les ID restent des chaînes pour ne pas perdre de précision lorsqu'ils
 * dépassent la plage entière exacte de JavaScript.
 */
export class ApplyImportBodyDto {
  /** Bigints sous forme de chaînes décimales; au plus 5 000 identifiants. */
  @ApiProperty({
    type: [String],
    maxItems: 5000,
    items: { pattern: '^[1-9][0-9]{0,18}$' },
    example: ['101', '102'],
    description:
      'IDs bigint des propositions à appliquer. Les doublons sont refusés.',
  })
  acceptedRowIds!: string[];
}

/**
 * Modèle OpenAPI et contrat partagé de réponse d'un lot d'import.
 *
 * Les compteurs sont des nombres validés par PostgreSQL; les dates sont
 * sérialisées au format ISO et les champs d'acteur/organisation ne sont
 * jamais contrôlés par le corps fourni par le client.
 */
export class ImportBatchResponseDto {
  /** UUID primaire du lot. */
  @ApiProperty({ format: 'uuid', description: 'UUID primaire du lot.' })
  id!: string;

  /** UUID de l'organisation propriétaire, dérivé du contexte authentifié. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID de l’organisation propriétaire.',
  })
  organizationId!: string;

  /** Nature du traitement ayant créé le lot. */
  @ApiProperty({
    enum: IMPORT_KINDS,
    description: 'Nature du traitement ayant créé le lot.',
  })
  kind!: ImportKind;

  /** UUID du document source, ou null si le document n'est pas persisté. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'UUID du document source, ou null s’il n’est pas conservé.',
  })
  sourceDocumentId!: string | null;

  /** UUID du compte financier source d'un relevé, ou null. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'UUID du compte source, ou null hors relevé bancaire.',
  })
  financialAccountId!: string | null;

  /** État courant du cycle d'import. */
  @ApiProperty({
    enum: IMPORT_STATUSES,
    description: 'État courant du cycle d’import.',
  })
  status!: ImportStatus;

  /** Nombre total de propositions dans le lot. */
  @ApiProperty({
    type: Number,
    minimum: 0,
    description: 'Nombre total de propositions dans le lot.',
  })
  totalRows!: number;

  /** Nombre de propositions actuellement acceptées. */
  @ApiProperty({
    type: Number,
    minimum: 0,
    description: 'Nombre de propositions actuellement acceptées.',
  })
  acceptedRows!: number;

  /** Nombre de propositions rejetées. */
  @ApiProperty({
    type: Number,
    minimum: 0,
    description: 'Nombre de propositions rejetées.',
  })
  rejectedRows!: number;

  /** Nombre de propositions reconnues comme doublons. */
  @ApiProperty({
    type: Number,
    minimum: 0,
    description: 'Nombre de propositions reconnues comme doublons.',
  })
  duplicateRows!: number;

  /** Résumé des avertissements d'import, ou null sans avertissement. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Résumé des avertissements d’import, ou null.',
  })
  errorSummary!: string | null;

  /** UUID de l'utilisateur ayant créé le lot. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID de l’utilisateur créateur.',
  })
  createdBy!: string;

  /** Date de création ISO-8601. */
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Horodatage ISO de création.',
  })
  createdAt!: string;

  /** Date d'application du lot, ou null tant qu'il n'est pas appliqué. */
  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    description: 'Horodatage ISO d’application, ou null avant application.',
  })
  appliedAt!: string | null;

  /** UUID de l'utilisateur ayant appliqué le lot, ou null. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'UUID de l’utilisateur ayant appliqué le lot, ou null.',
  })
  appliedBy!: string | null;
}

/**
 * Modèle OpenAPI du résultat de l'application atomique d'un relevé.
 *
 * `batch` contient l'état final et `createdTransactions` le nombre de
 * mouvements créés pendant la transaction.
 */
export class AppliedImportResponseDto {
  /** Lot après transition vers son état appliqué. */
  @ApiProperty({
    type: ImportBatchResponseDto,
    description: 'Lot après transition vers son état appliqué.',
  })
  batch!: ImportBatchResponseDto;

  /** Nombre de mouvements de trésorerie créés dans la transaction. */
  @ApiProperty({
    type: Number,
    minimum: 0,
    description: 'Nombre de mouvements créés dans la transaction.',
  })
  createdTransactions!: number;
}

/**
 * Enveloppe HTTP paginée des lots d'import.
 *
 * Cette classe est la forme publique `items`; la couche applicative utilise
 * `ImportBatchesListResultDto` pour les lignes et le curseur du dépôt.
 */
export class ImportBatchesPageResponseDto {
  /** Lots présents dans la page courante. */
  @ApiProperty({
    type: [ImportBatchResponseDto],
    description: 'Lots inclus dans la page courante.',
  })
  items!: ImportBatchResponseDto[];

  /** Curseur de continuation, ou null lorsque la page est terminale. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Curseur de continuation, ou null si la page est terminale.',
  })
  nextCursor!: string | null;
}

/**
 * Page de résultats partagée par le repository, le service et le contrôleur.
 *
 * Le contrôleur adapte `rows` en `items` pour conserver l'enveloppe HTTP
 * documentée par `ImportBatchesPageResponseDto`.
 */
export interface ImportBatchesListResultDto {
  /** Lots projetés constituant la page courante. */
  rows: ImportBatchResponseDto[];
  /** Curseur keyset opaque pour la page suivante, ou null en fin de liste. */
  nextCursor: string | null;
}
