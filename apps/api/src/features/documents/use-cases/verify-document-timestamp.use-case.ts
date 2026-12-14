/**
 * Rôle : vérifier auprès de FastAPI la signature cryptographique d'une
 * preuve TSA existante et enregistrer au plus une fois `verified_at`.
 *
 * Le trigger `document_timestamps_guard` interdit toute modification du jeton,
 * de l'autorité, du hash ou de la date TSA; seul le premier `verified_at` est
 * permis. Le client FastAPI reçoit le jeton base64 et l'empreinte originale.
 *
 * Dépend de :
 *   - `DocumentsRepository`;
 *   - `DocumentTimestampsRepository`;
 *   - `DocumentIntelligenceClient`;
 *   - `RequestContext` et `Idempotency-Key`.
 *
 * Ressources DB touchées : lecture `documents`/`document_timestamps`, première
 * mise à jour possible de `document_timestamps.verified_at`.
 * Migration d'origine : `0016_declarations_advanced`.
 *
 * @module features/documents/use-cases/verify-document-timestamp.use-case
 */

import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from '../documents/documents.repository';
import {
  DocumentTimestampsRepository,
  type DocumentTimestampsRow,
} from '../document-timestamps/document-timestamps.repository';
import { DocumentIntelligenceClient } from '../services/document-intelligence.client';

/** Entrée de la demande de vérification de preuve. */
export interface VerifyDocumentTimestampInput {
  documentId: string;
  timestampId: string;
  idempotencyKey: string;
}

/** Résultat vérifié du jeton TSA. */
export interface VerifyDocumentTimestampResult {
  timestampId: string;
  valid: true;
  verifiedAt: string;
}

/**
 * Cas d'usage de vérification cryptographique d'une preuve.
 */
@Injectable()
export class VerifyDocumentTimestampUseCase {
  /**
   * Injecte dépôts et client externe de vérification.
   *
   * @param documents Dépôt des documents/empreintes.
   * @param timestamps Dépôt immuable des preuves.
   * @param intelligence Client HMAC vers FastAPI.
   */
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly timestamps: DocumentTimestampsRepository,
    private readonly intelligence: DocumentIntelligenceClient,
  ) {}

  /**
   * Vérifie le jeton et note la première date de vérification.
   *
   * @param ctx Contexte utilisateur/tenant et corrélation.
   * @param input UUID document, UUID preuve et clé d'idempotence.
   * @returns Résultat positif et date de première vérification.
   * @throws UnauthorizedException si la session ou le tenant manque.
   * @throws NotFoundException si le document ou la preuve est absent.
   * @throws ConflictException si le document n'est pas propre.
   * @throws UnprocessableEntityException si la vérification cryptographique échoue.
   */
  async execute(
    ctx: RequestContext,
    input: VerifyDocumentTimestampInput,
  ): Promise<VerifyDocumentTimestampResult> {
    if (!ctx.userId || !ctx.organizationId) {
      throw new UnauthorizedException(
        'Une session avec organisation active est requise.',
      );
    }

    const document = await this.documents.findById(ctx, input.documentId);
    if (!document) {
      throw new NotFoundException('Document introuvable.');
    }
    if (document.scan_status !== 'clean') {
      throw new ConflictException(
        'La vérification exige un document marqué clean.',
      );
    }

    const proof = await this.timestamps.findById(
      ctx,
      input.documentId,
      input.timestampId,
    );
    if (!proof) {
      throw new NotFoundException('Preuve d’horodatage introuvable.');
    }
    if (proof.verified_at) {
      return this.toResult(proof);
    }

    const verification = await this.intelligence.verifyTimestamp({
      documentId: document.id,
      sha256: document.sha256,
      authority: proof.authority,
      tokenBase64: proof.token.toString('base64'),
      correlationId: ctx.correlationId,
      idempotencyKey: input.idempotencyKey,
    });
    if (!verification.valid) {
      throw new UnprocessableEntityException({
        type: 'https://guc.cm/errors/documents.timestamp_invalid',
        title: 'Preuve d’horodatage invalide',
        status: 422,
        detail: 'L’autorité TSA n’a pas confirmé la validité du jeton.',
      });
    }

    const verifiedAt = verification.verifiedAt
      ? new Date(verification.verifiedAt)
      : new Date();
    if (Number.isNaN(verifiedAt.getTime())) {
      throw new InternalServerErrorException(
        'Le service TSA a retourné une date de vérification invalide.',
      );
    }
    const updated = await this.timestamps.markVerified(
      ctx,
      input.documentId,
      input.timestampId,
      verifiedAt,
    );
    if (updated) return this.toResult(updated);

    const concurrent = await this.timestamps.findById(
      ctx,
      input.documentId,
      input.timestampId,
    );
    if (concurrent?.verified_at) return this.toResult(concurrent);
    throw new InternalServerErrorException(
      'La première vérification du jeton n’a pas pu être enregistrée.',
    );
  }

  /**
   * Convertit une preuve déjà vérifiée en résultat de succès.
   *
   * @param row Preuve comportant une date de vérification.
   * @returns Résultat minimal exposé par le endpoint.
   */
  private toResult(row: DocumentTimestampsRow): VerifyDocumentTimestampResult {
    if (!row.verified_at) {
      throw new InternalServerErrorException(
        'La preuve ne possède pas de date de vérification.',
      );
    }
    return {
      timestampId: row.id,
      valid: true,
      verifiedAt: row.verified_at.toISOString(),
    };
  }
}
