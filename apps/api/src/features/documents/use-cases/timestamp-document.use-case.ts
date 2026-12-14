/**
 * Rôle : demander à l'autorité TSA un jeton RFC 3161 pour l'empreinte SHA-256
 * d'un document propre puis conserver la preuve immuable en base.
 *
 * Le fichier n'est jamais envoyé au service de timestamp; seule son empreinte
 * est transmise. `Idempotency-Key` est propagée au client HMAC et la contrainte
 * naturelle SQL `(document_id, authority, stamped_at)` protège aussi les
 * courses réseau.
 *
 * Dépend de :
 *   - `DocumentsRepository`;
 *   - `DocumentTimestampsRepository`;
 *   - `DocumentIntelligenceClient`;
 *   - `RequestContext` pour le tenant, l'utilisateur et la corrélation.
 *
 * Ressources DB touchées : lecture `documents`, INSERT
 * `document_timestamps`; aucune UPDATE/DELETE de preuve.
 * Contraintes SQL : token bytea 1..65536, SHA-256, FK tenant et unicité.
 *
 * @module features/documents/use-cases/timestamp-document.use-case
 */

import {
  BadGatewayException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Buffer } from 'node:buffer';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from '../documents/documents.repository';
import {
  DocumentTimestampsRepository,
  type DocumentTimestampsRow,
} from '../document-timestamps/document-timestamps.repository';
import { DocumentIntelligenceClient } from '../services/document-intelligence.client';

/** Identité et clé d'idempotence de la demande d'horodatage. */
export interface TimestampDocumentInput {
  documentId: string;
  idempotencyKey: string;
}

/** Preuve horodatée rendue au client avec le jeton base64. */
export interface TimestampDocumentResult {
  id: string;
  documentId: string;
  authority: string;
  hashAlgorithm: 'sha256';
  tokenBase64: string;
  stampedAt: string;
  verifiedAt: string | null;
  createdAt: string;
}

/**
 * Convertit une ligne persistée en DTO, sans modifier la preuve.
 *
 * @param row Ligne TSA dont le token est stocké en bytea.
 * @returns DTO avec token encodé en base64.
 */
function toResult(row: DocumentTimestampsRow): TimestampDocumentResult {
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
 * Use case de demande d'horodatage qualifié.
 */
@Injectable()
export class TimestampDocumentUseCase {
  /**
   * Injecte dépôts et client externe TSA.
   *
   * @param documents Dépôt des métadonnées et statut antivirus.
   * @param timestamps Dépôt immuable des preuves.
   * @param intelligence Client FastAPI signé.
   */
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly timestamps: DocumentTimestampsRepository,
    private readonly intelligence: DocumentIntelligenceClient,
  ) {}

  /**
   * Crée ou rejoue une preuve TSA pour un document sain.
   *
   * @param ctx Contexte utilisateur/organisation.
   * @param input UUID du document et Idempotency-Key HTTP.
   * @returns Jeton signé stocké en base.
   * @throws UnauthorizedException si session ou tenant actif manquent.
   * @throws NotFoundException si le document est absent/supprimé.
   * @throws ConflictException si le document n'a pas terminé son scan.
   * @throws BadGatewayException si le jeton n'est pas un base64 valide ou
   *   dépasse la limite de stockage.
   */
  async execute(
    ctx: RequestContext,
    input: TimestampDocumentInput,
  ): Promise<TimestampDocumentResult> {
    if (!ctx.userId || !ctx.organizationId) {
      throw new UnauthorizedException(
        'Une session avec organisation active est requise.',
      );
    }

    const document = await this.documents.findById(ctx, input.documentId);
    if (!document) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/documents.not_found',
        title: 'Document introuvable',
        status: 404,
        detail: 'Le document est absent ou supprimé dans cette organisation.',
      });
    }
    if (document.scan_status !== 'clean') {
      throw new ConflictException({
        type: 'https://guc.cm/errors/documents.scan_incomplete',
        title: 'Horodatage impossible',
        status: 409,
        detail: 'Seul un document marqué clean peut être horodaté.',
      });
    }

    const token = await this.intelligence.requestTimestamp({
      documentId: document.id,
      sha256: document.sha256,
      hashAlgorithm: 'sha256',
      correlationId: ctx.correlationId,
      idempotencyKey: input.idempotencyKey,
    });
    const tokenBytes = decodeTimestampToken(token.tokenBase64);
    const stampedAt = new Date(token.stampedAt);
    if (Number.isNaN(stampedAt.getTime())) {
      throw new BadGatewayException(
        'Le service TSA a retourné une date invalide.',
      );
    }

    try {
      const created = await this.timestamps.create(
        ctx,
        ctx.organizationId,
        document.id,
        token.authority,
        tokenBytes,
        stampedAt,
      );
      return toResult(created);
    } catch (error) {
      if (getSqlState(error) !== '23505') throw error;
      const existing = await this.timestamps.findByIdentity(
        ctx,
        document.id,
        token.authority,
        stampedAt,
      );
      if (existing) return toResult(existing);
      throw error;
    }
  }
}

/**
 * Valide strictement l'encodage base64 et la limite bytea.
 *
 * @param encoded Jeton base64 du service TSA.
 * @returns Octets du jeton.
 * @throws BadGatewayException si la valeur est mal formée ou hors limite.
 */
function decodeTimestampToken(encoded: string): Buffer {
  if (
    encoded.length > 90_000 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      encoded,
    )
  ) {
    throw new BadGatewayException(
      'Le service TSA a retourné un jeton base64 invalide.',
    );
  }
  const bytes = Buffer.from(encoded, 'base64');
  if (
    bytes.length < 1 ||
    bytes.length > 65_536 ||
    bytes.toString('base64') !== encoded
  ) {
    throw new BadGatewayException(
      'Le jeton TSA retourné dépasse la taille autorisée ou est mal formé.',
    );
  }
  return bytes;
}

/**
 * Extrait un SQLSTATE connu pour traiter uniquement les courses d'unicité.
 *
 * @param error Erreur PostgreSQL ou erreur applicative.
 * @returns Code SQLSTATE présent, sinon `undefined`.
 */
function getSqlState(error: unknown): string | undefined {
  if (
    error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return undefined;
}
