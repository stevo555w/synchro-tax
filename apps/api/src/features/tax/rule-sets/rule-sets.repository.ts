/**
 * Rôle : adaptateur SQL du catalogue global des jeux versionnés de règles
 * fiscales et de leurs transitions de cycle de vie.
 *
 * Les jeux ne sont pas rattachés à une organisation. Le créateur est toujours
 * dérivé du contexte authentifié, tandis que le validateur et les dates de
 * transition ne sont écrits que par les opérations dédiées. Toute mutation
 * de contenu exige le statut `draft`.
 *
 * La publication est l'unique mutation orchestrée : dans une transaction
 * courte, le dépôt verrouille le jeu, recharge toutes les métadonnées, règles
 * et scénarios, compare leur empreinte à celle vérifiée à distance par
 * tax-engine, puis passe atomiquement le statut à `validated`. Aucun appel
 * réseau n'est exécuté sous transaction SQL.
 *
 * Dépend de `SqlRepository`, des fonctions de pagination partagées et du
 * contrat d'empreinte `publication-snapshot.ts`.
 *
 * Ressources DB touchées : `tax_rule_sets`, `tax_rules`,
 * `tax_rule_test_cases`.
 * Migrations d'origine : `0005_tax_reference`, `0010_guards_views`,
 * `0013_cemac_multicountry`.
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
  CreateRuleSetDto,
  ListRuleSetsQuery,
  RuleSetStatus,
  RuleSetValidity,
  UpdateRuleSetDto,
} from './rule-sets.dto';
import {
  fingerprintRuleSetSnapshot,
  type RuleSetPublicationSnapshot,
  type RuleSetSnapshotMetadata,
  type RuleSetSnapshotRule,
  type RuleSetSnapshotTestCase,
} from './publication-snapshot';

/** Projection complète d'une ligne `tax_rule_sets`. */
export interface RuleSetRow {
  id: string;
  code: string;
  version: number;
  name: string;
  status: RuleSetStatus;
  countryCode: string;
  authorityId: string | null;
  isDemonstration: boolean;
  sourceReference: string | null;
  sourceUrl: string | null;
  publishedOn: string | null;
  validDuring: RuleSetValidity | null;
  createdBy: string;
  createdByName: string | null;
  createdAt: Date;
  cursorTimestamp?: string;
  validatedBy: string | null;
  validatedAt: Date | null;
  retiredAt: Date | null;
}

/** Résultat explicite d'une publication conditionnée à la photographie vérifiée. */
export type PublishRuleSetMutationResult =
  | { kind: 'published'; row: RuleSetRow }
  | { kind: 'not_found' }
  | { kind: 'wrong_status' }
  | { kind: 'changed' }
  | { kind: 'not_publishable' };

/** Colonnes administratives explicitement sélectionnées/retournées. */
const SELECT_COLUMNS = `
  id,
  code,
  version,
  name,
  status,
  country_code AS "countryCode",
  authority_id AS "authorityId",
  is_demonstration AS "isDemonstration",
  source_reference AS "sourceReference",
  source_url AS "sourceUrl",
  published_on::text AS "publishedOn",
  CASE
    WHEN valid_during IS NULL THEN NULL
    ELSE jsonb_build_object(
      'from', lower(valid_during)::text,
      'to', CASE WHEN upper_inf(valid_during) THEN NULL ELSE upper(valid_during)::text END
    )
  END AS "validDuring",
  created_by AS "createdBy",
  (
    SELECT creator.full_name
      FROM users creator
     WHERE creator.id = created_by
  ) AS "createdByName",
  created_at AS "createdAt",
  validated_by AS "validatedBy",
  validated_at AS "validatedAt",
  retired_at AS "retiredAt"`;

/** Projection de liste conservant la précision temporelle du curseur SQL. */
const LIST_SELECT_COLUMNS = `${SELECT_COLUMNS},
  created_at::text AS "cursorTimestamp"`;

