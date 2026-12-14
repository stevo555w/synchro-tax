/**
 * Rôle : contrats Zod runtime et modèles OpenAPI de `account_transactions`.
 *
 * Cette ressource représente les mouvements réels d'un compte financier :
 * encaissement/décaissement signé, source, date et état de rapprochement.
 * Elle ne crée aucune écriture comptable : elle ne fait que lire/lier une
 * écriture validée existante dans `accounting_entries`.
 *
 * Invariants :
 * - montant NUMERIC(18,2) non nul, exposé en chaîne décimale exacte;
 * - devise obligatoire et toujours identique à celle du compte financier;
 * - date du mouvement jamais antérieure à `financial_accounts.opening_date`;
 * - `externalId` est un identifiant stable optionnel des imports/API;
 * - `matchStatus = matched` exige une `accountingEntryId`;
 * - `source`, `matchStatus`, `accountingEntryId` et `importBatchId` sont
 *   calculés par Treasury, jamais acceptés dans le DTO de création.
 *
 * Les classes Swagger décrivent les formes HTTP sans remplacer les schémas
 * Zod, qui demeurent la validation d'exécution. Les réponses exposent les
 * projections publiées par le repository et jamais les lignes SQL brutes.
 *
 * Ressources DB : `account_transactions`, `financial_accounts`,
 * `accounting_entries`, `import_batches`.
 *
 * Permissions : lecture `accounting.read`, écriture `accounting.write`.
 * Migrations : `0001_foundation`, `0017_treasury_ledger`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Source persistante d'un mouvement de trésorerie.
 *
 * - `manual` : saisi par un utilisateur dans l'API.
 * - `import` : créé depuis une ligne d'un relevé importé.
 * - `api` : reçu depuis une intégration fournisseur.
 * - `provider` : reçu depuis un fournisseur bancaire/MoMo.
 *
 * Cette constante correspond à l'énumération PostgreSQL `transaction_source`
 * définie dans la migration `0001_foundation`.
 */
export const TRANSACTION_SOURCES = [
  'manual',
  'import',
  'api',
  'provider',
] as const;
/** Union des sources persistantes autorisées pour un mouvement Treasury. */
export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];

/**
 * Chaîne décimale acceptée pour les montants NUMERIC(18,2).
 * Le signe encode la direction : positif = recette, négatif = dépense.
 * Les montants nuls sont interdits par la garde PostgreSQL.
 */
