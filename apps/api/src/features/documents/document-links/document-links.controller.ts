/**
 * Rôle : contrôleurs HTTP des rattachements de documents aux ressources
 * métier, sans identifiant d'organisation dans l'URL.
 *
 * Routes exposées :
 *
 * | Verbe | Route | Permission | Résultat |
 * |---|---|---|---|
 * | GET | `/v1/documents/links?targetType=…&targetId=…` | `documents.read` | Page des pièces rattachées à une cible |
 * | POST | `/v1/documents/:documentId/links` | `documents.write` | Lien créé ou lien identique |
 * | DELETE | `/v1/documents/:documentId/links/:linkId` | `documents.write` | Détachement du lien |
 *
 * La route de liste est isolée sur un contrôleur dédié afin que le chemin
 * statique `/documents/links` ne soit pas interprété comme un UUID par
 * `GET /documents/:documentId`.
 *
 * Dépend de :
 *   - `DocumentLinksService`;
 *   - `@CurrentContext`, guards session/organisation/RBAC;
 *   - Zod et l'intercepteur global `Idempotency-Key`.
 *
 * Ressources DB touchées : `document_links`; lecture jointe `documents`.
 * Triggers/contraintes : `document_links_guard`,
 * `document_links_exactly_one_target`, index uniques partiels et FK composites.
 * Migrations d'origine : `0008_payments_links`, `0010_guards_views`.
 *
 * @module features/documents/document-links/document-links.controller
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
  UseGuards,
} from '@nestjs/common';
import {
  ApiBody,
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
import {
  CreateDocumentLinkSchema,
  ListDocumentLinksQuerySchema,
} from './document-links.dto';
import type {
  CreateDocumentLinkDto,
  ListDocumentLinksQuery,
} from './document-links.dto';
import { DocumentLinksService } from './document-links.service';

/** Route de lecture par cible, déclarée avant la route UUID générique. */
@ApiTags('documents/links')
@ApiCookieAuth('sessionCookie')
@Controller('documents/links')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class DocumentLinksController {
  /**
   * Injecte le service d'application des liens.
   *
   * @param service Service métier du sous-module.
   */
  constructor(private readonly service: DocumentLinksService) {}

  /**
   * Liste les pièces d'une cible polymorphe.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param query Type/identifiant de cible et pagination.
   * @returns Page de liens avec résumé des documents.
   */
  @Get()
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_READ)
  @ApiOperation({
    summary: 'Lister les documents d’une ressource métier',
    description:
      'Le targetType et, sauf pour organization_profile, le targetId sont requis.',
  })
  @ApiResponse({ status: 200, description: 'Page des rattachements.' })
  @ApiResponse({ status: 400, description: 'Cible ou curseur invalide.' })
  list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListDocumentLinksQuerySchema))
    query: ListDocumentLinksQuery,
  ) {
    return this.service.list(ctx, query);
  }
}

/** Routes de mutation attachées à un UUID de document. */
@ApiTags('documents/links')
@ApiCookieAuth('sessionCookie')
@Controller('documents/:documentId/links')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class DocumentItemLinksController {
  /**
   * Injecte le service d'application des liens.
   *
   * @param service Service métier du sous-module.
   */
  constructor(private readonly service: DocumentLinksService) {}

  /**
   * Ajoute un lien à une cible unique ou renvoie le lien identique existant.
   *
   * @param ctx Contexte utilisateur/organisation.
   * @param documentId UUID du document parent.
   * @param target Cible discriminée validée par Zod.
   * @returns Le lien idempotent.
   */
  @Post()
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_WRITE)
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiBody({
    schema: {
      oneOf: [
        {
          type: 'object',
          required: ['targetType', 'targetId'],
          additionalProperties: false,
          properties: {
            targetType: { type: 'string', enum: ['accounting_entry'] },
            targetId: { type: 'string', format: 'uuid' },
          },
        },
        {
          type: 'object',
          required: ['targetType', 'targetId'],
          additionalProperties: false,
          properties: {
            targetType: { type: 'string', enum: ['invoice'] },
            targetId: { type: 'string', format: 'uuid' },
          },
        },
        {
          type: 'object',
          required: ['targetType', 'targetId'],
          additionalProperties: false,
          properties: {
            targetType: { type: 'string', enum: ['declaration_case'] },
            targetId: { type: 'string', format: 'uuid' },
          },
        },
        {
          type: 'object',
          required: ['targetType', 'targetId'],
          additionalProperties: false,
          properties: {
            targetType: { type: 'string', enum: ['payment_attempt'] },
            targetId: { type: 'string', format: 'uuid' },
          },
        },
        {
          type: 'object',
          required: ['targetType'],
          additionalProperties: false,
          properties: {
            targetType: { type: 'string', enum: ['organization_profile'] },
          },
        },
      ],
    },
  })
  @ApiOperation({ summary: 'Rattacher un document à une ressource métier' })
  @ApiResponse({ status: 201, description: 'Rattachement créé ou existant.' })
  @ApiResponse({
    status: 422,
    description: 'Document non propre/non rattachable.',
  })
  @ApiResponse({
    status: 409,
    description: 'Contrainte métier ou cible invalide.',
  })
  create(
    @CurrentContext() ctx: RequestContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Body(new ZodValidationPipe(CreateDocumentLinkSchema))
    target: CreateDocumentLinkDto,
  ) {
    return this.service.create(ctx, documentId, target);
  }

  /**
   * Détache le lien sans modifier ni supprimer le document.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID de la pièce parente.
   * @param linkId UUID du rattachement à enlever.
   * @returns Réponse HTTP 204 sans corps.
   */
  @Delete(':linkId')
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_WRITE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiParam({ name: 'linkId', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Détacher un document d’une ressource métier' })
  @ApiResponse({ status: 204, description: 'Rattachement supprimé.' })
  @ApiResponse({ status: 404, description: 'Rattachement introuvable.' })
  delete(
    @CurrentContext() ctx: RequestContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
  ): Promise<void> {
    return this.service.delete(ctx, documentId, linkId);
  }
}
