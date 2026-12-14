/**
 * Rôle : Règles métier HTTP-facing de `accounting_entries` — **LECTURE
 * SEULE** (`findById` + `list`). Toutes les mutations (create /
 * validate / correct / cancel) sont orchestrées par des **use-cases**
 * dédiés (Vague 3), injectés directement dans le contrôleur. Le service
 * ne fait QUE :
 *   - mapper `AccountingEntriesRow` → `AccountingEntryResponse`
 *   - mapper `null` → 404
 *   - découper `{ rows, nextCursor }` → `{ items, nextCursor }`
 *
 * ⚠️ **Pas de mutations ici** — par design. Les mutations sont des
 *    workflows multi-tables (conversion FX, génération de séquence,
 *    audit, gardes anti-race) qui vivent dans les use-cases. Un service
 *    qui exposerait `create()` devrait réimplémenter `RecordEntryUseCase` —
 *    anti-pattern.
 *
 * ⚠️ **Lecture via table `accounting_entries`** (repo actuel) — les
 *    champs calculés `hasDocument` / `receiptMissing` de la vue
 *    `v_accounting_entries_overview` ne sont PAS posés par le repo
 *    actuel (`findById` / `list` font un SELECT direct sur la table).
 *    Le mapping est **conditionnel** : si le repo pose les champs (futur
 *    passage à la vue), ils sont copiés ; sinon ils restent `undefined`
 *    (champs optionnels dans le DTO). Compatibilité ascendante assurée.
 *
 * ⚠️ **404 vs 400 vs 409** :
 *    - 404 → row absente (écriture inconnue, ou hors périmètre RLS)
 *    - 400 → query invalide (géré par le `ZodValidationPipe` du
 *      contrôleur)
 *    - Aucun autre cas : `findById` et `list` ne produisent pas de
 *      409 (pas de mutation, pas de contrainte violée)
 *
 * ⚠️ **Aucun throw pour `list`** — une page vide est un résultat
 *    valide (l'UI affiche « aucune écriture »).
 *
 * ⚠️ **Dates → ISO 8601** — `createdAt`, `updatedAt`, `validatedAt`,
 *    `cancelledAt` sont des `Date` / `Date | null` en base. Le service
 *    les sérialise en ISO 8601 (`toISOString()`), cohérent avec le
 *    reste de l'API (le driver `pg` renvoie déjà `Date`, on choisit
 *    ISO pour le JSON).
 *
 * Dépend de :
 *   - `./accounting-entries.repository.ts` (`findById`, `list`,
 *     types `AccountingEntriesRow` / `AccountingEntriesOverviewRow`)
 *   - `./accounting-entries.dto.ts` (`AccountingEntryResponse`,
 *     `ListAccountingEntriesResponseDto`, `ListAccountingEntriesQuery`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `accounting_entries` (via repo).
 *
 * Migrations d'origine :
 *   - `0004_accounting`
 *   - `0011_row_level_security`
 *   - `0016_accounting_views` (vue `v_accounting_entries_overview` —
 *     lecture optionnelle, dépend de l'implémentation du repo)
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccountingEntryResponse,
  ListAccountingEntriesQuery,
  ListAccountingEntriesResponseDto,
} from './accounting-entries.dto';
import {
  AccountingEntriesRepository,
  type AccountingEntriesOverviewRow,
  type AccountingEntriesRow,
} from './accounting-entries.repository';

@Injectable()
export class AccountingEntriesService {
  private readonly logger = new Logger(AccountingEntriesService.name);

  constructor(private readonly repo: AccountingEntriesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une écriture par son UUID (PK), scopée à l'organisation
   * courante (RLS).
   *
   * ⚠️ **404 uniforme** — si la row est absente (id inconnu) OU si
   *    elle appartient à une autre organisation (RLS), on renvoie le
   *    même 404 `accounting_entries.not_found` (pas de fuite
   *    d'information — un id valide d'une autre org est indistinguable
   *    d'un id inexistant).
   *
   * ⚠️ **`hasDocument` / `receiptMissing`** — ces champs ne sont
   *    présents que si le repo les pose (futur passage à la vue). En
   *    l'état actuel, ils restent `undefined` dans la réponse JSON.
   *
   * @param ctx Contexte requête (RLS + `organizationId` posé par le
   *            `SessionGuard`)
   * @param id  UUID de l'écriture
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `accounting_entries.not_found`)
   *         si introuvable ou hors périmètre RLS
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<AccountingEntryResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtres (`kind`, `status`, `categoryId`,
   * `partyId`, `entryDateFrom`, `entryDateTo`, `q`).
   *
   * Tri : `entryDate DESC, id DESC` (aligné sur l'index
   * `accounting_entries_org_date_idx`). Curseur opaque base64url
   * (encodage `{d, i}` documenté dans le repo).
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide.
   *
   * @param ctx   Contexte requête
   * @param query Filtres + pagination (validés par Zod côté contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: RequestContext,
    query: ListAccountingEntriesQuery,
  ): Promise<ListAccountingEntriesResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404 d'écriture.
   * Centralisé pour ne pas dupliquer le format ProblemDetails entre
   * `findById` et les futures méthodes.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Écriture comptable introuvable',
      status: 404,
      detail:
        'Aucune écriture comptable ne correspond à cet identifiant dans ' +
        'cette organisation.',
      code: 'accounting_entries.not_found',
    });
  }

  /**
   * Mapping exhaustif `AccountingEntriesRow → AccountingEntryResponse`.
   *
   * ⚠️ **Conditionnel sur les flags overview** — si la row est une
   *    `AccountingEntriesOverviewRow` (repo branché sur
   *    `v_accounting_entries_overview`), `hasDocument` et
   *    `receiptMissing` sont copiés. Sinon (SELECT direct sur la
   *    table), ils restent `undefined` (champs optionnels du DTO).
   *
   * ⚠️ **Dates → ISO 8601** — les 4 champs `Date | null` sont
   *    sérialisés en ISO 8601 (ou `null` si absent).
   *
   * ⚠️ **Montants en string** — `amount`, `amountBase`, `exchangeRate`
   *    sont déjà des strings dans la row (cast `::text` du repo). Pas
   *    de conversion Number.
   */
  private toResponse(
    row: AccountingEntriesRow | AccountingEntriesOverviewRow,
  ): AccountingEntryResponse {
    const response: AccountingEntryResponse = {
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
    // Champs calculés par la vue — présents UNIQUEMENT si le repo
    // utilise `v_accounting_entries_overview`. Sinon `undefined`.
    if ('hasDocument' in row) {
      response.hasDocument = (row as AccountingEntriesOverviewRow).hasDocument;
      response.receiptMissing = (
        row as AccountingEntriesOverviewRow
      ).receiptMissing;
    }
    return response;
  }
}
