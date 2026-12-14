/**
 * Contrats de filtre et de réponse de la balance générale.
 *
 * La balance est calculée pour le plan comptable validé de l'organisation
 * courante. Elle agrège les lignes des écritures postées ou extournées; les
 * brouillons ne modifient donc ni les mouvements ni les soldes publiés.
 *
 * Les bornes `from` et `to` sont des dates ISO inclusives. Les montants sont
 * des chaînes décimales pour conserver leur précision, et `balance` suit la
 * convention débit moins crédit. Le service calcule les totaux de contrôle
 * en centimes entiers, sans arrondi flottant.
 *
 * `TrialBalanceQuerySchema` est la seule source de validation runtime;
 * `TrialBalanceQuery` est inféré du schéma; les classes Swagger décrivent les
 * mêmes champs à la génération OpenAPI.
 *
 * Portée organisationnelle : l'organisation n'est pas paramétrable dans la
 * requête; elle provient de `RequestContext` authentifié.
 *
 * Ressources consultées indirectement : `organizations`, `account_plans`,
 * `ledger_accounts`, `journal_lines`, `journal_entries`.
 */
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

/** Dates ISO inclusives et strictes utilisées pour filtrer les mouvements. */
export const TrialBalanceQuerySchema = z
  .object({
    from: z.iso
      .date()
      .optional()
      .describe('Date comptable minimale incluse dans l’agrégation.'),
    to: z.iso
      .date()
      .optional()
      .describe('Date comptable maximale incluse dans l’agrégation.'),
  })
  .strict()
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    message: 'La date de début doit précéder ou égaler la date de fin.',
  })
  .describe('Période facultative de calcul de la balance générale.');

/** Filtres de balance après validation Zod. */
export type TrialBalanceQuery = z.infer<typeof TrialBalanceQuerySchema>;

/**
 * Contrat logique de la réponse complète de balance générale.
 *
 * L'interface est utilisée par le service; `TrialBalanceResponseDto` en
 * fournit la représentation décorée Swagger.
 */
export interface TrialBalanceResponse {
  /** Organisation propriétaire de la balance calculée. */
  organizationId: string;
  /** UUID du plan comptable validé utilisé par l'agrégation. */
  planId: string;
  /** Devise de base configurée pour l'organisation. */
  currency: string;
  /** Date minimale inclusive appliquée, ou null si sans borne. */
  from: string | null;
  /** Date maximale inclusive appliquée, ou null si sans borne. */
  to: string | null;
  /** Mouvements et soldes agrégés par compte du plan. */
  accounts: TrialBalanceAccountResponse[];
  /** Totaux de contrôle sur l'ensemble des comptes retournés. */
  totals: {
    /** Somme de tous les débits, chaîne monétaire à deux décimales. */
    debit: string;
    /** Somme de tous les crédits, chaîne monétaire à deux décimales. */
    credit: string;
    /** Solde net (débit moins crédit), chaîne monétaire à deux décimales. */
    balance: string;
  };
}

/** Paramètres OpenAPI de période pour le calcul de la balance. */
export class TrialBalanceQueryDto {
  /** Début inclusif de la période comptable demandée. */
  @ApiPropertyOptional({
    format: 'date',
    example: '2026-01-01',
    description: 'Date de début incluse (YYYY-MM-DD).',
  })
  from?: string;

  /** Fin inclusive de la période comptable demandée. */
  @ApiPropertyOptional({
    format: 'date',
    example: '2026-12-31',
    description:
      'Date de fin incluse (YYYY-MM-DD), supérieure ou égale à from.',
  })
  to?: string;
}

/** Montants agrégés pour un compte du plan comptable. */
export class TrialBalanceAccountResponse {
  /** UUID du compte comptable. */
  @ApiProperty({ format: 'uuid', description: 'Identifiant du compte.' })
  accountId!: string;

  /** Numéro du compte dans le plan affecté. */
  @ApiProperty({ example: '411', description: 'Numéro du compte comptable.' })
  number!: string;

  /** Libellé de référence du compte. */
  @ApiProperty({ example: 'Clients', description: 'Libellé du compte.' })
  label!: string;

  /** Total des montants débités sur la période. */
  @ApiProperty({
    example: '125000.00',
    description: 'Somme des débits, en devise de base.',
  })
  debit!: string;

  /** Total des montants crédités sur la période. */
  @ApiProperty({
    example: '50000.00',
    description: 'Somme des crédits, en devise de base.',
  })
  credit!: string;

  /** Solde signé du compte, calculé comme débit moins crédit. */
  @ApiProperty({
    example: '75000.00',
    description: 'Solde net : débit moins crédit.',
  })
  balance!: string;
}

/** Totaux de contrôle de l'ensemble de la balance. */
export class TrialBalanceTotalsResponse {
  /** Total général des débits. */
  @ApiProperty({ example: '125000.00', description: 'Total des débits.' })
  debit!: string;

  /** Total général des crédits. */
  @ApiProperty({ example: '125000.00', description: 'Total des crédits.' })
  credit!: string;

  /** Différence totale débit moins crédit; zéro pour une balance équilibrée. */
  @ApiProperty({
    example: '0.00',
    description: 'Écart débit moins crédit; normalement égal à 0.00.',
  })
  balance!: string;
}

/** Réponse OpenAPI complète de la balance générale. */
export class TrialBalanceResponseDto implements TrialBalanceResponse {
  /** Organisation dont les mouvements sont agrégés. */
  @ApiProperty({ format: 'uuid', description: 'Organisation calculée.' })
  organizationId!: string;

  /** Plan validé dont les comptes structurent la balance. */
  @ApiProperty({ format: 'uuid', description: 'Plan comptable appliqué.' })
  planId!: string;

  /** Devise de base de l'organisation. */
  @ApiProperty({ example: 'XAF', description: 'Devise de base.' })
  currency!: string;

  /** Date minimale inclusive appliquée, ou null si elle n'a pas été fournie. */
  @ApiProperty({
    nullable: true,
    format: 'date',
    description: 'Début inclusif appliqué, ou null.',
  })
  from!: string | null;

  /** Date maximale inclusive appliquée, ou null si elle n'a pas été fournie. */
  @ApiProperty({
    nullable: true,
    format: 'date',
    description: 'Fin inclusive appliquée, ou null.',
  })
  to!: string | null;

  /** Une ligne par compte, y compris les comptes sans mouvement. */
  @ApiProperty({
    type: [TrialBalanceAccountResponse],
    description: 'Soldes et mouvements par compte du plan.',
  })
  accounts!: TrialBalanceAccountResponse[];

  /** Totaux arithmétiques de contrôle des colonnes de la balance. */
  @ApiProperty({ type: TrialBalanceTotalsResponse })
  totals!: TrialBalanceTotalsResponse;
}
