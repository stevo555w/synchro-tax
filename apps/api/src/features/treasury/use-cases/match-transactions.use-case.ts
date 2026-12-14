/**
 * Rôle : orchestration des opérations de rapprochement de Treasury.
 *
 * Le use-case prépare les candidats avec le repository tenant-aware, délègue
 * leur classement consultatif au client externe et transmet les transitions
 * explicites au repository. Les suggestions ne modifient pas la base; seules
 * les opérations `match`, `ignore` et `reopen` changent l'état du mouvement.
 *
 * Le repository demeure responsable des verrous, de la validation des
 * invariants comptables et de l'écriture SQL atomique. Le client externe ne
 * reçoit que le mouvement en attente et les écritures candidates déjà
 * filtrées par le tenant.
 *
 * Dépendances : `AccountTransactionsRepository`, `ReconciliationClient`,
 * `RequestContext` et les contrats de `account-transactions.dto.ts` /
 * `reconciliation.types.ts`.
 * Ressources DB touchées indirectement : `account_transactions`,
 * `accounting_entries`.
 * Migrations : `0001_foundation`, `0017_treasury_ledger`.
 */
import { Injectable, UnauthorizedException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccountTransactionResponseDto,
  MatchAccountTransactionDto,
} from '../account-transactions/account-transactions.dto';
import { AccountTransactionsRepository } from '../account-transactions/account-transactions.repository';
import { ReconciliationClient } from '../reconciliation.client';
import type { ReconciliationMatchResponse } from '../reconciliation.types';
import { requireTreasuryContext } from '../treasury.types';

/**
 * Orchestre le rapprochement des mouvements de trésorerie avec les écritures
 * validées d'Accounting.
 *
 * Cette classe n'est pas une façade de service : elle coordonne l'accès aux
 * candidats en base avec le classement inter-service et centralise les
 * commandes du workflow de rapprochement. Les règles définitives et
 * transitions concurrentes restent protégées par le repository.
 */
@Injectable()
export class MatchTransactionsUseCase {
  /**
   * Construit l'orchestrateur de rapprochement Treasury.
   *
   * @param transactions Repository tenant-aware qui lit les candidats et
   *   valide/persiste les transitions de rapprochement.
   * @param reconciliation Client du service externe chargé de classer les
   *   seuls candidats déjà filtrés par le repository.
   */
  constructor(
    private readonly transactions: AccountTransactionsRepository,
    private readonly reconciliation: ReconciliationClient,
  ) {}

  /**
   * Demande un classement consultatif des écritures candidates.
   *
   * Le repository exige que le mouvement soit encore `unmatched` et filtre
   * les écritures selon le tenant et les critères comptables. Le résultat
   * externe est retourné tel quel après validation par le client; aucun lien
   * n'est écrit et une confirmation explicite via `match` reste nécessaire.
   *
   * @param ctx Contexte authentifié, utilisé pour sélectionner le tenant et
   *   transmettre l'identifiant de corrélation.
   * @param transactionId UUID du mouvement à proposer au rapprochement.
   * @param idempotencyKey Clé stable transmise au service externe pour
   *   dédupliquer/corréler cette demande de classement.
   * @param maxResults Nombre maximal de candidats demandé au service externe;
   *   vaut 20 si l'appelant ne précise pas de valeur.
   * @returns Réponse de classement validée, comprenant les candidats, leurs
   *   scores et les raisons associées.
   * @throws ForbiddenException si aucune organisation active n'est sélectionnée.
   * @throws NotFoundException si le mouvement est absent du tenant courant.
   * @throws ConflictException si le mouvement n'est plus `unmatched`.
   * @throws BadGatewayException si le service retourne une erreur non valide
   *   ou une réponse incompatible.
   * @throws ServiceUnavailableException si le service externe est inaccessible
   *   ou temporairement indisponible.
   */
  async suggest(
    ctx: RequestContext,
    transactionId: string,
    idempotencyKey: string,
    maxResults = 20,
  ): Promise<ReconciliationMatchResponse> {
    const scoped = requireTreasuryContext(ctx);
    const { transaction, candidates } =
      await this.transactions.findMatchCandidates(scoped, transactionId);
    return this.reconciliation.suggestMatches(
      {
        transaction: {
          id: transaction.id,
          financialAccountId: transaction.financialAccountId,
          occurredOn: transaction.occurredOn,
          amount: transaction.amount,
          currency: transaction.currency,
          description: transaction.description,
          matchStatus: 'unmatched',
        },
        candidates,
        maxResults,
      },
      ctx.correlationId,
      idempotencyKey,
    );
  }

