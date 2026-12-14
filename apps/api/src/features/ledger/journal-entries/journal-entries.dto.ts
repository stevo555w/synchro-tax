/**
 * Contrats d'entrée et de sortie des écritures de journal.
 *
 * Organisation des responsabilités :
 *   - les schémas Zod valident les requêtes à l'exécution et rejettent les
 *     propriétés inconnues;
 *   - les types TypeScript sont inférés des schémas pour les services et
 *     dépôts, afin d'éviter une seconde définition du contrat;
 *   - les classes Swagger documentent le même contrat dans OpenAPI;
 *   - la balance générale possède son propre DTO dans `trial-balance.dto.ts`.
 *
 * Invariants d'une écriture manuelle :
 *   - elle est créée en brouillon dans un journal de l'organisation;
 *   - chaque ligne utilise un compte actif, imputable et appartenant au plan
 *     de cette organisation;
 *   - une ligne porte un débit ou un crédit non nul, jamais les deux;
 *   - les montants sont des chaînes décimales de précision fixe, jamais des
 *     nombres IEEE-754;
 *   - l'équilibre global et la période ouverte sont vérifiés au posting;
 *   - après posting, les corrections passent par une extourne explicite.
 *
 * Pagination et filtres :
 *   - les listes acceptent 1 à 200 éléments (50 par défaut);
 *   - `cursor` est opaque et suit le tri du dépôt;
 *   - les dates sont ISO-8601 `YYYY-MM-DD` et `from <= to`.
 *
 * Dépend de :
 *   - `zod` pour la validation runtime;
 *   - `@nestjs/swagger` pour la documentation OpenAPI;
 *   - les contrats des journaux et lignes de journal pour les enums et
 *     projections incorporées.
 *
 * Ressources DB touchées : aucune directement.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

import { JOURNAL_KINDS, type JournalKind } from '../journals/journals.dto';
import { JournalLineResponse } from '../journal-lines/journal-lines.dto';

/**
 * Format canonique des montants saisis dans les lignes manuelles.
 *
 * Le montant reste une chaîne afin de préserver exactement les deux décimales
 * et d'éviter la perte de précision liée aux nombres flottants.
 */
const moneySchema = z.string().regex(/^(?:0|[1-9]\d{0,15})(?:\.\d{1,2})?$/);

/**
 * Détecte les formes textuelles représentant zéro, avec zéro à deux décimales.
 *
 * @param value Montant déjà validé par `moneySchema`.
 * @returns `true` si sa valeur numérique est nulle.
 */
const isZeroMoney = (value: string) => /^0(?:\.0{1,2})?$/.test(value);

/**
 * Contrat strict d'une ligne de brouillon manuel.
 *
 * Les deux montants ont une valeur par défaut textuelle de zéro; le refine
 * impose qu'exactement un côté soit non nul. Il ne valide pas à lui seul
 * l'équilibre total de l'écriture, qui est vérifié lors du posting.
 */
export const JournalLineInputSchema = z
  .object({
    ledgerAccountId: z
      .uuid()
      .describe(
        'UUID d’un compte actif, imputable et du plan de l’organisation.',
      ),
    debit: moneySchema
      .default('0')
      .describe('Montant débité, chaîne décimale avec au plus deux décimales.'),
    credit: moneySchema
      .default('0')
      .describe(
        'Montant crédité, chaîne décimale avec au plus deux décimales.',
      ),
    description: z
      .string()
      .trim()
      .max(500)
      .nullable()
      .optional()
      .describe('Libellé facultatif propre à la ligne, ou null.'),
    partyId: z
      .uuid()
      .nullable()
      .optional()
      .describe('UUID du tiers associé, ou null si la ligne est sans tiers.'),
  })
  .strict()
  .refine((line) => isZeroMoney(line.debit) !== isZeroMoney(line.credit), {
    message: 'Une ligne doit avoir soit un débit, soit un crédit non nul.',
  })
  .describe('Ligne unilatérale de débit ou de crédit d’un brouillon manuel.');

/**
 * Corps strict de création d'une écriture manuelle en brouillon.
 *
 * Le corps contient au moins deux lignes; la somme débit/crédit est validée
 * par le cas d'usage de posting et non par cette validation locale.
 */
export const CreateJournalEntrySchema = z
  .object({
    journalId: z
      .uuid()
      .describe('UUID du journal actif de cette organisation.'),
    entryDate: z.iso
      .date()
      .describe('Date comptable ISO YYYY-MM-DD de l’écriture.'),
    reference: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .optional()
      .describe('Référence facultative, limitée à 100 caractères, ou null.'),
    description: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .describe('Libellé obligatoire de l’écriture, limité à 500 caractères.'),
    lines: z
      .array(JournalLineInputSchema)
      .min(2)
      .max(200)
      .describe('Entre 2 et 200 lignes comptables unilatérales.'),
  })
  .strict()
  .describe('Corps de création d’une écriture manuelle au statut brouillon.');

