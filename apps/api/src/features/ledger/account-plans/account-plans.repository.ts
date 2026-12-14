/**
 * Rôle : dépôt SQL de la ressource `account_plans` et de la sélection du plan
 * par une organisation. Toute lecture/écriture passe par `SqlRepository` et
 * `TenantContextRunner`; aucune requête SQL de ce sous-module ne doit être
 * ajoutée à un contrôleur ou à un service.
 *
 * Responsabilités :
 *   - lire un plan et paginer les plans plateforme;
 *   - retourner les plans validés compatibles avec le pays de l'organisation;
 *   - lire le plan courant;
 *   - affecter le plan et initialiser atomiquement les journaux et les
 *     correspondances système pour lesquelles le plan fournit un compte;
 *   - créer, modifier, valider, auditer et supprimer des brouillons.
 *
 * Invariants de requête :
 *   - les valeurs utilisateur sont toujours transmises via paramètres SQL;
 *   - la liste plateforme trie par `(created_at DESC, id DESC)`;
 *   - la sélection est exécutée dans `withTenant`, pour garder l'affectation,
 *     le bootstrap et l'audit cohérents dans une seule transaction;
 *   - une organisation liée à un autre plan ne peut pas être réaffectée par
 *     cette méthode; le résultat discriminé laisse le service traduire le cas
 *     en conflit HTTP;
 *   - la publication SQL exige un brouillon, une autre personne que le
 *     créateur, une référence de source non vide et une URL HTTPS.
 *
 * Portée : `organizationId` est fourni par le service depuis le contexte
 * authentifié. Le dépôt ne lit jamais un identifiant d'organisation fourni
 * par le client pour ces opérations.
 *
 * Dépend de :
 *   - `../../../database/sql-repository.ts` (`query`, `queryOne`,
 *     `execute`, `withTenant`).
 *   - `../../../database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`).
 *   - `./account-plans.dto.ts` (types d'entrée validés).
 *   - `../../../common/pagination/cursor.ts` (curseur `(createdAt, id)`).
 *
 * Ressources DB touchées :
 *   - `account_plans` (SELECT, INSERT, UPDATE, DELETE);
 *   - `organizations` (lecture et affectation de `account_plan_id`);
 *   - `journals` (création des journaux standards à la sélection);
 *   - `accounting_categories`, `ledger_accounts` et
 *     `accounting_category_accounts` (mappings suggérés des seules catégories
 *     système actives avec un numéro de compte par défaut);
 *   - `audit_events` (événements de validation et de sélection).
 *
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  CreateAccountPlanDto,
  ListAccountPlansQuery,
  ListSelectableAccountPlansQuery,
  UpdateAccountPlanDto,
} from './account-plans.dto';

/**
 * Projection applicative d'une ligne `account_plans`.
 *
 * Les noms de propriétés sont camelCase, alignés sur les alias SQL de
 * `SELECT_COLUMNS`; les dates restent des objets `Date` jusqu'au mapping HTTP
 * effectué par `AccountPlansService`.
 */
export interface AccountPlansRow {
  /** UUID primaire du plan. */
  id: string;
  /** Code stable en minuscules, unique avec `version`. */
  code: string;
  /** Version immuable du référentiel. */
  version: string;
  /** Nom lisible du plan comptable. */
  name: string;
  /** Pays ISO de validité; `null` indique un plan supranational. */
  countryCode: string | null;
  /** État de cycle de vie persisté par la base. */
  status: 'draft' | 'validated' | 'retired';
  /** Référence textuelle de la source officielle, si renseignée. */
  sourceReference: string | null;
  /** URL HTTPS de la source officielle, si renseignée. */
  sourceUrl: string | null;
  /** UUID du validateur indépendant; `null` avant validation. */
  validatedBy: string | null;
  /** Date de validation; `null` avant validation. */
  validatedAt: Date | null;
  /** UUID de l'utilisateur créateur du plan. */
  createdBy: string;
  /** Date de création du plan. */
  createdAt: Date;
}

