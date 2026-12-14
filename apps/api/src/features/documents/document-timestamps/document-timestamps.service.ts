/**
 * Rôle : façade d'application pour lister, créer et vérifier les preuves TSA.
 * La preuve elle-même reste immuable; ses transitions sont déléguées au use
 * case de timestamp et au use case de vérification.
 *
 * Dépend de :
 *   - `DocumentsRepository`;
 *   - `DocumentTimestampsRepository`;
 *   - `TimestampDocumentUseCase`;
 *   - `VerifyDocumentTimestampUseCase`.
 *
 * Ressources DB touchées : lecture `documents`/`document_timestamps`,
 * insertion de preuve et première vérification.
 * Contraintes SQL : `document_timestamps_guard`, FK composite, unicité TSA.
 *
 * @module features/documents/document-timestamps/document-timestamps.service
 */

import { Injectable, NotFoundException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from '../documents/documents.repository';
import type { DocumentTimestampResponse } from './document-timestamps.dto';
import type { ListDocumentTimestampsQuery } from './document-timestamps.dto';
import {
  DocumentTimestampsRepository,
  type DocumentTimestampsPage,
  type DocumentTimestampsRow,
} from './document-timestamps.repository';
import { TimestampDocumentUseCase } from '../use-cases/timestamp-document.use-case';
import { VerifyDocumentTimestampUseCase } from '../use-cases/verify-document-timestamp.use-case';

/** Convertit un bytea de jeton en DTO base64 sans altérer la preuve. */
function toResponse(row: DocumentTimestampsRow): DocumentTimestampResponse {
  return {
    id: row.id,
    documentId: row.document_id,
    authority: row.authority,
    hashAlgorithm: row.hash_algorithm,
    tokenBase64: row.token.toString('base64'),
    stampedAt: row.stamped_at.toISOString(),
    verifiedAt: row.verified_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
  };
}

/**
 * Service métier des preuves d'horodatage.
 */
@Injectable()
export class DocumentTimestampsService {
  /**
   * Injecte le dépôt et les cas d'usage TSA.
   *
   * @param documents Dépôt tenant-scopé des documents.
   * @param repo Dépôt des preuves TSA immuables.
   * @param timestampDocument Use case d'émission d'une preuve.
   * @param verifyTimestamp Use case de vérification cryptographique.
   */
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly repo: DocumentTimestampsRepository,
    private readonly timestampDocument: TimestampDocumentUseCase,
    private readonly verifyTimestamp: VerifyDocumentTimestampUseCase,
  ) {}

  /**
   * Liste les preuves TSA d'un document actif.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document parent.
   * @param query Pagination keyset.
   * @returns Page de preuves et curseur optionnel.
   * @throws NotFoundException si le document est absent ou supprimé.
   */
  async list(
    ctx: RequestContext,
    documentId: string,
    query: ListDocumentTimestampsQuery,
  ): Promise<{
    items: DocumentTimestampResponse[];
    nextCursor: string | null;
  }> {
    await this.requireActiveDocument(ctx, documentId);
    const page: DocumentTimestampsPage = await this.repo.listByDocument(
      ctx,
      documentId,
      query,
    );
    return {
      items: page.items.map(toResponse),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Demande un horodatage qualifié pour la pièce courante.
   *
   * @param ctx Contexte utilisateur/tenant.
   * @param documentId UUID du document.
   * @param idempotencyKey Clé HTTP de la mutation, propagée à FastAPI.
   * @returns Preuve enregistrée et jeton base64.
   */
  create(ctx: RequestContext, documentId: string, idempotencyKey: string) {
    return this.timestampDocument.execute(ctx, {
      documentId,
      idempotencyKey,
    });
  }

  /**
   * Vérifie une preuve existante et note sa première vérification.
   *
   * @param ctx Contexte utilisateur/tenant.
   * @param documentId UUID du document.
   * @param timestampId UUID de la preuve.
   * @param idempotencyKey Clé HTTP stable de la mutation.
   * @returns Résultat positif et date vérifiée.
   */
  verify(
    ctx: RequestContext,
    documentId: string,
    timestampId: string,
    idempotencyKey: string,
  ) {
    return this.verifyTimestamp.execute(ctx, {
      documentId,
      timestampId,
      idempotencyKey,
    });
  }

  /**
   * Vérifie l'existence active du document pour les lectures de preuve.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID à rechercher.
   * @returns Promise résolue si la pièce est active.
   * @throws NotFoundException si absente, supprimée ou hors tenant.
   */
  private async requireActiveDocument(
    ctx: RequestContext,
    documentId: string,
  ): Promise<void> {
    const document = await this.documents.findById(ctx, documentId);
    if (!document) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/documents.not_found',
        title: 'Document introuvable',
        status: 404,
        detail: 'Le document est absent ou supprimé dans cette organisation.',
      });
    }
  }
}
