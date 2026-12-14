/**
 * Rôle : Cas d'usage « valider une écriture comptable » — transition
 * `draft → validated`. Opération **irréversible** : une écriture
 * validée devient immuable (toute modification passe par
 * `CorrectEntryUseCase` ou `CancelEntryUseCase`).
 *
 * **Séquence** :
 *   1. Valide `ctx.userId` + `ctx.organizationId` (guards).
 *   2. Charge l'utilisateur (`UsersRepository.findById`) et vérifie
 *      `status = 'active'`.
 *   3. Charge l'écriture (`AccountingEntriesRepository.findById`) et
 *      vérifie qu'elle existe (404 sinon).
 *   4. Vérifie `status = 'draft'` (409 `accounting_entries.not_draft`
 *      sinon — déjà validée, annulée, ou corrigée).
 *   5. Vérifie qu'une période comptable **OPEN** couvre la
 *      `entry_date` (`AccountingPeriodsRepository.findOverlapping`)
 *      → 409 si aucune période n'existe ou si toutes sont clôturées.
 *   6. Demande à `GenerateFromEntryUseCase` de comptabiliser l'écriture
 *      dans le grand livre. Le dépôt vérifie le plan validé affecté,
 *      le compte financier, la correspondance
 *      `accounting_category_accounts`, le journal actif et les comptes
 *      imputables, puis crée et poste l'écriture ainsi que ses deux lignes
 *      dans une transaction unique. Aucun chemin de validation historique
 *      sans grand livre n'est utilisé.
 *   7. Audit best-effort (`accounting.entry_validated`).
 *   8. Mappe la row au DTO `AccountingEntryResponse`.
 *
 * ⚠️ **Irréversibilité** — une fois `validated`, aucune modification
 *    possible (trigger `accounting_entry_guard` rejette 23514 →
 *    409). Seuls `CorrectEntryUseCase` (crée une corrective liée) et
 *    `CancelEntryUseCase` (annule avec motif) peuvent intervenir.
 *
 * ⚠️ **Cross-check période — pré-check UX** — la fonction DB
 *    `accounting_entry_guard()` (trigger BEFORE INSERT OR UPDATE)
 *    rejette déjà l'INSERT/UPDATE d'une écriture dont la `entry_date`
 *    n'est pas couverte par une période `open` (SQLSTATE 23514 → 409
 *    via le filtre). Le use-case fait un **pré-check explicite** via
 *    `findOverlapping` pour produire un **message d'erreur
 *    actionnable** (« Ouvrez une période qui couvre le 15/01/2026 »
 *    plutôt qu'un 409 générique « contrainte violée »).
 *
 * ⚠️ **Distinction 2 cas pour la période** :
 *      - Aucune période ne couvre `entry_date` → 409
 *        `accounting_periods.no_period_for_date` (il faut d'abord
 *        créer une période).
 *      - Une ou plusieurs périodes couvrent la date MAIS toutes sont
 *        `closed` → 409 `accounting_periods.closed` (il faut ouvrir
 *        une nouvelle période ou en rouvrir une — V1 : créer une
 *        nouvelle période sur un intervalle non chevauchant).
 *
 * ⚠️ **`markValidated` — garde anti-race** — `UPDATE ... WHERE id =
 *    $2 AND status = 'draft'` retourne `null` si l'écriture n'est
 *    plus en draft entre notre `findById` et notre `markValidated`
 *    (course avec une validation ou une annulation concurrente).
 *    Dans ce cas, on relance un 409 `accounting_entries.not_draft`
 *    (même code que le pré-check, sémantique identique).
 *
 * ⚠️ **Pas de relecture post-validation** — la row retournée par
 *    `markValidated` contient déjà `validatedAt` et `validatedBy`
 *    (posés par le `RETURNING`). Aucun `findById` supplémentaire
 *    nécessaire — économie d'un round-trip.
 *
 * ⚠️ **Audit best-effort** — `INSERT INTO audit_events` (action
 *    `accounting.entry_validated`). Si l'INSERT échoue (panne, lock,
 *    contrainte), un WARN est loggé mais la validation N'EST PAS
 *    annulée. Le trail d'audit est en aval de la validation métier.
 *
 * ⚠️ **Pas de vérification `is_system` ni `source`** — cette
 *    validation est ouverte à tout utilisateur avec la permission
 *    `accounting.validate` (contrôlée par le guard au niveau
 *    contrôleur). Pas de règle métier « auteur ≠ validateur » en V1
 *    (contrairement aux `tax_rule_sets` où deux-person rule existe).
 *
 * Dépend de :
 *   - `../accounting-entries/accounting-entries.repository.ts`
 *     (`findById`, `markValidated`, type `AccountingEntriesRow`)
 *   - `../accounting-entries/accounting-entries.dto.ts`
 *     (`AccountingEntryResponse`)
 *   - `../accounting-periods/accounting-periods.repository.ts`
 *     (`findOverlapping`)
 *   - `../../auth/users/users.repository.ts` (`findById`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../database/tenant-context.ts` (`TenantContextRunner`)
 *   - `../../ledger/use-cases/generate-from-entry.use-case.ts`
 *
 * Ressources DB touchées :
 *   - `users` (SELECT)
 *   - `accounting_entries` (SELECT via vue + UPDATE via table)
 *   - `accounting_periods` (SELECT)
 *   - `audit_events` (INSERT best-effort)
 *   - `journals`, `journal_entries`, `journal_lines` (comptabilisation
 *     obligatoire au grand livre)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users)
 *   - `0004_accounting` (entries, periods)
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
import type { AccountingEntryResponse } from '../entries/accounting-entries.dto';
import {
  AccountingEntriesRepository,
  type AccountingEntriesRow,
} from '../entries/accounting-entries.repository';
import { AccountingPeriodsRepository } from '../periods/accounting-periods.repository';
import { GenerateFromEntryUseCase } from '../../ledger/use-cases/generate-from-entry.use-case';

@Injectable()
export class ValidateEntryUseCase {
  private readonly logger = new Logger(ValidateEntryUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly entries: AccountingEntriesRepository,
    private readonly periods: AccountingPeriodsRepository,
    private readonly runner: TenantContextRunner,
    private readonly generateFromEntry: GenerateFromEntryUseCase,
  ) {}

  /**
   * Valide une écriture comptable (`draft → validated`).
   *
   * @param ctx     Contexte requête (`userId` + `organizationId` +
   *                `correlationId` requis — SessionGuard + OrganizationGuard)
   * @param entryId UUID de l'écriture à valider (path param `:id`)
   * @returns DTO `AccountingEntryResponse` avec `validatedAt` et
   *          `validatedBy` renseignés
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.organizationId` absent
   * @throws NotFoundException (404) si l'utilisateur ou l'écriture
   *         n'existe pas
   * @throws BadRequestException (400) si l'utilisateur n'est pas
   *         `active`
   * @throws ConflictException (409) si l'écriture n'est pas en
   *         `draft`, si aucune période ne couvre `entry_date`, si la
   *         période est clôturée, ou en cas de race concurrente
   */
  async execute(
    ctx: RequestContext,
    entryId: string,
  ): Promise<AccountingEntryResponse> {
    // ── 1. Garde-fous guards ──────────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'ValidateEntryUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'ValidateEntryUseCase : organizationId manquant (OrganizationGuard ?)',
      );
    }

    // ── 2. Vérification utilisateur actif ─────────────────────────────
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
          `valider des écritures.`,
        code: 'users.not_active',
      });
    }

    // ── 3. Charge l'écriture (via vue, projection RLS) ────────────────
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

    // ── 4. Statut draft requis ────────────────────────────────────────
    if (entry.status !== 'draft') {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Écriture non modifiable',
        status: 409,
        detail:
          `L’écriture ${entry.entryNumber} est dans le statut « ` +
          `${entry.status} » — seule une écriture en ` +
          `« draft » peut être validée. Une écriture déjà validée ` +
          `doit être corrigée ou annulée, pas re-validée.`,
        code: 'accounting_entries.not_draft',
      });
    }

    // ── 5. Vérification période comptable ouverte ─────────────────────
    //    Pré-check explicite (le trigger `accounting_entry_guard()`
    //    rejetterait de toute façon — on produit un message d'erreur
    //    actionnable au lieu d'un 23514 générique).
    const overlapping = await this.periods.findOverlapping(
      ctx,
      entry.organizationId,
      entry.entryDate,
      entry.entryDate,
    );
    const hasOpen = overlapping.some((p) => p.status === 'open');

    if (!hasOpen) {
      if (overlapping.length === 0) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/conflict',
          title: 'Aucune période comptable pour cette date',
          status: 409,
          detail:
            `Aucune période comptable ne couvre la date ` +
            `${entry.entryDate}. Créez une période couvrant cette date ` +
            `avant de valider l’écriture ${entry.entryNumber}.`,
          code: 'accounting_periods.no_period_for_date',
        });
      }
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Période comptable clôturée',
        status: 409,
        detail:
          `La période comptable qui couvre le ${entry.entryDate} est ` +
          `clôturée. Ouvrez une nouvelle période non chevauchante ` +
          `avant de valider l’écriture ${entry.entryNumber}.`,
        code: 'accounting_periods.closed',
      });
    }

    // ── 6. Posting atomique au grand livre ────────────────────────────
    //    La validation comptable ne peut plus contourner le plan assigné
    //    et l'écriture correspondante au grand livre.
    const row = await this.generateFromEntry.execute(ctx, {
      accountingEntryId: entryId,
    });
    if (!row) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Écriture non modifiable',
        status: 409,
        detail:
          'L’écriture a changé d’état entre-temps. Rechargez la page pour voir son état actuel.',
        code: 'accounting_entries.not_draft',
      });
    }

    // ── 7. Audit best-effort (n'invalide pas la validation) ───────────
    await this.auditValidate(ctx, {
      entryId: row.id,
      entryNumber: row.entryNumber,
      amount: row.amount,
      currency: row.currency,
      amountBase: row.amountBase,
      validatedBy: ctx.userId,
    });

    this.logger.log(
      `Écriture validée (id=${row.id}, entryNumber=${row.entryNumber}, ` +
        `org=${ctx.organizationId}, by=${ctx.userId})`,
    );

    // ── 8. Réponse ────────────────────────────────────────────────────
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — audit
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère une ligne `audit_events` pour tracer la validation
   * (best-effort). Une erreur d'audit NE FAIT PAS échouer la
   * validation.
   *
   * ⚠️ **`organization_id = ctx.organizationId`** — l'événement est
   *    org-scoped (même pattern que `RecordEntryUseCase.auditCreate`).
   *
   * @param ctx  Contexte requête (`userId`, `organizationId`,
   *             `correlationId`)
   * @param meta Métadonnées structurées
   */
  private async auditValidate(
    ctx: RequestContext,
    meta: {
      entryId: string;
      entryNumber: string;
      amount: string;
      currency: string;
      amountBase: string;
      validatedBy: string;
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
               ('user', $1, $2, 'accounting.entry_validated',
                'accounting_entry', $3, 'success', $4, $5,
                NULL, $6::jsonb)`,
            [
              ctx.userId,
              ctx.organizationId,
              meta.entryId,
              `Validated entry ${meta.entryNumber}`,
              ctx.correlationId,
              JSON.stringify({
                entryNumber: meta.entryNumber,
                amount: meta.amount,
                currency: meta.currency,
                amountBase: meta.amountBase,
                validatedBy: meta.validatedBy,
                previousStatus: 'draft',
              }),
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Audit accounting.entry_validated ignoré : ${(err as Error).message}`,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — mapping
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Mappe une row `accounting_entries` vers `AccountingEntryResponse`.
   *
   * ⚠️ **`hasDocument` / `receiptMissing` omis** — la mutation
   *    `markValidated` retourne une row de table (pas de la vue), donc
   *    pas de flags. Le client peut les obtenir via un `GET /:id`
   *    ultérieur si nécessaire (le badge « Receipt missing »
   *    apparaîtra sur la vue).
   */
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
