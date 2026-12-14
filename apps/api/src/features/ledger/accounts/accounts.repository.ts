/**
 * Accès SQL aux comptes globaux et auxiliaires du grand livre.
 *
 * Le repository isole les clauses tenant-scoped et les mutations atomiques.
 * Les comptes système sont sélectionnés uniquement avec
 * `organization_id IS NULL`; les comptes auxiliaires exigent l'identifiant
 * d'organisation dérivé du contexte applicatif. Les listes sont paginées par
 * curseur keyset et les paramètres de recherche sont toujours liés au SQL.
 *
 * Les insertions valident en SQL le plan actif, l'appartenance du parent,
 * l'activité du compte parent et la relation préfixe du numéro. Les
 * désactivations organisationnelles sont refusées si une écriture, une
 * correspondance de catégorie ou un compte financier référence encore le
 * compte.
 *
 * Dépendances :
 *   - `SqlRepository` pour les requêtes paramétrées sous contexte RLS;
 *   - `TenantContextRunner` pour la transaction et les réglages tenant;
 *   - DTO inférés de `ledger-accounts.dto.ts` pour les filtres et mutations.
 *
 * Tables lues/écrites : `ledger_accounts`, `account_plans`, `organizations`,
 * `journal_lines`, `accounting_category_accounts`, `financial_accounts`.
 * Ce repository ne gère ni les permissions HTTP ni le mapping final des DTO.
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import { Buffer } from 'node:buffer';

import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  CreatePlatformLedgerAccountDto,
  CreateOrganizationLedgerAccountDto,
  ListLedgerAccountsQuery,
  ListPlatformLedgerAccountsQuery,
  UpdatePlatformLedgerAccountDto,
  UpdateLedgerAccountDto,
} from './accounts.dto';

/**
 * Projection normalisée d'une ligne `ledger_accounts`.
 *
 * Les alias SQL sont convertis en camelCase. `accountClass` correspond à la
 * colonne SQL `class`; le DTO HTTP l'expose sous le nom `class`.
 */
export interface LedgerAccountsRow {
  /** UUID primaire du compte. */
  id: string;
  /** UUID du plan comptable propriétaire. */
  planId: string;
  /** UUID du tenant; nul pour les comptes partagés du référentiel. */
  organizationId: string | null;
  /** Numéro hiérarchique du compte, ordonné lexicographiquement dans les pages. */
  number: string;
  /** Libellé métier du compte. */
  label: string;
  /** Classe comptable stockée dans la colonne `class`. */
  accountClass: number;
  /** Nature comptable renvoyée en texte par PostgreSQL. */
  kind: 'asset' | 'liability' | 'equity' | 'income' | 'expense' | 'other';
  /** UUID du parent immédiat ou nul pour une racine. */
  parentId: string | null;
  /** Numéro du parent, joint pour résoudre l'affichage sans requêtes par ligne. */
  parentNumber: string | null;
  /** Libellé du parent, joint pour résoudre l'affichage sans requêtes par ligne. */
  parentLabel: string | null;
  /** Indique si de nouvelles lignes peuvent imputer ce compte. */
  isPostable: boolean;
  /** Indique si le compte est proposé pour les opérations actives. */
  isActive: boolean;
}

/**
 * Ligne de compte global jointe à son plan pour les écrans plateforme.
 */
export interface PlatformLedgerAccountsRow extends LedgerAccountsRow {
  /** Code stable du plan parent. */
  planCode: string;
  /** Nom lisible du plan parent. */
  planName: string;
  /** Pays auquel le plan s'applique, nul pour un plan supranational. */
  planCountryCode: string | null;
  /** État de modification du plan parent. */
  planStatus: 'draft' | 'validated' | 'retired';
}

/**
 * Projection du plan validé actuellement affecté à une organisation.
 */
export interface OrganizationAccountPlanRow {
  /** UUID du plan. */
  id: string;
  /** Code stable du référentiel. */
  code: string;
  /** Version du référentiel. */
  version: string;
  /** Libellé public du plan. */
  name: string;
  /** Pays auquel le plan s'applique, nul pour un plan supranational. */
  countryCode: string | null;
}

