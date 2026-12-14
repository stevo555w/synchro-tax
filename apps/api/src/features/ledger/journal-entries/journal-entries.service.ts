/**
 * Service d'application des écritures de journal et de la balance générale.
 *
 * Le service construit les vues HTTP et coordonne les opérations sans
 * exécuter de SQL. La portée organisationnelle et l'identité utilisateur sont
 * extraites de `RequestContext` authentifié; une absence malgré les guards
 * indique une erreur d'intégration interne et n'est jamais remplacée par une
 * valeur de repli.
 *
 * Responsabilités :
 *   - paginer les écritures et joindre leurs lignes au format de réponse;
 *   - transformer les lignes SQL en chaînes ISO et contrats HTTP;
 *   - calculer les totaux de balance en centimes exacts;
 *   - déléguer posting/extourne aux use cases comptables;
 *   - traduire les résultats applicatifs d'absence et d'état en erreurs HTTP.
 *
 * Hors périmètre : règles SQL, transaction, validation complète de
 * l'équilibre, contrôle des périodes et écriture des journaux d'audit, qui
 * relèvent des use cases et du repository.
 *
 * Dépend de :
 *   - `JournalEntriesRepository` pour les lectures et la création/suppression;
 *   - `PostJournalEntryUseCase` et `ReverseJournalEntryUseCase` pour les
 *     transitions comptables;
 *   - les DTO `journal-entries.dto.ts` et `trial-balance.dto.ts`.
 *
 * Ressources DB touchées indirectement : journaux, écritures, lignes,
 * comptes, périodes et audits.
 */
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateJournalEntryDto,
  JournalEntryResponse,
  ListJournalEntriesQuery,
  ListJournalEntriesResponse,
  ReverseJournalEntryDto,
} from './journal-entries.dto';
import type {
  TrialBalanceQuery,
  TrialBalanceResponse,
} from './trial-balance.dto';
import {
  JournalEntriesRepository,
  type JournalEntriesRow,
} from './journal-entries.repository';
import { PostJournalEntryUseCase } from '../use-cases/post-journal-entry.use-case';
import { ReverseJournalEntryUseCase } from '../use-cases/reverse-journal-entry.use-case';
import type { JournalLinesRow } from '../journal-lines/journal-lines.repository';

@Injectable()
export class JournalEntriesService {
  /**
   * Construit l'orchestrateur d'écritures de journal.
   *
   * @param repo Dépôt tenant-scoped des écritures et des lignes.
   * @param postUseCase Cas d'usage transactionnel de comptabilisation.
   * @param reverseUseCase Cas d'usage transactionnel d'extourne.
   */
  constructor(
    private readonly repo: JournalEntriesRepository,
    private readonly postUseCase: PostJournalEntryUseCase,
    private readonly reverseUseCase: ReverseJournalEntryUseCase,
  ) {}

  /**
   * Retourne une page d'écritures avec leurs lignes groupées par écriture.
   *
   * @param ctx Contexte authentifié, source de l'organisation courante.
   * @param query Filtres et paramètres de pagination déjà validés.
   * @returns Écritures de la page avec lignes et curseur de continuation.
   */
  async list(
    ctx: RequestContext,
    query: ListJournalEntriesQuery,
  ): Promise<ListJournalEntriesResponse> {
    const organizationId = this.organizationId(ctx);
    const page = await this.repo.list(ctx, organizationId, query);
    const lines = await this.repo.linesForEntries(
      ctx,
      organizationId,
      page.rows.map((row) => row.id),
    );
    const byEntry = groupLines(lines);
    return {
      items: page.rows.map((row) =>
        this.toResponse(row, byEntry.get(row.id) ?? []),
      ),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Calcule la balance du plan validé de l'organisation courante.
   *
   * Les lignes de compte sans mouvement sont conservées si le dépôt les
   * retourne. Les totaux sont additionnés comme centimes entiers avec `BigInt`
   * pour ne pas introduire d'erreur d'arrondi.
   *
   * @param ctx Contexte authentifié dont l'organisation est la portée.
   * @param query Dates inclusives facultatives.
   * @returns Balance par compte, devise, bornes et totaux de contrôle.
   * @throws ConflictException si aucun plan validé n'est affecté.
   */
  async trialBalance(
    ctx: RequestContext,
    query: TrialBalanceQuery,
  ): Promise<TrialBalanceResponse> {
    const organizationId = this.organizationId(ctx);
    const result = await this.repo.trialBalance(ctx, organizationId, query);
    if (!result) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Plan comptable requis',
        status: 409,
        detail:
          'Sélectionnez un plan comptable validé avant de consulter la balance.',
        code: 'account_plans.organization_plan_required',
      });
    }