const decimalAmount = z
  .string()
  .regex(/^-?(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/)
  .refine((value) => Number(value) !== 0, 'Le montant ne peut pas être nul.')
  .describe(
    'Montant NUMERIC(18,2) signé en chaîne exacte : positif pour une recette, négatif pour une dépense.',
  );

/**
 * Valeurs persistées du workflow de rapprochement d'un mouvement.
 *
 * Les états sont exclusifs : un mouvement peut être en attente, rapproché
 * avec une écriture comptable, ou explicitement ignoré.
 */
export const TRANSACTION_MATCH_STATUSES = [
  'unmatched',
  'matched',
  'ignored',
] as const;
/** États possibles du workflow de rapprochement d'un mouvement. */
export type TransactionMatchStatus =
  (typeof TRANSACTION_MATCH_STATUSES)[number];

/**
 * Contrat de création d'un mouvement manuel.
 *
 * L'organisation, la source, le statut de rapprochement, le lot d'import et
 * l'écriture liée sont dérivés du contexte ou gérés par les use-cases; ils ne
 * sont volontairement pas des champs acceptés par le client.
 */
export const CreateAccountTransactionsSchema = z
  .object({
    /** UUID du compte de trésorerie ouvert appartenant à l'organisation. */
    financialAccountId: z
      .uuid()
      .describe('UUID du compte de trésorerie auquel rattacher le mouvement.'),
    /** Date effective du mouvement, au format ISO `YYYY-MM-DD`. */
    occurredOn: z.iso
      .date()
      .describe('Date effective du mouvement au format ISO 8601.'),
    /** Montant signé exact; son signe détermine le sens du mouvement. */
    amount: decimalAmount,
    /** Code devise ISO 4217, identique à la devise du compte. */
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .describe('Code devise ISO 4217 en majuscules, par exemple XAF.'),
    /** Libellé métier du mouvement, nettoyé des espaces périphériques. */
    description: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .describe('Libellé non vide du mouvement, limité à 500 caractères.'),
    /** Référence source facultative utile à la déduplication d'import/API. */
    externalId: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .nullable()
      .optional()
      .describe('Identifiant externe stable, ou null si non applicable.'),
  })
  .strict()
  .describe('Corps de création d’un mouvement manuel non rapproché.');

/**
 * Filtres de liste des mouvements, incluant la pagination par curseur.
 *
 * `occurredFrom` et `occurredTo` sont inclusifs; si les deux sont fournis,
 * la date de début doit précéder ou égaler la date de fin.
 */
export const ListAccountTransactionsQuerySchema = z
  .object({
    /** Taille de page bornée, utilisée par la pagination keyset. */
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre de résultats demandé, de 1 à 200 (défaut 50).'),
    /** Curseur opaque retourné par la page précédente. */
    cursor: z
      .string()
      .optional()
      .describe('Curseur keyset opaque de continuation.'),
    /** Limite la page à un compte financier. */
    financialAccountId: z
      .uuid()
      .optional()
      .describe('Filtre optionnel par UUID du compte financier.'),
    /** Limite la page à un état du rapprochement. */
    matchStatus: z
      .enum(TRANSACTION_MATCH_STATUSES)
      .optional()
      .describe('Filtre optionnel sur l’état de rapprochement.'),
    /** Borne inclusive inférieure de date effective. */
    occurredFrom: z.iso
      .date()
      .optional()
      .describe('Date effective minimale incluse (YYYY-MM-DD).'),
    /** Borne inclusive supérieure de date effective. */
    occurredTo: z.iso
      .date()
      .optional()
      .describe('Date effective maximale incluse (YYYY-MM-DD).'),
  })
  .strict()
  .refine(
    ({ occurredFrom, occurredTo }) =>
      !occurredFrom || !occurredTo || occurredFrom <= occurredTo,
    { message: 'occurredFrom doit précéder occurredTo.' },
  )
  .describe('Filtres de recherche et de pagination des mouvements.');

/**
 * Corps de confirmation d'un rapprochement avec une écriture comptable.
 *
 * La validité métier de l'écriture (tenant, statut, montant, devise et sens)
 * est revérifiée par le repository au moment de la mutation.
 */
export const MatchAccountTransactionSchema = z
  .object({
    /** UUID de l’écriture comptable validée à lier au mouvement. */
    accountingEntryId: z
      .uuid()
      .describe(
        'UUID de l’écriture comptable à confirmer comme rapprochement.',
      ),
  })
  .strict()
  .describe('Écriture comptable à lier explicitement au mouvement.');

/** Type inféré du schéma de création manuelle. */
export type CreateAccountTransactionsDto = z.infer<
  typeof CreateAccountTransactionsSchema
>;
/** Type inféré des paramètres de liste validés. */
export type ListAccountTransactionsQuery = z.infer<
  typeof ListAccountTransactionsQuerySchema
>;
/** Type inféré du corps de confirmation de rapprochement. */
export type MatchAccountTransactionDto = z.infer<
  typeof MatchAccountTransactionSchema
>;

/**
 * Modèle OpenAPI du corps de saisie d'un mouvement manuel.
 *
 * Les champs d'organisation, de source, de statut et de rapprochement sont
 * volontairement absents : ils sont imposés par le contexte et le workflow
 * Treasury.
 */
export class CreateAccountTransactionBodyDto {
  /** UUID du compte financier ouvert auquel rattacher le mouvement. */
  @ApiProperty({
    format: 'uuid',
    description: 'Compte de trésorerie ouvert auquel rattacher le mouvement.',
  })
  financialAccountId!: string;

  /** Date effective au format ISO-8601 `YYYY-MM-DD`. */
  @ApiProperty({
    type: String,
    format: 'date',
    example: '2026-12-03',
    description: 'Date effective du mouvement au format ISO-8601.',
  })
  occurredOn!: string;

  /** Montant signé exact; positif pour une entrée et négatif pour une sortie. */
  @ApiProperty({
    type: String,
    pattern: '^-?(?:0|[1-9][0-9]{0,15})(?:\\.[0-9]{1,2})?$',
    example: '-1250.00',
    description:
      'Montant NUMERIC(18,2) exact et non nul; positif = recette, négatif = dépense.',
  })
  amount!: string;

  /** Devise ISO 4217 identique à celle du compte financier. */
  @ApiProperty({
    pattern: '^[A-Z]{3}$',
    example: 'XAF',
    description: 'Code devise ISO 4217 identique à celui du compte.',
  })
  currency!: string;

  /** Libellé métier non vide, limité à 500 caractères. */
  @ApiProperty({
    minLength: 1,
    maxLength: 500,
    description: 'Libellé métier non vide, nettoyé des espaces périphériques.',
  })
  description!: string;

  /** Identifiant fournisseur stable facultatif, ou null. */
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 255,
    description: 'Identifiant externe stable, ou null si non applicable.',
  })
  externalId?: string | null;
}