/**
 * Liste explicite des colonnes et alias communs aux réponses de comptes.
 *
 * La projection évite `SELECT *`, protège le contrat TypeScript des
 * changements de schéma non pertinents et normalise les noms SQL en
 * camelCase.
 */
const ACCOUNT_COLUMNS = `
  la.id,
  la.plan_id AS "planId",
  la.organization_id AS "organizationId",
  la.number,
  la.label,
  la.class AS "accountClass",
  la.kind::text AS kind,
  la.parent_id AS "parentId",
  lp.number AS "parentNumber",
  lp.label AS "parentLabel",
  la.is_postable AS "isPostable",
  la.is_active AS "isActive"
`;

/**
 * Compte columns returned directly by INSERT/UPDATE statements.
 *
 * PostgreSQL `RETURNING` cannot reference the joined parent alias used by
 * `ACCOUNT_COLUMNS`, so parent metadata is looked up with correlated selects.
 */
const ACCOUNT_RETURNING_COLUMNS = `
  la.id,
  la.plan_id AS "planId",
  la.organization_id AS "organizationId",
  la.number,
  la.label,
  la.class AS "accountClass",
  la.kind::text AS kind,
  la.parent_id AS "parentId",
  (SELECT parent.number FROM ledger_accounts parent WHERE parent.id = la.parent_id) AS "parentNumber",
  (SELECT parent.label FROM ledger_accounts parent WHERE parent.id = la.parent_id) AS "parentLabel",
  la.is_postable AS "isPostable",
  la.is_active AS "isActive"
`;

/**
 * Projection étendue avec les identifiants lisibles du plan parent.
 */
const PLATFORM_ACCOUNT_COLUMNS = `
  ${ACCOUNT_COLUMNS},
  p.code AS "planCode",
  p.name AS "planName",
  p.country_code AS "planCountryCode",
  p.status::text AS "planStatus"
`;

/**
 * Repository dédié aux comptes globaux et organisationnels du Ledger.
 *
 * Toutes les requêtes utilisent les helpers tenant-scoped hérités de
 * `SqlRepository`; les fonctions de curseur restent privées à cette ressource.
 */
@Injectable()
export class LedgerAccountsRepository extends SqlRepository {
  /**
   * Initialise les primitives SQL avec le runner de contexte tenant.
   *
   * @param runner Runner transactionnel fourni par `DatabaseModule`.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche un compte global par UUID et joint son plan.
   *
   * @param ctx Contexte RLS de l'appelant.
   * @param id UUID du compte recherché.
   * @returns Ligne enrichie ou `null` si le compte n'est pas global ou absent.
   */
  async findGlobalById(
    ctx: TenantContext,
    id: string,
  ): Promise<PlatformLedgerAccountsRow | null> {
    return this.queryOne<PlatformLedgerAccountsRow>(
      ctx,
      `SELECT ${PLATFORM_ACCOUNT_COLUMNS}
         FROM ledger_accounts la
         JOIN account_plans p ON p.id = la.plan_id
         LEFT JOIN ledger_accounts lp ON lp.id = la.parent_id
        WHERE la.id = $1 AND la.organization_id IS NULL`,
      [id],
    );
  }

