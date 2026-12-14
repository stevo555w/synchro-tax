/**
 * Rôle : valider, stocker et enregistrer une pièce dans `documents`, puis
 * soumettre son analyse asynchrone au service FastAPI.
 *
 * L'organisation et le déposant sont lus exclusivement depuis le
 * `RequestContext`; aucune valeur tenant ou clé Storage n'est acceptée dans
 * le corps multipart. La clé est opaque (`orgs/<uuid>/docs/YYYY/MM/<uuid>`),
 * le SHA-256 est calculé sur les octets reçus et l'INSERT intervient après
 * l'upload. En cas d'échec SQL, l'objet nouvellement créé est compensé.
 *
 * Contraintes SQL :
 *   - insertion `scan_status = 'pending'` par défaut;
 *   - métadonnées figées par `documents_guard`;
 *   - le résultat terminal d'échec de soumission ne modifie que
 *     `scan_status`/`scanned_at`, champs explicitement autorisés.
 *
 * Dépend de :
 *   - `../documents/documents.repository.ts`;
 *   - `../../../supabase/storage.service.ts`;
 *   - `../services/document-intelligence.client.ts`;
 *   - `node:crypto`, `node:path` et `node:stream`.
 *
 * Ressources touchées : bucket privé `guc-documents`, tables `documents` et
 * `audit_events` (audit global des mutations HTTP).
 * Le service FastAPI n'est pas livré dans ce dépôt; son contrat est décrit
 * dans `services/document-intelligence.client.ts`.
 *
 * @module features/documents/use-cases/upload-document.use-case
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import { Readable } from 'node:stream';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import {
  DOCUMENT_KINDS,
  DOCUMENT_UPLOAD_MAX_BYTES,
  DOCUMENT_UPLOAD_MIME_TYPES,
  type DocumentKind,
} from '../documents.constants';
import {
  DocumentsRepository,
  type DocumentsRow,
} from '../documents/documents.repository';
import { DocumentIntelligenceClient } from '../services/document-intelligence.client';
import { StorageService } from '../../../supabase/storage.service';

/** Re-exported for existing consumers; canonical definition lives in constants. */
export {
  DOCUMENT_KINDS,
  DOCUMENT_UPLOAD_MAX_BYTES,
  DOCUMENT_UPLOAD_MIME_TYPES,
};
export type { DocumentKind };

/** Structure attendue du fichier multipart parsé par Multer. */
export interface UploadDocumentFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

/** Catégorie et fichier uniquement : le tenant vient du contexte de session. */
export interface UploadDocumentInput {
  kind: DocumentKind;
  allowDuplicate?: boolean;
  file: UploadDocumentFile;
}

/** Métadonnées publiques de l'objet créé ou d'un doublon existant. */
export interface UploadDocumentResult {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  scanStatus: DocumentsRow['scan_status'];
  duplicate: boolean;
}

/** Expressions de signature binaire requises pour les formats courants. */
const FILE_SIGNATURES: Readonly<Record<string, (buffer: Buffer) => boolean>> = {
  'application/pdf': (buffer) =>
    buffer.subarray(0, 5).toString('ascii') === '%PDF-',
  'image/jpeg': (buffer) =>
    buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  'image/png': (buffer) =>
    buffer
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (buffer) =>
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP',
  'application/msword': (buffer) =>
    buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])),
  'application/vnd.ms-excel': (buffer) =>
    buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])),
  'application/vnd.ms-powerpoint': (buffer) =>
    buffer.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])),
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    isZip,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': isZip,
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    isZip,
};

/**
 * Vérifie la signature ZIP des formats Office Open XML.
 *
 * @param buffer Octets du fichier.
 * @returns `true` si le flux commence par la signature ZIP reconnue.
 */