/** Filtres stricts de liste des écritures de l'organisation courante. */
export const ListJournalEntriesQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(200)
      .default(50)
      .describe('Nombre maximal de résultats, de 1 à 200; défaut 50.'),
    cursor: z
      .string()
      .optional()
      .describe('Curseur keyset opaque retourné par la page précédente.'),
    status: z
      .enum(['draft', 'posted', 'reversed'])
      .optional()
      .describe('Filtre facultatif sur l’état de l’écriture.'),
    journalId: z
      .uuid()
      .optional()
      .describe('UUID facultatif du journal associé.'),
    from: z.iso
      .date()
      .optional()
      .describe('Borne inférieure inclusive de date comptable.'),
    to: z.iso
      .date()
      .optional()
      .describe('Borne supérieure inclusive de date comptable.'),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'La date de début doit précéder ou égaler la date de fin.',
  })
  .describe('Filtres de recherche et de pagination des écritures de journal.');

/** Corps strict de demande d'extourne d'une écriture manuelle postée. */
export const ReverseJournalEntrySchema = z
  .object({
    reversalDate: z.iso
      .date()
      .describe('Date ISO YYYY-MM-DD de la contrepassation.'),
    reason: z
      .string()
      .trim()
      .min(3)
      .max(400)
      .describe('Motif obligatoire de 3 à 400 caractères.'),
  })
  .strict()
  .describe('Motif et date de l’extourne.');

/** Ligne d'entrée validée et normalisée par Zod. */
export type JournalLineInput = z.infer<typeof JournalLineInputSchema>;

/** Corps d'entrée normalisé pour créer un brouillon manuel. */
export type CreateJournalEntryDto = z.infer<typeof CreateJournalEntrySchema>;

/** Filtres de liste normalisés, incluant la limite par défaut. */
export type ListJournalEntriesQuery = z.infer<
  typeof ListJournalEntriesQuerySchema
>;

/** Corps d'entrée validé pour demander une extourne. */
export type ReverseJournalEntryDto = z.infer<typeof ReverseJournalEntrySchema>;

/** États persistés autorisés pour une écriture du journal. */
export type JournalEntryStatus = 'draft' | 'posted' | 'reversed';

/**
 * Origines d'écriture distinguées par la base et utilisées pour protéger les
 * flux métier contre une suppression ou extourne manuelle inappropriée.
 */
export const JOURNAL_ENTRY_SOURCE_TYPES = [
  'accounting_entry',
  'invoice',
  'invoice_payment',
  'payroll_run',
  'manual',
] as const;

/** Union des codes de sources d'écriture connus par l'API. */
export type JournalEntrySourceType =
  (typeof JOURNAL_ENTRY_SOURCE_TYPES)[number];

/**
 * Corps OpenAPI d'une ligne soumise à la création d'un brouillon.
 *
 * `debit` et `credit` sont optionnels dans le transport, car le schéma runtime
 * normalise leur absence à la chaîne `"0"`.
 */
export class JournalLineInputRequest {
  /** Compte actif, imputable et inclus dans le plan organisationnel. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID du compte de grand livre à imputer.',
  })
  ledgerAccountId!: string;

  /** Débit en chaîne décimale; omis équivaut à `"0"`. */
  @ApiPropertyOptional({
    example: '10000.00',
    default: '0',
    description: 'Montant débité; omis équivaut à 0.',
  })
  debit?: string;

  /** Crédit en chaîne décimale; omis équivaut à `"0"`. */
  @ApiPropertyOptional({
    example: '0.00',
    default: '0',
    description: 'Montant crédité; omis équivaut à 0.',
  })
  credit?: string;

  /** Commentaire facultatif attaché à cette ligne. */
  @ApiPropertyOptional({
    nullable: true,
    maxLength: 500,
    description: 'Libellé de la ligne, ou null.',
  })
  description?: string | null;

  /** Tiers facultatif auquel la ligne comptable se rapporte. */
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'UUID du tiers associé, ou null.',
  })
  partyId?: string | null;
}

/** Corps OpenAPI de création d'une écriture manuelle en brouillon. */
export class CreateJournalEntryRequest {
  /** Journal actif appartenant à l'organisation courante. */
  @ApiProperty({
    format: 'uuid',
    description: 'UUID du journal destinataire de l’écriture.',
  })
  journalId!: string;

  /** Date comptable de l'écriture, au format ISO YYYY-MM-DD. */
  @ApiProperty({
    format: 'date',
    example: '2026-01-15',
    description: 'Date comptable de l’écriture au format ISO YYYY-MM-DD.',
  })
  entryDate!: string;

  /** Référence externe facultative de l'écriture. */
  @ApiPropertyOptional({
    nullable: true,
    maxLength: 100,
    description: 'Référence facultative de l’écriture, ou null.',
  })
  reference?: string | null;

  /** Libellé métier obligatoire de l'écriture. */
  @ApiProperty({
    minLength: 1,
    maxLength: 500,
    description: 'Libellé obligatoire de l’écriture.',
  })
  description!: string;