    return {
      organizationId,
      planId: result.planId,
      currency: result.baseCurrency,
      from: query.from ?? null,
      to: query.to ?? null,
      accounts: result.accounts.map((row) => ({
        accountId: row.id,
        number: row.number,
        label: row.label,
        debit: row.debit,
        credit: row.credit,
        balance: row.balance,
      })),
      totals: {
        debit: sumMoney(result.accounts.map((row) => row.debit)),
        credit: sumMoney(result.accounts.map((row) => row.credit)),
        balance: sumMoney(result.accounts.map((row) => row.balance)),
      },
    };
  }

  /**
   * Charge une écriture et ses lignes dans la portée du tenant courant.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID de l'écriture recherchée.
   * @returns Contrat HTTP de l'écriture complète.
   * @throws NotFoundException si l'écriture n'existe pas dans l'organisation.
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<JournalEntryResponse> {
    const organizationId = this.organizationId(ctx);
    const row = await this.repo.findById(ctx, organizationId, id);
    if (!row) throw this.notFound();
    const lines = await this.repo.linesForEntries(ctx, organizationId, [id]);
    return this.toResponse(row, lines);
  }

  /**
   * Crée un brouillon manuel et convertit son résultat vers le contrat HTTP.
   *
   * @param ctx Contexte utilisateur/organisation pour l'insertion et l'audit.
   * @param input Corps validé du brouillon et de ses lignes.
   * @returns Écriture persistée au statut brouillon avec ses lignes.
   */
  async create(
    ctx: RequestContext,
    input: CreateJournalEntryDto,
  ): Promise<JournalEntryResponse> {
    const userId = this.userId(ctx);
    const { entry, lines } = await this.repo.createDraft(
      ctx,
      this.organizationId(ctx),
      userId,
      ctx.correlationId,
      input,
    );
    return this.toResponse(entry, lines);
  }

  /**
   * Délègue la comptabilisation puis relit la représentation persistée.
   *
   * @param ctx Contexte authentifié de l'opérateur.
   * @param id UUID de l'écriture à comptabiliser.
   * @returns Écriture après transition, incluant ses lignes.
   */
  async post(ctx: RequestContext, id: string): Promise<JournalEntryResponse> {
    await this.postUseCase.execute(ctx, { journalEntryId: id });
    return this.findById(ctx, id);
  }

  /**
   * Délègue l'extourne et retourne l'écriture de contrepassation créée.
   *
   * @param ctx Contexte authentifié de l'opérateur.
   * @param id UUID de l'écriture originale.
   * @param input Date comptable et justification validées.
   * @returns Écriture d'extourne postée avec ses lignes.
   */
  async reverse(
    ctx: RequestContext,
    id: string,
    input: ReverseJournalEntryDto,
  ): Promise<JournalEntryResponse> {
    const result = await this.reverseUseCase.execute(ctx, {
      journalEntryId: id,
      reversalDate: input.reversalDate,
      reason: input.reason,
    });
    return this.findById(ctx, result.id);
  }

  /**
   * Supprime un brouillon manuel ou expose la raison du refus.
   *
   * Une suppression réussie ne renvoie aucun contenu. Si le dépôt ne supprime
   * rien, le service distingue une ressource absente d'une ressource existante
   * mais non supprimable.
   *
   * @param ctx Contexte authentifié de l'opération.
   * @param id UUID du brouillon candidat.
   * @returns Une promesse résolue sans valeur après suppression.
   * @throws NotFoundException si la ressource est absente/hors tenant.
   * @throws ConflictException si l'écriture existe mais n'est pas supprimable.
   */
  async deleteDraft(ctx: RequestContext, id: string): Promise<void> {
    const organizationId = this.organizationId(ctx);
    if (
      await this.repo.deleteDraft(
        ctx,
        organizationId,
        this.userId(ctx),
        ctx.correlationId,
        id,
      )
    ) {
      return;
    }
    const current = await this.repo.findById(ctx, organizationId, id);
    if (!current) throw this.notFound();
    throw new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Suppression impossible',
      status: 409,
      detail:
        'Seul un brouillon créé manuellement peut être supprimé. Les écritures postées sont immuables.',
      code: 'journal_entries.not_deletable',
    });
  }

  /**
   * Extrait l'identifiant de l'organisation garantissant le cloisonnement.
   *
   * @param ctx Contexte de requête fourni par les guards.
   * @returns UUID de l'organisation courante.
   * @throws InternalServerErrorException si un guard a laissé passer un
   * contexte sans organisation.
   */
  private organizationId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'JournalEntriesService : organizationId manquant malgré le guard.',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Extrait l'utilisateur à qui attribuer une mutation/audit.
   *
   * @param ctx Contexte de requête fourni par les guards.
   * @returns UUID de l'utilisateur authentifié.
   * @throws InternalServerErrorException si l'identité manque après guards.
   */
  private userId(ctx: RequestContext): string {
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'JournalEntriesService : userId manquant malgré le guard.',
      );
    }
    return ctx.userId;
  }

  /**
   * Convertit une ligne SQL et ses lignes de grand livre en réponse HTTP.
   *
   * Les dates sont sérialisées en ISO-8601; les valeurs facultatives restent
   * explicitement nulles et chaque champ de ligne est copié sans arrondi.
   *
   * @param row Ligne principale normalisée par le dépôt.
   * @param lines Lignes comptables déjà filtrées pour cette écriture.
   * @returns Objet complet conforme au DTO `JournalEntryResponse`.
   */
  private toResponse(
    row: JournalEntriesRow,
    lines: JournalLinesRow[],
  ): JournalEntryResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      journalId: row.journalId,
      entryDate: row.entryDate,
      reference: row.reference,
      description: row.description,
      status: row.status,
      journalKind: row.journalKind,
      currency: row.currency,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      postedAt: row.postedAt?.toISOString() ?? null,
      postedBy: row.postedBy,
      reversalEntryId: row.reversalEntryId,
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      lines: lines.map((line) => ({
        id: line.id,
        organizationId: line.organizationId,
        journalEntryId: line.journalEntryId,
        lineNo: line.lineNo,
        ledgerAccountId: line.ledgerAccountId,
        accountNumber: line.accountNumber,
        accountLabel: line.accountLabel,
        debit: line.debit,
        credit: line.credit,
        description: line.description,
        partyId: line.partyId,
        originalCurrency: line.originalCurrency,
        originalAmount: line.originalAmount,
        exchangeRate: line.exchangeRate,
      })),
    };
  }

  /**
   * Construit l'erreur uniforme d'une écriture hors de la portée visible.
   *
   * @returns Erreur HTTP 404, sans révéler l'existence dans un autre tenant.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Écriture de journal introuvable',
      status: 404,
      detail:
        'Aucune écriture de journal ne correspond à cet identifiant dans cette organisation.',
      code: 'journal_entries.not_found',
    });
  }
}

/**
 * Regroupe des lignes SQL par UUID d'écriture tout en préservant leur ordre
 * d'entrée, qui est celui déterminé par le dépôt.
 *
 * @param lines Lignes pouvant appartenir à plusieurs écritures.
 * @returns Index de lignes par UUID de `journalEntryId`.
 */
function groupLines(lines: JournalLinesRow[]): Map<string, JournalLinesRow[]> {
  const grouped = new Map<string, JournalLinesRow[]>();
  for (const line of lines) {
    const entryLines = grouped.get(line.journalEntryId) ?? [];
    entryLines.push(line);
    grouped.set(line.journalEntryId, entryLines);
  }
  return grouped;
}

/**
 * Additionne des montants décimaux monétaires sans flottants.
 *
 * Chaque valeur est convertie en centimes entiers; le résultat est réémis
 * avec exactement deux décimales et son signe initial. Les valeurs d'entrée
 * proviennent des colonnes `numeric` formatées en texte par le dépôt.
 *
 * @param values Montants décimaux signés sous forme de chaînes.
 * @returns Somme canonique avec deux décimales, par exemple `"12.30"`.
 */
function sumMoney(values: string[]): string {
  const cents = values.reduce((total, value) => {
    const negative = value.startsWith('-');
    const [whole = '0', fraction = ''] = (
      negative ? value.slice(1) : value
    ).split('.');
    const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
    return total + (negative ? -amount : amount);
  }, 0n);
  const absolute = cents < 0n ? -cents : cents;
  const formatted = `${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
  return cents < 0n ? `-${formatted}` : formatted;
}