  /**
   * Retourne une page plateforme des comptes système, éventuellement filtrée.
   *
   * La pagination est ordonnée par `(plan.code, number, id)`. Une ligne
   * supplémentaire est lue pour calculer la présence d'une page suivante;
   * le curseur encode ensuite la dernière ligne effectivement renvoyée.
   *
   * @param ctx Contexte RLS de l'opérateur.
   * @param query Filtres plateforme validés.
   * @returns Lignes de la page et curseur de reprise éventuel.
   * @throws BadRequestException si le curseur fourni n'a pas le format attendu.
   */
  async listForPlatform(
    ctx: TenantContext,
    query: ListPlatformLedgerAccountsQuery,
  ): Promise<{ rows: PlatformLedgerAccountsRow[]; nextCursor: string | null }> {
    const params: unknown[] = [];
    const filters = ['la.organization_id IS NULL'];
    if (query.planId) {
      params.push(query.planId);
      filters.push(`la.plan_id = $${params.length}`);
    }
    if (query.isActive === 'true') filters.push('la.is_active');
    if (query.isActive === 'false') filters.push('NOT la.is_active');
    if (query.parentId) {
      params.push(query.parentId);
      filters.push(`la.parent_id = $${params.length}`);
    }
    if (query.class !== undefined) {
      params.push(query.class);
      filters.push(`la.class = $${params.length}`);
    }
    if (query.kind) {
      params.push(query.kind);
      filters.push(`la.kind = $${params.length}`);
    }
    if (query.q) {
      params.push(`%${query.q.replace(/[%_]/g, '\\$&')}%`);
      filters.push(
        `(la.number ILIKE $${params.length} ESCAPE '\\' OR la.label ILIKE $${params.length} ESCAPE '\\')`,
      );
    }
    if (query.cursor) {
      const { planCode, number, id } = decodePlatformAccountCursor(
        query.cursor,
      );
      params.push(planCode, number, id);
      filters.push(
        `(p.code, la.number, la.id) > ($${params.length - 2}, $${params.length - 1}, $${params.length})`,
      );
    }
    params.push(query.limit + 1);
    const rows = await this.query<PlatformLedgerAccountsRow>(
      ctx,
      `SELECT ${PLATFORM_ACCOUNT_COLUMNS}
         FROM ledger_accounts la
         JOIN account_plans p ON p.id = la.plan_id
         LEFT JOIN ledger_accounts lp ON lp.id = la.parent_id
        WHERE ${filters.join(' AND ')}
        ORDER BY p.code ASC, la.number ASC, la.id ASC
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
          ? encodePlatformAccountCursor(last.planCode, last.number, last.id)
          : null,
    };
  }

  /**
   * Lit un compte partagé ou auxiliaire dans le plan de l'organisation.
   *
   * La jointure avec `organizations.account_plan_id` et la condition sur
   * `organization_id` évitent de révéler les comptes d'un autre plan ou
   * tenant.
   *
   * @param ctx Contexte RLS.
   * @param organizationId Tenant courant, extrait par le service.
   * @param id UUID du compte.
   * @returns Ligne visible par cette organisation, ou `null`.
   */
  async findForOrganization(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<LedgerAccountsRow | null> {
    return this.queryOne<LedgerAccountsRow>(
      ctx,
      `SELECT ${ACCOUNT_COLUMNS}
         FROM ledger_accounts la
         JOIN organizations o ON o.account_plan_id = la.plan_id
         LEFT JOIN ledger_accounts lp ON lp.id = la.parent_id
        WHERE la.id = $1
          AND o.id = $2
          AND (la.organization_id IS NULL OR la.organization_id = $2)`,
      [id, organizationId],
    );
  }

  /**
   * Lit le plan validé du tenant puis retourne sa page de comptes visibles.
   *
   * Une organisation sans plan validé reçoit explicitement `plan: null` et
   * une page vide; la couche service transforme cet état en conflit HTTP.
   *
   * @param ctx Contexte RLS.
   * @param organizationId Tenant courant.
   * @param query Filtres de liste organisationnels validés.
   * @returns Plan, lignes visibles et curseur; plan nul si non configuré.
   * @throws BadRequestException si le curseur d'une page configurée est invalide.
   */
  async listForOrganization(
    ctx: TenantContext,
    organizationId: string,
    query: ListLedgerAccountsQuery,
  ): Promise<{
    plan: OrganizationAccountPlanRow | null;
    rows: LedgerAccountsRow[];
    nextCursor: string | null;
  }> {
    const plan = await this.queryOne<OrganizationAccountPlanRow>(
      ctx,
      `SELECT p.id, p.code, p.version, p.name, p.country_code AS "countryCode"
         FROM organizations o
         JOIN account_plans p
           ON p.id = o.account_plan_id AND p.status = 'validated'
        WHERE o.id = $1`,
      [organizationId],
    );
    if (!plan) return { plan: null, rows: [], nextCursor: null };
    const page = await this.listScoped(ctx, plan.id, organizationId, query);
    return { plan, ...page };
  }

  /**
   * Insère un compte global sous un plan brouillon.
   *
   * La requête garantit la portée globale, l'état brouillon, l'existence
   * d'un parent actif du même plan et le préfixe numérique; les racines
   * doivent porter un numéro d'un chiffre. La réponse est nulle si la
   * précondition SQL n'est plus satisfaite au moment de l'insertion.
   *
   * @param ctx Contexte RLS de l'opérateur plateforme.
   * @param input Compte validé, plan, parent et propriétés d'imputation.
   * @returns Ligne créée ou `null` si une précondition concurrente a échoué.
   */
  async createForPlatform(
    ctx: TenantContext,
    input: CreatePlatformLedgerAccountDto,
  ): Promise<LedgerAccountsRow | null> {
    return this.queryOne<LedgerAccountsRow>(
      ctx,
      `INSERT INTO ledger_accounts AS la
         (plan_id, organization_id, number, label, class, kind, parent_id, is_postable)
       SELECT p.id, NULL, $2, $3, left($2, 1)::smallint, $4, $5, $6
         FROM account_plans p
        WHERE p.id = $1
          AND p.status = 'draft'
          AND (
            ($5::uuid IS NULL AND length($2) = 1)
            OR (
              $5 IS NOT NULL
              AND EXISTS (
                SELECT 1 FROM ledger_accounts parent
                 WHERE parent.id = $5
                   AND parent.plan_id = p.id
                   AND parent.organization_id IS NULL
                   AND parent.is_active
                   AND length($2) > length(parent.number)
                   AND left($2, length(parent.number)) = parent.number
              )
            )
          )
       RETURNING ${ACCOUNT_RETURNING_COLUMNS}`,
      [
        input.planId,
        input.number,
        input.label,
        input.kind,
        input.parentId,
        input.isPostable,
      ],
    );
  }

  /**
   * Supprime un compte global uniquement dans un plan brouillon.
   *
   * La base conserve l'intégrité référentielle; une référence existante ou
   * une politique de plan empêche la suppression et produit zéro ligne
   * affectée.
   *
   * @param ctx Contexte RLS.
   * @param id UUID du compte global.
   * @returns `true` si une ligne a été supprimée, sinon `false`.
   */
  async deleteForPlatform(ctx: TenantContext, id: string): Promise<boolean> {
    const deleted = await this.execute(
      ctx,
      `DELETE FROM ledger_accounts la
        USING account_plans p
        WHERE la.id = $1
          AND la.organization_id IS NULL
          AND p.id = la.plan_id
          AND p.status = 'draft'`,
      [id],
    );
    return deleted > 0;
  }

  /**
   * Insère un sous-compte sous le parent visible dans le plan validé du tenant.
   *
   * L'INSERT vérifie à nouveau le plan et le parent au sein de la requête afin
   * de fermer la fenêtre entre les préconditions du service et l'écriture.
   *
   * @param ctx Contexte RLS.
   * @param organizationId Tenant propriétaire.
   * @param input Données validées du compte auxiliaire.
   * @returns Ligne créée ou `null` si le parent/plan n'est plus admissible.
   */
  async createForOrganization(
    ctx: TenantContext,
    organizationId: string,
    input: CreateOrganizationLedgerAccountDto,
  ): Promise<LedgerAccountsRow | null> {
    return this.queryOne<LedgerAccountsRow>(
      ctx,
      `INSERT INTO ledger_accounts AS la
         (plan_id, organization_id, number, label, class, kind, parent_id, is_postable)
       SELECT p.id, o.id, $2, $3, left($2, 1)::smallint, $4, $5, $6
         FROM organizations o
         JOIN account_plans p
           ON p.id = o.account_plan_id AND p.status = 'validated'
        WHERE o.id = $1
          AND EXISTS (
            SELECT 1 FROM ledger_accounts parent
             WHERE parent.id = $5
               AND parent.plan_id = p.id
               AND (parent.organization_id IS NULL OR parent.organization_id = o.id)
               AND parent.is_active
          )
          AND length($2) > (
            SELECT length(parent.number)
              FROM ledger_accounts parent
             WHERE parent.id = $5 AND parent.plan_id = p.id
               AND (parent.organization_id IS NULL OR parent.organization_id = o.id)
          )
          AND left($2, (
            SELECT length(parent.number)
              FROM ledger_accounts parent
             WHERE parent.id = $5 AND parent.plan_id = p.id
               AND (parent.organization_id IS NULL OR parent.organization_id = o.id)
          )) = (
            SELECT parent.number
              FROM ledger_accounts parent
             WHERE parent.id = $5 AND parent.plan_id = p.id
               AND (parent.organization_id IS NULL OR parent.organization_id = o.id)
          )
       RETURNING ${ACCOUNT_RETURNING_COLUMNS}`,
      [
        organizationId,
        input.number,
        input.label,
        input.kind,
        input.parentId,
        input.isPostable,
      ],
    );
  }

  /**
   * Met à jour un compte global dans un plan brouillon.
   *
   * Seuls les champs présents sont inscrits dans la clause `SET`; un
   * changement de numéro recalcule la classe à partir de son premier chiffre.
   * L'absence de ligne peut signifier plan non brouillon, compte absent ou
   * course concurrente; le service traduit ce résultat.
   *
   * @param ctx Contexte RLS.
   * @param id UUID du compte global.
   * @param input Champs plateforme validés.
   * @returns Ligne modifiée ou `null` si la précondition SQL a échoué.
   */
  async updateForPlatform(
    ctx: TenantContext,
    id: string,
    input: UpdatePlatformLedgerAccountDto,
  ): Promise<LedgerAccountsRow | null> {
    const assignments: string[] = [];
    const params: unknown[] = [];
    if (input.number !== undefined) {
      params.push(input.number);
      assignments.push(`number = $${params.length}`);
      assignments.push(`class = left($${params.length}, 1)::smallint`);
    }
    if (input.label !== undefined) {
      params.push(input.label);
      assignments.push(`label = $${params.length}`);
    }
    if (input.kind !== undefined) {
      params.push(input.kind);
      assignments.push(`kind = $${params.length}`);
    }
    if (input.parentId !== undefined) {
      params.push(input.parentId);
      assignments.push(`parent_id = $${params.length}`);
    }
    if (input.isPostable !== undefined) {
      params.push(input.isPostable);
      assignments.push(`is_postable = $${params.length}`);
    }
    if (input.isActive !== undefined) {
      params.push(input.isActive);
      assignments.push(`is_active = $${params.length}`);
    }
    params.push(id);
    return this.queryOne<LedgerAccountsRow>(
      ctx,
      `UPDATE ledger_accounts la
          SET ${assignments.join(', ')}
        WHERE la.id = $${params.length}
          AND la.organization_id IS NULL
          AND EXISTS (
            SELECT 1 FROM account_plans p
             WHERE p.id = la.plan_id AND p.status = 'draft'
          )
       RETURNING ${ACCOUNT_RETURNING_COLUMNS}`,
      params,
    );
  }

  /**
   * Met à jour les champs mutables d'un compte auxiliaire du tenant.
   *
   * Lorsqu'un compte doit être désactivé ou rendu non imputable, ajoute des
   * gardes `NOT EXISTS` pour les écritures, mappings de catégories et comptes
   * financiers. Une réponse nulle laisse au service le soin de distinguer
   * l'absence du conflit de dépendance.
   *
   * @param ctx Contexte RLS.
   * @param organizationId Tenant propriétaire.
   * @param id UUID du compte organisationnel.
   * @param input Champs validés à modifier.
   * @returns Ligne mise à jour ou `null` si aucune ligne admissible.
   */
  async updateOrganizationAccount(
    ctx: TenantContext,
    organizationId: string,
    id: string,
    input: UpdateLedgerAccountDto,
  ): Promise<LedgerAccountsRow | null> {
    const assignments: string[] = [];
    const params: unknown[] = [];
    if (input.label !== undefined) {
      params.push(input.label);
      assignments.push(`label = $${params.length}`);
    }
    if (input.isPostable !== undefined) {
      params.push(input.isPostable);
      assignments.push(`is_postable = $${params.length}`);
    }
    if (input.isActive !== undefined) {
      params.push(input.isActive);
      assignments.push(`is_active = $${params.length}`);
    }
    const guards: string[] = [];
    if (input.isActive === false || input.isPostable === false) {
      guards.push(
        `NOT EXISTS (SELECT 1 FROM journal_lines jl WHERE jl.ledger_account_id = la.id)`,
        `NOT EXISTS (SELECT 1 FROM accounting_category_accounts aca WHERE aca.ledger_account_id = la.id)`,
        `NOT EXISTS (SELECT 1 FROM financial_accounts fa WHERE fa.ledger_account_id = la.id)`,
      );
    }
    params.push(organizationId, id);
    return this.queryOne<LedgerAccountsRow>(
      ctx,
      `UPDATE ledger_accounts la
          SET ${assignments.join(', ')}
        WHERE la.organization_id = $${params.length - 1}
          AND la.id = $${params.length}
          ${guards.map((guard) => `AND ${guard}`).join('\n          ')}
       RETURNING ${ACCOUNT_RETURNING_COLUMNS}`,
      params,
    );
  }

  /**
   * Désactive un compte auxiliaire sans effacer son historique.
   *
   * La mise à jour est conditionnée à la propriété du tenant, à l'état actif
   * et à l'absence de lignes, mappings ou comptes financiers qui le référencent.
   *
   * @param ctx Contexte RLS.
   * @param organizationId Tenant propriétaire.
   * @param id UUID du compte organisationnel.
   * @returns Ligne désormais inactive ou `null` si la condition a échoué.
   */
  async disableOrganizationAccount(
    ctx: TenantContext,
    organizationId: string,
    id: string,
  ): Promise<LedgerAccountsRow | null> {
    return this.queryOne<LedgerAccountsRow>(
      ctx,
      `UPDATE ledger_accounts la
          SET is_active = false
        WHERE la.id = $1
          AND la.organization_id = $2
          AND la.is_active
          AND NOT EXISTS (
            SELECT 1 FROM journal_lines jl WHERE jl.ledger_account_id = la.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM accounting_category_accounts aca WHERE aca.ledger_account_id = la.id
          )
          AND NOT EXISTS (
            SELECT 1 FROM financial_accounts fa WHERE fa.ledger_account_id = la.id
          )
       RETURNING ${ACCOUNT_RETURNING_COLUMNS}`,
      [id, organizationId],
    );
  }

  /**
   * Recherche le plan validé de l'organisation pour une opération de création.
   *
   * @param ctx Contexte RLS.
   * @param organizationId Tenant courant.
   * @returns Métadonnées du plan validé ou `null` si aucun plan n'est affecté.
   */
  async getOrganizationAccountPlan(
    ctx: TenantContext,
    organizationId: string,
  ): Promise<OrganizationAccountPlanRow | null> {
    return this.queryOne<OrganizationAccountPlanRow>(
      ctx,
      `SELECT p.id, p.code, p.version, p.name, p.country_code AS "countryCode"
         FROM organizations o
         JOIN account_plans p
           ON p.id = o.account_plan_id AND p.status = 'validated'
        WHERE o.id = $1`,
      [organizationId],
    );
  }

  /**
   * Exécute la pagination partagée du plan et de ses comptes visibles.
   *
   * Cette méthode privée impose simultanément le plan exact et la visibilité
   * des comptes globaux ou appartenant au tenant. L'ordre keyset est
   * `(number, id)` et reste déterministe en présence de numéros égaux.
   *
   * @param ctx Contexte RLS.
   * @param planId Plan validé à lire.
   * @param organizationId Tenant propriétaire des éventuels comptes auxiliaires.
   * @param query Filtres de la page.
   * @returns Page et curseur suivant éventuel.
   * @throws BadRequestException si le curseur ne contient pas une position
   * de compte exploitable.
   */
  private async listScoped(
    ctx: TenantContext,
    planId: string,
    organizationId: string,
    query: ListLedgerAccountsQuery,
  ): Promise<{ rows: LedgerAccountsRow[]; nextCursor: string | null }> {
    const params: unknown[] = [planId];
    params.push(organizationId);
    const filters = [
      'la.plan_id = $1',
      `(la.organization_id IS NULL OR la.organization_id = $2)`,
    ];
    if (query.isActive === 'true') filters.push('la.is_active');
    if (query.isActive === 'false') filters.push('NOT la.is_active');
    if (query.parentId) {
      params.push(query.parentId);
      filters.push(`la.parent_id = $${params.length}`);
    }
    if (query.class !== undefined) {
      params.push(query.class);
      filters.push(`la.class = $${params.length}`);
    }
    if (query.kind) {
      params.push(query.kind);
      filters.push(`la.kind = $${params.length}`);
    }
    if (query.q) {
      params.push(`%${query.q.replace(/[%_]/g, '\\$&')}%`);
      filters.push(
        `(la.number ILIKE $${params.length} ESCAPE '\\' OR la.label ILIKE $${params.length} ESCAPE '\\')`,
      );
    }
    if (query.cursor) {
      const { number, id } = decodeAccountCursor(query.cursor);
      params.push(number, id);
      filters.push(
        `(la.number, la.id) > ($${params.length - 1}, $${params.length})`,
      );
    }
    params.push(query.limit + 1);
    const rows = await this.query<LedgerAccountsRow>(
      ctx,
      `SELECT ${ACCOUNT_COLUMNS}
         FROM ledger_accounts la
         LEFT JOIN ledger_accounts lp ON lp.id = la.parent_id
        WHERE ${filters.join(' AND ')}
        ORDER BY la.number ASC, la.id ASC
        LIMIT $${params.length}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows.at(-1);
    return {
      rows: pageRows,
      nextCursor: hasMore && last ? encodeAccountCursor(last) : null,
    };
  }
}

/**
 * Encode la dernière position d'une page organisationnelle en base64url.
 *
 * @param row Champs servant d'ordre stable `(number, id)`.
 * @returns Curseur opaque transmissible par le client.
 */
function encodeAccountCursor(
  row: Pick<LedgerAccountsRow, 'number' | 'id'>,
): string {
  return Buffer.from(JSON.stringify(row), 'utf8').toString('base64url');
}

/**
 * Décode et valide un curseur organisationnel non fiable.
 *
 * La validation de forme empêche l'accès à des propriétés absentes ou de type
 * incorrect; les erreurs de parsing sont traduites en erreur de validation
 * HTTP uniforme.
 *
 * @param cursor Valeur fournie par le client.
 * @returns Position `(number, id)` à partir de laquelle continuer.
 * @throws BadRequestException si la valeur ne contient pas les deux chaînes.
 */
function decodeAccountCursor(cursor: string): { number: string; id: string } {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      typeof value === 'object' &&
      value !== null &&
      'number' in value &&
      typeof value.number === 'string' &&
      'id' in value &&
      typeof value.id === 'string'
    ) {
      return { number: value.number, id: value.id };
    }
  } catch {
    // The cursor is untrusted input; return a uniform validation error below.
  }
  throw new BadRequestException({
    type: 'https://guc.cm/errors/invalid-cursor',
    title: 'Curseur de pagination invalide',
    status: 400,
    detail: 'Le curseur ne contient pas une position de compte valide.',
    code: 'ledger_accounts.invalid_cursor',
  });
}