/**
 * Résultat métier brut de l'affectation initiale d'un plan.
 *
 * Les variantes évitent de mélanger un échec attendu avec une exception SQL :
 * le service traduit ensuite chaque `kind` en réponse ou erreur HTTP.
 *
 * - `selected` : l'affectation et le bootstrap viennent d'être effectués;
 * - `already-selected` : l'organisation possédait déjà ce plan;
 * - `not-found` : l'UUID ne correspond à aucun plan;
 * - `already-assigned` : un autre plan est déjà affecté;
 * - `not-selectable` : le plan existe, mais n'est pas validé ou compatible.
 */
export type OrganizationPlanSelectionResult =
  | {
      /** Affectation initiale effectuée dans cette transaction. */
      kind: 'selected';
      /** Plan affecté et utilisé pour le bootstrap. */
      plan: AccountPlansRow;
    }
  | {
      /** La même organisation avait déjà sélectionné le même plan. */
      kind: 'already-selected';
      /** Plan déjà affecté à l'organisation. */
      plan: AccountPlansRow;
    }
  | {
      /** L'identifiant demandé ne correspond à aucun plan. */
      kind: 'not-found';
    }
  | {
      /** L'organisation est déjà associée à un plan différent. */
      kind: 'already-assigned';
    }
  | {
      /** Le plan demandé n'est pas validé ou ne correspond pas au pays. */
      kind: 'not-selectable';
    };

/**
 * Journaux créés lors du premier choix du plan.
 *
 * Chaque tuple suit l'ordre `[code, libellé, type]`; les insertions sont
 * idempotentes sur `(organization_id, code)`.
 */
const DEFAULT_JOURNALS = [
  ['VE', 'Journal des ventes', 'sales'],
  ['AC', 'Journal des achats', 'purchases'],
  ['BQ', 'Journal de banque', 'bank'],
  ['CA', 'Journal de caisse', 'cash'],
  ['MM', 'Journal de monnaie mobile', 'mobile_money'],
  ['OD', 'Journal des opérations diverses', 'general'],
  ['AN', 'Journal des à-nouveaux', 'opening'],
  ['CL', 'Journal de clôture', 'closing'],
] as const;

/**
 * Colonnes de `account_plans` projetées vers `AccountPlansRow`, avec alias
 * camelCase commun aux requêtes qui n'utilisent pas d'alias de table.
 */
const SELECT_COLUMNS = `
  id,
  code,
  version,
  name,
  country_code AS "countryCode",
  status,
  source_reference AS "sourceReference",
  source_url AS "sourceUrl",
  validated_by AS "validatedBy",
  validated_at AS "validatedAt",
  created_by AS "createdBy",
  created_at AS "createdAt"
`;

/**
 * Projection équivalente à `SELECT_COLUMNS`, préfixée par l'alias `p` pour les
 * requêtes qui joignent `organizations` et `account_plans`.
 */
const PLAN_SELECT_COLUMNS = `
  p.id,
  p.code,
  p.version,
  p.name,
  p.country_code AS "countryCode",
  p.status,
  p.source_reference AS "sourceReference",
  p.source_url AS "sourceUrl",
  p.validated_by AS "validatedBy",
  p.validated_at AS "validatedAt",
  p.created_by AS "createdBy",
  p.created_at AS "createdAt"
`;

/**
 * Accès SQL et opérations transactionnelles du sous-module account-plans.
 */
