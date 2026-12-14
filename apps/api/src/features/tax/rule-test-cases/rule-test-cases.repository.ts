/**
 * Rôle : adaptateur SQL des scénarios de test et de leur règle/jeu parent.
 *
 * Une ligne de test ne possède pas de tenant : elle appartient à une règle
 * globale, elle-même rattachée à un jeu versionné. Toute mutation verrouille
 * la ligne du jeu parent et exige le statut `draft`. Le verrou est partagé
 * avec les opérations de soumission/publication pour exclure les écritures
 * concurrentes pendant le contrôle tax-engine.
 *
 * Les requêtes HTTP utilisent une pagination keyset bornée; le chargement
 * complet par jeu n'est accessible qu'au workflow de publication. Les
 * colonnes sont explicitement sélectionnées et les objets JSON convertis
 * avant persistance.
 *
 * Dépend de `SqlRepository`, du runner transactionnel et des contrats de
 * `rule-test-cases.dto.ts`.
 *
 * Ressources DB touchées : `tax_rule_test_cases`, `tax_rules`,
 * `tax_rule_sets`.
 * Migrations d'origine : `0005_tax_reference`, `0010_guards_views`.
 */
import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  TenantContext,
  TenantQuery,
} from '../../../database/tenant-context';
import type {
  CreateRuleTestCaseDto,
  ListRuleTestCasesQuery,
  UpdateRuleTestCaseDto,
} from './rule-test-cases.dto';

/** Projection camelCase d'un scénario, avec l'identité de son jeu parent. */
export interface RuleTestCaseRow {
  id: string;
  ruleId: string;
  ruleSetId: string;
  name: string;
  inputs: Record<string, unknown>;
  expected: Record<string, unknown>;
  createdAt: Date;
  cursorTimestamp?: string;
}

/** Liste explicite des colonnes et jointures nécessaires à l'API. */
const SELECT_COLUMNS = `
  tc.id,
  tc.rule_id AS "ruleId",
  r.rule_set_id AS "ruleSetId",
  tc.name,
  tc.inputs,
  tc.expected,
  tc.created_at AS "createdAt",
  tc.created_at::text AS "cursorTimestamp"`;

/** Persistance des scénarios de test et extraction pour la publication. */
@Injectable()
export class RuleTestCasesRepository extends SqlRepository {
  /**
   * @param runner Runner partagé qui applique les paramètres transactionnels.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche un scénario et ses identifiants de rattachement.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du scénario.
   * @returns La projection complète ou `null`.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<RuleTestCaseRow | null> {
    return this.queryOne<RuleTestCaseRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_rule_test_cases tc
         JOIN tax_rules r ON r.id = tc.rule_id
        WHERE tc.id = $1`,
      [id],
    );
  }

  /**
   * Recherche paginée de scénarios avec filtres par règle, jeu et nom.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres et paramètres keyset déjà validés.
   * @returns Page de scénarios et curseur de continuation éventuel.
   */
  async list(
    ctx: TenantContext,
    query: ListRuleTestCasesQuery,
  ): Promise<{ rows: RuleTestCaseRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.ruleId) where.push(`tc.rule_id = ${addParam(query.ruleId)}`);
    if (query.ruleSetId) {
      where.push(`r.rule_set_id = ${addParam(query.ruleSetId)}`);
    }
    if (query.q) {
      const escaped = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      where.push(`tc.name ILIKE ${addParam(`%${escaped}%`)} ESCAPE '\\'`);
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(
        cursorClause.where.replace(
          '(created_at, id)',
          '(tc.created_at, tc.id)',
        ),
      );
      params.push(...cursorClause.params);
    }

