/**
 * Contrats runtime Zod et modèles OpenAPI des calculs fiscaux immuables.
 *
 * Un calcul est une photographie append-only liée à une obligation et à la
 * règle qui l'a générée. Le client fournit les entrées numériques et les
 * écritures comptables justificatives; le serveur récupère la formule,
 * version, période et devise depuis ses propres référentiels, puis exécute
 * tax-engine avant d'insérer le résultat et ses liens dans une transaction.
 * Les indicateurs `isOfficial` et `isDemonstration` sont calculés par la base.
 *
 * Aucun identifiant d'organisation, règle, auteur, statut ou montant calculé
 * n'est accepté en entrée. Les calculs ne sont ni modifiables ni supprimables.
 *
 * Ressources DB représentées : `tax_calculations`,
 * `tax_calculation_entries`, `organization_obligations`.
 * Migrations d'origine : `0005_tax_reference`, `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/** Valeur numérique permise dans les entrées du moteur fiscal. */
const TaxCalculationInputValueSchema = z.union([
  z.string().regex(/^-?\d+(?:\.\d+)?$/),
  z.number().finite(),
]);

/** Entrées libres par nom de variable, validées plus strictement par le moteur. */
export const TaxCalculationInputsSchema = z.record(
  z.string().min(1).max(128),
  TaxCalculationInputValueSchema,
);

/** Commande de calcul d'une obligation avec pièces comptables optionnelles. */
export const CalculateTaxSchema = z
  .object({
    obligationId: z.uuid(),
    inputs: TaxCalculationInputsSchema,
    accountingEntryIds: z.array(z.uuid()).max(200).optional().default([]),
    supersedesId: z.uuid().nullable().optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (
      new Set(input.accountingEntryIds).size !== input.accountingEntryIds.length
    ) {
      context.addIssue({
        code: 'custom',
        path: ['accountingEntryIds'],
        message:
          'Chaque écriture justificative ne peut apparaître qu’une fois.',
      });
    }
  });

/** Type inféré de la demande validée d'exécution d'un calcul. */
export type CalculateTaxDto = z.infer<typeof CalculateTaxSchema>;

/** Filtres de liste des calculs d'une organisation. */
export const ListTaxCalculationsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
    cursor: z.string().min(1).max(2048).optional(),
    obligationId: z.uuid().optional(),
  })
  .strict();

/** Type inféré des filtres validés de calculs. */
export type ListTaxCalculationsQuery = z.infer<
  typeof ListTaxCalculationsQuerySchema
>;

/** Projection immuable et complète d'un calcul. */
export class TaxCalculationResponse {
  @ApiProperty({
    format: 'uuid',
    description: 'Identifiant immuable du calcul.',
  })
  id!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Organisation propriétaire, déterminée par les gardes tenant.',
  })
  organizationId!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Obligation fiscale dont ce calcul constitue un instantané.',
  })
  obligationId!: string;

  @ApiProperty({
    format: 'uuid',
    description: 'Règle fiscale exacte référencée par l’obligation calculée.',
  })
  ruleId!: string;

  @ApiProperty({
    format: 'date',
    description: 'Premier jour inclus de la période de l’obligation.',
  })
  periodStart!: string;

  @ApiProperty({
    format: 'date',
    description: 'Dernier jour inclus de la période de l’obligation.',
  })
  periodEnd!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { oneOf: [{ type: 'string' }, { type: 'number' }] },
    description:
      'Entrées numériques fournies pour l’évaluation et conservées sans ' +
      'modification. Les clés correspondent aux variables de la formule publiée.',
  })
  inputs!: Record<string, string | number>;

  @ApiProperty({
    pattern: '^\\d{1,16}\\.\\d{2}$',
    description:
      'Montant proposé par tax-engine, arrondi à deux décimales et conservé ' +
      'dans la devise de base de l’organisation.',
  })
  resultAmount!: string;

  @ApiProperty({
    example: 'XAF',
    description: 'Devise de base de l’organisation.',
  })
  currency!: string;

  @ApiProperty({
    type: 'array',
    items: { type: 'object', additionalProperties: { type: 'string' } },
    description:
      'Étapes explicatives déterministes retournées par tax-engine; chaque ' +
      'objet expose les libellés et valeurs de calcul correspondants.',
  })
  explanation!: Array<Record<string, string>>;

  @ApiProperty({
    description:
      'Valeur calculée par la base; vrai uniquement si la règle était publiée, ' +
      'non démonstrative et valide à la fin de période.',
  })
  isOfficial!: boolean;

  @ApiProperty({
    description:
      'Valeur calculée par la base à partir du jeu de règles; un calcul ' +
      'démonstratif ne devient jamais officiel.',
  })
  isDemonstration!: boolean;

  @ApiProperty({
    format: 'uuid',
    description: 'Utilisateur authentifié qui a déclenché ce calcul.',
  })
  calculatedBy!: string;

  @ApiProperty({
    format: 'date-time',
    description: 'Date et heure UTC auxquelles le résultat a été enregistré.',
  })
  calculatedAt!: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'Calcul antérieur de la même obligation remplacé par cet instantané, le cas échéant.',
  })
  supersedesId!: string | null;
}

/** Enveloppe paginée de la liste des calculs. */
export class ListTaxCalculationsResponseDto {
  @ApiProperty({ type: [TaxCalculationResponse] })
  items!: TaxCalculationResponse[];

  @ApiPropertyOptional({ nullable: true })
  nextCursor!: string | null;
}

/** Corps HTTP soumis pour démarrer un calcul fiscal. */
export class CalculateTaxRequest {
  @ApiProperty({
    format: 'uuid',
    description:
      'Obligation appartenant à l’organisation active; sa période, sa règle ' +
      'et sa devise sont résolues par le serveur.',
  })
  obligationId!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { oneOf: [{ type: 'string' }, { type: 'number' }] },
    description:
      'Valeurs numériques nommées requises par la formule publiée. Les ' +
      'montants transmis sous forme de chaîne conservent leur précision décimale.',
  })
  inputs!: Record<string, string | number>;

  @ApiPropertyOptional({
    type: [String],
    maxItems: 200,
    description:
      'UUID d’écritures validées, de la même organisation et période, conservées comme pièces justificatives.',
  })
  accountingEntryIds?: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'Calcul antérieur remplacé; il doit appartenir à la même organisation ' +
      'et à la même obligation.',
  })
  supersedesId?: string | null;
}

/** Paramètres OpenAPI de liste des calculs. */
export class ListTaxCalculationsQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 200,
    default: 50,
    description: 'Nombre maximal de calculs retournés dans cette page.',
  })
  limit?: number;

  @ApiPropertyOptional({
    description:
      'Curseur opaque obtenu dans nextCursor; il reprend après le dernier ' +
      'calcul de la page précédente.',
  })
  cursor?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Limite la liste à une obligation de l’organisation active.',
  })
  obligationId?: string;
}
