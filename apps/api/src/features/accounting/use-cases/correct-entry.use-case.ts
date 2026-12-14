/**
 * Rôle : Cas d'usage « corriger une écriture comptable validée » —
 * crée une **écriture corrective** en `draft` liée à l'originale via
 * `corrects_entry_id`, puis marque l'originale `corrected`. Le solde
 * comptable est préservé via la somme (originale exclue + corrective
 * incluse une fois validée).
 *
 * **Séquence** :
 *   1. Valide `ctx.userId` + `ctx.organizationId` (guards).
 *   2. Charge l'utilisateur (`UsersRepository.findById`) et vérifie
 *      `status = 'active'`.
 *   3. Charge l'organisation (`OrganizationsRepository.findById`) et
 *      vérifie `closedAt === null`.
 *   4. Charge l'écriture originale (`findById`) → 404 si absente.
 *   5. Vérifie `original.status = 'validated'` (409 sinon).
 *   6. Charge la catégorie corrective (`AccountingCategoriesRepository.
 *      findById`) → 404 si absente. Le `kind` du corrective est
 *      **dérivé** de la catégorie.
 *   7. Détermine la devise du corrective : `input.currency ??
 *      org.baseCurrency`.
 *   8. Convertit `input.amount` → `amountBase` via
 *      `ConvertAmountUseCase`.
 *   9. Génère `entryNumber` via `DocumentSequencesRepository.nextValue`
 *      (format `TRX-{year}-{NNNN}`, année = `input.entryDate`).
 *  10. Crée la corrective (`create` avec `correctsEntryId`,
 *      `correctionReason`).
 *  11. Marque l'originale `corrected` (`markCorrected`) → 409 si
 *      race (l'originale a déjà été corrigée/annulée).
 *  12. Audit best-effort (`accounting.entry_corrected`).
 *  13. Mappe la corrective au DTO.
 *
 * ⚠️ **La corrective est créée en `draft`** — elle sera validée par
 *    un appel séparé à `ValidateEntryUseCase`. Tant que la corrective
 *    est en `draft`, `v_monthly_cashflow` exclut l'originale (statut
 *    `corrected`) mais n'inclut PAS la corrective (draft). Le solde
 *    comptable ne devient cohérent qu'à la validation de la
 *    corrective. C'est volontaire (l'utilisateur valide la
 *    correction comme une écriture normale).
 *
 * ⚠️ **`CreatePreparedAccountingEntryInput` nécessite extension** —
 *    l'interface actuelle du repo ne déclare PAS `correctsEntryId` ni
 *    `correctionReason`. Le repo `AccountingEntriesRepository.create()`
 *    DOIT être étendu :
 *      1. Ajouter `correctsEntryId?: string | null` et
 *         `correctionReason?: string | null` à
 *         `CreatePreparedAccountingEntryInput`
 *      2. Ajouter `corrects_entry_id, correction_reason` à la liste
 *         des colonnes de l'INSERT SQL et à la liste des valeurs
 *         (`$16, $17`)
 *    Sans cette extension, les colonnes restent `NULL` et le CHECK
 *    `accounting_entries_correction_reason` est trivialement
 *    satisfait — mais la FK `corrects_entry_id` n'est PAS posée et
 *    l'audit trail est cassé.
 *
 * ⚠️ **Période comptable du corrective NON pré-checkée** — le
 *    trigger `accounting_entries_guard` rejette l'INSERT si
 *    `input.entryDate` n'est pas couverte par une période `open`
 *    (SQLSTATE 23514 → **409** via le filtre). Contrairement à
 *    `ValidateEntryUseCase`, ce use-case ne fait pas de pré-check
 *    explicite — le client doit s'assurer que la période de
 *    `input.entryDate` est ouverte avant d'appeler. Le client peut
 *    pré-checker via `GET /periods` si nécessaire.
 *
 * ⚠️ **Dette technique — pas de transaction partagée** : la
 *    séquence `create` (10) → `markCorrected` (11) n'est PAS atomique.
 *    Si `markCorrected` échoue (race, autre correction/annulation
 *    concurrente), la corrective est créée `draft` mais l'originale
 *    reste `validated` — état transitoire récupérable par :
 *      - un retry de la correction (créera une 2ᵉ corrective, la 1ʳᵉ
 *        reste orpheline) ;
 *      - un cleanup admin (suppression de la corrective orpheline en
 *        base, pas via l'API).
 *    À corriger par une transaction partagée `runner.run()` en
 *    V2. Documenté pour traçabilité.
 *
 * ⚠️ **Race `markCorrected`** — `WHERE status = 'validated'` sur
 *    l'originale. Si une correction ou annulation concurrente a
 *    validé/annulé entre notre `findById` et notre `markCorrected`,
 *    retour `null` → 409 `accounting_entries.not_validated`. La
 *    corrective créée reste orpheline (cf. dette ci-dessus).
 *
 * ⚠️ **Audit best-effort** — `INSERT INTO audit_events` (action
 *    `accounting.entry_corrected`). Objet audité = **l'originale**
 *    (`object_id = original.id`), avec la corrective en metadata.
 *    Échec d'audit = WARN, correction non annulée.
 *
 * ⚠️ **`kind` du corrective dérivé de `input.categoryId`** — pas
 *    fourni explicitement dans le body. Le use-case lit
 *    `category.kind` et le pose sur la corrective. Cela permet de
 *    reclasser un income → expense (ou vice-versa) via une
 *    correction — mais le CHECK `business_parties_has_role`-like
 *    n'existe PAS sur `accounting_entries`, c'est une décision
 *    métier. Si cette flexibilité n'est pas voulue, filtrer en
 *    amont (`input.categoryId` doit avoir le même `kind` que
 *    l'originale).
 *
 * ⚠️ **`exchangeRateId` = null en V1** — `ConvertAmountResponse`
 *    n'expose pas l'id du taux utilisé (dette du module reference).
 *    `accounting_entries.exchange_rate_id` reste `NULL` même quand
 *    un taux réel est utilisé.
 *
 * Dépend de :
 *   - `../accounting-entries/accounting-entries.repository.ts`
 *     (`findById`, `create`, `markCorrected`)
 *   - `../accounting-entries/accounting-entries.dto.ts`
 *     (`AccountingEntryResponse`, `CorrectAccountingEntryDto`)
 *   - `../accounting-categories/accounting-categories.repository.ts`
 *     (`findById`)
 *   - `../document-sequences/document-sequences.repository.ts`
 *     (`nextValue`)
 *   - `../../auth/users/users.repository.ts` (`findById`)
 *   - `../../organizations/organizations/organizations.repository.ts`
 *     (`findById`)
 *   - `../../reference/use-cases/convert-amount.use-case.ts`
 *     (`ConvertAmountUseCase.execute`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../database/tenant-context.ts` (`TenantContextRunner`)
 *
 * Ressources DB touchées :
 *   - `users` (SELECT)
 *   - `organizations` (SELECT)
 *   - `accounting_categories` (SELECT)
 *   - `exchange_rates` (SELECT — via `ConvertAmountUseCase`)
 *   - `document_sequences` (UPSERT — via `nextValue`)
 *   - `accounting_entries` (SELECT via vue + INSERT + UPDATE via table)
 *   - `audit_events` (INSERT best-effort)
 *
 * Migrations d'origine :
 *   - `0002_identity`, `0003_organizations_access`, `0004_accounting`
 *   - `0011_row_level_security`
 *   - `0016_accounting_views`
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
import { OrganizationsRepository } from '../../organizations/organizations.repository';
import { ConvertAmountUseCase } from '../../reference/use-cases/convert-amount.use-case';
import { AccountingCategoriesRepository } from '../categories/accounting-categories.repository';
import type {
  AccountingEntryResponse,
  CorrectAccountingEntryDto,
} from '../entries/accounting-entries.dto';
import {
  AccountingEntriesRepository,
  type AccountingEntriesRow,
} from '../entries/accounting-entries.repository';
import { DocumentSequencesRepository } from '../document-sequences/document-sequences.repository';

const ENTRY_NUMBER_SEQUENCE_KEY = 'entry_number';
const ENTRY_NUMBER_PREFIX = 'TRX';
const ENTRY_NUMBER_PADDING = 4;

@Injectable()
export class CorrectEntryUseCase {
  private readonly logger = new Logger(CorrectEntryUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly orgs: OrganizationsRepository,
    private readonly categories: AccountingCategoriesRepository,
    private readonly entries: AccountingEntriesRepository,
    private readonly sequences: DocumentSequencesRepository,
    private readonly convertAmount: ConvertAmountUseCase,
    private readonly runner: TenantContextRunner,
  ) {}

  /**
   * Crée une écriture corrective et marque l'originale `corrected`.
   *
   * @param ctx     Contexte requête
   * @param entryId UUID de l'écriture originale à corriger
   * @param input   Body validé par `CorrectAccountingEntrySchema`
   * @returns DTO de la **corrective** (status `draft`, à valider)
   *
   * @throws InternalServerErrorException (500) si ctx incomplet
   * @throws NotFoundException (404) si user/org/originale/catégorie introuvable
   * @throws BadRequestException (400) si user non-actif
   * @throws ConflictException (409) si org clôturée, originale non
   *         `validated`, ou race sur `markCorrected`
   */
  async execute(
    ctx: RequestContext,
    entryId: string,
    input: CorrectAccountingEntryDto,
  ): Promise<AccountingEntryResponse> {
    // ── 1. Guards ────────────────────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'CorrectEntryUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'CorrectEntryUseCase : organizationId manquant (OrganizationGuard ?)',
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
          `corriger des écritures.`,
        code: 'users.not_active',
      });
    }

    // ── 3. Org non clôturée ──────────────────────────────────────────
    const org = await this.orgs.findById(ctx, organizationId);
    if (!org) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Organisation introuvable',
        status: 404,
        detail: `Aucune organisation avec l’identifiant ${organizationId}.`,
        code: 'organizations.not_found',
      });
    }
    if (org.closedAt !== null) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Organisation clôturée',
        status: 409,
        detail:
          'Cette organisation est clôturée — aucune correction ne peut ' +
          'y être enregistrée.',
        code: 'organizations.closed',
      });
    }

    // ── 4. Originale existe ──────────────────────────────────────────
    const original = await this.entries.findById(ctx, entryId);
    if (!original) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Écriture originale introuvable',
        status: 404,
        detail:
          `Aucune écriture avec l’identifiant ${entryId} dans cette ` +
          `organisation.`,
        code: 'accounting_entries.not_found',
      });
    }

    // ── 5. Originale validée ─────────────────────────────────────────
    if (original.status !== 'validated') {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Écriture non corrigeable',
        status: 409,
        detail:
          `L’écriture ${original.entryNumber} est dans le statut « ` +
          `${original.status} » — seule une écriture « validated » ` +
          `peut être corrigée. Un brouillon doit être validé d’abord ; ` +
          `une écriture corrigée ou annulée est terminale.`,
        code: 'accounting_entries.not_validated',
      });
    }

    // ── 6. Catégorie corrective ──────────────────────────────────────
    const category = await this.categories.findById(ctx, input.categoryId);
    if (!category) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Catégorie introuvable',
        status: 404,
        detail:
          `Aucune catégorie comptable avec l’identifiant ` +
          `${input.categoryId} dans cette organisation.`,
        code: 'accounting_categories.not_found',
      });
    }
    // Le `kind` du corrective est dérivé de la catégorie (permet le
    // reclassement income ↔ expense via correction).
    const correctiveKind = category.kind;

    // ── 7. Devise + conversion FX ────────────────────────────────────
    const sourceCurrency = input.currency ?? org.baseCurrency;
    const conversion = await this.convertAmount.execute(ctx, {
      amount: Number(input.amount),
      from: sourceCurrency,
      to: org.baseCurrency,
      date: input.entryDate,
    });

    // ── 8. Numérotation ──────────────────────────────────────────────
    const sequenceYear = parseInt(input.entryDate.substring(0, 4), 10);
    const rawSequence = await this.sequences.nextValue(
      ctx,
      organizationId,
      ENTRY_NUMBER_SEQUENCE_KEY,
      sequenceYear,
    );
    const entryNumber =
      `${ENTRY_NUMBER_PREFIX}-${sequenceYear}-` +
      rawSequence.padStart(ENTRY_NUMBER_PADDING, '0');

    // ── 9. Création corrective (draft) ───────────────────────────────
    //    ⚠️ Nécessite l'extension de `CreatePreparedAccountingEntryInput`
    //    avec `correctsEntryId` et `correctionReason` (cf. JSDoc).
    const corrective = await this.entries.create(ctx, organizationId, {
      entryNumber,
      createdBy: ctx.userId,
      kind: correctiveKind,
      entryDate: input.entryDate,
      amount: input.amount,
      currency: sourceCurrency,
      categoryId: input.categoryId,
      description: input.description,
      paymentMethod: input.paymentMethod ?? null,
      partyId: input.partyId ?? null,
      exchangeRate: conversion.rate,
      amountBase: Number(conversion.converted),
      exchangeRateId: null,
      financialAccountId: null,
      correctsEntryId: original.id,
      correctionReason: input.reason,
    });

    // ── 10. Marque l'originale corrected ─────────────────────────────
    const marked = await this.entries.markCorrected(ctx, entryId);
    if (!marked) {
      // Race : correction ou annulation concurrente entre findById et
      // markCorrected. La corrective créée reste orpheline (dette).
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Écriture non corrigeable',
        status: 409,
        detail:
          'L’écriture originale a changé d’état entre-temps ' +
          '(correction ou annulation concurrente). La correction ' +
          'créée reste en brouillon — contactez un administrateur ' +
          'pour la nettoyer si nécessaire.',
        code: 'accounting_entries.not_validated',
      });
    }

    // ── 11. Audit best-effort (objet = originale) ────────────────────
    await this.auditCorrect(ctx, {
      originalId: original.id,
      originalNumber: original.entryNumber,
      correctiveId: corrective.id,
      correctiveNumber: corrective.entryNumber,
      correctiveKind,
      reason: input.reason,
      amount: corrective.amount,
      currency: corrective.currency,
      amountBase: corrective.amountBase,
    });

    this.logger.log(
      `Écriture corrigée (original=${original.entryNumber}, ` +
        `corrective=${corrective.entryNumber}, org=${organizationId}, ` +
        `by=${ctx.userId})`,
    );

    // ── 12. Retour : la corrective (draft) ───────────────────────────
    return this.toResponse(corrective);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — audit
  // ══════════════════════════════════════════════════════════════════════════

  private async auditCorrect(
    ctx: RequestContext,
    meta: {
      originalId: string;
      originalNumber: string;
      correctiveId: string;
      correctiveNumber: string;
      correctiveKind: string;
      reason: string;
      amount: string;
      currency: string;
      amountBase: string;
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
               ('user', $1, $2, 'accounting.entry_corrected',
                'accounting_entry', $3, 'success', $4, $5,
                NULL, $6::jsonb)`,
            [
              ctx.userId,
              ctx.organizationId,
              meta.originalId,
              `Corrected ${meta.originalNumber} → ${meta.correctiveNumber}: ${meta.reason}`,
              ctx.correlationId,
              JSON.stringify({
                originalNumber: meta.originalNumber,
                correctiveId: meta.correctiveId,
                correctiveNumber: meta.correctiveNumber,
                correctiveKind: meta.correctiveKind,
                reason: meta.reason,
                amount: meta.amount,
                currency: meta.currency,
                amountBase: meta.amountBase,
              }),
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Audit accounting.entry_corrected ignoré : ${(err as Error).message}`,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — mapping
  // ══════════════════════════════════════════════════════════════════════════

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
