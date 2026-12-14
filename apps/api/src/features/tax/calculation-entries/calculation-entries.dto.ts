/**
 * Contrats Zod/OpenAPI des sources comptables d'un calcul fiscal.
 *
 * Une ligne relie un calcul à une écriture validée et conserve le montant de
 * base utilisé comme preuve. La table est append-only et n'a ni identifiant
 * autonome, ni horodatage, ni opération CRUD. Les lignes sont consultées par
 * leur clé composée `(calculationId, accountingEntryId)`; leur création est
 * atomique avec le calcul et appartient à `CalculateUseCase`.
 *
 * Ressources DB représentées : `tax_calculation_entries`,
 * `tax_calculations`, `accounting_entries`.
 * Migrations d'origine : `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/** Filtres de pagination des sources liées au calcul de la route. */
export const ListTaxCalculationEntriesQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
    cursor: z.uuid().optional(),
  })
  .strict();

/** Type inféré des paramètres de lecture validés. */
export type ListTaxCalculationEntriesQuery = z.infer<
  typeof ListTaxCalculationEntriesQuerySchema
>;

/** Représentation HTTP d'une source comptable d'un calcul. */
export class TaxCalculationEntryResponse {
  @ApiProperty({
    format: 'uuid',
    description: 'Calcul fiscal propriétaire de cette preuve comptable.',
  })
  calculationId!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Écriture comptable validée qui a été utilisée comme justificatif.',
  })
  accountingEntryId!: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Organisation propriétaire, identique à celle du calcul et de l’écriture.',
  })
  organizationId!: string;

  @ApiProperty({
    pattern: '^\\d{1,16}(?:\\.\\d{1,2})?$',
    description:
      'Montant de référence de l’écriture comptable conservé pour ce calcul, ' +
      'en devise de base et avec sa précision décimale.',
  })
  amountUsed!: string;
}

/** Enveloppe des sources comptables liées au calcul demandé. */
export class ListTaxCalculationEntriesResponseDto {
  @ApiProperty({
    type: [TaxCalculationEntryResponse],
    description: 'Écritures justificatives de la page courante.',
  })
  items!: TaxCalculationEntryResponse[];

  @ApiPropertyOptional({
    nullable: true,
    description:
      'UUID de la dernière source de cette page, utilisable comme cursor; null si la page est terminale.',
  })
  nextCursor!: string | null;
}

/** Documentation de la query-string de pagination. */
export class ListTaxCalculationEntriesQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre maximal de pièces à retourner dans cette page.',
  })
  limit?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'UUID de la dernière écriture de la page précédente; pagination croissante par identifiant.',
  })
  cursor?: string;
}
