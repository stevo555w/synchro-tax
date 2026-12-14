/**
 * Rôle : façade HTTP organisationnelle des métadonnées et opérations de
 * pièces justificatives. Aucun identifiant d'organisation n'est placé dans
 * l'URL ou le corps : le tenant provient de `@CurrentContext()`.
 *
 * Routes exposées :
 *
 * | Verbe | Route | Permission | Résultat |
 * |---|---|---|---|
 * | GET | `/v1/documents` | `documents.read` | Page keyset des documents actifs |
 * | GET | `/v1/documents/:documentId` | `documents.read` | Métadonnées du document |
 * | POST | `/v1/documents/upload` | `documents.write` | Upload, empreinte SHA-256 et demande de scan |
 * | GET | `/v1/documents/:documentId/download-url` | `documents.read` | URL signée de 300 secondes si scan `clean` |
 * | POST | `/v1/documents/:documentId/extract` | `documents.read` | Propositions OCR d'un document propre |
 * | DELETE | `/v1/documents/:documentId` | `documents.write` | Suppression logique idempotente |
 *
 * Toutes les mutations utilisateurs requièrent `Idempotency-Key` (8–120
 * caractères), validée par l'intercepteur global. L'upload multipart est
 * borné à 10 Mio. Les métadonnées rendues immuables par `documents_guard`
 * ne sont jamais modifiables depuis ce contrôleur.
 *
 * Dépend de :
 *   - `DocumentsService`;
 *   - `@CurrentContext()`, `@RequirePermission()` et guards tenant/RBAC;
 *   - `ZodValidationPipe` et `FileInterceptor`.
 *
 * Ressources touchées : table `documents`, bucket privé `guc-documents`,
 * FastAPI `document-intelligence`; `audit_events` par infrastructure globale.
 * Contraintes SQL : `documents_guard`, `documents_deletion`,
 * `documents_scanned_has_date`, RLS tenant.
 *
 * @module features/documents/documents/documents.controller
 */

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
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
  DOCUMENT_KINDS,
  DOCUMENT_UPLOAD_MAX_BYTES,
} from '../documents.constants';
import type { UploadDocumentFile } from '../use-cases/upload-document.use-case';
import {
  ListDocumentsQuerySchema,
  UploadDocumentFieldsSchema,
} from './documents.dto';
import type { ListDocumentsQuery, UploadDocumentFields } from './documents.dto';
import { DocumentsService } from './documents.service';

/**
 * Contrôleur des documents de l'organisation active.
 */
@ApiTags('documents')
@ApiCookieAuth('sessionCookie')
@Controller('documents')
@UseGuards(SessionGuard, OrganizationGuard, PermissionsGuard)
export class DocumentsController {
  /**
   * Injecte la façade métier du module.
   *
   * @param service Service documents.
   */
  constructor(private readonly service: DocumentsService) {}

