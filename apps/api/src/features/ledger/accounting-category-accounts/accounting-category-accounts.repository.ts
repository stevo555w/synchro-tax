/**
 * Couche SQL de la correspondance organisationnelle entre une catégorie de
 * trésorerie et un compte du grand livre.
 *
 * Périmètre et isolation :
 *   - toutes les opérations de mapping reçoivent l'organisation issue du
 *     contexte authentifié, jamais d'un identifiant fourni par le client;
 *   - les catégories système sont lisibles par chaque organisation, mais
 *     leurs correspondances sont jointes uniquement sur son
 *     `organization_id`;
 *   - les catégories locales ne sont visibles que par leur propriétaire;
 *   - un compte associé doit appartenir au plan sélectionné, être global ou
 *     appartenir à la même organisation, et être actif et imputable.
 *
 * Responsabilités :
 *   - projeter les métadonnées de référence et le mapping persistant;
 *   - paginer par `(created_at DESC, id DESC)`;
 *   - créer/remplacer atomiquement un mapping avec `INSERT ... ON CONFLICT`;
 *   - supprimer uniquement le mapping de l'organisation concernée.
 *
 * Les suggestions de compte stockées sur `accounting_categories` ne sont pas
 * utilisées ici comme fallback implicite : elles sont exposées à l'interface
 * et servent au bootstrap initial du plan. La comptabilisation d'une écriture
 * exige une ligne effective dans `accounting_category_accounts`.
 *
 * Dépend de :
 *   - `SqlRepository` pour les requêtes et l'exécution tenant;
 *   - `TenantContextRunner` / `TenantContext` pour le contexte RLS;
 *   - les types d'entrée validés de `accounting-category-accounts.dto.ts`;
 *   - les helpers de pagination keyset.
 *
 * Ressources DB : `accounting_categories`, `accounting_category_accounts`,
 * `ledger_accounts`, `organizations`.
 * Migration fondatrice : `0017_treasury_ledger`.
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
  ListAccountingCategoryAccountsQuery,
  SetAccountingCategoryAccountDto,
} from './accounting-category-accounts.dto';

/**
 * Projection SQL en camelCase d'une catégorie et de sa relation de compte
 * pour une organisation donnée.
 *
 * Les champs `ledgerAccount*` sont `null` lorsque l'organisation n'a pas de
 * ligne de mapping. `createdAt` sert au tri et à la construction du curseur;
 * il n'est pas exposé dans la réponse API.
 */
export interface AccountingCategoryAccountsRow {
  /** UUID de la catégorie comptable. */
  categoryId: string;
  /** Code métier stable de la catégorie. */
  categoryCode: string;
  /** Libellé de la catégorie. */
  categoryLabel: string;
  /** Nature de l'opération simplifiée. */
  kind: 'income' | 'expense';
  /** Vrai pour une catégorie partagée issue du référentiel système. */
  isSystem: boolean;
  /** Activité de la catégorie. */
  isActive: boolean;
  /** Description facultative de la catégorie. */
  description: string | null;
  /** Numéro de compte recommandé, pas un mapping effectif. */
  defaultAccountNumber: string | null;
  /** Numéro de contrepartie recommandé, à titre informatif. */
  counterpartyAccountNumber: string | null;
  /** Classe comptable de référence. */
  accountClass: number | null;
  /** Type comptable de référence, s'il est renseigné. */
  ledgerKind: string | null;
  /** UUID du compte associé à cette organisation, sinon `null`. */
  ledgerAccountId: string | null;
  /** Numéro du compte associé, sinon `null`. */
  ledgerAccountNumber: string | null;
  /** Libellé du compte associé, sinon `null`. */
  ledgerAccountLabel: string | null;
  /** Type du compte associé, sinon `null`. */
  ledgerAccountKind: string | null;
  /** Organisation propriétaire du compte; `null` pour un compte global. */
  ledgerAccountOrganizationId: string | null;
  /** Activité du compte associé, sinon `null`. */
  ledgerAccountIsActive: boolean | null;
  /** Date de création de la catégorie, utilisée pour la pagination. */
  createdAt: Date;
}

/**
 * Projection commune des colonnes catégorie + mapping.
 *
 * La jointure externe conserve les catégories sans personnalisation, afin que
 * l'interface puisse afficher les suggestions et permettre la configuration.
 */
const CATEGORY_ACCOUNT_COLUMNS = `
  c.id AS "categoryId",
  c.code AS "categoryCode",
  c.label AS "categoryLabel",
  c.kind::text AS kind,
  c.is_system AS "isSystem",
  c.is_active AS "isActive",
  c.description,
  c.default_account_number AS "defaultAccountNumber",
  c.counterparty_account_number AS "counterpartyAccountNumber",
  c.account_class AS "accountClass",
  c.ledger_kind::text AS "ledgerKind",
  la.id AS "ledgerAccountId",
  la.number AS "ledgerAccountNumber",
  la.label AS "ledgerAccountLabel",
  la.kind::text AS "ledgerAccountKind",
  la.organization_id AS "ledgerAccountOrganizationId",
  la.is_active AS "ledgerAccountIsActive",
  c.created_at AS "createdAt"
`;

