/**
 * Contrôleur HTTP des écritures du grand livre et de la balance générale.
 *
 * Routes exposées (préfixe global API `/v1`) :
 *
 * | Verbe  | Route                                      | Permission               | Rôle |
 * |--------|--------------------------------------------|--------------------------|------|
 * | GET    | `/v1/ledger/journals/entries`              | `accounting.read`        | Liste keyset des écritures et de leurs lignes. |
 * | GET    | `/v1/ledger/journals/entries/:id`           | `accounting.read`        | Détail complet d'une écriture. |
 * | POST   | `/v1/ledger/journals/entries`              | `accounting.write`       | Crée un brouillon manuel avec ses lignes. |
 * | POST   | `/v1/ledger/journals/entries/:id/post`      | `accounting.validate`    | Comptabilise un brouillon. |
 * | POST   | `/v1/ledger/journals/entries/:id/reverse`   | `accounting.validate`    | Crée et poste l'extourne d'une écriture manuelle. |
 * | DELETE | `/v1/ledger/journals/entries/:id`           | `accounting.write`       | Supprime un brouillon manuel non posté. |
 * | GET    | `/v1/ledger/trial-balance`                  | `accounting.read`        | Calcule la balance du plan sélectionné. |
 *
 * Portée et identité :
 *   - toutes les opérations de journal sont limitées à l'organisation
 *     établie par les guards et `CurrentContext`; aucun `organizationId`
 *     n'est accepté dans le chemin ou le corps;
 *   - les mutations d'écritures ne reçoivent que l'identifiant de ressource
 *     et les données fonctionnelles; l'intercepteur global exige
 *     `Idempotency-Key`;
 *   - les permissions utilisent le catalogue central `LEDGER_PERMISSIONS`;
 *     le contrôleur ne remplace ni les guards de session/organisation ni les
 *     règles transactionnelles du dépôt.
 *
 * Cycle comptable :
 *   - la création manuelle ne fait qu'insérer un brouillon et ses lignes;
 *   - la comptabilisation vérifie l'équilibre, la période, le plan et les
 *     comptes, puis rend l'écriture immuable;
 *   - l'extourne crée et poste des lignes opposées dans la même transaction;
 *   - les écritures issues d'un flux métier se corrigent dans leur workflow
 *     propriétaire et ne sont pas supprimées/extournées par ces routes;
 *   - la balance agrège seulement les mouvements postés ou extournés du plan
 *     de l'organisation et traite `from`/`to` comme des bornes inclusives.
 *
 * Validation et documentation :
 *   - les query strings et corps utilisent les schémas Zod stricts du DTO;
 *   - les UUID sont validés avec `ParseUUIDPipe`;
 *   - Swagger expose les routes, les permissions attendues, les corps,
 *     réponses et principaux conflits métier;
 *   - aucune requête SQL ni règle de débit/crédit n'est implémentée ici.
 *
 * Dépend de :
 *   - `JournalEntriesService` pour l'orchestration et le mapping HTTP;
 *   - `journal-entries.dto.ts` pour les contrats d'écriture;
 *   - `trial-balance.dto.ts` pour le contrat de balance;
 *   - `LEDGER_PERMISSIONS`, `CurrentContext`, `RequirePermission` et
 *     `ZodValidationPipe`.
 *
 * Ressources DB touchées indirectement :
 *   `journal_entries`, `journal_lines`, `journals`, `accounting_periods`,
 *   `ledger_accounts`, `account_plans`, `organizations`, `audit_events`.
 *
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiHeader,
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
  CreateJournalEntryRequest,
  CreateJournalEntrySchema,
  JournalEntryResponse,
  ListJournalEntriesQueryDto,
  ListJournalEntriesQuerySchema,
  ListJournalEntriesResponse,
  ReverseJournalEntryRequest,
  ReverseJournalEntrySchema,
  type CreateJournalEntryDto,
  type ListJournalEntriesQuery,
  type ReverseJournalEntryDto,
} from './journal-entries.dto';
import { JournalEntriesService } from './journal-entries.service';
import {
  TrialBalanceQueryDto,
  TrialBalanceQuerySchema,
  TrialBalanceResponseDto,
  type TrialBalanceQuery,
} from './trial-balance.dto';

/**
 * Endpoints organisationnels de création, consultation et transition des
 * écritures comptables du grand livre.
 *
 * Les opérations de posting et d'extourne sont déléguées au service et aux
 * use cases afin de conserver leurs transactions et audits atomiques.
 */
