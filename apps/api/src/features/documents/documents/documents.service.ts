/**
 * Rôle : façade métier du sous-module `documents`. Coordonne les use cases
 * d'upload/téléchargement et le dépôt, sans exécuter de SQL directement.
 *
 * Dépend de :
 *   - `DocumentsRepository` pour métadonnées et suppression logique;
 *   - `UploadDocumentUseCase` et `SignedDownloadUrlUseCase`;
 *   - `StorageService` pour lire le document propre avant extraction;
 *   - `DocumentIntelligenceClient` pour l'OCR structuré.
 *
 * Contraintes SQL :
 *   - lectures ordinaires filtrées sur `deleted_at IS NULL`;
 *   - aucune modification des métadonnées immuables;
 *   - suppressions uniquement via `deleted_at`/`deleted_by`.
 *
 * Ressources DB touchées : `documents`; bucket privé `guc-documents`;
 * FastAPI `document-intelligence`; `audit_events` par l'intercepteur global.
 *
 * @module features/documents/documents/documents.service
 */

import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type { ListDocumentsQuery } from './documents.dto';
import { DocumentsRepository, type DocumentsRow } from './documents.repository';
import {
  DocumentLinksService,
  type DocumentLinksResponse,
} from '../document-links/document-links.service';
import { DocumentTimestampsService } from '../document-timestamps/document-timestamps.service';
import type { DocumentTimestampResponse } from '../document-timestamps/document-timestamps.dto';
import { StorageService } from '../../../supabase/storage.service';
import {
  DocumentIntelligenceClient,
  type ExtractedReceipt,
} from '../services/document-intelligence.client';
import {
  UploadDocumentUseCase,
  type UploadDocumentInput,
  type UploadDocumentResult,
} from '../use-cases/upload-document.use-case';
import {
  SignedDownloadUrlUseCase,
  type SignedDownloadUrlResult,
} from '../use-cases/signed-download-url.use-case';

/** Métadonnées HTTP d'un document, sans clé Storage ni URL durable. */
export interface DocumentResponse {
  id: string;
  name: string;
  kind: string;
  mimeType: string;
  size: number;
  sha256: string;
  scanStatus: DocumentsRow['scan_status'];
  scannedAt: string | null;
  createdAt: string;
}

/** Page de métadonnées avec curseur suivant facultatif. */
export interface DocumentsListResponse {
  items: DocumentResponse[];
  nextCursor: string | null;
}

/** Détail et premières pages des rattachements/preuves du document. */
export interface DocumentDetailsResponse extends DocumentResponse {
  links: DocumentLinksResponse;
  timestamps: {
    items: DocumentTimestampResponse[];
    nextCursor: string | null;
  };
}

/** Résultat idempotent d'une suppression logique. */
export interface DeleteDocumentResponse {
  id: string;
  deletedAt: string;
}

/** Conversion stricte d'une projection SQL vers sa réponse API. */
function toResponse(row: DocumentsRow): DocumentResponse {
  return {
    id: row.id,
    name: row.original_filename,
    kind: row.kind,
    mimeType: row.mime_type,
    size: Number(row.size_bytes),
    sha256: row.sha256,
    scanStatus: row.scan_status,
    scannedAt: row.scanned_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
  };
}

/**
 * Service d'application des routes HTTP de documents.
 */
@Injectable()
export class DocumentsService {
  /**
   * Injecte les composants de persistance, stockage et traitement OCR.
   *
   * @param repo Dépôt tenant-scopé.
   * @param uploadDocument Use case d'upload et scan antivirus.
   * @param signedDownload Use case d'URL signée conditionnée au scan.
   * @param storage Accès aux objets privés.
   * @param intelligence Client FastAPI signé.
   */
  constructor(
    private readonly repo: DocumentsRepository,
    private readonly uploadDocument: UploadDocumentUseCase,
    private readonly signedDownload: SignedDownloadUrlUseCase,
    private readonly storage: StorageService,
    private readonly intelligence: DocumentIntelligenceClient,
    private readonly links: DocumentLinksService,
    private readonly timestamps: DocumentTimestampsService,
  ) {}

