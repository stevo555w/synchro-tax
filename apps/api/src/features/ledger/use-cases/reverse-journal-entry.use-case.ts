/**
 * Cas d'usage d'extourne d'une écriture déjà comptabilisée.
 *
 * Une extourne ne supprime ni ne réécrit l'original : le repository crée et
 * poste l'écriture opposée, marque l'original comme extourné et inscrit
 * l'audit dans la même transaction. Seules les écritures manuelles (et les
 * écritures sans source typée) peuvent être extournées ici; les opérations
 * d'origine Accounting ou d'une autre feature doivent suivre leur flux de
 * correction métier propriétaire.
 *
 * Ce cas d'usage exige le tenant et l'utilisateur du contexte, puis traduit
 * le résultat discriminé du repository en erreurs HTTP prévisibles.
 *
 * Dépendances :
 *   - `JournalEntriesRepository` pour l'opération transactionnelle;
 *   - `ReverseJournalEntryDto` pour la date et le motif validés;
 *   - `RequestContext` pour l'identité, le tenant et la corrélation.
 *
 * Ressources DB indirectes : `journal_entries`, `journal_lines`,
 * `accounting_periods`, `fiscal_years`, `audit_events`.
 */
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { ReverseJournalEntryDto } from '../journal-entries/journal-entries.dto';
import { JournalEntriesRepository } from '../journal-entries/journal-entries.repository';

/**
 * Corps d'extourne enrichi de l'identifiant de l'écriture source.
 */
export interface ReverseJournalEntryInput extends ReverseJournalEntryDto {
  /** UUID de l'écriture comptabilisée à contrepasser. */
  journalEntryId: string;
}

/**
 * Orchestre la demande d'extourne manuelle et traduit ses résultats.
 */
@Injectable()
export class ReverseJournalEntryUseCase {
  /**
   * @param journalEntries Repository qui crée atomiquement la contrepassation.
   */
  constructor(private readonly journalEntries: JournalEntriesRepository) {}

  /**
   * Crée l'écriture inverse dans une période ouverte et clôt la source.
   *
   * @param ctx Contexte authentifié du tenant.
   * @param input Source et données validées de l'extourne.
   * @returns UUID de la nouvelle écriture et de la source extournée.
   * @throws InternalServerErrorException si utilisateur ou tenant manque.
   * @throws NotFoundException si la source est absente ou hors tenant.
   * @throws ConflictException si la source n'est pas postée, appartient à un
   * autre flux métier, a déjà changé d'état ou si la période est fermée.
   */
  async execute(
    ctx: RequestContext,
    input: ReverseJournalEntryInput,
  ): Promise<{ id: string; reversedEntryId: string }> {
    if (!ctx.userId || !ctx.organizationId) {
      throw new InternalServerErrorException(
        'ReverseJournalEntryUseCase : userId et organizationId requis.',
      );
    }

    const result = await this.journalEntries.reverseManualEntry(
      ctx,
      ctx.organizationId,
      input.journalEntryId,
      ctx.userId,
      ctx.correlationId,
      input,
    );
    if (result.kind === 'reversed') {
      return { id: result.id, reversedEntryId: result.reversedEntryId };
    }
    if (result.kind === 'not-found') throw this.notFound();
    if (result.kind === 'not-posted') throw this.notPosted();
    if (result.kind === 'source-owned') throw this.sourceOwned();
    if (result.kind === 'period-closed') throw this.periodUnavailable();
    throw this.transitionConflict();
  }

  /**
   * Construit le 404 uniforme d'une écriture source absente.
   *
   * @returns Erreur HTTP 404.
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
   * Construit le conflit d'une source qui n'est pas comptabilisée.
   *
   * @returns Erreur HTTP 409 `journal_entries.not_posted`.
   */
  private notPosted(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Écriture non extournable',
      status: 409,
      detail: 'Seule une écriture comptabilisée peut être extournée.',
      code: 'journal_entries.not_posted',
    });
  }

  /**
   * Construit le conflit redirigeant vers le flux propriétaire de la source.
   *
   * @returns Erreur HTTP 409 `journal_entries.source_owned`.
   */
  private sourceOwned(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Correction métier requise',
      status: 409,
      detail:
        'Cette écriture est reliée à une opération métier. Utilisez le flux de correction ou d’annulation de cette opération.',
      code: 'journal_entries.source_owned',
    });
  }

  /**
   * Construit le conflit associé à une date d'extourne hors période ouverte.
   *
   * @returns Erreur HTTP 409 de période comptable indisponible.
   */
  private periodUnavailable(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Période comptable indisponible',
      status: 409,
      detail:
        'La date d’extourne doit appartenir à une période comptable ouverte.',
      code: 'accounting_periods.no_open_period_for_date',
    });
  }

  /**
   * Construit le conflit d'une transition concurrente ou déjà effectuée.
   *
   * @returns Erreur HTTP 409 invitant le client à recharger l'écriture.
   */
  private transitionConflict(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Transition comptable concurrente',
      status: 409,
      detail: 'L’écriture a changé d’état. Rechargez-la puis réessayez.',
      code: 'journal_entries.transition_conflict',
    });
  }
}
