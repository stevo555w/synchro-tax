/**
 * Contrôleur HTTP de configuration des journaux comptables d'une organisation.
 *
 * Routes exposées (préfixe API global `/v1`) :
 *   - `GET /v1/ledger/journals` : liste keyset avec filtre par type/activité;
 *   - `GET /v1/ledger/journals/:id` : détail tenant-scoped;
 *   - `POST /v1/ledger/journals` : création d'un journal;
 *   - `PATCH /v1/ledger/journals/:id` : mise à jour partielle;
 *   - `DELETE /v1/ledger/journals/:id` : suppression uniquement si vide.
 *
 * Permissions :
 *   - lecture et détail : `LEDGER_PERMISSIONS.ACCOUNTING_READ`;
 *   - mutations : `LEDGER_PERMISSIONS.ACCOUNTING_WRITE`.
 * Les permissions sont attachées via `RequirePermission`; la vérification
 * d'autorisation effective demeure de la responsabilité du guard global.
 *
 * Portée et règles :
 *   - toutes les opérations utilisent l'organisation extraite de
 *     `CurrentContext`, sans accepter un tenant du corps ou de la query;
 *   - un plan comptable validé est requis avant toute mutation;
 *   - le type d'un journal déjà utilisé par une écriture est immuable;
 *   - un journal contenant des écritures ne peut pas être supprimé;
 *   - les mutations sont idempotentes via l'en-tête `Idempotency-Key` exigé
 *     par l'intercepteur global.
 *
 * Corps, query schemas, types et classes Swagger sont centralisés dans
 * `journals.dto.ts`. Le contrôleur ne contient que le binding HTTP, pipes,
 * validation d'UUID et délégation au service.
 *
 * Dépend de `JournalsService`, `CurrentContext`, `RequirePermission`,
 * `ZodValidationPipe`, `ParseUUIDPipe` et `LEDGER_PERMISSIONS`.
 *
 * Ressources DB touchées indirectement : `journals`, `organizations`,
 * `account_plans`, `journal_entries`, `audit_events`.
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
  Patch,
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
  CreateJournalRequest,
  CreateJournalSchema,
  JournalResponse,
  ListJournalsQueryDto,
  ListJournalsQuerySchema,
  ListJournalsResponse,
  UpdateJournalRequest,
  UpdateJournalSchema,
  type CreateJournalDto,
  type ListJournalsQuery,
  type UpdateJournalDto,
} from './journals.dto';
import { JournalsService } from './journals.service';

/**
 * Endpoints organisationnels de lecture et de configuration des journaux.
 *
 * L'orchestration et les règles de plan, immutabilité et audit sont déléguées
 * à `JournalsService`.
 */
@ApiTags('ledger/journals')
@ApiCookieAuth('sessionCookie')
@Controller('ledger/journals')
export class JournalsController {
  /**
   * Construit le contrôleur avec le service de configuration des journaux.
   *
   * @param service Service applicatif des journaux de l'organisation.
   */
  constructor(private readonly service: JournalsService) {}

  /**
   * Retourne une page de journaux de l'organisation courante.
   *
   * @param ctx Contexte authentifié et tenant actif.
   * @param query Pagination keyset et filtres stricts déjà validés.
   * @returns Journaux de la page et curseur de continuation éventuel.
   */
  @Get()
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Lister les journaux comptables',
    description:
      'Liste les journaux de l’organisation courante, triés par code, avec filtres facultatifs par type et état actif ainsi qu’une pagination keyset.',
  })
  @ApiQuery({ type: ListJournalsQueryDto })
  @ApiResponse({ status: 200, type: ListJournalsResponse })
  @ApiResponse({ status: 400, description: 'Filtres ou curseur invalides' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListJournalsQuerySchema))
    query: ListJournalsQuery,
  ): Promise<ListJournalsResponse> {
    return this.service.list(ctx, query);
  }

  /**
   * Consulte un journal au sein de l'organisation courante.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du journal.
   * @returns Journal et paramètres de configuration.
   * @throws NotFoundException si l'identifiant est absent ou hors organisation.
   */
  @Get(':id')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_READ)
  @ApiOperation({
    summary: 'Consulter un journal',
    description:
      'Retourne le journal uniquement s’il appartient à l’organisation courante; un identifiant externe est traité comme introuvable.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du journal.' })
  @ApiResponse({ status: 200, type: JournalResponse })
  @ApiResponse({ status: 400, description: 'UUID invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({ status: 404, description: 'Journal absent de l’organisation' })
  findById(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<JournalResponse> {
    return this.service.findById(ctx, id);
  }

  /**
   * Crée un journal après vérification de l'existence d'un plan validé.
   *
   * @param ctx Contexte authentifié de l'organisation créatrice.
   * @param body Code, libellé et type validés par le schéma strict.
   * @returns Journal créé et audit best-effort associé.
   */
  @Post()
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Créer un journal comptable',
    description:
      'Crée un journal propre à l’organisation après vérification d’un plan comptable validé. Le code doit être unique dans cette organisation.',
  })
  @ApiBody({ type: CreateJournalRequest })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 201, type: JournalResponse })
  @ApiResponse({ status: 400, description: 'Corps de création invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({ status: 409, description: 'Plan requis ou code déjà utilisé' })
  create(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(CreateJournalSchema)) body: CreateJournalDto,
  ): Promise<JournalResponse> {
    return this.service.create(ctx, body);
  }

  /**
   * Modifie partiellement un journal de l'organisation courante.
   *
   * Le repository refuse un changement de type si une écriture référence déjà
   * le journal; les autres champs modifiables suivent le schéma DTO.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du journal à modifier.
   * @param body Au moins un champ strictement validé à modifier.
   * @returns Journal mis à jour.
   */
  @Patch(':id')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @ApiOperation({
    summary: 'Modifier un journal comptable',
    description:
      'Met à jour les champs fournis. Le type fonctionnel ne peut pas changer après la première écriture; l’activation peut toutefois être modifiée.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du journal.' })
  @ApiBody({ type: UpdateJournalRequest })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 200, type: JournalResponse })
  @ApiResponse({ status: 400, description: 'UUID ou corps invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({ status: 404, description: 'Journal absent de l’organisation' })
  @ApiResponse({
    status: 409,
    description: 'Type immuable après première écriture',
  })
  update(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateJournalSchema)) body: UpdateJournalDto,
  ): Promise<JournalResponse> {
    return this.service.update(ctx, id, body);
  }

  /**
   * Supprime un journal organisationnel qui n'a aucune écriture liée.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du journal candidat.
   * @returns Promesse résolue sans contenu (HTTP 204).
   * @throws NotFoundException si le journal est absent/hors tenant.
   * @throws ConflictException si des écritures utilisent encore le journal.
   */
  @Delete(':id')
  @RequirePermission(LEDGER_PERMISSIONS.ACCOUNTING_WRITE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Supprimer un journal vide' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID du journal.' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiResponse({ status: 204, description: 'Journal supprimé' })
  @ApiResponse({ status: 409, description: 'Journal déjà référencé' })
  @ApiResponse({ status: 400, description: 'UUID invalide' })
  @ApiResponse({ status: 401, description: 'Session absente ou expirée' })
  @ApiResponse({ status: 403, description: 'Permission comptable absente' })
  @ApiResponse({ status: 404, description: 'Journal absent de l’organisation' })
  async delete(
    @CurrentContext() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.service.delete(ctx, id);
  }
}
