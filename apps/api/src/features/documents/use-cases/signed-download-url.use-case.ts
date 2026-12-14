/**
 * Rôle : autoriser un téléchargement temporaire uniquement pour un document
 * actif, propre et visible dans le contexte tenant courant.
 *
 * La décision antivirus reste côté API; `StorageService` ne vérifie pas les
 * statuts métier. Le TTL de 300 secondes est intentionnellement inférieur au
 * plafond partagé de Storage. Les objets infectés ne reçoivent jamais d'URL.
 *
 * Contraintes SQL :
 *   - `documents_guard` interdit la suppression physique;
 *   - les suppressions logiques ne sont pas retournées par `findById`;
 *   - la RLS du dépôt restreint la ligne à l'organisation de la session.
 *
 * Dépend de :
 *   - `DocumentsRepository`;
 *   - `StorageService.signedUrl()`.
 *
 * Ressources DB touchées : lecture `documents`; bucket privé
 * `guc-documents`; `audit_events` par l'intercepteur global.
 *
 * @module features/documents/use-cases/signed-download-url.use-case
 */

import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import { StorageService } from '../../../supabase/storage.service';
import { DocumentsRepository } from '../documents/documents.repository';

/** Durée d'accès maximale annoncée par la réponse de téléchargement. */
export const SIGNED_DOCUMENT_URL_TTL_SECONDS = 300;

/** Paramètres validés nécessaires à l'émission d'une URL signée. */
export interface SignedDownloadUrlInput {
  documentId: string;
}

/** Réponse publique, sans `storage_key`. */
export interface SignedDownloadUrlResult {
  url: string;
  expiresAt: string;
  filename: string;
  mimeType: string;
}

/**
 * Cas d'usage de génération d'URL de téléchargement signée.
 */
@Injectable()
export class SignedDownloadUrlUseCase {
  /**
   * Injecte le dépôt tenant et le service Storage privé.
   *
   * @param documents Dépôt SQL des métadonnées.
   * @param storage Générateur d'URL signé limité dans le temps.
   */
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly storage: StorageService,
  ) {}

  /**
   * Vérifie l'état antivirus puis génère le lien temporaire.
   *
   * @param ctx Contexte utilisateur et RLS.
   * @param input UUID du document demandé.
   * @returns URL temporaire, expiration, nom et type MIME.
   * @throws NotFoundException si le document est absent, supprimé ou hors tenant.
   * @throws ForbiddenException si le document est marqué infecté.
   * @throws ConflictException si l'analyse est en attente ou a échoué.
   */
  async execute(
    ctx: TenantContext,
    input: SignedDownloadUrlInput,
  ): Promise<SignedDownloadUrlResult> {
    const document = await this.documents.findById(ctx, input.documentId);
    if (!document) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/documents.not_found',
        title: 'Document introuvable',
        status: 404,
        detail: 'Le document est absent ou supprimé dans cette organisation.',
      });
    }
    if (document.scan_status === 'infected') {
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/documents.infected',
        title: 'Téléchargement interdit',
        status: 403,
        detail: 'Le document a été détecté comme infecté.',
      });
    }
    if (document.scan_status !== 'clean') {
      throw new ConflictException({
        type: 'https://guc.cm/errors/documents.scan_incomplete',
        title: 'Document indisponible',
        status: 409,
        detail: 'Le téléchargement exige une analyse antivirus terminée.',
      });
    }

    const expiresAt = new Date(
      Date.now() + SIGNED_DOCUMENT_URL_TTL_SECONDS * 1000,
    );
    const url = await this.storage.signedUrl(
      document.storage_key,
      SIGNED_DOCUMENT_URL_TTL_SECONDS,
    );
    return {
      url,
      expiresAt: expiresAt.toISOString(),
      filename: document.original_filename,
      mimeType: document.mime_type,
    };
  }
}