/**
 * Modèle OpenAPI des filtres de consultation paginée des mouvements.
 *
 * Les paramètres sont convertis et validés par
 * `ListAccountTransactionsQuerySchema` avant leur utilisation.
 */
export class ListAccountTransactionsQueryDto {
  /** Nombre de lignes demandé; la valeur de query string est convertie par Zod. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments demandé (1–200, défaut 50).',
  })
  limit?: number;

  /** Curseur keyset opaque retourné par la page précédente. */
  @ApiPropertyOptional({ type: String, description: 'Curseur keyset opaque.' })
  cursor?: string;

  /** Filtre facultatif par compte financier. */
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filtre par compte financier.',
  })
  financialAccountId?: string;

  /** Filtre facultatif par état du rapprochement. */
  @ApiPropertyOptional({
    enum: TRANSACTION_MATCH_STATUSES,
    description: 'Filtre par état du rapprochement.',
  })
  matchStatus?: TransactionMatchStatus;

  /** Borne inclusive de date la plus ancienne. */
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: 'Borne minimale inclusive de date effective.',
  })
  occurredFrom?: string;

  /** Borne inclusive de date la plus récente. */
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description:
      'Borne maximale inclusive de date effective; doit être ≥ occurredFrom.',
  })
  occurredTo?: string;
}

/**
 * Modèle OpenAPI du corps de confirmation explicite d'un rapprochement.
 */
export class MatchAccountTransactionBodyDto {
  /** UUID de l'écriture comptable validée à lier au mouvement. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID de l’écriture comptable validée à lier au mouvement.',
  })
  accountingEntryId!: string;
}

/**
 * Modèle OpenAPI et contrat partagé de réponse pour un mouvement Treasury.
 *
 * Les montants restent des chaînes afin de préserver la précision de
 * PostgreSQL `NUMERIC`; les dates sont exposées sous forme de chaînes ISO.
 */
export class AccountTransactionResponseDto {
  /** UUID primaire du mouvement. */
  @ApiProperty({ format: 'uuid', description: 'UUID primaire du mouvement.' })
  id!: string;

  /** UUID de l'organisation propriétaire, dérivé du contexte authentifié. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID de l’organisation propriétaire.',
  })
  organizationId!: string;

  /** UUID du compte financier auquel le mouvement est rattaché. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID du compte financier associé.',
  })
  financialAccountId!: string;

  /** Date effective au format ISO-8601 `YYYY-MM-DD`. */
  @ApiProperty({
    type: String,
    format: 'date',
    description: 'Date effective au format ISO-8601.',
  })
  occurredOn!: string;

  /** Montant signé exact; positif pour une recette, négatif pour une dépense. */
  @ApiProperty({
    type: String,
    example: '-1250.00',
    description: 'Montant signé exact; recette positive, dépense négative.',
  })
  amount!: string;

  /** Code devise ISO 4217 du mouvement. */
  @ApiProperty({
    example: 'XAF',
    description: 'Code devise ISO 4217 du mouvement.',
  })
  currency!: string;

  /** Libellé du mouvement. */
  @ApiProperty({
    example: 'Paiement fournisseur',
    description: 'Libellé métier du mouvement.',
  })
  description!: string;

  /** Référence source externe; null si le mouvement n'en a pas. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Référence externe, ou null si absente.',
  })
  externalId!: string | null;

  /** Origine persistée du mouvement. */
  @ApiProperty({
    enum: TRANSACTION_SOURCES,
    description: 'Origine persistée du mouvement.',
  })
  source!: TransactionSource;

  /** État actuel du rapprochement. */
  @ApiProperty({
    enum: TRANSACTION_MATCH_STATUSES,
    description: 'État courant du rapprochement.',
  })
  matchStatus!: TransactionMatchStatus;