@ApiTags('ledger/journals/entries')
@ApiCookieAuth('sessionCookie')
@Controller('ledger')
export class JournalEntriesController {
  /**
   * Construit le contrôleur avec le service d'écritures et de balance.
   *
   * @param service Service applicatif des écritures du grand livre.
   */
  constructor(private readonly service: JournalEntriesService) {}

  /**
   * Liste les écritures de l'organisation courante avec leurs lignes.
   *
   * Les filtres disponibles comprennent statut, journal et intervalle de
   * dates; `limit` et le curseur contrôlent la pagination keyset.
   *
   * @param ctx Contexte authentifié, incluant l'organisation courante.
   * @param query Filtres stricts validés et normalisés par le schéma Zod.
   * @returns Une page d'écritures et le curseur de continuation éventuel.
   */
  @Get('journals/entries')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Lister les écritures de journal',
    description:
      'Retourne les écritures de l’organisation courante, chacune accompagnée de ses lignes. Les filtres facultatifs couvrent le statut, le journal et les dates; la pagination utilise limit et un curseur opaque.',
  })
  @ApiQuery({ type: ListJournalEntriesQueryDto })
  @ApiResponse({ status: 200, type: ListJournalEntriesResponse })
  @ApiResponse({ status: 400, description: 'Filtres ou curseur invalides' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListJournalEntriesQuerySchema))
    query: ListJournalEntriesQuery,
  ): Promise<ListJournalEntriesResponse> {
    return this.service.list(ctx, query);
  }

  /**
   * Consulte une écriture et toutes ses lignes dans l'organisation courante.
   *
   * @param ctx Contexte authentifié et tenant courant.
   * @param id UUID de l'écriture de journal.
   * @returns L'écriture et ses lignes immuables.
   * @throws NotFoundException si l'identifiant est absent ou hors organisation.
   */
  @Get('journals/entries/:id')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Consulter une écriture et ses lignes',
    description:
      'Retourne les métadonnées de l’écriture de journal et ses lignes classées par numéro. Une écriture appartenant à une autre organisation est présentée comme introuvable.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de l’écriture.' })
  @ApiResponse({ status: 200, type: JournalEntryResponse })
  @ApiResponse({ status: 400, description: 'UUID invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({ status: 404, description: 'Écriture introuvable' })
  findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<JournalEntryResponse> {
    return this.service.findById(ctx, id);
  }

  /**
   * Crée un brouillon manuel et insère toutes ses lignes dans une transaction.
   *
   * Chaque ligne doit porter un débit ou un crédit, pas les deux; les comptes
   * doivent être actifs, imputables et appartenir au plan sélectionné.
   * L'équilibre global et la période ouverte sont vérifiés lors du posting.
   *
   * @param ctx Contexte de l'utilisateur et de l'organisation créatrice.
   * @param body Journal, date, libellé et lignes du brouillon.
   * @returns Écriture nouvellement créée avec ses lignes.
   */
  @Post('journals/entries')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Créer un brouillon d’écriture manuelle',
    description:
      'Crée l’écriture et ses lignes atomiquement au statut brouillon. Chaque ligne doit contenir un débit ou un crédit non nul, jamais les deux. Le posting ultérieur vérifie l’équilibre, la période ouverte et la disponibilité des comptes.',
  })
  @ApiBody({ type: CreateJournalEntryRequest })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé requise pour dédupliquer la création du brouillon.',
  })
  @ApiResponse({ status: 201, type: JournalEntryResponse })
  @ApiResponse({
    status: 400,
    description: 'Corps ou ligne de journal invalide',
  })
  @ApiResponse({
    status: 409,
    description: 'Plan requis, journal indisponible ou compte non imputable',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateJournalEntrySchema))
    body: CreateJournalEntryDto,
  ): Promise<JournalEntryResponse> {
    return this.service.create(ctx, body);
  }

  /**
   * Comptabilise le brouillon indiqué et le rend immuable.
   *
   * Le use case valide la période ouverte, l'équilibre débit/crédit et la
   * portée des comptes; le dépôt effectue la transition et son audit dans une
   * transaction. L'état final est relu pour produire la réponse.
   *
   * @param ctx Contexte authentifié de l'opérateur validateur.
   * @param id UUID du brouillon à comptabiliser.
   * @returns Écriture après posting, avec ses lignes.
   */
  @Post('journals/entries/:id/post')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_VALIDATE)
  @ApiOperation({
    summary: 'Comptabiliser un brouillon',
    description:
      'Poste atomiquement les écritures équilibrées dans une période ouverte; l’écriture devient immuable.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du brouillon.' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé de déduplication requise pour la transition de posting.',
  })
  @ApiResponse({ status: 201, type: JournalEntryResponse })
  @ApiResponse({
    status: 409,
    description: 'État, période, comptes ou équilibre invalide',
  })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission de validation absente' })
  @ApiResponse({ status: 404, description: 'Écriture introuvable' })
  post(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<JournalEntryResponse> {
    return this.service.post(ctx, id);
  }

  /**
   * Crée et poste la contrepassation d'une écriture manuelle admissible.
   *
   * L'opération copie les lignes en inversant débit et crédit, marque
   * l'originale extournée et audite l'action dans une transaction unique.
   * Les écritures provenant d'un flux métier doivent être corrigées par ce
   * flux, non par cette route.
   *
   * @param ctx Contexte authentifié de l'opérateur validateur.
   * @param id UUID de l'écriture postée à extourner.
   * @param body Date de contrepassation et motif obligatoire.
   * @returns Écriture d'extourne postée et ses lignes.
   */
  @Post('journals/entries/:id/reverse')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_VALIDATE)
  @ApiOperation({
    summary: 'Extourner une écriture postée',
    description:
      'Crée et poste la contrepassation, puis marque l’écriture originale comme extournée. Les écritures sources métier utilisent leur flux de correction.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID de l’écriture manuelle à extourner.',
  })
  @ApiBody({ type: ReverseJournalEntryRequest })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé requise pour dédupliquer la création de l’extourne.',
  })
  @ApiResponse({ status: 201, type: JournalEntryResponse })
  @ApiResponse({
    status: 400,
    description: 'UUID ou corps d’extourne invalide',
  })
  @ApiResponse({ status: 409, description: 'Écriture non extournable' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission de validation absente' })
  @ApiResponse({ status: 404, description: 'Écriture introuvable' })
  reverse(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ReverseJournalEntrySchema))
    body: ReverseJournalEntryDto,
  ): Promise<JournalEntryResponse> {
    return this.service.reverse(ctx, id, body);
  }

  /**
   * Supprime un brouillon manuel non posté et sans source métier.
   *
   * La suppression est auditée dans la transaction du dépôt; les écritures
   * postées, extournées ou créées par un flux métier restent conservées.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @param id UUID de l'écriture brouillon.
   * @returns Aucun contenu après suppression (`204`).
   */
  @Delete('journals/entries/:id')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un brouillon manuel',
    description:
      'Supprime uniquement un brouillon saisi manuellement; les écritures postées ou reliées à une source métier restent protégées.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du brouillon.' })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'Clé requise pour dédupliquer la suppression.',
  })
  @ApiResponse({ status: 204, description: 'Brouillon supprimé' })
  @ApiResponse({ status: 400, description: 'UUID invalide' })
  @ApiResponse({ status: 409, description: 'Écriture déjà postée ou métier' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({ status: 404, description: 'Écriture introuvable' })
  async deleteDraft(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.deleteDraft(ctx, id);
  }

  /**
   * Retourne la balance cumulée du plan validé affecté à l'organisation.
   *
   * Les bornes `from` et `to`, lorsqu'elles sont fournies, incluent leurs
   * dates respectives. Chaque compte expose ses mouvements débit/crédit et
   * son solde signé; les totaux de la réponse sont calculés en centimes
   * exacts, sans addition flottante JavaScript.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @param query Dates inclusives facultatives de la balance.
   * @returns Balance par compte, devise de base et totaux de contrôle.
   */
  @Get('trial-balance')
  @ApiTags('ledger/trial-balance')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Consulter la balance générale du plan comptable courant',
    description:
      'Agrège les écritures postées et extournées du plan sélectionné, en devise de base. Les dates sont inclusives.',
  })
  @ApiQuery({ type: TrialBalanceQueryDto })
  @ApiResponse({ status: 400, description: 'Période ou dates invalides' })
  @ApiResponse({ status: 200, type: TrialBalanceResponseDto })
  @ApiResponse({ status: 409, description: 'Plan comptable non sélectionné' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  getTrialBalance(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(TrialBalanceQuerySchema))
    query: TrialBalanceQuery,
  ): Promise<TrialBalanceResponseDto> {
    return this.service.trialBalance(ctx, query);
  }
}
