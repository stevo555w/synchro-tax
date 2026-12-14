/**
 * Rôle : Cas d'usage « résumé du tableau de bord » — agrège le
 * cashflow mensuel (`v_monthly_cashflow`) et la balance comptable
 * (`v_trial_balance`) pour une période donnée.
 *
 * **Deux sources de vérité** :
 *   1. `v_monthly_cashflow` — **flow** (variation sur une période).
 *      Filtré par `periodFrom`/`periodTo` (mois glissants).
 *   2. `v_trial_balance` — **stock** (photo à un instant donné).
 *      PAS filtré par période (comportement comptable standard : la
 *      balance est "à date", pas "sur une période"). Un admin qui
 *      veut la balance au 31/01/2026 utilise `periodTo` comme borne
 *      haute implicite... en V1 la vue ne supporte pas ce filtre,
 *      donc on retourne la balance totale actuelle. Dette documentée.
 *
 * ⚠️ **`categoryIds` — filtre CASSE la vue** — `v_monthly_cashflow`
 *    n'expose PAS la catégorie dans son GROUP BY. Si `categoryIds`
 *    est fourni, on bypasse la vue et on utilise un `SELECT`
 *    directement sur `accounting_entries` (mirroir de la vue + filtre
 *    `category_id = ANY($4::uuid[])`). Deux chemins coexistent,
 *    documentés dans le code.
 *
 * ⚠️ **Amounts en string** — `income`, `expenses`, `net`,
 *    `totalDebit`, `totalCredit`, `balance` sont NUMERIC → sérialisés
 *    en `string` via `::text` (précision au-delà de 2^53).
 *
 * ⚠️ **`month` en `YYYY-MM`** — cast `to_char(month, 'YYYY-MM')` pour
 *    éviter l'ambiguïté "first day of month vs month". Un frontend
 *    peut directement afficher `"2026-01"` sans parser.
 *
 * ⚠️ **`net` calculé en SQL** — `income - expenses`. Pas de
 *    re-computation côté client (source unique de vérité).
 *
 * ⚠️ **`totals` — sommes globales** — `totalIncome`, `totalExpenses`,
 *    `totalNet` = SUM des valeurs mensuelles. Utile pour l'affichage
 *    d'un "KPI header" sans re-agréger côté frontend.
 *
 * ⚠️ **RLS via `TenantContextRunner`** — les vues sont filtrées par
 *    `organization_id = ANY(app_organization_ids())`. Le caller doit
 *    avoir `ctx.organizationId` posé (`OrganizationGuard`).
 *
 * ⚠️ **Pas d'audit** — pure lecture, aucun événement `audit_events`.
 *
 * Dépend de :
 *   - `../../../database/tenant-context.ts` (`TenantContextRunner`)
 *   - `../../auth/users/users.repository.ts` (`findById` — vérif
 *     user actif, cohérent avec les autres use-cases accounting)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `zod` (validation du query DTO — exposé pour le futur contrôleur)
 *
 * Ressources DB touchées :
 *   - `v_monthly_cashflow` (SELECT)
 *   - `v_trial_balance` (SELECT)
 *   - `accounting_entries` (SELECT — fallback si `categoryIds`)
 *   - `journal_lines` / `journal_entries` / `ledger_accounts` (SELECT —
 *     indirect via `v_trial_balance`)
 *   - `users` (SELECT — vérif user actif)
 *
 * Migrations d'origine :
 *   - `0010_guards_audit_views` (vues)
 *   - `0011_row_level_security`
 *   - `0017_treasury_imports_ledger`
 */

import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { z } from 'zod';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { TenantContextRunner } from '../../../database/tenant-context';
import { UsersRepository } from '../../auth/users/users.repository';

// ══════════════════════════════════════════════════════════════════════════════
// DTO — Query (Zod)
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Query params du dashboard summary.
 *
 * - `periodFrom` / `periodTo` — bornes inclusives de la période
 *   (`YYYY-MM-DD`). Filtre les mois de `v_monthly_cashflow`.
 * - `categoryIds` — optionnel, filtre les écritures sur un ou
 *   plusieurs catégories. Si fourni, bascule sur un `SELECT` custom
 *   (cf. JSDoc du use-case).
 */