function isZip(buffer: Buffer): boolean {
  return (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

/**
 * Retire les chemins, caractères de contrôle et longueurs excessives du nom
 * utilisateur tout en conservant une valeur utile à l'affichage.
 *
 * @param filename Nom transmis par le client multipart.
 * @returns Nom d'affichage sans chemin de répertoire.
 */
function safeFilename(filename: string): string {
  const cleaned = basename(filename.replaceAll('\\', '/'))
    .split('')
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim()
    .slice(0, 255);
  return cleaned || 'document';
}

/**
 * Use case d'upload avec détection de doublons et soumission d'analyse.
 */
@Injectable()
export class UploadDocumentUseCase {
  private readonly logger = new Logger(UploadDocumentUseCase.name);

  /**
   * Injecte les frontières SQL, stockage et traitement documentaire.
   *
   * @param documents Dépôt tenant-scopé.
   * @param storage Bucket privé.
   * @param intelligence Client HMAC vers FastAPI.
   */
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly storage: StorageService,
    private readonly intelligence: DocumentIntelligenceClient,
  ) {}

  /**
   * Valide puis conserve un fichier et demande son scan.
   *
   * @param ctx Contexte authentifié, incluant tenant et corrélation.
   * @param input Catégorie, politique de doublon et fichier multipart.
   * @returns Métadonnées de l'objet, sans clé Storage ni URL non signée.
   * @throws UnauthorizedException si utilisateur ou organisation manquent.
   * @throws BadRequestException si fichier, signature binaire ou MIME invalide.
   * @throws ConflictException si un doublon actif existe sans autorisation.
   */
  async execute(
    ctx: RequestContext,
    input: UploadDocumentInput,
  ): Promise<UploadDocumentResult> {
    if (!ctx.userId || !ctx.organizationId) {
      throw new UnauthorizedException(
        'Une session avec organisation active est requise.',
      );
    }

    const { file } = input;
    if (
      !file ||
      !Buffer.isBuffer(file.buffer) ||
      file.size <= 0 ||
      file.size !== file.buffer.length ||
      file.size > DOCUMENT_UPLOAD_MAX_BYTES
    ) {
      throw new BadRequestException(
        'Choisissez un document valide de 10 Mo maximum.',
      );
    }

    const mimeType = file.mimetype.toLowerCase();
    if (!DOCUMENT_UPLOAD_MIME_TYPES.has(mimeType)) {
      throw new BadRequestException(
        'Le format du document n’est pas pris en charge.',
      );
    }
    const signatureCheck = FILE_SIGNATURES[mimeType];
    if (signatureCheck && !signatureCheck(file.buffer)) {
      throw new BadRequestException(
        'Le contenu du document ne correspond pas au type MIME déclaré.',
      );
    }

    const organizationId = ctx.organizationId.toLowerCase();
    const sha256 = createHash('sha256').update(file.buffer).digest('hex');
    const duplicate = await this.documents.findActiveDuplicate(
      ctx,
      organizationId,
      sha256,
    );
    if (duplicate && !input.allowDuplicate) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/documents.duplicate',
        title: 'Document déjà importé',
        status: 409,
        detail:
          'Un document actif avec le même contenu existe déjà dans cette organisation.',
        documentId: duplicate.id,
      });
    }
    const isDuplicate = duplicate !== null;

    const id = randomUUID();
    const now = new Date();
    const yyyy = now.getUTCFullYear().toString();
    const mm = (now.getUTCMonth() + 1).toString().padStart(2, '0');
    const storageKey = StorageService.buildKey(
      'orgs',
      organizationId,
      'docs',
      yyyy,
      mm,
      id,
    );
    const originalFilename = safeFilename(file.originalname);

    await this.storage.upload(storageKey, Readable.from([file.buffer]), {
      contentType: mimeType,
      cacheControl: '0',
    });

    let document: DocumentsRow;
    try {
      document = await this.documents.createUploaded(ctx, {
        id,
        organizationId,
        uploadedBy: ctx.userId,
        kind: input.kind,
        originalFilename,
        mimeType,
        sizeBytes: file.size,
        sha256,
        storageKey,
      });
    } catch (cause) {
      try {
        await this.storage.delete(storageKey);
      } catch (cleanupError) {
        this.logger.error(
          `Suppression de l’objet orphelin impossible (document=${id}).`,
          cleanupError instanceof Error ? cleanupError.stack : undefined,
        );
      }
      throw cause;
    }

    try {
      await this.intelligence.scanDocument({
        documentId: document.id,
        organizationId,
        storageKey,
        mimeType,
        sha256,
        kind: input.kind,
        correlationId: ctx.correlationId,
        idempotencyKey: document.id,
      });
    } catch (error) {
      this.logger.error(
        `Soumission du scan documentaire échouée (document=${document.id}, correlation=${ctx.correlationId}).`,
        error instanceof Error ? error.stack : undefined,
      );
      const failed = await this.documents.setScanResult(ctx, {
        documentId: document.id,
        status: 'failed',
        scannedAt: new Date(),
      });
      if (failed) {
        document = failed;
      } else {
        document =
          (await this.documents.findById(ctx, document.id)) ?? document;
      }
    }

    return {
      id: document.id,
      name: document.original_filename,
      size: Number(document.size_bytes),
      mimeType: document.mime_type,
      scanStatus: document.scan_status,
      duplicate: isDuplicate,
    };
  }
}
