/**
 * Rôle : Cas d'usage « annuler une écriture comptable » — transition
 * `validated|corrected → cancelled`. Opération **terminale** : une
 * écriture annulée ne peut plus être modifiée, validée, corrigée ou
 * re-annulée.
 *
 * **Séquence** :
 *   1. Valide `ctx.userId` + `ctx.organizationId` (guards).
 *   2. Charge l'utilisateur (`UsersRepository.findById`) et vérifie
 *      `status = 'active'`.
 *   3. Charge l'écriture (`AccountingEntriesRepository.findById`) et
 *      vérifie qu'elle existe (404 sinon).
 *   4. Vérifie `status ∈ {validated, corrected}` (409
 *      `accounting_entries.not_cancellable` sinon — un brouillon ou
 *      une écriture déjà annulée ne sont pas annulables).
 *   5. `markCancelled(ctx, id, ctx.userId, input.reason)` — UPDATE
 *      atomique avec garde SQL `WHERE status IN ('validated',
 *      'corrected')`.
 *   6. Audit best-effort (`accounting.entry_cancelled`).
 *   7. Mappe la row au DTO `AccountingEntryResponse`.
 *
 * ⚠️ **Terminale** — un `cancelled` ne peut pas être "un-cancelled".
 *    Pour rétablir l'opération, créer une nouvelle écriture valide.
 *
 * ⚠️ **Brouillon NON annulable** — un `draft` reste en brouillon (ou
 *    doit être supprimé via un cleanup admin hors API). Le
 *    `state_transitions` DB autorise `draft → cancelled`, mais
 *    l'API V1 refuse ce cas : un brouillon n'a pas de trace à
 *    conserver (`cancelled_at`, `cancellation_reason` n'ont pas de
 *    sens pour une écriture jamais validée). Le
 *    `markCancelled` du repo applique déjà `WHERE status IN
 *    ('validated', 'corrected')` — le use-case pré-check pour un
 *    message d'erreur actionnable.
 *
 * ⚠️ **Motif obligatoire (`reason`)** — CHECK DB
 *    `accounting_entries_cancelled_trace` exige
 *    `cancelled_at IS NOT NULL AND cancellation_reason IS NOT NULL
 *    AND cancelled_by IS NOT NULL` quand `status = 'cancelled'`.
 *    Le DTO `CancelAccountingEntrySchema` valide `reason` ≥ 3 chars
 *    (aligné sur `accounting_entries_correction_reason`, même
 *    politique).
 *
 * ⚠️ **`markCancelled` — garde anti-race** — `UPDATE ... WHERE id =
 *    $1 AND status IN ('validated', 'corrected')` retourne `null`
 *    si l'écriture a changé d'état entre notre `findById` et notre
 *    `markCancelled` (course avec une correction ou une annulation
 *    concurrente). Le use-case relance un 409
 *    `accounting_entries.not_cancellable` (même code que le
 *    pré-check, sémantique identique).
 *
 * ⚠️ **Audit best-effort** — `INSERT INTO audit_events` (action
 *    `accounting.entry_cancelled`). Si l'INSERT échoue, un WARN est
 *    loggé mais l'annulation N'EST PAS annulée.
 *
 * ⚠️ **Pas de vérification de période** — contrairement à
 *    `ValidateEntryUseCase`, l'annulation ne fait pas de pré-check
 *    de période. Le `markCancelled` est un UPDATE sur l'écriture
 *    existante — le trigger `accounting_entries_guard` ne vérifie la
 *    période que pour `INSERT` (création) et pour la transition
 *    `draft → validated`. `validated → cancelled` ne touche ni à
 *    `entry_date` ni à `amount` — pas de contrainte de période.
 *
 * Dépend de :
 *   - `../accounting-entries/accounting-entries.repository.ts`
 *     (`findById`, `markCancelled`, type `AccountingEntriesRow`)
 *   - `../accounting-entries/accounting-entries.dto.ts`
 *     (`AccountingEntryResponse`, `CancelAccountingEntryDto`)
 *   - `../../auth/users/users.repository.ts` (`findById`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../database/tenant-context.ts` (`TenantContextRunner`)
 *
 * Ressources DB touchées :
 *   - `users` (SELECT)
 *   - `accounting_entries` (SELECT via vue + UPDATE via table)
 *   - `audit_events` (INSERT best-effort)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users)
 *   - `0004_accounting` (entries)
 *   - `0011_row_level_security`
 *   - `0016_accounting_views` (vue `v_accounting_entries_overview`)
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
import type {
  AccountingEntryResponse,
  CancelAccountingEntryDto,
} from '../entries/accounting-entries.dto';
import {
  AccountingEntriesRepository,
  type AccountingEntriesRow,
} from '../entries/accounting-entries.repository';

@Injectable()
export class CancelEntryUseCase {
  private readonly logger = new Logger(CancelEntryUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly entries: AccountingEntriesRepository,
    private readonly runner: TenantContextRunner,
  ) {}

  /**
   * Annule une écriture comptable (`validated|corrected → cancelled`).
   *
   * @param ctx     Contexte requête (`userId` + `organizationId` +
   *                `correlationId` requis — SessionGuard + OrganizationGuard)
   * @param entryId UUID de l'écriture à annuler (path param `:id`)
   * @param input   Body validé par `CancelAccountingEntrySchema`
   *                (uniquement `reason`, ≥ 3 chars)
   * @returns DTO `AccountingEntryResponse` avec `cancelledAt`,
   *          `cancelledBy`, `cancellationReason` renseignés
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.organizationId` absent
   * @throws NotFoundException (404) si l'utilisateur ou l'écriture
   *         n'existe pas
   * @throws BadRequestException (400) si l'utilisateur n'est pas
   *         `active`
   * @throws ConflictException (409) si l'écriture n'est ni
   *         `validated` ni `corrected`, ou en cas de race
   */
  async execute(
    ctx: RequestContext,
    entryId: string,
    input: CancelAccountingEntryDto,
  ): Promise<AccountingEntryResponse> {
    // ── 1. Garde-fous guards ──────────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'CancelEntryUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'CancelEntryUseCase : organizationId manquant (OrganizationGuard ?)',
      );
    }

    // ── 2. Utilisateur actif ──────────────────────────────────────────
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
          `annuler des écritures.`,
        code: 'users.not_active',
      });
    }

    // ── 3. Charge l'écriture ──────────────────────────────────────────
    const entry = await this.entries.findById(ctx, entryId);
    if (!entry) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Écriture introuvable',
        status: 404,
        detail:
          `Aucune écriture comptable avec l’identifiant ${entryId} ` +
          `dans cette organisation.`,
        code: 'accounting_entries.not_found',
      });
    }

    // ── 4. Statut validated|corrected requis ──────────────────────────
    if (entry.status !== 'validated' && entry.status !== 'corrected') {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Écriture non annulable',
        status: 409,
        detail:
          `L’écriture ${entry.entryNumber} est dans le statut « ` +
          `${entry.status} » — seules les écritures « validated » ou ` +
          `« corrected » peuvent être annulées. Un brouillon doit ` +
          `d’abord être validé (puis annulé) ou supprimé par un ` +
          `administrateur.`,
        code: 'accounting_entries.not_cancellable',
      });
    }

    // ── 5. markCancelled — UPDATE atomique ────────────────────────────
    const row = await this.entries.markCancelled(
      ctx,
      entryId,
      ctx.userId,
      input.reason,
    );
    if (!row) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Écriture non annulable',
        status: 409,
        detail:
          'L’écriture a changé d’état entre-temps (correction ou ' +
          'annulation concurrente). Rechargez la page pour voir son ' +
          'état actuel.',
        code: 'accounting_entries.not_cancellable',
      });
    }

    // ── 6. Audit best-effort ──────────────────────────────────────────
    await this.auditCancel(ctx, {
      entryId: row.id,
      entryNumber: row.entryNumber,
      amount: row.amount,
      currency: row.currency,
      amountBase: row.amountBase,
      previousStatus: entry.status, // 'validated' ou 'corrected'
      cancellationReason: input.reason,
    });

    this.logger.log(
      `Écriture annulée (id=${row.id}, entryNumber=${row.entryNumber}, ` +
        `org=${ctx.organizationId}, by=${ctx.userId})`,
    );

    // ── 7. Réponse ────────────────────────────────────────────────────
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — audit
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère une ligne `audit_events` pour tracer l'annulation
   * (best-effort). Une erreur d'audit NE FAIT PAS échouer
   * l'annulation.
   */
  private async auditCancel(
    ctx: RequestContext,
    meta: {
      entryId: string;
      entryNumber: string;
      amount: string;
      currency: string;
      amountBase: string;
      previousStatus: string;
      cancellationReason: string;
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
               ('user', $1, $2, 'accounting.entry_cancelled',
                'accounting_entry', $3, 'success', $4, $5,
                NULL, $6::jsonb)`,
            [
              ctx.userId,
              ctx.organizationId,
              meta.entryId,
              `Cancelled entry ${meta.entryNumber}: ${meta.cancellationReason}`,
              ctx.correlationId,
              JSON.stringify({
                entryNumber: meta.entryNumber,
                amount: meta.amount,
                currency: meta.currency,
                amountBase: meta.amountBase,
                previousStatus: meta.previousStatus,
                cancellationReason: meta.cancellationReason,
              }),
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Audit accounting.entry_cancelled ignoré : ${(err as Error).message}`,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — mapping
  // ══════════════════════════════════════════════════════════════════════════

  /** Mappe une row `accounting_entries` vers `AccountingEntryResponse`. */
  private toResponse(row: AccountingEntriesRow): AccountingEntryResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      entryNumber: row.entryNumber,
      kind: row.kind,
      entryDate: row.entryDate,
      amount: row.amount,
      currency: row.currency,
      categoryId: row.categoryId,
      description: row.description,
      paymentMethod: row.paymentMethod,
      partyId: row.partyId,
      status: row.status,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      validatedAt: row.validatedAt ? row.validatedAt.toISOString() : null,
      validatedBy: row.validatedBy,
      correctsEntryId: row.correctsEntryId,
      correctionReason: row.correctionReason,
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
      cancelledBy: row.cancelledBy,
      cancellationReason: row.cancellationReason,
      exchangeRate: row.exchangeRate,
      amountBase: row.amountBase,
      exchangeRateId: row.exchangeRateId,
      financialAccountId: row.financialAccountId,
      journalEntryId: row.journalEntryId,
      rowVersion: row.rowVersion,
    };
  }
}
