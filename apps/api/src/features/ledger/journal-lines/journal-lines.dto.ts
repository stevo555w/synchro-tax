/**
 * Contrats runtime et OpenAPI de lecture des lignes de journal.
 *
 * Les lignes constituent le détail comptable durable des écritures; ce
 * module ne propose aucune mutation. Les deux endpoints de lecture ont des
 * filtres légèrement différents :
 *   - la liste organisationnelle peut filtrer par `journalEntryId`;
 *   - la liste imbriquée reçoit l'identifiant de l'écriture dans le chemin et
 *     ne l'accepte donc pas une seconde fois dans la query string.
 *
 * Chaque query est stricte, valide `limit` dans [1, 200] (50 par défaut) et
 * transporte un curseur keyset opaque. Les schémas Zod sont la source de
 * validation; les types d'entrée sont inférés et les classes décorées
 * constituent les contrats Swagger correspondants.
 *
 * Les réponses conservent les montants monétaires en chaînes décimales. Les
 * valeurs de devise et de change d'origine sont nulles pour les lignes
 * enregistrées directement dans la devise de base.
 *
 * Portée : `organizationId` n'est jamais fourni par le client; le service et
 * le repository le prennent du contexte authentifié.
 *
 * Ressources consultées indirectement : `journal_lines`, `journal_entries`,
 * `ledger_accounts`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Partie pagination commune aux deux variantes de liste.
 *
 * Elle demeure privée au module DTO : les schémas publics ci-dessous
 * l'étendent avec les seules propriétés autorisées par chaque route.
 */
const JournalLinesPaginationQuerySchema = z.object({
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(200)
    .default(50)
    .describe('Nombre maximal de lignes, de 1 à 200; défaut 50.'),
  cursor: z
    .string()
    .optional()
    .describe('Curseur keyset opaque renvoyé par la page précédente.'),
});

/**
 * Filtres de la route organisationnelle; le filtre d'écriture est facultatif.
 */
export const ListJournalLinesQuerySchema =
  JournalLinesPaginationQuerySchema.extend({
    journalEntryId: z
      .uuid()
      .optional()
      .describe('Restreint les résultats à cette écriture de journal.'),
  })
    .strict()
    .describe(
      'Pagination organisationnelle des lignes, avec filtre facultatif.',
    );

/**
 * Filtres de la route imbriquée dans une écriture.
 *
 * `journalEntryId` est volontairement absent : cette route utilise l'UUID du
 * chemin, et le schéma strict rejette une seconde source de vérité dans la
 * query string.
 */
export const ListJournalLinesForEntryQuerySchema =
  JournalLinesPaginationQuerySchema.strict().describe(
    'Pagination des lignes d’une écriture indiquée dans le chemin.',
  );

/** Filtres normalisés de la liste de lignes organisationnelle. */
export type ListJournalLinesQuery = z.infer<typeof ListJournalLinesQuerySchema>;

/** Filtres normalisés de la liste imbriquée dans une écriture. */
export type ListJournalLinesForEntryQuery = z.infer<
  typeof ListJournalLinesForEntryQuerySchema
>;

/** Contrats Swagger de pagination et de filtre organisationnel. */
export class ListJournalLinesQueryDto {
  /** Nombre maximal de lignes à retourner dans cette page. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments de la page, entre 1 et 200.',
  })
  limit?: number;

  /** Curseur opaque de continuation. */
  @ApiPropertyOptional({
    description: 'Curseur keyset opaque de continuation.',
  })
  cursor?: string;

  /** UUID facultatif d'écriture pour réduire la liste globale. */
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filtre facultatif par écriture de journal.',
  })
  journalEntryId?: string;
}

/** Contrats Swagger de pagination de la route `entries/:id/lines`. */
export class ListJournalLinesForEntryQueryDto {
  /** Nombre maximal de lignes à retourner dans cette page. */
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre d’éléments de la page, entre 1 et 200.',
  })
  limit?: number;

  /** Curseur opaque de continuation propre à l'écriture du chemin. */
  @ApiPropertyOptional({
    description: 'Curseur keyset opaque de continuation.',
  })
  cursor?: string;
}

/** Projection HTTP immuable d'une ligne de grand livre. */
export class JournalLineResponse {
  /** UUID stable de la ligne. */
  @ApiProperty({ format: 'uuid' })
  id!: string;

  /** UUID de l'organisation propriétaire, sans possibilité de filtre client. */
  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  /** UUID de l'écriture parente. */
  @ApiProperty({ format: 'uuid' })
  journalEntryId!: string;

  /** Position ordonnée de la ligne dans son écriture, à partir de 1. */
  @ApiProperty()
  lineNo!: number;

  /** UUID du compte de grand livre imputé. */
  @ApiProperty({ format: 'uuid' })
  ledgerAccountId!: string;

  /** Numéro du compte, copié pour faciliter l'affichage. */
  @ApiProperty()
  accountNumber!: string;

  /** Libellé de référence du compte au moment de la lecture. */
  @ApiProperty()
  accountLabel!: string;

  /** Montant débité en devise comptable, représenté en chaîne. */
  @ApiProperty()
  debit!: string;

  /** Montant crédité en devise comptable, représenté en chaîne. */
  @ApiProperty()
  credit!: string;

  /** Libellé facultatif de la ligne. */
  @ApiProperty({ nullable: true })
  description!: string | null;

  /** UUID du tiers associé, ou null en l'absence de tiers. */
  @ApiProperty({ format: 'uuid', nullable: true })
  partyId!: string | null;

  /** Devise du montant d'origine, ou null en devise de base. */
  @ApiProperty({ nullable: true })
  originalCurrency!: string | null;

  /** Montant avant conversion, ou null en devise de base. */
  @ApiProperty({ nullable: true })
  originalAmount!: string | null;

  /** Taux appliqué à la conversion, ou null en devise de base. */
  @ApiProperty({ nullable: true })
  exchangeRate!: string | null;
}

/** Enveloppe paginée de résultats de lignes. */
export class ListJournalLinesResponse {
  /** Lignes de la page, ordonnées par écriture et numéro de ligne. */
  @ApiProperty({ type: [JournalLineResponse] })
  items!: JournalLineResponse[];

  /** Curseur keyset de continuation, ou null en fin de parcours. */
  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
