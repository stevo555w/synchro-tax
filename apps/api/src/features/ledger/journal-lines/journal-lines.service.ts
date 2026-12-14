/**
 * Service d'application en lecture des lignes de journal.
 *
 * Le service applique la portée organisationnelle provenant de
 * `RequestContext` et délègue le parcours keyset au repository. Il ne fait
 * aucun SQL et n'accepte aucun identifiant de tenant fourni par le client.
 *
 * Pour la route imbriquée, il vérifie d'abord que l'écriture parente existe
 * dans l'organisation. Cette vérification permet de renvoyer un 404 explicite
 * plutôt qu'une page vide qui confondrait écriture absente et écriture sans
 * lignes; elle est elle-même tenant-scoped.
 *
 * Dépend de :
 *   - `JournalLinesRepository` pour pagination et existence du parent;
 *   - `RequestContext` pour l'identité/organisation déjà authentifiée;
 *   - les contrats de lecture de `journal-lines.dto.ts`.
 *
 * Les réponses conservent les montants sous forme de chaînes décimales et
 * transmettent le curseur du dépôt sans le réinterpréter.
 *
 * Ressources consultées indirectement : `journal_lines`, `journal_entries`,
 * `ledger_accounts`. Aucune mutation n'est effectuée.
 */
import {
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  ListJournalLinesQuery,
  ListJournalLinesResponse,
} from './journal-lines.dto';
import { JournalLinesRepository } from './journal-lines.repository';

@Injectable()
export class JournalLinesService {
  /**
   * Construit le service de lecture des lignes.
   *
   * @param repo Dépôt tenant-scoped et pagination keyset.
   */
  constructor(private readonly repo: JournalLinesRepository) {}

  /**
   * Liste les lignes de l'organisation avec filtres et curseur facultatifs.
   *
   * @param ctx Contexte authentifié, source de l'organisation active.
   * @param query Paramètres validés de pagination et filtre d'écriture.
   * @returns Page de lignes et son curseur de continuation.
   * @throws InternalServerErrorException si un guard a omis l'organisation.
   */
  async listForOrganization(
    ctx: RequestContext,
    query: ListJournalLinesQuery,
  ): Promise<ListJournalLinesResponse> {
    const organizationId = ctx.organizationId;
    if (!organizationId) {
      throw new InternalServerErrorException(
        'JournalLinesService : organizationId manquant malgré le guard.',
      );
    }

    const page = await this.repo.listForOrganization(
      ctx,
      organizationId,
      query.limit,
      query.journalEntryId,
      query.cursor,
    );
    return {
      items: page.rows,
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Liste les lignes d'une écriture après vérification de son existence tenant-scoped.
   *
   * @param ctx Contexte authentifié, source de l'organisation active.
   * @param journalEntryId UUID de l'écriture parente.
   * @param limit Nombre maximal de lignes à charger.
   * @param cursor Curseur keyset facultatif de cette écriture.
   * @returns Page de lignes de l'écriture et curseur de continuation.
   * @throws InternalServerErrorException si le contexte n'a pas d'organisation.
   * @throws NotFoundException si l'écriture est absente ou appartient à un
   * autre tenant.
   */
  async listForEntry(
    ctx: RequestContext,
    journalEntryId: string,
    limit: number,
    cursor?: string,
  ): Promise<ListJournalLinesResponse> {
    const organizationId = ctx.organizationId;
    if (!organizationId) {
      throw new InternalServerErrorException(
        'JournalLinesService : organizationId manquant malgré le guard.',
      );
    }
    if (!(await this.repo.entryExists(ctx, organizationId, journalEntryId))) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Écriture de journal introuvable',
        status: 404,
        detail:
          'Aucune écriture de journal ne correspond à cet identifiant dans cette organisation.',
        code: 'journal_entries.not_found',
      });
    }
    const page = await this.repo.listForEntry(
      ctx,
      organizationId,
      journalEntryId,
      limit,
      cursor,
    );
    return {
      items: page.rows,
      nextCursor: page.nextCursor,
    };
  }
}