    params.push(query.limit + 1);
    const rows = await this.query<RuleTestCaseRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_rule_test_cases tc
         JOIN tax_rules r ON r.id = tc.rule_id
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY tc.created_at DESC, tc.id DESC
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
              createdAt: last.cursorTimestamp ?? last.createdAt,
              id: last.id,
            })
          : null,
    };
  }

  /**
   * Ajoute un scénario après verrouillage du jeu contenant sa règle.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param input Données structurées validées.
   * @returns Ligne créée, ou `null` si la règle n'existe pas ou si son jeu
   *   n'est plus un brouillon.
   */
  async create(
    ctx: TenantContext,
    input: CreateRuleTestCaseDto,
  ): Promise<RuleTestCaseRow | null> {
    return this.withTenant(ctx, async (q) => {
      if (!(await this.lockDraftRuleParent(q, input.ruleId))) return null;
      const inserted = await q.query<{ id: string }>(
        `INSERT INTO tax_rule_test_cases (rule_id, name, inputs, expected)
         VALUES ($1, $2, $3::jsonb, $4::jsonb)
         RETURNING id`,
        [
          input.ruleId,
          input.name,
          JSON.stringify(input.inputs),
          JSON.stringify(input.expected),
        ],
      );
      const id = inserted.rows[0]?.id;
      return id ? this.findByIdInTransaction(q, id) : null;
    });
  }

  /**
   * Modifie un scénario uniquement lorsque son jeu est encore un brouillon.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du scénario.
   * @param input Patch validé et non vide.
   * @returns Projection modifiée ou `null` si absente/verrouillée.
   */
  async update(
    ctx: TenantContext,
    id: string,
    input: UpdateRuleTestCaseDto,
  ): Promise<RuleTestCaseRow | null> {
    return this.withTenant(ctx, async (q) => {
      if (!(await this.lockTestCaseParent(q, id))) return null;
      const assignments: string[] = [];
      const params: unknown[] = [];
      const addParam = (value: unknown): string => {
        params.push(value);
        return `$${params.length}`;
      };

      if (input.name !== undefined) {
        assignments.push(`name = ${addParam(input.name)}`);
      }
      if (input.inputs !== undefined) {
        assignments.push(
          `inputs = ${addParam(JSON.stringify(input.inputs))}::jsonb`,
        );
      }
      if (input.expected !== undefined) {
        assignments.push(
          `expected = ${addParam(JSON.stringify(input.expected))}::jsonb`,
        );
      }
      params.push(id);
      const updated = await q.query<{ id: string }>(
        `UPDATE tax_rule_test_cases
            SET ${assignments.join(', ')}
          WHERE id = $${params.length}
          RETURNING id`,
        params,
      );
      const updatedId = updated.rows[0]?.id;
      return updatedId ? this.findByIdInTransaction(q, updatedId) : null;
    });
  }

  /**
   * Supprime un scénario en brouillon.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du scénario.
   * @returns `true` si la ligne a été supprimée, sinon `false`.
   */
  async delete(ctx: TenantContext, id: string): Promise<boolean> {
    return this.withTenant(ctx, async (q) => {
      if (!(await this.lockTestCaseParent(q, id))) return false;
      const result = await q.query(
        'DELETE FROM tax_rule_test_cases WHERE id = $1',
        [id],
      );
      return (result.rowCount ?? 0) > 0;
    });
  }

  /**
   * Charge tous les scénarios d'un jeu, sans limite HTTP, pour le contrôle
   * complet par tax-engine avant publication.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param ruleSetId UUID du jeu.
   * @returns Scénarios triés de manière déterministe par règle puis UUID.
   */
  async listForRuleSet(
    ctx: TenantContext,
    ruleSetId: string,
  ): Promise<RuleTestCaseRow[]> {
    return this.query<RuleTestCaseRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_rule_test_cases tc
         JOIN tax_rules r ON r.id = tc.rule_id
        WHERE r.rule_set_id = $1
        ORDER BY tc.rule_id, tc.id`,
      [ruleSetId],
    );
  }

  /** Verrouille le jeu d'une règle et exige que celui-ci soit en brouillon. */
  private async lockDraftRuleParent(
    q: TenantQuery,
    ruleId: string,
  ): Promise<boolean> {
    const result = await q.query<{ status: string }>(
      `SELECT s.status
         FROM tax_rules r
         JOIN tax_rule_sets s ON s.id = r.rule_set_id
        WHERE r.id = $1
        FOR UPDATE OF s`,
      [ruleId],
    );
    return result.rows[0]?.status === 'draft';
  }

  /** Verrouille le jeu contenant un cas de test. */
  private async lockTestCaseParent(
    q: TenantQuery,
    id: string,
  ): Promise<boolean> {
    const result = await q.query<{ status: string }>(
      `SELECT s.status
         FROM tax_rule_test_cases tc
         JOIN tax_rules r ON r.id = tc.rule_id
         JOIN tax_rule_sets s ON s.id = r.rule_set_id
        WHERE tc.id = $1
        FOR UPDATE OF s`,
      [id],
    );
    return result.rows[0]?.status === 'draft';
  }

  /** Lit la ligne insérée/modifiée dans la transaction déjà active. */
  private async findByIdInTransaction(
    q: TenantQuery,
    id: string,
  ): Promise<RuleTestCaseRow | null> {
    const result = await q.query<RuleTestCaseRow>(
      `SELECT ${SELECT_COLUMNS}
         FROM tax_rule_test_cases tc
         JOIN tax_rules r ON r.id = tc.rule_id
        WHERE tc.id = $1`,
      [id],
    );
    return result.rows[0] ?? null;
  }
}