  /**
   * Liste les documents actifs selon les filtres validés.
   *
   * @param ctx Contexte enrichi par les guards et utilisé pour RLS.
   * @param query Paramètres de pagination et de filtre.
   * @returns Page de métadonnées et curseur optionnel.
   */
  @Get()
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_READ)
  @ApiOperation({
    summary: 'Lister les documents de l’organisation active',
    description:
      'Pagination keyset stable; les documents supprimés logiquement sont exclus.',
  })
  @ApiResponse({ status: 200, description: 'Page de documents actifs.' })
  @ApiResponse({ status: 400, description: 'Curseur ou filtre invalide.' })
  list(
    @CurrentContext() ctx: RequestContext,
    @Query(new ZodValidationPipe(ListDocumentsQuerySchema))
    query: ListDocumentsQuery,
  ) {
    return this.service.list(ctx, query);
  }

  /**
   * Téléverse une pièce privée et démarre son analyse antivirus.
   *
   * @param ctx Tenant, utilisateur et corrélation fournis par les guards.
   * @param fields Catégorie et politique explicite de doublon.
   * @param file Flux multipart borné par Multer.
   * @returns Métadonnées du document créé, sans clé de stockage.
   * @throws BadRequestException si aucun fichier n'est fourni.
   */
  @Post('upload')
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_WRITE)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: DOCUMENT_UPLOAD_MAX_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      additionalProperties: false,
      properties: {
        file: { type: 'string', format: 'binary' },
        kind: {
          type: 'string',
          enum: [...DOCUMENT_KINDS],
          default: 'other',
        },
        allowDuplicate: { type: 'boolean', default: false },
      },
    },
  })
  @ApiOperation({
    summary: 'Importer une pièce justificative',
    description:
      'Accepte les formats supportés jusqu’à 10 Mio. Les métadonnées, la clé opaque et le SHA-256 sont établis côté serveur; le fichier reste privé en attente du scan.',
  })
  @ApiResponse({ status: 201, description: 'Document importé.' })
  @ApiResponse({ status: 400, description: 'Fichier ou formulaire invalide.' })
  @ApiResponse({ status: 409, description: 'Doublon actif détecté.' })
  @ApiResponse({ status: 413, description: 'Fichier supérieur à 10 Mio.' })
  async upload(
    @CurrentContext() ctx: RequestContext,
    @Body(new ZodValidationPipe(UploadDocumentFieldsSchema))
    fields: UploadDocumentFields,
    @UploadedFile() file: UploadDocumentFile | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('Le fichier à importer est requis.');
    }
    return this.service.upload(ctx, { ...fields, file });
  }

  /**
   * Retourne les métadonnées d'un document actif du tenant.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document.
   * @returns Métadonnées du document sans clé Storage.
   */
  @Get(':documentId')
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_READ)
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiOperation({ summary: 'Consulter les métadonnées d’un document' })
  @ApiResponse({ status: 200, description: 'Métadonnées du document.' })
  @ApiResponse({ status: 404, description: 'Document introuvable.' })
  findById(
    @CurrentContext() ctx: RequestContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.service.findById(ctx, documentId);
  }

  /**
   * Produit une URL signée de courte durée pour un document propre.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document.
   * @returns URL signée et date d'expiration.
   */
  @Get(':documentId/download-url')
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_READ)
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiOperation({
    summary: 'Générer une URL temporaire de téléchargement',
    description:
      'Refuse les documents infectés et bloque tant que le scan antivirus n’est pas terminé.',
  })
  @ApiResponse({ status: 200, description: 'URL signée valable 300 secondes.' })
  @ApiResponse({ status: 403, description: 'Document infecté.' })
  @ApiResponse({ status: 409, description: 'Scan antivirus incomplet.' })
  @ApiResponse({ status: 404, description: 'Document introuvable.' })
  downloadUrl(
    @CurrentContext() ctx: RequestContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.service.downloadUrl(ctx, documentId);
  }

  /**
   * Demande l'extraction OCR d'un reçu ou d'une facture marquée propre.
   *
   * @param ctx Contexte tenant et trace de la requête.
   * @param documentId UUID du document.
   * @returns Valeurs proposées pour préremplir un formulaire comptable.
   */
  @Post(':documentId/extract')
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_READ)
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Extraire les champs d’un reçu ou d’une facture',
    description:
      'Les valeurs OCR sont des suggestions et ne créent aucune écriture comptable.',
  })
  @ApiResponse({ status: 200, description: 'Propositions OCR structurées.' })
  @ApiResponse({ status: 409, description: 'Document non analysé ou infecté.' })
  @ApiResponse({
    status: 502,
    description: 'Service OCR indisponible/invalide.',
  })
  extract(
    @CurrentContext() ctx: RequestContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.service.extract(ctx, documentId);
  }

  /**
   * Marque un document comme supprimé sans effacement physique.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document.
   * @returns Identifiant et date de suppression, y compris au replay.
   */
  @Delete(':documentId')
  @RequirePermission(DOCUMENTS_PERMISSIONS.DOCUMENTS_WRITE)
  @ApiParam({ name: 'documentId', format: 'uuid' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({
    summary: 'Supprimer logiquement un document',
    description:
      'Ne supprime ni la ligne ni l’objet : la rétention et l’audit sont préservés.',
  })
  @ApiResponse({ status: 200, description: 'Document marqué supprimé.' })
  @ApiResponse({ status: 404, description: 'Document introuvable.' })
  delete(
    @CurrentContext() ctx: RequestContext,
    @Param('documentId', ParseUUIDPipe) documentId: string,
  ) {
    return this.service.delete(ctx, documentId);
  }
}
