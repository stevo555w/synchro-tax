/**
 * Rôle : endpoints des preuves d'horodatage qualifié d'un document.
 *
 * Routes exposées :
 *
 * | Verbe | Route | Permission | Résultat |
 * |---|---|---|---|
 * | GET | `/v1/documents/:documentId/timestamps` | `documents.read` | Page des preuves immuables |
 * | POST | `/v1/documents/:documentId/timestamps` | `documents.write` | Nouvelle preuve TSA |
 * | POST | `/v1/documents/:documentId/timestamps/:timestampId/verify` | `documents.read` | Vérification cryptographique, première date enregistrée |
 *
 * L'organisation vient exclusivement de `@CurrentContext()`. Les mutations
 * exigent `Idempotency-Key`; vérification n'altère que `verified_at` si elle
 * n'a jamais été définie. Aucun endpoint UPDATE/DELETE de preuve n'existe.
 *
 * Dépend de :
 *   - `DocumentTimestampsService`;
 *   - guards session, organisation et RBAC;
 *   - Zod, `CurrentContext` et `IdempotencyInterceptor` global.
 *
 * Ressources DB touchées : `documents`, `document_timestamps`.
 * Triggers SQL : `document_timestamps_guard`, FK composite et contrainte
 * d'unicité `(document_id, authority, stamped_at)`.
 * Migration d'origine : `0016_declarations_advanced`.
 *
 * @module features/documents/document-timestamps/document-timestamps.controller
 */

import {
  BadRequestException,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { CurrentContext } from '../../../common/decorators/current-context.decorator';
import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import { OrganizationGuard } from '../../../common/guards/organization.guard';
import { PermissionsGuard } from '../../../common/guards/permissions.guard';
import { SessionGuard } from '../../../common/guards/session.guard';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe';
import { DOCUMENTS_PERMISSIONS } from '../documents.permissions';
import { ListDocumentTimestampsQuerySchema } from './document-timestamps.dto';
import type { ListDocumentTimestampsQuery } from './document-timestamps.dto';
import { DocumentTimestampsService } from './document-timestamps.service';

/** Contrôleur utilisateur des preuves TSA. */
@ApiTags('documents/timestamps')
@ApiCookieAuth('sessionCookie')
@Controller('documents/:documentId/timestamps')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class DocumentTimestampsController {
  /**
   * Injecte le service d'horodatage.
   *
   * @param service Service métier du sous-module.
   */
  constructor(private readonly service: DocumentTimestampsService) {}

  /**
   * Liste les preuves TSA du document.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document parent.
   * @param query Pagination keyset.
   * @returns Page de preuves avec jetons base64.
   */
  @Get()
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_READ)
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiOperation({ summary: 'Lister les preuves d’horodatage d’un document' })
  @ApiResponse({ status: 200, description: 'Page de preuves TSA.' })
  @ApiResponse({ status: 404, description: 'Document introuvable.' })
  list(
    @CurrentContext() ctx: RequestContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Query(new ZodValidationPipe(ListDocumentTimestampsQuerySchema))
    query: ListDocumentTimestampsQuery,
  ) {
    return this.service.list(ctx, documentId, query);
  }

  /**
   * Demande un horodatage qualifié pour le SHA-256 du document sain.
   *
   * @param ctx Contexte tenant et trace.
   * @param documentId UUID de la pièce.
   * @param idempotencyKey Clé stable exigée pour la mutation.
   * @returns Preuve TSA enregistrée.
   */
  @Post()
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_WRITE)
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Demander un nouvel horodatage qualifié',
    description:
      'Le document doit être actif et marqué clean. Le fichier ne quitte pas le stockage; seul son SHA-256 est envoyé au service TSA.',
  })
  @ApiResponse({ status: 201, description: 'Preuve TSA créée.' })
  @ApiResponse({ status: 409, description: 'Document non analysé.' })
  @ApiResponse({ status: 502, description: 'Service TSA indisponible.' })
  create(
    @CurrentContext() ctx: RequestContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency-Key est obligatoire.');
    }
    return this.service.create(ctx, documentId, idempotencyKey);
  }

  /**
   * Vérifie le jeton et note la première vérification si elle est valide.
   *
   * @param ctx Contexte tenant et trace.
   * @param documentId UUID du document parent.
   * @param timestampId UUID de la preuve à vérifier.
   * @param idempotencyKey Clé stable exigée par l'intercepteur global.
   * @returns Résultat positif et date vérifiée.
   */
  @Post(':timestampId/verify')
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_READ)
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiParam({ name: 'timestampId', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Vérifier cryptographiquement une preuve TSA',
    description:
      'Enregistre `verified_at` uniquement lors de la première vérification réussie.',
  })
  @ApiResponse({ status: 201, description: 'Jeton vérifié.' })
  @ApiResponse({
    status: 422,
    description: 'Jeton invalide auprès de l’autorité.',
  })
  @ApiResponse({ status: 404, description: 'Document ou preuve introuvable.' })
  verify(
    @CurrentContext() ctx: RequestContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Param('timestampId', ParseUUIDPipe) timestampId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
  ) {
    if (!idempotencyKey) {
      throw new BadRequestException('Idempotency-Key est obligatoire.');
    }
    return this.service.verify(ctx, documentId, timestampId, idempotencyKey);
  }
}
