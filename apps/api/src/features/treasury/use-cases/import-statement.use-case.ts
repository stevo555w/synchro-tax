/**
 * Rôle : orchestration de l'import de relevé bancaire dans Treasury.
 *
 * Le use-case vérifie l'acteur et le compte dans le tenant actif, transmet le
 * relevé au service `document-intelligence`, puis demande au repository de
 * persister le lot et ses propositions. Il ne crée jamais de mouvements
 * comptables : l'application des propositions reste une action séparée.
 *
 * Frontières de responsabilité :
 * - la validation du corps HTTP est faite par `ParseStatementImportSchema`;
 * - le parsing et la validation de la réponse externe appartiennent à
 *   `DocumentIntelligenceClient`;
 * - la transaction de création du lot et des propositions appartient à
 *   `ImportBatchesRepository`;
 * - ce use-case coordonne les dépendances et applique les préconditions
 *   nécessitant à la fois le contexte utilisateur et le compte.
 *
 * La clé d'idempotence est transmise au parseur externe. L'idempotence de la
 * requête HTTP complète est prise en charge par `IdempotencyInterceptor`;
 * le repository de persistance n'a donc pas besoin de recevoir cette clé.
 *
 * Dépendances : `FinancialAccountsRepository`, `DocumentIntelligenceClient`,
 * `ImportBatchesRepository`, `RequestContext` et les DTO Treasury.
 * Ressources DB touchées indirectement : `financial_accounts`,
 * `import_batches`, `import_rows`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentIntelligenceClient } from '../../documents/services/document-intelligence.client';
import { ImportBatchesRepository } from '../import-batches/import-batches.repository';
import { FinancialAccountsRepository } from '../financial-accounts/financial-accounts.repository';
import type { ParseStatementImportResponseDto } from '../statement-import.dto';
import { requireTreasuryContext } from '../treasury.types';
import type { ImportStatementInput } from './import-statement.types';

/**
 * Orchestre l'import d'un relevé sans appliquer automatiquement les écritures.
 *
 * Les étapes sont intentionnellement regroupées, car elles coordonnent deux
 * repositories et un client externe : la devise est lue depuis le compte
 * tenant-scopé avant le parsing, puis le résultat normalisé est persisté par
 * le dépôt des lots. La vérification préalable du compte améliore le retour
 * d'erreur avant l'appel réseau; le repository revérifie ses invariants sous
 * verrou au moment de la persistance.
 */
@Injectable()
export class ImportStatementUseCase {
  /**
   * Construit l'orchestrateur d'import de relevé.
   *
   * @param accounts Repository tenant-aware utilisé pour vérifier l'existence,
   *   la devise et l'état de clôture du compte avant tout appel externe.
   * @param batches Repository responsable de la création atomique du lot et de
   *   ses propositions après parsing.
   * @param documentIntelligence Client qui transmet le relevé au service
   *   externe et valide le résultat du parsing.
   */
  constructor(
    private readonly accounts: FinancialAccountsRepository,
    private readonly batches: ImportBatchesRepository,
    private readonly documentIntelligence: DocumentIntelligenceClient,
  ) {}

  /**
   * Analyse un relevé puis crée un lot de propositions à revoir.
   *
   * L'acteur est vérifié avant tout accès au compte. Le compte doit appartenir
   * à l'organisation active et être ouvert; sa devise est celle transmise au
   * parseur. Après parsing, le dépôt revérifie le compte et persiste le lot et
   * ses lignes dans sa transaction. Le fichier base64 n'est pas enregistré.
   *
   * @param ctx Contexte de requête authentifié. L'organisation active est
   *   nécessaire pour construire le contexte Treasury envoyé aux repositories.
   * @param input Corps validé et métadonnées de corrélation/idempotence.
   * @returns Le DTO du lot créé, le format reconnu, le nombre de propositions
   *   et les avertissements du parseur.
   * @throws UnauthorizedException si aucun acteur authentifié n'est présent.
   * @throws ForbiddenException si aucune organisation active n'est sélectionnée.
   * @throws NotFoundException si le compte est absent de l'organisation active.
   * @throws ConflictException si le compte est clôturé avant ou pendant la
   *   persistance.
   * @throws BadRequestException si le relevé parsé utilise une devise
   *   incompatible avec celle du compte.
   * @throws BadGatewayException si le service externe refuse l'entrée ou
   *   retourne un résultat invalide.
   * @throws ServiceUnavailableException si le service externe est inaccessible
   *   ou temporairement indisponible.
   */
  async execute(
    ctx: RequestContext,
    input: ImportStatementInput,
  ): Promise<ParseStatementImportResponseDto> {
    if (!ctx.userId) throw new UnauthorizedException();
    const scoped = requireTreasuryContext(ctx);
    const account = await this.accounts.findById(
      scoped,
      input.request.financialAccountId,
    );
    if (!account)
      throw new NotFoundException('Compte de trésorerie introuvable.');
    if (account.closedAt) {
      throw new ConflictException(
        'Un relevé ne peut pas être importé dans un compte clôturé.',
      );
    }

    const statement = await this.documentIntelligence.parseStatement({
      contentBase64: input.request.contentBase64,
      filename: input.request.filename,
      mimeType: input.request.mimeType,
      currency: account.currency,
      ...(input.request.dateFormat
        ? { dateFormat: input.request.dateFormat }
        : {}),
      correlationId: input.correlationId,
      idempotencyKey: input.idempotencyKey,
    });
    const batch = await this.batches.createStatementBatch(scoped, {
      financialAccountId: input.request.financialAccountId,
      userId: ctx.userId,
      statement,
    });
    return {
      batch,
      detectedFormat: statement.detectedFormat,
      proposalCount: statement.proposals.length,
      warnings: statement.warnings,
    };
  }
}