@Injectable()
export class AccountingCategoryAccountsRepository extends SqlRepository {
  /**
   * Connecte le dépôt au runner qui établit le tenant et les politiques RLS.
   *
   * @param runner Exécuteur de requêtes tenant-scoped.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Charge une catégorie visible par l'organisation et son mapping éventuel.
   *
   * Une catégorie système est consultable pour toute organisation. Une
   * catégorie non système n'est visible que si `organization_id` correspond
   * à l'organisation authentifiée. La jointure du mapping est toujours
   * limitée à cette même organisation.
   *
   * @param ctx Contexte tenant de la requête.
   * @param organizationId Organisation extraite du contexte par le service.
   * @param categoryId UUID de la catégorie recherchée.
   * @returns La projection catégorie/mapping ou `null` si hors périmètre.
   */
  async findByCategoryId(
    ctx: TenantContext,
    organizationId: string,
    categoryId: string,
  ): Promise<AccountingCategoryAccountsRow | null> {
    return this.queryOne<AccountingCategoryAccountsRow>(
      ctx,
      `SELECT ${CATEGORY_ACCOUNT_COLUMNS}
         FROM accounting_categories c
         LEFT JOIN accounting_category_accounts aca
           ON aca.category_id = c.id AND aca.organization_id = $1
         LEFT JOIN ledger_accounts la ON la.id = aca.ledger_account_id
        WHERE c.id = $2
          AND (c.is_system OR c.organization_id = $1)`,
      [organizationId, categoryId],
    );
  }

  /**
   * Liste les catégories système et locales accessibles à l'organisation.
   *
   * La recherche est filtrée par activité et, facultativement, par type. Le
   * dépôt lit `limit + 1` lignes pour déterminer si une page suivante existe,
   * puis encode le dernier couple `(createdAt, categoryId)` de la page.
   *
   * @param ctx Contexte tenant de la requête.
   * @param organizationId Organisation extraite du contexte authentifié.
   * @param query Filtres Zod validés et valeurs de pagination normalisées.
   * @returns Lignes de la page courante et curseur de continuation éventuel.
   */
  async list(
    ctx: TenantContext,
    organizationId: string,
    query: ListAccountingCategoryAccountsQuery,
  ): Promise<{
    rows: AccountingCategoryAccountsRow[];
    nextCursor: string | null;
  }> {
    const params: unknown[] = [organizationId];
    const filters = [
      '(c.is_system OR c.organization_id = $1)',
      `c.is_active = ${query.isActive === 'true'}`,
    ];
    if (query.kind) {
      params.push(query.kind);
      filters.push(`c.kind = $${params.length}`);
    }
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      filters.push(
        cursorClause.where
          .replaceAll('created_at', 'c.created_at')
          .replaceAll('id', 'c.id'),
      );
      params.push(...cursorClause.params);
    }
    params.push(query.limit + 1);
    const rows = await this.query<AccountingCategoryAccountsRow>(
      ctx,
      `SELECT ${CATEGORY_ACCOUNT_COLUMNS}
         FROM accounting_categories c
         LEFT JOIN accounting_category_accounts aca
           ON aca.category_id = c.id AND aca.organization_id = $1
         LEFT JOIN ledger_accounts la ON la.id = aca.ledger_account_id
        WHERE ${filters.join(' AND ')}
        ORDER BY c.created_at DESC, c.id DESC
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
          ? encodeCursor({ createdAt: last.createdAt, id: last.categoryId })
          : null,
    };
  }

  /**
   * Crée ou remplace la correspondance de catégorie pour une organisation.
   *
   * Le `INSERT ... SELECT` valide dans une seule instruction l'existence et la
   * visibilité de la catégorie, l'état actif de celle-ci, l'affectation du
   * plan et la disponibilité du compte. Aucun identifiant de compte invalide
   * n'est persisté; un conflit de clé met à jour le mapping existant.
   *
   * @param ctx Contexte tenant de la requête.
   * @param organizationId Organisation propriétaire du mapping.
   * @param categoryId UUID de la catégorie système ou locale.
   * @param input UUID du compte sélectionné.
   * @returns `true` si une ligne a été insérée/mise à jour; sinon `false`
   *   lorsque la catégorie ou le compte ne satisfait pas les contraintes.
   */
  async set(
    ctx: TenantContext,
    organizationId: string,
    categoryId: string,
    input: SetAccountingCategoryAccountDto,
  ): Promise<boolean> {
    const row = await this.queryOne<{ categoryId: string }>(
      ctx,
      `INSERT INTO accounting_category_accounts
         (organization_id, category_id, ledger_account_id)
       SELECT o.id, c.id, la.id
         FROM organizations o
         JOIN accounting_categories c
           ON c.id = $2 AND (c.is_system OR c.organization_id = o.id)
          AND c.is_active
         JOIN ledger_accounts la
           ON la.id = $3
          AND la.plan_id = o.account_plan_id
          AND (la.organization_id IS NULL OR la.organization_id = o.id)
          AND la.is_active
          AND la.is_postable
        WHERE o.id = $1
       ON CONFLICT (category_id, organization_id)
       DO UPDATE SET ledger_account_id = EXCLUDED.ledger_account_id
       RETURNING category_id AS "categoryId"`,
      [organizationId, categoryId, input.ledgerAccountId],
    );
    return row !== null;
  }

  /**
   * Efface uniquement la personnalisation de cette organisation.
   *
   * La catégorie système ou locale n'est jamais supprimée. L'absence de
   * mapping est représentée par `false`; le service traite cette opération
   * comme idempotente après avoir vérifié que la catégorie est visible.
   *
   * @param ctx Contexte tenant de la requête.
   * @param organizationId Organisation propriétaire de la correspondance.
   * @param categoryId UUID de la catégorie.
   * @returns `true` si une ligne a été supprimée, sinon `false`.
   */
  async delete(
    ctx: TenantContext,
    organizationId: string,
    categoryId: string,
  ): Promise<boolean> {
    const count = await this.execute(
      ctx,
      `DELETE FROM accounting_category_accounts
        WHERE organization_id = $1 AND category_id = $2`,
      [organizationId, categoryId],
    );
    return count > 0;
  }
}