  /**
   * Retourne une page keyset de documents actifs.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param query Paramètres de liste validés par Zod.
   * @returns Page et curseur optionnel.
   */
  async list(
    ctx: RequestContext,
    query: ListDocumentsQuery,
  ): Promise<DocumentsListResponse> {
    const page = await this.repo.list(ctx, query);
    return {
      items: page.items.map(toResponse),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Consulte les métadonnées d'un document actif du tenant.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param id UUID du document.
   * @returns Métadonnées sûres pour le frontend.
   * @throws NotFoundException si absent, supprimé ou hors tenant.
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<DocumentDetailsResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/documents.not_found',
        title: 'Document introuvable',
        status: 404,
        detail: 'Le document est absent ou supprimé dans cette organisation.',
      });
    }
    const [links, timestamps] = await Promise.all([
      this.links.listByDocument(ctx, id),
      this.timestamps.list(ctx, id, { limit: 50 }),
    ]);
    return { ...toResponse(row), links, timestamps };
  }

  /**
   * Téléverse le fichier; l'organisation provient uniquement du contexte.
   *
   * @param ctx Contexte de requête authentifié.
   * @param input Catégorie, politique de doublon et fichier.
   * @returns Métadonnées du document créé.
   */
  upload(
    ctx: RequestContext,
    input: UploadDocumentInput,
  ): Promise<UploadDocumentResult> {
    return this.uploadDocument.execute(ctx, input);
  }

  /**
   * Demande une URL de téléchargement, après vérification antivirus.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param id UUID du document.
   * @returns URL signée 300 secondes et métadonnées de téléchargement.
   */
  downloadUrl(
    ctx: RequestContext,
    id: string,
  ): Promise<SignedDownloadUrlResult> {
    return this.signedDownload.execute(ctx, { documentId: id });
  }

  /**
   * Extrait les propositions OCR d'un reçu ou d'une facture propre.
   *
   * Les lignes ne sont que des suggestions d'interface. Elles ne sont jamais
   * écrites dans le grand livre sans validation explicite de l'utilisateur.
   *
   * @param ctx Contexte tenant et identifiant de corrélation.
   * @param id UUID du document à analyser.
   * @returns Proposition OCR validée par le contrat FastAPI.
   * @throws NotFoundException si absent ou supprimé.
   * @throws ConflictException si l'analyse antivirus n'est pas `clean`.
   * @throws BadRequestException si le type n'est pas reçu/facture.
   */
  async extract(ctx: RequestContext, id: string): Promise<ExtractedReceipt> {
    const document = await this.repo.findById(ctx, id);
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
        title: 'Document indisponible',
        status: 409,
        detail: 'L’extraction exige un document marqué comme propre.',
      });
    }
    if (!['receipt', 'invoice_pdf'].includes(document.kind)) {
      throw new BadRequestException(
        'L’extraction est disponible uniquement pour les reçus et factures.',
      );
    }

    const stored = await this.storage.download(document.storage_key);
    const chunks: Buffer[] = [];
    for await (const chunk of stored.stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const content = Buffer.concat(chunks);
    const extraction = await this.intelligence.extractReceipt({
      documentId: document.id,
      mimeType: document.mime_type,
      kind: document.kind,
      contentBase64: content.toString('base64'),
      correlationId: ctx.correlationId,
      idempotencyKey: document.id,
    });
    if (
      extraction.documentId !== undefined &&
      extraction.documentId !== document.id
    ) {
      throw new BadGatewayException(
        'Le service OCR a retourné un résultat pour un autre document.',
      );
    }
    return extraction;
  }

  /**
   * Supprime logiquement un document; répéter la demande réussit sans effacer
   * l'objet de stockage conservé pour audit/rétention.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param id UUID du document.
   * @returns Identifiant et date de suppression, même pour un replay.
   * @throws UnauthorizedException si la session n'a pas d'utilisateur.
   * @throws NotFoundException si le document n'a jamais existé dans ce tenant.
   */
  async delete(
    ctx: RequestContext,
    id: string,
  ): Promise<DeleteDocumentResponse> {
    if (!ctx.userId) {
      throw new UnauthorizedException('Une session valide est requise.');
    }
    const updated = await this.repo.softDelete(ctx, {
      documentId: id,
      deletedBy: ctx.userId,
    });
    if (updated?.deleted_at) {
      return { id: updated.id, deletedAt: updated.deleted_at.toISOString() };
    }

    const existing = await this.repo.findById(ctx, id, true);
    if (!existing) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/documents.not_found',
        title: 'Document introuvable',
        status: 404,
        detail: 'Le document est absent dans cette organisation.',
      });
    }
    if (!existing.deleted_at) {
      throw new ConflictException(
        'La suppression logique du document n’a pas pu être confirmée.',
      );
    }
    return { id: existing.id, deletedAt: existing.deleted_at.toISOString() };
  }
}