  /**
   * Confirme le rapprochement avec une écriture comptable.
   *
   * L'écriture proposée doit encore être validée et correspondre au mouvement
   * pour le tenant, le montant, la devise et le sens. Ces contrôles sont
   * réexécutés sous verrou dans le repository au moment de la mutation.
   *
   * @param ctx Contexte authentifié contenant l'acteur et l'organisation active.
   * @param transactionId UUID du mouvement à rapprocher.
   * @param input UUID de l'écriture comptable à lier.
   * @returns DTO du mouvement après transition vers `matched`.
   * @throws UnauthorizedException si aucun acteur authentifié n'est présent.
   * @throws ForbiddenException si aucune organisation active n'est sélectionnée.
   * @throws NotFoundException si le mouvement ou l'écriture est absent du tenant.
   * @throws BadRequestException si l'écriture n'est pas validée ou ne correspond
   *   pas au montant, à la devise ou au sens du mouvement.
   * @throws ConflictException si le mouvement a déjà été traité par une autre
   *   opération.
   */
  match(
    ctx: RequestContext,
    transactionId: string,
    input: MatchAccountTransactionDto,
  ): Promise<AccountTransactionResponseDto> {
    if (!ctx.userId) throw new UnauthorizedException();
    return this.transactions.match(
      requireTreasuryContext(ctx),
      transactionId,
      input.accountingEntryId,
    );
  }

  /**
   * Exclut du rapprochement un mouvement encore en attente.
   *
   * Cette transition ne requiert pas d'appel au moteur de classement; le
   * repository effectue l'écriture conditionnelle et détecte les changements
   * concurrents.
   *
   * @param ctx Contexte authentifié contenant l'organisation active.
   * @param transactionId UUID du mouvement à ignorer.
   * @returns DTO du mouvement après transition vers `ignored`.
   * @throws ForbiddenException si aucune organisation active n'est sélectionnée.
   * @throws NotFoundException si le mouvement est absent du tenant courant.
   * @throws ConflictException si le mouvement n'est plus en attente.
   */
  ignore(
    ctx: RequestContext,
    transactionId: string,
  ): Promise<AccountTransactionResponseDto> {
    return this.transactions.ignore(requireTreasuryContext(ctx), transactionId);
  }

  /**
   * Rouvre un mouvement `matched` ou `ignored`.
   *
   * Le dépôt supprime atomiquement la référence à l'écriture liée, si elle
   * existe, et rétablit le statut `unmatched`. Une demande sur un mouvement
   * déjà ouvert est refusée plutôt que traitée comme un succès sans effet.
   *
   * @param ctx Contexte authentifié contenant l'organisation active.
   * @param transactionId UUID du mouvement à rouvrir.
   * @returns DTO du mouvement après réinitialisation à `unmatched`.
   * @throws ForbiddenException si aucune organisation active n'est sélectionnée.
   * @throws NotFoundException si le mouvement est absent du tenant courant.
   * @throws ConflictException si le mouvement est déjà ouvert ou ne peut pas
   *   être rouvert.
   */
  reopen(
    ctx: RequestContext,
    transactionId: string,
  ): Promise<AccountTransactionResponseDto> {
    return this.transactions.reopen(requireTreasuryContext(ctx), transactionId);
  }
}