  /** UUID de l'écriture liée, null hors statut `matched`. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'UUID de l’écriture liée, null hors statut matched.',
  })
  accountingEntryId!: string | null;

  /** UUID du lot d'import d'origine, null pour les saisies manuelles. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'UUID du lot source, null hors import.',
  })
  importBatchId!: string | null;

  /** Horodatage ISO de création du mouvement. */
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Horodatage ISO de création.',
  })
  createdAt!: string;
}

/**
 * Enveloppe OpenAPI d'une page de mouvements et de son curseur keyset.
 */
export class AccountTransactionsPageResponseDto {
  /** Mouvements inclus dans la page courante. */
  @ApiProperty({
    type: [AccountTransactionResponseDto],
    description: 'Mouvements inclus dans la page courante.',
  })
  items!: AccountTransactionResponseDto[];

  /** Curseur de continuation, ou null lorsque la page est terminale. */
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Curseur de continuation, ou null si la page est terminale.',
  })
  nextCursor!: string | null;
}

/**
 * Modèle OpenAPI de la contribution des critères au score de rapprochement.
 */
export class ReconciliationScoreBreakdownDto {
  /** Points attribués à la concordance du montant, sur 40. */
  @ApiProperty({ type: Number, minimum: 0, maximum: 40 })
  amount!: number;

  /** Points attribués à la proximité des dates, sur 25. */
  @ApiProperty({ type: Number, minimum: 0, maximum: 25 })
  date!: number;

  /** Points attribués à la similarité des libellés, sur 25. */
  @ApiProperty({ type: Number, minimum: 0, maximum: 25 })
  label!: number;

  /** Points attribués à la concordance du sens, sur 10. */
  @ApiProperty({ type: Number, minimum: 0, maximum: 10 })
  direction!: number;
}

/**
 * Modèle OpenAPI d'une écriture proposée par le moteur de rapprochement.
 *
 * Une proposition reste consultative jusqu'à sa confirmation par l'API.
 */
export class ReconciliationCandidateResponseDto {
  /** UUID de l'écriture comptable candidate. */
  @ApiProperty({ format: 'uuid' })
  id!: string;

  /** Numéro séquentiel affiché dans Accounting. */
  @ApiProperty({ type: String })
  entryNumber!: string;

  /** Date comptable de l'écriture validée. */
  @ApiProperty({ type: String, format: 'date' })
  entryDate!: string;

  /** Montant décimal exact de l'écriture. */
  @ApiProperty({ type: String })
  amount!: string;

  /** Devise ISO 4217 de l'écriture candidate. */
  @ApiProperty({ pattern: '^[A-Z]{3}$' })
  currency!: string;

  /** Nature comptable utilisée pour vérifier le sens du mouvement. */
  @ApiProperty({ enum: ['income', 'expense'] })
  kind!: 'income' | 'expense';

  /** Score global attribué par le classement, de 0 à 100. */
  @ApiProperty({ type: Number, minimum: 0, maximum: 100 })
  score!: number;

  /** Seuil minimal appliqué par le classement pour ce candidat. */
  @ApiProperty({ type: Number, minimum: 0, maximum: 100 })
  threshold!: number;

  /** Indique si le candidat respecte le seuil et les critères d'éligibilité. */
  @ApiProperty({ type: Boolean })
  eligible!: boolean;

  /** Contribution de chaque critère au score total. */
  @ApiProperty({ type: ReconciliationScoreBreakdownDto })
  scoreBreakdown!: ReconciliationScoreBreakdownDto;

  /** Raisons lisibles fournies par le moteur de rapprochement. */
  @ApiProperty({ type: [String] })
  reasons!: string[];
}

/**
 * Enveloppe OpenAPI des suggestions classées pour un mouvement Treasury.
 *
 * Cette réponse ne confirme ni ne persiste aucun rapprochement.
 */
export class ReconciliationMatchResponseDto {
  /** UUID du mouvement Treasury soumis au classement. */
  @ApiProperty({ format: 'uuid' })
  transactionId!: string;

  /** Seuil global du classement, de 0 à 100. */
  @ApiProperty({ type: Number, minimum: 0, maximum: 100 })
  threshold!: number;

  /** Écritures candidates classées par pertinence. */
  @ApiProperty({ type: [ReconciliationCandidateResponseDto] })
  candidates!: ReconciliationCandidateResponseDto[];
}