/**
 * Encode la position de pagination plateforme ordonnée par plan et compte.
 *
 * @param planCode Code stable du plan parent.
 * @param number Numéro du compte.
 * @param id UUID du compte, départage final.
 * @returns Curseur base64url opaque.
 */
function encodePlatformAccountCursor(
  planCode: string,
  number: string,
  id: string,
): string {
  return Buffer.from(JSON.stringify({ planCode, number, id }), 'utf8').toString(
    'base64url',
  );
}

/**
 * Décode le curseur plateforme et valide chacun de ses champs.
 *
 * @param cursor Curseur non fiable reçu dans la query HTTP.
 * @returns Position `(planCode, number, id)` de reprise.
 * @throws BadRequestException si le contenu ne représente pas cette position.
 */
function decodePlatformAccountCursor(cursor: string): {
  planCode: string;
  number: string;
  id: string;
} {
  try {
    const value: unknown = JSON.parse(
      Buffer.from(cursor, 'base64url').toString('utf8'),
    );
    if (
      typeof value === 'object' &&
      value !== null &&
      'planCode' in value &&
      typeof value.planCode === 'string' &&
      'number' in value &&
      typeof value.number === 'string' &&
      'id' in value &&
      typeof value.id === 'string'
    ) {
      return {
        planCode: value.planCode,
        number: value.number,
        id: value.id,
      };
    }
  } catch {
    // The cursor is untrusted input; return a uniform validation error below.
  }
  throw new BadRequestException({
    type: 'https://guc.cm/errors/invalid-cursor',
    title: 'Curseur de pagination invalide',
    status: 400,
    detail: 'Le curseur ne contient pas une position de compte valide.',
    code: 'ledger_accounts.invalid_cursor',
  });
}