export const DashboardSummaryQuerySchema = z
  .object({
    periodFrom: z.iso.date('Date YYYY-MM-DD attendue'),
    periodTo: z.iso.date('Date YYYY-MM-DD attendue'),
    categoryIds: z.array(z.uuid()).min(1).max(50).optional(),
  })
  .strict()
  .refine((dto) => dto.periodFrom <= dto.periodTo, {
    message: '`periodTo` doit être ≥ `periodFrom`',
    path: ['periodTo'],
  });

export type DashboardSummaryQuery = z.infer<typeof DashboardSummaryQuerySchema>;

// ══════════════════════════════════════════════════════════════════════════════
// DTO — Response
// ══════════════════════════════════════════════════════════════════════════════

/** Un point mensuel de cashflow. */
export interface DashboardCashflowItem {
  /** Format `YYYY-MM` (ex. `2026-01`). */
  month: string;
  /** Somme des écritures `income` (validées) du mois. */
  income: string;
  /** Somme des écritures `expense` (validées) du mois. */
  expenses: string;
  /** `income - expenses` (calculé SQL, signé). */
  net: string;
  /** Nombre total d'écritures validées du mois. */
  entries: number;
}

/** Un compte de la balance comptable. */
export interface DashboardTrialBalanceItem {
  ledgerAccountId: string;
  number: string;
  label: string;
  totalDebit: string;
  totalCredit: string;
  balance: string;
}

/** Sommes globales sur la période. */
export interface DashboardTotals {
  totalIncome: string;
  totalExpenses: string;
  totalNet: string;
}

/** Réponse complète du dashboard summary. */
export interface DashboardSummaryResponse {
  cashflow: DashboardCashflowItem[];
  trialBalance: DashboardTrialBalanceItem[];
  totals: DashboardTotals;
}

// ══════════════════════════════════════════════════════════════════════════════
// USE-CASE
// ══════════════════════════════════════════════════════════════════════════════

@Injectable()
export class DashboardSummaryUseCase {
  private readonly logger = new Logger(DashboardSummaryUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly runner: TenantContextRunner,
  ) {}

