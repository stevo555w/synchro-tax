/**
 * Cas d'usage qui comptabilise une recette ou dépense Accounting dans Ledger.
 *
 * Il exige un utilisateur authentifié et un tenant courant, puis délègue
 * l'opération atomique au repository des écritures de journal. Celui-ci
 * verrouille l'écriture source, vérifie le plan, la période et les comptes,
 * crée les lignes en partie double et marque la source comme comptabilisée.
 * L'événement d'audit secondaire est demandé après la mutation; son
 * repository le traite en best-effort et journalise tout échec.
 *
 * Ce cas d'usage est le pont inter-feature : la feature Accounting fournit
 * l'identifiant de son écriture et Ledger demeure propriétaire des écritures
 * de journal et de leur intégrité transactionnelle.
 *
 * Dépendances :
 *   - `JournalEntriesRepository` pour le posting tenant-scoped et l'audit;
 *   - `RequestContext` pour le tenant, l'utilisateur et la corrélation;
 *   - `AccountingEntriesRow` comme résultat du flux source.
 *
 * Ressources modifiées indirectement : `accounting_entries`,
 * `accounting_category_accounts`, `financial_accounts`, `journal_entries`,
 * `journal_lines`, `audit_events`.
 */
import { Injectable, InternalServerErrorException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { AccountingEntriesRow } from '../../accounting/entries/accounting-entries.repository';
import { JournalEntriesRepository } from '../journal-entries/journal-entries.repository';

/**
 * Paramètres minimaux requis pour comptabiliser une écriture Accounting.
 */
export interface GenerateFromEntryInput {
  /** UUID de l'écriture source brouillon à transférer vers le grand livre. */
  accountingEntryId: string;
}

/**
 * Orchestre le transfert d'une écriture métier vers les écritures Ledger.
 */
@Injectable()
export class GenerateFromEntryUseCase {
  /**
   * @param journalEntries Repository contenant la transaction de comptabilisation.
   */
  constructor(private readonly journalEntries: JournalEntriesRepository) {}

  /**
   * Vérifie le contexte puis comptabilise la source et tente son audit.
   *
   * @param ctx Contexte authentifié, tenant-scoped et corrélé.
   * @param input Identifiant de l'écriture source.
   * @returns Écriture Accounting actualisée avec son identifiant de journal.
   * @throws InternalServerErrorException si le contexte ne contient pas
   * l'utilisateur ou l'organisation requis.
   * @throws NotFoundException ou ConflictException propagée si la source,
   * son plan, son mapping, son compte ou sa période ne permet pas le posting.
   */
  async execute(
    ctx: RequestContext,
    input: GenerateFromEntryInput,
  ): Promise<AccountingEntriesRow> {
    if (!ctx.userId || !ctx.organizationId) {
      throw new InternalServerErrorException(
        'GenerateFromEntryUseCase : userId et organizationId sont requis.',
      );
    }

    const result = await this.journalEntries.postAccountingEntryToLedger(
      ctx,
      ctx.organizationId,
      ctx.userId,
      input.accountingEntryId,
    );
    await this.journalEntries.auditAccountingEntryPosted(
      ctx,
      ctx.organizationId,
      ctx.userId,
      ctx.correlationId,
      result.id,
      result.journalEntryId,
    );
    return result;
  }
}