@Injectable()
export class AccountPlansRepository extends SqlRepository {
  /**
   * Injecte le runner qui applique le contexte tenant et la transaction SQL.
   *
   * @param runner Exécuteur de requêtes soumis aux politiques tenant/RLS.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche un plan par UUID, sans filtrer son statut.
   *
   * Cette méthode sert aux détails plateforme et aux vérifications de
   * transition; la visibilité et l'autorisation sont décidées en amont.
   *
   * @param ctx Contexte tenant de la requête.
   * @param id UUID du plan.
   * @returns La ligne trouvée, ou `null` si elle n'existe pas.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<AccountPlansRow | null> {
    return this.queryOne<AccountPlansRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM account_plans WHERE id = $1`,
      [id],
    );
  }

  /**
   * Retourne une page de plans plateforme selon les filtres demandés.
   *
   * La recherche texte échappe `%` et `_` pour qu'ils soient traités comme
   * caractères littéraux. Le tri keyset est `(created_at DESC, id DESC)` et
   * une ligne supplémentaire détermine s'il existe une page suivante.
   *
   * @param ctx Contexte tenant de l'opérateur plateforme.
   * @param query Filtres validés par `ListAccountPlansQuerySchema`.
   * @returns Lignes de la page et curseur de continuation éventuel.
   */
  async list(
    ctx: TenantContext,
    query: ListAccountPlansQuery,
  ): Promise<{ rows: AccountPlansRow[]; nextCursor: string | null }> {
    const where: string[] = [];
    const params: unknown[] = [];
    const addParam = (value: unknown): string => {
      params.push(value);
      return `$${params.length}`;
    };

    if (query.status) {
      where.push(`status = ${addParam(query.status)}`);
    }
    if (query.countryCode) {
      where.push(`country_code = ${addParam(query.countryCode)}`);
    }
    if (query.q) {
      const pattern = `%${query.q.replace(/[%_]/g, '\\$&')}%`;
      const search = addParam(pattern);
      where.push(
        `(code ILIKE ${search} ESCAPE '\\' OR name ILIKE ${search} ESCAPE '\\')`,
      );
    }

    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }

    const limitParam = addParam(query.limit + 1);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await this.query<AccountPlansRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM account_plans
         ${whereSql}
        ORDER BY created_at DESC, id DESC
        LIMIT ${limitParam}`,
      params,
    );
    const hasMore = rows.length > query.limit;
    const pageRows = hasMore ? rows.slice(0, query.limit) : rows;
    const last = pageRows.at(-1);
    return {
      rows: pageRows,
      nextCursor:
        hasMore && last
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  /**
   * Liste les plans sélectionnables par une organisation.
   *
   * Seuls les plans validés sont retournés. Un plan sans pays est considéré
   * supranational; sinon `country_code` doit correspondre au pays de
   * l'organisation identifiée par `organizationId`. Le texte recherche dans
   * le code et le nom.
   *
   * @param ctx Contexte tenant de l'organisation courante.
   * @param organizationId UUID extrait de `RequestContext` par le service.
   * @param query Pagination et filtre texte validés.
   * @returns Page de plans compatibles et curseur de continuation éventuel.
   */
  async listAvailableForOrganization(
    ctx: TenantContext,
    organizationId: string,
    query: Pick<ListAccountPlansQuery, 'limit' | 'cursor' | 'q'>,
  ): Promise<{ rows: AccountPlansRow[]; nextCursor: string | null }> {
    const params: unknown[] = [organizationId];
    const where = [
      `o.id = $1`,
      `p.status = 'validated'`,
      `(p.country_code IS NULL OR p.country_code = o.country_code)`,
    ];
    if (query.q) {
      params.push(`%${query.q.replace(/[%_]/g, '\\$&')}%`);
      where.push(
        `(p.code ILIKE $${params.length} ESCAPE '\\' OR p.name ILIKE $${params.length} ESCAPE '\\')`,
      );
    }
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(
        cursorClause.where
          .replaceAll('created_at', 'p.created_at')
          .replaceAll('id', 'p.id'),
      );
      params.push(...cursorClause.params);
    }
    params.push(query.limit + 1);
    const rows = await this.query<AccountPlansRow>(
      ctx,
      `SELECT ${PLAN_SELECT_COLUMNS}
         FROM organizations o
         JOIN account_plans p
           ON p.status = 'validated'
          AND (p.country_code IS NULL OR p.country_code = o.country_code)
        WHERE ${where.join(' AND ')}
        ORDER BY p.created_at DESC, p.id DESC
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
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  /**
   * Liste les plans sélectionnables avant la création d'une organisation.
   *
   * Seuls les plans validés supranationaux ou associés au pays fourni sont
   * visibles. Le pays provient du formulaire et n'est pas un identifiant
   * tenant; cette lecture ne dépend donc pas d'une organisation active.
   *
   * @param ctx Contexte de session authentifiée, sans organisation requise.
   * @param query Pays, pagination et filtre texte validés par Zod.
   * @returns Page de plans compatibles et curseur de continuation éventuel.
   */
  async listSelectableForCountry(
    ctx: TenantContext,
    query: ListSelectableAccountPlansQuery,
  ): Promise<{ rows: AccountPlansRow[]; nextCursor: string | null }> {
    const params: unknown[] = [query.countryCode];
    const where = [
      `status = 'validated'`,
      `(country_code IS NULL OR country_code = $1)`,
    ];
    if (query.q) {
      params.push(`%${query.q.replace(/[%_]/g, '\\$&')}%`);
      where.push(
        `(code ILIKE $${params.length} ESCAPE '\\' OR name ILIKE $${params.length} ESCAPE '\\')`,
      );
    }
    const cursorClause = buildCursorClause(query.cursor, params.length + 1);
    if (cursorClause) {
      where.push(cursorClause.where);
      params.push(...cursorClause.params);
    }
    params.push(query.limit + 1);
    const rows = await this.query<AccountPlansRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM account_plans
        WHERE ${where.join(' AND ')}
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
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  /**
   * Lit le plan actuellement affecté à une organisation.
   *
   * @param ctx Contexte tenant de l'organisation.
   * @param organizationId UUID extrait du contexte authentifié.
   * @returns Le plan affecté, ou `null` si l'organisation n'en a pas encore.
   */
  async currentForOrganization(
    ctx: TenantContext,
    organizationId: string,
  ): Promise<AccountPlansRow | null> {
    return this.queryOne<AccountPlansRow>(
      ctx,
      `SELECT ${PLAN_SELECT_COLUMNS}
         FROM organizations o
         JOIN account_plans p ON p.id = o.account_plan_id
        WHERE o.id = $1`,
      [organizationId],
    );
  }

  /**
   * Affecte un plan et initialise les données Ledger de l'organisation en une
   * transaction tenant unique.
   *
   * La mise à jour ne réussit que si le plan est validé, compatible et si
   * l'organisation n'a aucun plan ou possède déjà ce même plan. Dans la même
   * transaction, la méthode crée les journaux standards, applique les mappings
   * recommandés possibles et écrit l'événement d'audit uniquement lors d'une
   * nouvelle affectation. Un choix répété du même plan réexécute les
   * insertions avec `ON CONFLICT DO NOTHING`, sans dupliquer les ressources.
   * Les correspondances automatiques ne concernent que les catégories
   * système actives ayant un `default_account_number` correspondant à un
   * compte global actif et imputable du plan; les catégories locales restent
   * à configurer explicitement par l'organisation.
   *
   * @param ctx Contexte tenant de l'organisation.
   * @param organizationId UUID de l'organisation extrait du contexte.
   * @param planId UUID du plan demandé.
   * @param userId UUID de l'utilisateur authentifié qui effectue le choix.
   * @param correlationId Identifiant de corrélation propagé à l'audit.
   * @returns Résultat discriminé permettant au service de distinguer les
   *   conflits métier d'une erreur SQL.
   */
  async selectAndBootstrapOrganization(
    ctx: TenantContext,
    organizationId: string,
    planId: string,
    userId: string,
    correlationId: string,
  ): Promise<OrganizationPlanSelectionResult> {
    return this.withTenant(ctx, async (q) => {
      const { rows } = await q.query<AccountPlansRow>(
        `UPDATE organizations o
            SET account_plan_id = p.id
           FROM account_plans p
          WHERE o.id = $1
            AND p.id = $2
            AND p.status = 'validated'
            AND (p.country_code IS NULL OR p.country_code = o.country_code)
            AND (o.account_plan_id IS NULL OR o.account_plan_id = p.id)
       RETURNING p.id, p.code, p.version, p.name,
                 p.country_code AS "countryCode", p.status,
                 p.source_reference AS "sourceReference",
                 p.source_url AS "sourceUrl",
                 p.validated_by AS "validatedBy",
                 p.validated_at AS "validatedAt",
                 p.created_by AS "createdBy",
                 p.created_at AS "createdAt"`,
        [organizationId, planId],
      );

      let plan = rows[0];
      const newlyAssigned = plan !== undefined;
      if (!plan) {
        const currentResult = await q.query<AccountPlansRow>(
          `SELECT ${PLAN_SELECT_COLUMNS}
             FROM organizations o
             JOIN account_plans p ON p.id = o.account_plan_id
            WHERE o.id = $1`,
          [organizationId],
        );
        const current = currentResult.rows[0];
        if (current?.id === planId && current.status === 'validated') {
          plan = current;
        } else if (current) {
          return { kind: 'already-assigned' };
        } else {
          const requested = await q.query<{ id: string }>(
            'SELECT id FROM account_plans WHERE id = $1',
            [planId],
          );
          if (!requested.rows[0]) return { kind: 'not-found' };
          return { kind: 'not-selectable' };
        }
      }

      for (const [code, label, kind] of DEFAULT_JOURNALS) {
        await q.query(
          `INSERT INTO journals (organization_id, code, label, kind)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (organization_id, code) DO NOTHING`,
          [organizationId, code, label, kind],
        );
      }

      await q.query(
        `INSERT INTO accounting_category_accounts
           (organization_id, category_id, ledger_account_id)
         SELECT $1, c.id, la.id
           FROM accounting_categories c
           JOIN ledger_accounts la
             ON la.plan_id = $2
            AND la.organization_id IS NULL
            AND la.number = c.default_account_number
            AND la.is_active
            AND la.is_postable
          WHERE c.is_active
            AND c.is_system
            AND c.default_account_number IS NOT NULL
         ON CONFLICT (category_id, organization_id) DO NOTHING`,
        [organizationId, planId],
      );

      if (newlyAssigned) {
        await q.query(
          `INSERT INTO audit_events
             (actor_type, actor_user_id, organization_id, action,
              object_type, object_id, outcome, reason, correlation_id, metadata)
           VALUES ('user', $1, $2, 'ledger.account_plan_selected',
                   'account_plan', $3, 'success', 'Sélection initiale du plan',
                   $4, $5::jsonb)`,
          [
            userId,
            organizationId,
            planId,
            correlationId,
            JSON.stringify({ bootstrap: 'journals_and_category_mappings' }),
          ],
        );
      }

      return {
        kind: newlyAssigned ? 'selected' : 'already-selected',
        plan,
      };
    });
  }

  /**
   * Insère un nouveau brouillon et retourne ses colonnes persistées.
   *
   * La contrainte unique `(code, version)` reste la garantie finale contre les
   * doublons; l'audit de création est réalisé par le service après insertion.
   *
   * @param ctx Contexte tenant de l'opérateur plateforme.
   * @param userId UUID du créateur authentifié.
   * @param input Corps validé par `CreateAccountPlanSchema`.
   * @returns Le brouillon créé avec ses dates et métadonnées DB.
   * @throws Error si l'INSERT ne retourne pas la ligne créée.
   */
  async create(
    ctx: TenantContext,
    userId: string,
    input: CreateAccountPlanDto,
  ): Promise<AccountPlansRow> {
    const row = await this.queryOne<AccountPlansRow>(
      ctx,
      `INSERT INTO account_plans (
         code, version, name, country_code, source_reference, source_url, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING ${SELECT_COLUMNS}`,
      [
        input.code,
        input.version,
        input.name,
        input.countryCode ?? null,
        input.sourceReference ?? null,
        input.sourceUrl ?? null,
        userId,
      ],
    );
    if (!row) throw new Error('account_plans: INSERT sans RETURNING');
    return row;
  }

  /**
   * Modifie les champs autorisés d'un plan encore au statut `draft`.
   *
   * Seuls les champs présents dans `input` deviennent des affectations SQL;
   * les valeurs `null` sont transmises afin d'effacer les champs nullable.
   * `code` et `version` ne figurent pas dans le DTO et ne peuvent donc pas
   * être modifiés par cette méthode.
   *
   * @param ctx Contexte tenant de l'opérateur plateforme.
   * @param id UUID du plan à modifier.
   * @param input Champs partiels validés par `UpdateAccountPlanSchema`.
   * @returns La ligne mise à jour, ou `null` si absente ou non modifiable.
   */
  async update(
    ctx: TenantContext,
    id: string,
    input: UpdateAccountPlanDto,
  ): Promise<AccountPlansRow | null> {
    const sets: string[] = [];
    const params: unknown[] = [];

    if (input.name !== undefined) {
      params.push(input.name);
      sets.push(`name = $${params.length}`);
    }
    if (input.countryCode !== undefined) {
      params.push(input.countryCode);
      sets.push(`country_code = $${params.length}`);
    }
    if (input.sourceReference !== undefined) {
      params.push(input.sourceReference);
      sets.push(`source_reference = $${params.length}`);
    }
    if (input.sourceUrl !== undefined) {
      params.push(input.sourceUrl);
      sets.push(`source_url = $${params.length}`);
    }

    params.push(id);
    return this.queryOne<AccountPlansRow>(
      ctx,
      `UPDATE account_plans
          SET ${sets.join(', ')}
        WHERE id = $${params.length}
          AND status = 'draft'
       RETURNING ${SELECT_COLUMNS}`,
      params,
    );
  }

  /**
   * Effectue atomiquement la transition `draft` → `validated`.
   *
   * Le `WHERE` reproduit les invariants de validation en base : validateur
   * distinct du créateur, source textuelle non vide et URL HTTPS. Une absence
   * de ligne retournée est interprétée par le use case après relecture.
   *
   * @param ctx Contexte tenant de l'opérateur validateur.
   * @param id UUID du plan.
   * @param userId UUID de l'opérateur qui valide.
   * @returns La ligne validée, ou `null` si une précondition n'est plus vraie.
   */
  async validate(
    ctx: TenantContext,
    id: string,
    userId: string,
  ): Promise<AccountPlansRow | null> {
    return this.queryOne<AccountPlansRow>(
      ctx,
      `UPDATE account_plans
          SET status = 'validated',
              validated_by = $1,
              validated_at = now()
        WHERE id = $2
          AND status = 'draft'
          AND created_by <> $1
          AND source_reference IS NOT NULL
          AND char_length(btrim(source_reference)) > 0
          AND source_url IS NOT NULL
          AND source_url ~ '^https://'
       RETURNING ${SELECT_COLUMNS}`,
      [userId, id],
    );
  }

  /**
   * Enregistre l'événement d'audit de validation réussie.
   *
   * Cette insertion est séparée de l'UPDATE pour permettre au use case de
   * journaliser explicitement un éventuel échec d'audit sans annuler une
   * validation déjà réussie.
   *
   * @param ctx Contexte de requête et de tenant.
   * @param planId UUID du plan validé.
   * @param userId UUID de l'opérateur validateur.
   * @param correlationId Identifiant de corrélation de la requête.
   */
  async auditValidation(
    ctx: TenantContext,
    planId: string,
    userId: string,
    correlationId: string,
  ): Promise<void> {
    await this.execute(
      ctx,
      `INSERT INTO audit_events
         (actor_type, actor_user_id, organization_id, action,
          object_type, object_id, outcome, correlation_id, metadata)
       VALUES ('user', $1, NULL, 'ledger.account_plan_validated',
               'account_plan', $2, 'success', $3, '{}'::jsonb)`,
      [userId, planId, correlationId],
    );
  }

  /**
   * Supprime un plan uniquement s'il est encore au statut `draft`.
   *
   * Les clés étrangères de la base refusent la suppression si le plan est déjà
   * référencé. L'audit de suppression est effectué ensuite par le service.
   *
   * @param ctx Contexte tenant de l'opérateur plateforme.
   * @param id UUID du plan demandé.
   * @returns `true` si une ligne a été supprimée, sinon `false`.
   */
  async deleteDraft(ctx: TenantContext, id: string): Promise<boolean> {
    const deleted = await this.execute(
      ctx,
      `DELETE FROM account_plans
        WHERE id = $1
          AND status = 'draft'`,
      [id],
    );
    return deleted > 0;
  }
}
