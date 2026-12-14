/**
 * Rôle : Cas d'usage « clôturer une période comptable » — transition
 * `open → closed`. Après clôture, plus aucune écriture ne peut être
 * validée dans la plage de dates (trigger `accounting_entry_guard` →
 * 23514 → 409).
 *
 * **Séquence** :
 *   1. Valide `ctx.userId` + `ctx.organizationId` (guards).
 *   2. Charge l'utilisateur (`UsersRepository.findById`) et vérifie
 *      `status = 'active'`.
 *   3. Charge la période (`AccountingPeriodsRepository.findById`) et
 *      vérifie qu'elle existe (404 sinon).
 *   4. Vérifie `status = 'open'` (409 `accounting_periods.already_closed`
 *      sinon — une période `closed` est terminale en V1).
 *   5. Vérifie qu'aucune écriture `draft` n'a de `entry_date` dans
 *      `[periodFrom, periodTo]` (`countDraftsInRange`) → 409
 *      `accounting_periods.has_draft_entries` sinon.
 *   6. `close()` (repo) → trace `closed_at`, `closed_by`.
 *   7. **Cascade fiscal-year** : si la période correspond EXACTEMENT à
 *      un exercice fiscal (`fiscal_years.period` du même range),
 *      clôt également toutes les autres périodes `open` de ce même
 *      exercice. Skip sinon.
 *   8. Audit best-effort (`accounting.period_closed`).
 *   9. Mappe au DTO `AccountingPeriodResponse`.
 *
 * ⚠️ **Terminale** — un `closed` ne peut pas être "un-closed" en V1.
 *    Pour rouvrir, créer une nouvelle période non chevauchante.
 *
 * ⚠️ **Draft blocking — règle métier stricte** — un brouillon non
 *    validé dans la période empêche la clôture. Le comptable doit
 *    d'abord valider (ou annuler) toutes les écritures. Sinon, après
 *    clôture, la validation de ces brouillons échouerait (le trigger
 *    `accounting_entry_guard` rejette `draft → validated` si la
 *    période est clôturée).
 *
 * ⚠️ **Cascade fiscal-year — interprétation stricte** — la période
 *    doit correspondre EXACTEMENT au range du fiscal_year (from =
 *    FY.start, to = FY.end - 1 jour, représentation inclusive). Si
 *    c'est le cas, toutes les autres périodes `open` de ce même
 *    fiscal_year sont clôturées automatiquement. Une période
 *    partielle (ex. Janvier seul alors que le FY couvre 12 mois) ne
 *    déclenche PAS la cascade.
 *
 * ⚠️ **Cascade — pas de re-check drafts par sous-période** — le
 *    pré-check `countDraftsInRange` a déjà validé que TOUT le range
 *    de la période (qui = FY complet) n'a AUCUN draft. Les sous-périodes
 *    sont donc automatiquement sans draft. Pas de re-check individuel.
 *
 * ⚠️ **`close()` idempotent SQL** — `WHERE status = 'open'` dans le
 *    repo. Retourne `null` si la période a déjà été clôturée entre
 *    notre `findById` et notre `close()` (race). Le use-case relance
 *    un 409 `already_closed`.
 *
 * ⚠️ **Cascade race** — le UPDATE bulk sur les sous-périodes n'est
 *    PAS gardé par une version optimiste. Si une sous-période est
 *    clôturée entre notre requête fiscal_year et notre UPDATE
 *    cascade, elle est simplement re-clôturée (no-op sur les
 *    colonnes `closed_at`/`closed_by` — ce serait un bug à corriger
 *    si on voulait préserver le timestamp original ; V1 accepte).
 *
 * ⚠️ **Audit best-effort** — `INSERT INTO audit_events` (action
 *    `accounting.period_closed`). Metadata contient la plage de
 *    dates, le nombre de drafts au moment de la clôture (0), et le
 *    nombre de périodes cascadées. Échec d'audit = WARN, clôture non
 *    annulée.
 *
 * Dépend de :
 *   - `../accounting-periods/accounting-periods.repository.ts`
 *     (`findById`, `close`, `AccountingPeriodsRow`)
 *   - `../accounting-periods/accounting-periods.dto.ts`
 *     (`AccountingPeriodResponse`)
 *   - `../accounting-entries/accounting-entries.repository.ts`
 *     (`countDraftsInRange`)
 *   - `../../auth/users/users.repository.ts` (`findById`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *   - `../../../database/tenant-context.ts` (`TenantContextRunner`)
 *
 * Ressources DB touchées :
 *   - `users` (SELECT)
 *   - `accounting_periods` (SELECT + UPDATE)
 *   - `accounting_entries` (SELECT count)
 *   - `fiscal_years` (SELECT)
 *   - `audit_events` (INSERT best-effort)
 *
 * Migrations d'origine :
 *   - `0002_identity`, `0004_accounting`, `0011_row_level_security`
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { TenantContextRunner } from '../../../database/tenant-context';
import { UsersRepository } from '../../auth/users/users.repository';
import type { AccountingPeriodResponse } from '../periods/accounting-periods.dto';
import {
  AccountingPeriodsRepository,
  type AccountingPeriodsRow,
} from '../periods/accounting-periods.repository';
import { AccountingEntriesRepository } from '../entries/accounting-entries.repository';

@Injectable()
export class ClosePeriodUseCase {
  private readonly logger = new Logger(ClosePeriodUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly periods: AccountingPeriodsRepository,
    private readonly entries: AccountingEntriesRepository,
    private readonly runner: TenantContextRunner,
  ) {}

  /**
   * Clôture une période comptable (`open → closed`).
   *
   * @param ctx      Contexte requête (`userId` + `organizationId` +
   *                 `correlationId` requis)
   * @param periodId UUID de la période à clôturer
   * @returns DTO `AccountingPeriodResponse` (`status = 'closed'`,
   *          `closedAt` + `closedBy` renseignés)
   *
   * @throws InternalServerErrorException (500) si ctx incomplet
   * @throws NotFoundException (404) si user ou période introuvable
   * @throws BadRequestException (400) si user non-actif
   * @throws ConflictException (409) si période déjà clôturée, si
   *         écritures draft dans la plage, ou en cas de race
   */
  async execute(
    ctx: RequestContext,
    periodId: string,
  ): Promise<AccountingPeriodResponse> {
    // ── 1. Guards ────────────────────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'ClosePeriodUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'ClosePeriodUseCase : organizationId manquant (OrganizationGuard ?)',
      );
    }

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
          `clôturer des périodes.`,
        code: 'users.not_active',
      });
    }

    // ── 3. Période existe ────────────────────────────────────────────
    const period = await this.periods.findById(ctx, periodId);
    if (!period) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Période comptable introuvable',
        status: 404,
        detail:
          `Aucune période comptable avec l’identifiant ${periodId} dans ` +
          `cette organisation.`,
        code: 'accounting_periods.not_found',
      });
    }

    // ── 4. Statut open requis ────────────────────────────────────────
    if (period.status !== 'open') {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Période déjà clôturée',
        status: 409,
        detail:
          `La période ${period.periodFrom} → ${period.periodTo} est déjà ` +
          `clôturée. Une période clôturée est terminale : créez une ` +
          `nouvelle période pour les dates suivantes.`,
        code: 'accounting_periods.already_closed',
      });
    }

    // ── 5. Pas d'écriture draft dans la plage ────────────────────────
    const draftCount = await this.entries.countDraftsInRange(
      ctx,
      period.organizationId,
      period.periodFrom,
      period.periodTo,
    );
    if (draftCount > 0) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Écritures en brouillon dans la période',
        status: 409,
        detail:
          `${draftCount} écriture(s) en brouillon ont une date ` +
          `comprise entre ${period.periodFrom} et ${period.periodTo}. ` +
          `Validez ou annulez ces écritures avant de clôturer la période.`,
        code: 'accounting_periods.has_draft_entries',
      });
    }

    // ── 6. markClosed — UPDATE atomique ──────────────────────────────
    const closed = await this.periods.close(ctx, periodId, ctx.userId);
    if (!closed) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Période déjà clôturée',
        status: 409,
        detail:
          'La période a été clôturée par une autre session entre-temps. ' +
          'Rechargez la page pour voir son état actuel.',
        code: 'accounting_periods.already_closed',
      });
    }

    // ── 7. Cascade fiscal-year ───────────────────────────────────────
    //    Si la période correspond EXACTEMENT au fiscal_year (from/to
    //    identiques), clôt toutes les autres périodes open de ce FY.
    let cascadedCount = 0;
    try {
      cascadedCount = await this.cascadeFiscalYear(ctx, closed);
    } catch (err) {
      // Cascade non-bloquante : la clôture principale a réussi. Un
      // échec de cascade est loggé, pas propagé.
      this.logger.warn(
        `Cascade fiscal_year échouée pour period=${closed.id} : ` +
          `${(err as Error).message}`,
      );
    }

    // ── 8. Audit best-effort ─────────────────────────────────────────
    await this.auditClose(ctx, {
      periodId: closed.id,
      periodFrom: closed.periodFrom,
      periodTo: closed.periodTo,
      closedBy: ctx.userId,
      cascadedCount,
    });

    this.logger.log(
      `Période clôturée (id=${closed.id}, ${closed.periodFrom} → ` +
        `${closed.periodTo}, cascaded=${cascadedCount}, ` +
        `org=${ctx.organizationId}, by=${ctx.userId})`,
    );

    // ── 9. Réponse ───────────────────────────────────────────────────
    return this.toResponse(closed);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — cascade fiscal-year
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Cascade fiscal-year — si la période clôturée correspond EXACTEMENT
   * à un exercice fiscal (`fiscal_years.period` = [from, to+1)), clôt
   * toutes les autres périodes `open` de ce fiscal_year.
   *
   * @returns Nombre de périodes cascadées (0 si pas de match)
   */
  private async cascadeFiscalYear(
    ctx: RequestContext,
    closedPeriod: AccountingPeriodsRow,
  ): Promise<number> {
    const fy = await this.runner.run(
      { userId: ctx.userId, organizationIds: ctx.organizationIds },
      async (q) => {
        const { rows } = await q.query<{ from: string; to: string }>(
          `SELECT lower(period)::text                            AS "from",
                  (upper(period) - INTERVAL '1 day')::date::text AS "to"
             FROM fiscal_years
            WHERE organization_id = $1
              AND period @> $2::date
            LIMIT 1`,
          [closedPeriod.organizationId, closedPeriod.periodFrom],
        );
        return rows[0] ?? null;
      },
    );

    if (!fy) return 0;
    if (
      fy.from !== closedPeriod.periodFrom ||
      fy.to !== closedPeriod.periodTo
    ) {
      // Période ≠ exercice fiscal complet — pas de cascade.
      return 0;
    }

    return this.runner.run(
      { userId: ctx.userId, organizationIds: ctx.organizationIds },
      async (q) => {
        const { rowCount } = await q.query(
          `UPDATE accounting_periods
              SET status = 'closed'::period_status,
                  closed_at = now(),
                  closed_by = $1
            WHERE organization_id = $2
              AND status = 'open'::period_status
              AND id <> $3
              AND period <@ daterange($4::date, $5::date, '[)')`,
          [
            ctx.userId,
            closedPeriod.organizationId,
            closedPeriod.id,
            fy.from,
            fy.to,
          ],
        );
        return rowCount ?? 0;
      },
    );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — audit
  // ══════════════════════════════════════════════════════════════════════════

  private async auditClose(
    ctx: RequestContext,
    meta: {
      periodId: string;
      periodFrom: string;
      periodTo: string;
      closedBy: string;
      cascadedCount: number;
    },
  ): Promise<void> {
    try {
      await this.runner.run(
        { userId: ctx.userId, organizationIds: ctx.organizationIds },
        async (q) => {
          await q.query(
            `INSERT INTO audit_events
               (actor_type, actor_user_id, organization_id, action,
                object_type, object_id, outcome, reason, correlation_id,
                ip_address, metadata)
             VALUES
               ('user', $1, $2, 'accounting.period_closed',
                'accounting_period', $3, 'success', $4, $5,
                NULL, $6::jsonb)`,
            [
              ctx.userId,
              ctx.organizationId,
              meta.periodId,
              `Closed period ${meta.periodFrom} → ${meta.periodTo}`,
              ctx.correlationId,
              JSON.stringify({
                periodFrom: meta.periodFrom,
                periodTo: meta.periodTo,
                closedBy: meta.closedBy,
                cascadedCount: meta.cascadedCount,
              }),
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Audit accounting.period_closed ignoré : ${(err as Error).message}`,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — mapping
  // ══════════════════════════════════════════════════════════════════════════

  private toResponse(row: AccountingPeriodsRow): AccountingPeriodResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      periodFrom: row.periodFrom,
      periodTo: row.periodTo,
      status: row.status,
      closedAt: row.closedAt ? row.closedAt.toISOString() : null,
      closedBy: row.closedBy,
    };
  }
}
