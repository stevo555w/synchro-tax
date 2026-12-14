/**
 * Adaptateur SQL des calculs fiscaux immuables.
 *
 * Toutes les lectures et écritures restent tenant-scoped par RLS. Le dépôt
 * ne fournit ni UPDATE ni DELETE : la migration rend la table append-only.
 * La création du calcul et de ses écritures justificatives est atomique;
 * l'appel au service distant doit avoir eu lieu avant l'ouverture de cette
 * courte transaction.
 *
 * Dépend de `SqlRepository`, `TenantContextRunner`, des curseurs keyset et
 * des contrats Zod de `tax-calculations.dto.ts`.
 *
 * Ressources DB touchées : `tax_calculations`, `tax_calculation_entries`,
 * `organization_obligations`, `tax_rules`, `tax_rule_sets`, `organizations`.
 * Migrations d'origine : `0005_tax_reference`, `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`.
 */
import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CalculateTaxDto,
  ListTaxCalculationsQuery,
} from './tax-calculations.dto';

/** Projection complète d'un instantané de calcul fiscal. */
export interface TaxCalculationRow {
  id: string;
  organizationId: string;
  obligationId: string;
  ruleId: string;
  periodStart: string;
  periodEnd: string;
  inputs: Record<string, string | number>;
  resultAmount: string;
  currency: string;
  explanation: Array<Record<string, string>>;
  isOfficial: boolean;
  isDemonstration: boolean;
  calculatedBy: string;
  calculatedAt: Date;
  cursorTimestamp?: string;
  supersedesId: string | null;
}

/** Données de règle/obligation établies depuis la base avant l'appel moteur. */
export interface TaxCalculationSource {
  organizationId: string;
  obligationId: string;
  ruleId: string;
  periodStart: string;
  periodEnd: string;
  formula: Record<string, unknown>;
  ruleVersion: number;
  currency: string;
}

/** Écriture comptable vérifiée par le use-case et enregistrée comme preuve. */
export interface CalculationEntrySource {
  accountingEntryId: string;
  amountUsed: string;
}

/** Projection SQL commune aux lectures et retours d'insertion. */
const SELECT_COLUMNS = `
  id,
  organization_id AS "organizationId",
  obligation_id AS "obligationId",
  rule_id AS "ruleId",
  period_start::text AS "periodStart",
  period_end::text AS "periodEnd",
  inputs,
  result_amount::text AS "resultAmount",
  currency,
  explanation,
  is_official AS "isOfficial",
  is_demonstration AS "isDemonstration",
  calculated_by AS "calculatedBy",
  calculated_at AS "calculatedAt",
  supersedes_id AS "supersedesId"`;

/** Persistance tenant-scoped des instantanés de calcul fiscal. */
@Injectable()
export class TaxCalculationsRepository extends SqlRepository {
  /**
   * @param runner Runner transactionnel partagé avec RLS activée.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Charge l'obligation, sa formule publiée/versionnée et la devise de base.
   *
   * @param ctx Contexte tenant.
   * @param organizationId Organisation active.
   * @param obligationId Obligation demandée.
   * @returns La source canonique ou `null` si l'obligation est absente/hors
   * tenant.
   */
  async findCalculationSource(
    ctx: TenantContext,
    organizationId: string,
    obligationId: string,
  ): Promise<TaxCalculationSource | null> {
    return this.queryOne<TaxCalculationSource>(
      ctx,
      `SELECT o.organization_id AS "organizationId",
              o.id AS "obligationId",
              r.id AS "ruleId",
              o.period_start::text AS "periodStart",
              o.period_end::text AS "periodEnd",
              r.formula,
              rule_set.version AS "ruleVersion",
              org.base_currency AS currency
         FROM organization_obligations o
         JOIN organizations org ON org.id = o.organization_id
         JOIN tax_rules r ON r.id = o.rule_id
         JOIN tax_rule_sets rule_set ON rule_set.id = r.rule_set_id
        WHERE o.organization_id = $1 AND o.id = $2`,
      [organizationId, obligationId],
    );
  }

