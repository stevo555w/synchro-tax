/**
 * Adaptateur SQL en lecture seule des sources de calcul fiscal.
 *
 * L'insertion n'est volontairement pas exposée comme opération de ce
 * repository : `TaxCalculationsRepository.createSnapshot` insère les lignes
 * en même temps que leur calcul parent, dans une transaction unique. Les
 * identifiants de tenant sont toujours posés par le contexte RLS.
 *
 * Dépend de `SqlRepository`, `TenantContextRunner` et
 * `ListTaxCalculationEntriesQuery`.
 *
 * Ressources DB touchées : `tax_calculation_entries`.
 * Migrations d'origine : `0007_tax_declarations`,
 * `0011_row_level_security`.
 */
import { Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type { ListTaxCalculationEntriesQuery } from './calculation-entries.dto';

/** Projection typée d'une ligne de source comptable. */
export interface TaxCalculationEntryRow {
  calculationId: string;
  accountingEntryId: string;
  organizationId: string;
  amountUsed: string;
}

/** Projection explicite des colonnes SQL utilisées par les lectures. */
const SELECT_COLUMNS = `
  calculation_id AS "calculationId",
  accounting_entry_id AS "accountingEntryId",
  organization_id AS "organizationId",
  amount_used::text AS "amountUsed"`;

/** Repository tenant-scoped des preuves attachées aux calculs immuables. */
@Injectable()
export class TaxCalculationEntriesRepository extends SqlRepository {
  /**
   * @param runner Runner PostgreSQL partagé avec RLS activée.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Liste les pièces d'un calcul, dans l'ordre stable des UUID source.
   *
   * @param ctx Contexte RLS de l'organisation active.
   * @param organizationId UUID du tenant issu du contexte.
   * @param calculationId UUID du calcul propriétaire, validé par le contrôleur.
   * @param query Limite et curseur validés par Zod.
   * @returns Une page stable des pièces et son curseur de continuation.
   */
  async list(
    ctx: TenantContext,
    organizationId: string,
    calculationId: string,
    query: ListTaxCalculationEntriesQuery,
  ): Promise<{ rows: TaxCalculationEntryRow[]; nextCursor: string | null }> {
    const params: unknown[] = [organizationId, calculationId];
    const cursorFilter = query.cursor
      ? `AND accounting_entry_id > $${params.push(query.cursor)}::uuid`
      : '';
    params.push(query.limit + 1);
    const rows = await this.query<TaxCalculationEntryRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_calculation_entries
        WHERE organization_id = $1 AND calculation_id = $2
          ${cursorFilter}
        ORDER BY accounting_entry_id
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      rows: pageRows,
      nextCursor: hasMore ? (pageRows.at(-1)?.accountingEntryId ?? null) : null,
    };
  }

  /**
   * Charge une pièce par sa clé composée sous l'isolation tenant.
   *
   * @param ctx Contexte RLS de l'organisation active.
   * @param organizationId UUID du tenant issu du contexte.
   * @param calculationId UUID du calcul parent.
   * @param accountingEntryId UUID de l'écriture source.
   * @returns La ligne ou `null` si elle n'appartient pas au calcul/tenant.
   */
  async findById(
    ctx: TenantContext,
    organizationId: string,
    calculationId: string,
    accountingEntryId: string,
  ): Promise<TaxCalculationEntryRow | null> {
    return this.queryOne<TaxCalculationEntryRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_calculation_entries
        WHERE organization_id = $1
          AND calculation_id = $2
          AND accounting_entry_id = $3`,
      [organizationId, calculationId, accountingEntryId],
    );
  }
}
