/**
 * Cas d'usage de comptabilisation explicite d'une écriture manuelle.
 *
 * La transition persistée, ses contrôles d'équilibre, de période et l'audit
 * transactionnel appartiennent au repository d'écritures. Ce cas d'usage
 * vérifie le contexte d'identité puis convertit les résultats discriminés du
 * repository en erreurs HTTP stables.
 *
 * À la différence d'une écriture d'origine Accounting, une écriture manuelle
 * est créée comme brouillon par l'API Ledger et peut être postée ici. Aucun
 * SQL ni audit secondaire n'est exécuté dans cette classe.
 *
 * Dépendances :
 *   - `JournalEntriesRepository` pour la transition transactionnelle;
 *   - `RequestContext` pour l'organisation, l'utilisateur et la corrélation;
 *   - NestJS pour les exceptions HTTP.
 *
 * Ressources DB indirectes : `journal_entries`, `journal_lines`,
 * `accounting_periods`, `fiscal_years`, `ledger_accounts`, `audit_events`.
 */
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { JournalEntriesRepository } from '../journal-entries/journal-entries.repository';

/**
 * Identifie l'écriture manuelle à comptabiliser.
 */
export interface PostJournalEntryInput {
  /** UUID de l'écriture brouillon. */
  journalEntryId: string;
}

/**
 * Orchestre la transition métier et expose son résultat au contrôleur.
 */
@Injectable()
export class PostJournalEntryUseCase {
  /**
   * @param journalEntries Repository qui verrouille et comptabilise l'écriture.
   */
  constructor(private readonly journalEntries: JournalEntriesRepository) {}

  /**
   * Comptabilise une écriture manuelle dans la période comptable ouverte.
   *
   * @param ctx Contexte d'identité et d'organisation.
   * @param input Identifiant de l'écriture à poster.
   * @returns UUID de l'écriture comptabilisée.
   * @throws InternalServerErrorException si l'identité ou l'organisation
   * manque malgré les guards.
   * @throws NotFoundException si l'écriture n'existe pas dans ce tenant.
   * @throws ConflictException si la période est fermée ou si l'écriture n'est
   * pas un brouillon.
   */
  async execute(
    ctx: RequestContext,
    input: PostJournalEntryInput,
  ): Promise<{ id: string }> {
    if (!ctx.userId || !ctx.organizationId) {
      throw new InternalServerErrorException(
        'PostJournalEntryUseCase : userId et organizationId requis.',
      );
    }

    const result = await this.journalEntries.postDraft(
      ctx,
      ctx.organizationId,
      input.journalEntryId,
      ctx.userId,
      ctx.correlationId,
    );
    if (result.kind === 'posted') return { id: result.id };
    if (result.kind === 'not-found') throw this.notFound();
    if (result.kind === 'period-closed') throw this.periodUnavailable();
    throw this.notDraft();
  }

  /**
   * Construit l'erreur stable d'écriture absente ou hors tenant.
   *
   * @returns Erreur HTTP 404 avec le code `journal_entries.not_found`.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Écriture de journal introuvable',
      status: 404,
      detail: 'Aucune écriture ne correspond à cet identifiant.',
      code: 'journal_entries.not_found',
    });
  }

  /**
   * Construit le conflit lorsque la date ne se trouve pas dans une période ouverte.
   *
   * @returns Erreur HTTP 409 de période comptable indisponible.
   */
  private periodUnavailable(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Période comptable indisponible',
      status: 409,
      detail: 'L’écriture doit appartenir à une période comptable ouverte.',
      code: 'accounting_periods.no_open_period_for_date',
    });
  }

  /**
   * Construit le conflit lorsque l'écriture n'est pas à l'état brouillon.
   *
   * @returns Erreur HTTP 409 de transition non permise.
   */
  private notDraft(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Écriture non comptabilisable',
      status: 409,
      detail: 'Seule une écriture brouillon peut être comptabilisée.',
      code: 'journal_entries.not_draft',
    });
  }
}