/** Dépôt des jeux de règles, de leur cycle de vie et du verrou de publication. */
@Injectable()
export class RuleSetsRepository extends SqlRepository {
  /**
   * @param runner Runner PostgreSQL partagé de l'API.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Charge un jeu par UUID, y compris les versions non actives.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu.
   * @returns La projection complète ou `null`.
   */
  async findById(ctx: TenantContext, id: string): Promise<RuleSetRow | null> {
    return this.queryOne<RuleSetRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM tax_rule_sets
        WHERE id = $1`,
      [id],
    );
  }

  /**
   * Liste et filtre le catalogue des versions de règles.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres Zod validés et curseur keyset.
   * @returns La page demandée et son éventuel curseur suivant.
   */
  async list(
    ctx: TenantContext,
    query: ListRuleSetsQuery,
  ): Promise<{ rows: RuleSetRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.code) where.push(`code = ${addParam(query.code)}`);
    if (query.countryCode) {
      where.push(`country_code = ${addParam(query.countryCode)}`);
    }
    if (query.status) where.push(`status = ${addParam(query.status)}`);
    if (query.isDemonstration !== undefined) {
      where.push(`is_demonstration = ${addParam(query.isDemonstration)}`);
    }
    if (query.q) {
      const escaped = query.q.replace(
        /[\\%_]/g,
        (character) => `\\${character}`,
      );
      const pattern = addParam(`%${escaped}%`);
      where.push(
        `(code ILIKE ${pattern} ESCAPE '\\' OR name ILIKE ${pattern} ESCAPE '\\')`,
      );
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    params.push(query.limit + 1);
    const rows = await this.query<RuleSetRow>(
      ctx,
      `SELECT ${LIST_SELECT_COLUMNS}
         FROM tax_rule_sets
         ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY created_at DESC, id DESC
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
   * Crée un jeu en statut brouillon. Le créateur est fourni par le service
   * depuis la session, jamais par le corps HTTP.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param input Champs strictement validés.
   * @param createdBy UUID de l'utilisateur authentifié.
   * @returns Le brouillon créé.
   */
  async create(
    ctx: TenantContext,
    input: CreateRuleSetDto,
    createdBy: string,
  ): Promise<RuleSetRow> {
    const validDuring =
      input.validDuring === undefined || input.validDuring === null
        ? null
        : JSON.stringify(input.validDuring);
    const row = await this.queryOne<RuleSetRow>(
      ctx,
      `INSERT INTO tax_rule_sets
         (code, version, name, country_code, authority_id, is_demonstration,
          source_reference, source_url, published_on, valid_during, created_by)
       VALUES
         ($1, $2, $3, $4, $5, $6, $7, $8, $9,
          CASE WHEN $10::jsonb IS NULL THEN NULL
               ELSE daterange(
                 ($10::jsonb ->> 'from')::date,
                 NULLIF($10::jsonb ->> 'to', '')::date,
                 '[)'
               )
          END,
          $11)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.code,
        input.version,
        input.name,
        input.countryCode,
        input.authorityId ?? null,
        input.isDemonstration,
        input.sourceReference ?? null,
        input.sourceUrl ?? null,
        input.publishedOn ?? null,
        validDuring,
        createdBy,
      ],
    );
    if (!row) throw new Error('tax_rule_sets: INSERT sans RETURNING');
    return row;
  }

  /**
   * Modifie les métadonnées d'un brouillon, sans permettre de modifier son
   * identité, son auteur ou son statut.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu.
   * @param input Patch descriptif validé.
   * @returns Le jeu actualisé ou `null` s'il est absent/verrouillé.
   */
  async update(
    ctx: TenantContext,
    id: string,
    input: UpdateRuleSetDto,
  ): Promise<RuleSetRow | null> {
    const assignments: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (input.name !== undefined) {
      assignments.push(`name = ${addParam(input.name)}`);
    }
    if (input.authorityId !== undefined) {
      assignments.push(`authority_id = ${addParam(input.authorityId)}`);
    }
    if (input.sourceReference !== undefined) {
      assignments.push(`source_reference = ${addParam(input.sourceReference)}`);
    }
    if (input.sourceUrl !== undefined) {
      assignments.push(`source_url = ${addParam(input.sourceUrl)}`);
    }
    if (input.publishedOn !== undefined) {
      assignments.push(`published_on = ${addParam(input.publishedOn)}`);
    }
    if (input.validDuring !== undefined) {
      const value =
        input.validDuring === null ? null : JSON.stringify(input.validDuring);
      const parameter = addParam(value);
      assignments.push(
        `valid_during = CASE WHEN ${parameter}::jsonb IS NULL THEN NULL
          ELSE daterange(
            (${parameter}::jsonb ->> 'from')::date,
            NULLIF(${parameter}::jsonb ->> 'to', '')::date,
            '[)'
          )
        END`,
      );
    }

    params.push(id);
    return this.queryOne<RuleSetRow>(
      ctx,
      `UPDATE tax_rule_sets
          SET ${assignments.join(', ')}
        WHERE id = $${params.length}
          AND status = 'draft'
        RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Supprime un jeu brouillon; l'intégrité référentielle empêche d'effacer un
   * jeu déjà référencé par des règles ou calculs.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu.
   * @returns `true` uniquement si la ligne a été retirée.
   */
  async deleteDraft(ctx: TenantContext, id: string): Promise<boolean> {
    return this.withTenant(ctx, async (q) => {
      const locked = await q.query<{ status: RuleSetStatus }>(
        'SELECT status FROM tax_rule_sets WHERE id = $1 FOR UPDATE',
        [id],
      );
      if (locked.rows[0]?.status !== 'draft') return false;
      const deleted = await q.query(
        "DELETE FROM tax_rule_sets WHERE id = $1 AND status = 'draft'",
        [id],
      );
      return (deleted.rowCount ?? 0) > 0;
    });
  }

  /**
   * Soumet un jeu brouillon à la revue. L'UPDATE conditionnel respecte les
   * transitions autorisées par `state_transitions`.
   */
  async submitForValidation(
    ctx: TenantContext,
    id: string,
  ): Promise<RuleSetRow | null> {
    return this.queryOne<RuleSetRow>(
      ctx,
      `UPDATE tax_rule_sets
          SET status = 'in_validation'
        WHERE id = $1 AND status = 'draft'
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  /** Retourne en brouillon un jeu en validation afin que son contenu soit corrigé. */
  async returnToDraft(
    ctx: TenantContext,
    id: string,
  ): Promise<RuleSetRow | null> {
    return this.queryOne<RuleSetRow>(
      ctx,
      `UPDATE tax_rule_sets
          SET status = 'draft'
        WHERE id = $1 AND status = 'in_validation'
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  /** Retire définitivement du catalogue actif une version précédemment validée. */
  async retire(ctx: TenantContext, id: string): Promise<RuleSetRow | null> {
    return this.queryOne<RuleSetRow>(
      ctx,
      `UPDATE tax_rule_sets
          SET status = 'retired', retired_at = now()
        WHERE id = $1
          AND status = 'validated'
          AND is_demonstration = false
        RETURNING ${SELECT_COLUMNS}`,
      [id],
    );
  }

  /**
   * Publie uniquement si le jeu conserve exactement le contenu contrôlé par
   * tax-engine, le créateur diffère du validateur et les métadonnées
   * officielles sont présentes.
   *
   * Le parent est verrouillé avant toute lecture enfant. Les créations,
   * modifications et suppressions de règles/scénarios verrouillent le même
   * parent, ce qui empêche une modification concurrente après comparaison.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu soumis à validation.
   * @param validatorId Identité de l'opérateur qui approuve.
   * @param expectedFingerprint Empreinte de la photographie testée par le
   *   moteur externe.
   * @returns Un résultat discriminé permettant au UseCase de transformer
   *   chaque refus en erreur métier explicite.
   */
  async publishIfUnchanged(
    ctx: TenantContext,
    id: string,
    validatorId: string,
    expectedFingerprint: string,
  ): Promise<PublishRuleSetMutationResult> {
    return this.withTenant(ctx, async (q) => {
      const parentResult = await q.query<SnapshotParentRow>(
        `SELECT id, code, version, name, status,
                country_code AS "countryCode",
                authority_id AS "authorityId",
                is_demonstration AS "isDemonstration",
                source_reference AS "sourceReference",
                source_url AS "sourceUrl",
                published_on::text AS "publishedOn",
                CASE
                  WHEN valid_during IS NULL THEN NULL
                  ELSE jsonb_build_object(
                    'from', lower(valid_during)::text,
                    'to', CASE WHEN upper_inf(valid_during) THEN NULL ELSE upper(valid_during)::text END
                  )
                END AS "validDuring",
                created_by AS "createdBy"
           FROM tax_rule_sets
          WHERE id = $1
          FOR UPDATE`,
        [id],
      );
      const parent = parentResult.rows[0];
      if (!parent) return { kind: 'not_found' };
      if (parent.status !== 'in_validation') return { kind: 'wrong_status' };

      const rulesResult = await q.query<RuleSetSnapshotRule>(
        `SELECT id,
                rule_set_id AS "ruleSetId",
                obligation_type_id AS "obligationTypeId",
                applicability,
                formula,
                due_date_rule AS "dueDateRule"
           FROM tax_rules
          WHERE rule_set_id = $1
          ORDER BY id`,
        [id],
      );
      const testCasesResult = await q.query<RuleSetSnapshotTestCase>(
        `SELECT tc.id,
                tc.rule_id AS "ruleId",
                tc.name,
                tc.inputs,
                tc.expected
           FROM tax_rule_test_cases tc
           JOIN tax_rules r ON r.id = tc.rule_id
          WHERE r.rule_set_id = $1
          ORDER BY tc.rule_id, tc.id`,
        [id],
      );
      const snapshot: RuleSetPublicationSnapshot = {
        ruleSet: parent,
        rules: rulesResult.rows,
        testCases: testCasesResult.rows,
      };

      if (
        parent.isDemonstration ||
        parent.createdBy === validatorId ||
        !parent.sourceReference?.trim() ||
        !parent.validDuring ||
        rulesResult.rows.length === 0 ||
        rulesResult.rows.some(
          (rule) =>
            !testCasesResult.rows.some(
              (testCase) => testCase.ruleId === rule.id,
            ),
        )
      ) {
        return { kind: 'not_publishable' };
      }
      if (fingerprintRuleSetSnapshot(snapshot) !== expectedFingerprint) {
        return { kind: 'changed' };
      }

      const published = await q.query<RuleSetRow>(
        `UPDATE tax_rule_sets
            SET status = 'validated',
                validated_by = $2,
                validated_at = now()
          WHERE id = $1
            AND status = 'in_validation'
          RETURNING ${SELECT_COLUMNS}`,
        [id, validatorId],
      );
      const row = published.rows[0];
      return row ? { kind: 'published', row } : { kind: 'wrong_status' };
    });
  }
}

/** Parent fields required for the final atomic validation of a rule set. */
interface SnapshotParentRow extends RuleSetSnapshotMetadata {}