  /**
   * Charge un calcul immuable par UUID sous la RLS courante.
   *
   * @param ctx Contexte authentifié.
   * @param organizationId Organisation active.
   * @param id UUID du calcul.
   * @returns La projection complète ou `null` si elle est absente/hors tenant.
   */
  async findById(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<TaxCalculationRow | null> {
    return this.queryOne<TaxCalculationRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_calculations
        WHERE organization_id = $1 AND id = $2`,
      [organizationId, id],
    );
  }

  /**
   * Liste les calculs, éventuellement pour une obligation, par curseur
   * `(calculated_at DESC, id DESC)`.
   *
   * @param ctx Contexte RLS tenant.
   * @param organizationId Organisation active.
   * @param query Filtres et pagination déjà validés.
   * @returns Une page et le curseur de continuation éventuel.
   */
  async list(
    ctx: TenantContext,
    organizationId: string,
    query: ListTaxCalculationsQuery,
  ): Promise<{ rows: TaxCalculationRow[]; nextCursor: string | null }> {
    const where = ['organization_id = $1'];
    const params: unknown[] = [organizationId];
    if (query.obligationId) {
      params.push(query.obligationId);
      where.push(`obligation_id = $${params.length}`);
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }
    params.push(query.limit + 1);

    const rows = await this.query<TaxCalculationRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS},
              calculated_at::text AS "cursorTimestamp"
         FROM tax_calculations
        WHERE ${where.join(' AND ')}
        ORDER BY calculated_at DESC, id DESC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows.at(-1);
    return {
      rows: pageRows,
      nextCursor:
        hasMore && last
          ? encodeCursor({
              createdAt: last.cursorTimestamp ?? last.calculatedAt,
              id: last.id,
            })
          : null,
    };
  }

  /**
   * Vérifie qu'un calcul antérieur est la photographie de la même obligation.
   *
   * @param ctx Contexte RLS tenant.
   * @param organizationId Organisation active.
   * @param obligationId Obligation cible du nouveau calcul.
   * @param calculationId Calcul à remplacer.
   * @returns `true` uniquement si la référence appartient au tenant et à
   * l'obligation attendue.
   */
  async supersedesSameObligation(
    ctx: TenantContext,
    organizationId: string,
    obligationId: string,
    calculationId: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ id: string }>(
      ctx,
      `SELECT id
         FROM tax_calculations
        WHERE organization_id = $1
          AND obligation_id = $2
          AND id = $3`,
      [organizationId, obligationId, calculationId],
    );
    return row !== null;
  }

  /**
   * Insère le calcul et ses pièces comptables dans une transaction unique.
   *
   * @param ctx Contexte RLS tenant.
   * @param organizationId Organisation active.
   * @param source Source canonique obtenue avant l'appel moteur.
   * @param input Entrées validées et identifiants de pièces.
   * @param actorId Utilisateur authentifié qui demande le calcul.
   * @param result Proposition moteur déjà validée par `TaxEngineClient`.
   * @param entries Montants de base des écritures comptables validées.
   * @returns L'instantané inséré; la base calcule ses indicateurs officiels.
   */
  async createSnapshot(
    ctx: TenantContext,
    organizationId: string,
    source: TaxCalculationSource,
    input: CalculateTaxDto,
    actorId: string,
    result: { amount: string; explanation: Array<Record<string, string>> },
    entries: CalculationEntrySource[],
  ): Promise<TaxCalculationRow> {
    return this.withTenant(ctx, async (query) => {
      const inserted = await query.query<{ id: string }>(
        `INSERT INTO tax_calculations
           (organization_id, obligation_id, rule_id, period_start, period_end,
            inputs, result_amount, currency, explanation, calculated_by,
            supersedes_id)
         VALUES ($1, $2, $3, $4::date, $5::date, $6::jsonb, $7, $8,
                 $9::jsonb, $10, $11)
         RETURNING id`,
        [
          organizationId,
          source.obligationId,
          source.ruleId,
          source.periodStart,
          source.periodEnd,
          JSON.stringify(input.inputs),
          result.amount,
          source.currency,
          JSON.stringify(result.explanation),
          actorId,
          input.supersedesId ?? null,
        ],
      );
      const id = inserted.rows[0]?.id;
      if (!id) {
        throw new Error(
          'TaxCalculationsRepository: l’insertion n’a retourné aucun identifiant.',
        );
      }

      for (const entry of entries) {
        await query.query(
          `INSERT INTO tax_calculation_entries
             (calculation_id, accounting_entry_id, organization_id, amount_used)
           VALUES ($1, $2, $3, $4)`,
          [id, entry.accountingEntryId, organizationId, entry.amountUsed],
        );
      }

      const row = await query.query<TaxCalculationRow>(
        `SELECT ${SELECT_COLUMNS}
           FROM tax_calculations
          WHERE organization_id = $1 AND id = $2`,
        [organizationId, id],
      );
      const calculation = row.rows[0];
      if (!calculation) {
        throw new Error(
          'TaxCalculationsRepository: la ligne créée est introuvable dans sa transaction.',
        );
      }
      return calculation;
    });
  }
}
