/**
 * Contrôleur HTTP de consultation paginée des lignes de journal.
 *
 * Routes organisationnelles en lecture seule :
 *   - `GET /v1/ledger/journals/lines` : parcours des lignes de l'organisation
 *     avec un filtre facultatif par écriture;
 *   - `GET /v1/ledger/journals/entries/:journalEntryId/lines` : parcours
 *     imbriqué des lignes d'une écriture après vérification de son existence
 *     dans l'organisation courante.
 *
 * Les deux routes requièrent `accounting.read`. Le tenant n'est jamais fourni
 * dans une query string : `CurrentContext` l'établit et le service le
 * transmet au dépôt. La pagination utilise un curseur keyset et une limite
 * de 1 à 200 éléments, 50 par défaut.
 *
 * Les contrats de query, leurs types, les classes Swagger et leurs règles
 * Zod appartiennent exclusivement à `journal-lines.dto.ts`. Ce contrôleur
 * orchestre le transport seulement; il ne définit aucun schéma, interface ou
 * classe DTO locale.
 *
 * L'appel direct des handlers dans la spécification unitaire ne simule pas
 * l'exécution des guards globaux ni des pipes Nest; ces responsabilités sont
 * documentées et testées séparément.
 *
 * Dépend de `JournalLinesService`, `CurrentContext`, `RequirePermission`,
 * `ZodValidationPipe`, `ParseUUIDPipe` et des contrats DTO du module.
 *
 * Ressources DB lues indirectement : `journal_lines`, `journal_entries` et
 * `ledger_accounts`. Aucune mutation n'est exposée.
 */
import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { LEDGER_PERMISSIONS } from '../ledger.permissions';
import {
  ListJournalLinesForEntryQueryDto,
  ListJournalLinesForEntryQuerySchema,
  ListJournalLinesQuerySchema,
  ListJournalLinesQueryDto,
  ListJournalLinesResponse,
  type ListJournalLinesQuery,
  type ListJournalLinesForEntryQuery,
} from './journal-lines.dto';
import { JournalLinesService } from './journal-lines.service';

/**
 * Handlers de lecture des lignes immuables du grand livre.
 *
 * Les schémas de validation et classes de documentation sont importés du
 * module DTO, avec un contrat adapté à chaque route.
 */
@ApiTags('ledger/journals/lines')
@ApiCookieAuth('sessionCookie')
@Controller('ledger')
export class JournalLinesController {
  /**
   * Construit le contrôleur avec le service tenant-scoped des lignes.
   *
   * @param service Service applicatif de lecture paginée.
   */
  constructor(private readonly service: JournalLinesService) {}

  /**
   * Parcourt les lignes du grand livre de l'organisation courante.
   *
   * Le filtre `journalEntryId` est facultatif. La combinaison des lignes
   * provenant de plusieurs écritures suit l'ordre keyset du dépôt.
   *
   * @param ctx Contexte authentifié, incluant l'organisation active.
   * @param query Limite, curseur et éventuel filtre d'écriture.
   * @returns Page de lignes et curseur de continuation éventuel.
   */
  @Get('journals/lines')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Lister les lignes de journal de l’organisation',
    description:
      'Retourne les lignes comptables de l’organisation courante. Un filtre facultatif journalEntryId limite la liste à une écriture; la pagination est basée sur un curseur keyset.',
  })
  @ApiQuery({ type: ListJournalLinesQueryDto })
  @ApiResponse({ status: 200, type: ListJournalLinesResponse })
  @ApiResponse({ status: 400, description: 'Filtre ou curseur invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListJournalLinesQuerySchema))
    query: ListJournalLinesQuery,
  ): Promise<ListJournalLinesResponse> {
    return this.service.listForOrganization(ctx, query);
  }

  /**
   * Parcourt les lignes d'une écriture après contrôle tenant-scoped de son existence.
   *
   * L'UUID d'écriture est exclusivement porté par le chemin. Le schéma strict
   * de query de cette route ne permet pas de le répéter dans les paramètres.
   *
   * @param ctx Contexte authentifié, incluant l'organisation active.
   * @param journalEntryId UUID de l'écriture recherchée.
   * @param query Limite et curseur keyset propres à cette écriture.
   * @returns Page de lignes de l'écriture et curseur suivant éventuel.
   */
  @Get('journals/entries/:journalEntryId/lines')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Lister les lignes d’une écriture de journal',
    description:
      'Vérifie que l’écriture existe dans l’organisation courante puis retourne ses lignes par numéro. L’UUID de l’écriture est fourni dans le chemin.',
  })
  @ApiParam({
    name: 'journalEntryId',
    format: 'uuid',
    description: 'UUID de l’écriture parente.',
  })
  @ApiQuery({ type: ListJournalLinesForEntryQueryDto })
  @ApiResponse({ status: 200, type: ListJournalLinesResponse })
  @ApiResponse({ status: 400, description: 'UUID ou curseur invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({ status: 404, description: 'Écriture introuvable' })
  listForEntry(
    @CurrentContext() ctx: RequestContext,
    @Param('journalEntryId', ParseUUIDPipe) journalEntryId: string,
    @Query(new ZodValidationPipe(ListJournalLinesForEntryQuerySchema))
    query: ListJournalLinesForEntryQuery,
  ): Promise<ListJournalLinesResponse> {
    return this.service.listForEntry(
      ctx,
      journalEntryId,
      query.limit,
      query.cursor,
    );
  }
}