  /**
   * Agrège le cashflow + la balance pour la période demandée.
   *
   * @param ctx Contexte requête (`userId` + `organizationId` requis —
   *            SessionGuard + OrganizationGuard)
   * @param query Période + filtres optionnels
   * @returns `{ cashflow, trialBalance, totals }`
   *
   * @throws InternalServerErrorException (500) si ctx incomplet
   * @throws NotFoundException (404) si user introuvable
   * @throws BadRequestException (400) si user non-actif
   */
  async execute(
    ctx: RequestContext,
    query: DashboardSummaryQuery,
  ): Promise<DashboardSummaryResponse> {
    // ── 1. Guards ────────────────────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'DashboardSummaryUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'DashboardSummaryUseCase : organizationId manquant ' +
          '(OrganizationGuard ?)',
      );
    }
    const organizationId = ctx.organizationId;

    // ── 2. User actif ────────────────────────────────────────────────
    const user = await this.users.findById(ctx, ctx.userId);
    if (!user) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        detail: `Aucun utilisateur avec l’identifiant ${ctx.userId}.`,
        code: 'users.not_found',
      });
    }
    if (user.status !== 'active') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Utilisateur non actif',
        status: 400,
        detail:
          `L’utilisateur ${ctx.userId} est dans le statut « ` +
          `${user.status} ». Seuls les comptes « active » peuvent ` +
          `consulter le tableau de bord.`,
        code: 'users.not_active',
      });
    }

    // ── 3. Cashflow (view OU custom si categoryIds) ──────────────────
    const cashflow = await this.loadCashflow(
      ctx,
      organizationId,
      query.periodFrom,
      query.periodTo,
      query.categoryIds,
    );

    // ── 4. Balance comptable (view, snapshot as-of-now) ──────────────
    const trialBalance = await this.loadTrialBalance(ctx, organizationId);

    // ── 5. Totaux ────────────────────────────────────────────────────
    const totals = this.computeTotals(cashflow);

    this.logger.log(
      `Dashboard summary (org=${organizationId}, ` +
        `${query.periodFrom} → ${query.periodTo}, ` +
        `${cashflow.length} mois, ${trialBalance.length} comptes, ` +
        `${query.categoryIds ? `${query.categoryIds.length} cat.` : 'toutes cat.'})`,
    );

    return { cashflow, trialBalance, totals };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — cashflow
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge le cashflow mensuel.
   *
   * **Deux chemins** :
   *   - sans `categoryIds` : `SELECT ... FROM v_monthly_cashflow` (vue
   *     officielle, index-friendly).
   *   - avec `categoryIds` : `SELECT ... FROM accounting_entries`
   *     (mirroir de la vue + filtre `category_id = ANY($4::uuid[])`).
   */
  private async loadCashflow(
    ctx: RequestContext,
    organizationId: string,
    periodFrom: string,
    periodTo: string,
    categoryIds?: string[],
  ): Promise<DashboardCashflowItem[]> {
    const hasCategories = categoryIds !== undefined && categoryIds.length > 0;

    return this.runner.run(
      { userId: ctx.userId, organizationIds: ctx.organizationIds },
      async (q) => {
        if (hasCategories) {
          const { rows } = await q.query<DashboardCashflowItem>(
            `SELECT
               to_char(date_trunc('month', entry_date), 'YYYY-MM') AS month,
               COALESCE(sum(amount) FILTER (WHERE kind = 'income'), 0)::text AS income,
               COALESCE(sum(amount) FILTER (WHERE kind = 'expense'), 0)::text AS expenses,
               (COALESCE(sum(amount) FILTER (WHERE kind = 'income'), 0)
                 - COALESCE(sum(amount) FILTER (WHERE kind = 'expense'), 0))::text AS net,
               count(*)::int AS entries
             FROM accounting_entries
             WHERE organization_id = $1
               AND status = 'validated'::entry_status
               AND entry_date >= $2::date
               AND entry_date <= $3::date
               AND category_id = ANY($4::uuid[])
             GROUP BY date_trunc('month', entry_date)
             ORDER BY month ASC`,
            [organizationId, periodFrom, periodTo, categoryIds],
          );
          return rows;
        }

        const { rows } = await q.query<DashboardCashflowItem>(
          `SELECT
             to_char(month, 'YYYY-MM') AS month,
             income::text AS income,
             expenses::text AS expenses,
             (income - expenses)::text AS net,
             entries::int AS entries
           FROM v_monthly_cashflow
           WHERE organization_id = $1
             AND month >= date_trunc('month', $2::date)
             AND month <= date_trunc('month', $3::date)
           ORDER BY month ASC`,
          [organizationId, periodFrom, periodTo],
        );
        return rows;
      },
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — trial balance
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Charge la balance comptable.
   *
   * ⚠️ **Snapshot as-of-now** — `v_trial_balance` agrège TOUS les
   *    postings (statut `posted`/`reversed`), indépendamment de la
   *    période demandée. La période ne s'applique qu'au cashflow
   *    (flow) — la balance est un stock.
   */
  private async loadTrialBalance(
    ctx: RequestContext,
    organizationId: string,
  ): Promise<DashboardTrialBalanceItem[]> {
    return this.runner.run(
      { userId: ctx.userId, organizationIds: ctx.organizationIds },
      async (q) => {
        const { rows } = await q.query<DashboardTrialBalanceItem>(
          `SELECT
             ledger_account_id::text AS "ledgerAccountId",
             number,
             label,
             total_debit::text       AS "totalDebit",
             total_credit::text      AS "totalCredit",
             balance::text           AS balance
           FROM v_trial_balance
           WHERE organization_id = $1
           ORDER BY number ASC`,
          [organizationId],
        );
        return rows;
      },
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — totaux
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Calcule les sommes globales à partir des lignes mensuelles.
   *
   * ⚠️ **`Number()` — précision** — pour des montants XAF (< 10^12),
   *    IEEE 754 reste exact. Migrer vers `decimal.js` si > 2^53
   *    (non réaliste pour un compte annuel).
   */
  private computeTotals(cashflow: DashboardCashflowItem[]): DashboardTotals {
    let totalIncome = 0;
    let totalExpenses = 0;
    for (const item of cashflow) {
      totalIncome += Number(item.income);
      totalExpenses += Number(item.expenses);
    }
    const totalNet = totalIncome - totalExpenses;
    return {
      totalIncome: totalIncome.toFixed(2),
      totalExpenses: totalExpenses.toFixed(2),
      totalNet: totalNet.toFixed(2),
    };
  }
}