  /** Lignes unilatérales; l'écriture doit contenir au moins deux lignes. */
  @ApiProperty({
    type: [JournalLineInputRequest],
    minItems: 2,
    maxItems: 200,
    description: 'Lignes de débit/crédit à créer atomiquement avec l’écriture.',
  })
  lines!: JournalLineInputRequest[];
}

/** Paramètres OpenAPI de recherche des écritures de journal. */
export class ListJournalEntriesQueryDto {
  /** Taille de page keyset, de 1 à 200, avec valeur par défaut 50. */
  @ApiPropertyOptional({ minimum: 1, maximum: 200, default: 50 })
  limit?: number;

  /** Curseur opaque de continuation retourné par la page précédente. */
  @ApiPropertyOptional({
    description: 'Curseur keyset opaque de continuation.',
  })
  cursor?: string;

  /** État persistant recherché. */
  @ApiPropertyOptional({ enum: ['draft', 'posted', 'reversed'] })
  status?: JournalEntryStatus;

  /** Journal auquel restreindre les résultats. */
  @ApiPropertyOptional({ format: 'uuid' })
  journalId?: string;

  /** Date comptable minimale incluse dans les résultats. */
  @ApiPropertyOptional({ format: 'date' })
  from?: string;

  /** Date comptable maximale incluse dans les résultats. */
  @ApiPropertyOptional({ format: 'date' })
  to?: string;
}

/** Corps OpenAPI de la demande d'extourne manuelle. */
export class ReverseJournalEntryRequest {
  /** Date à laquelle la contrepassation doit être portée au journal. */
  @ApiProperty({
    format: 'date',
    example: '2026-02-01',
    description:
      'Date ISO de l’extourne; doit être couverte par une période ouverte.',
  })
  reversalDate!: string;

  /** Justification conservée dans la description et l'audit de l'extourne. */
  @ApiProperty({
    minLength: 3,
    maxLength: 400,
    example: 'Correction d’une erreur de saisie',
  })
  reason!: string;
}

/** Réponse minimale d'une action de journal ne renvoyant pas le détail. */
export class JournalEntryActionResponse {
  /** UUID de l'écriture concernée par l'action. */
  @ApiProperty({ format: 'uuid' })
  id!: string;
}

/** Représentation HTTP complète d'une écriture de journal et de ses lignes. */
export class JournalEntryResponse {
  /** UUID stable de l'écriture de journal. */
  @ApiProperty({ format: 'uuid' })
  id!: string;

  /** Organisation propriétaire de l'écriture. */
  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  /** Journal comptable auquel l'écriture est rattachée. */
  @ApiProperty({ format: 'uuid' })
  journalId!: string;

  /** Date comptable au format ISO YYYY-MM-DD. */
  @ApiProperty({ format: 'date' })
  entryDate!: string;

  /** Référence facultative fournie lors de la création. */
  @ApiProperty({ nullable: true })
  reference!: string | null;

  /** Libellé descriptif de l'écriture. */
  @ApiProperty()
  description!: string;

  /** État de brouillon, de posting ou d'extourne. */
  @ApiProperty({ enum: ['draft', 'posted', 'reversed'] })
  status!: JournalEntryStatus;

  /** Nature du journal associé (ventes, achats, banque, etc.). */
  @ApiProperty({ enum: JOURNAL_KINDS })
  journalKind!: JournalKind;

  /** Devise de base utilisée pour les lignes de cette écriture. */
  @ApiProperty()
  currency!: string;

  /** Utilisateur créateur de l'écriture. */
  @ApiProperty({ format: 'uuid' })
  createdBy!: string;

  /** Horodatage de création en ISO-8601. */
  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  /** Horodatage de comptabilisation, ou null tant que brouillon. */
  @ApiProperty({ nullable: true, format: 'date-time' })
  postedAt!: string | null;

  /** Utilisateur ayant comptabilisé l'écriture, ou null avant posting. */
  @ApiProperty({ nullable: true, format: 'uuid' })
  postedBy!: string | null;

  /** UUID de l'extourne liée, ou null si aucune extourne n'existe. */
  @ApiProperty({ nullable: true, format: 'uuid' })
  reversalEntryId!: string | null;

  /** Type du flux à l'origine de l'écriture, ou null pour une saisie manuelle. */
  @ApiProperty({
    enum: JOURNAL_ENTRY_SOURCE_TYPES,
    nullable: true,
    description: 'Flux métier ayant créé l’écriture, si applicable.',
  })
  sourceType!: JournalEntrySourceType | null;

  /** UUID de l'objet source appartenant au flux métier, ou null. */
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'Identifiant de l’opération source.',
  })
  sourceId!: string | null;

  /** Lignes immuables classées par numéro de ligne. */
  @ApiProperty({ type: [JournalLineResponse] })
  lines!: JournalLineResponse[];
}

/** Enveloppe paginée des écritures de journal. */
export class ListJournalEntriesResponse {
  /** Écritures de la page, avec leurs lignes associées. */
  @ApiProperty({ type: [JournalEntryResponse] })
  items!: JournalEntryResponse[];

  /** Curseur de continuation, ou null lorsque la dernière page est atteinte. */
  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
