/**
 * Rôle : appliquer de manière idempotente le résultat antivirus reçu du
 * callback FastAPI après validation HMAC par `InternalDocumentsController`.
 *
 * Le use case n'est jamais exposé directement sur une route utilisateur.
 * Les transitions partent uniquement de `pending`; un callback répété avec
 * le même statut retourne le résultat existant, tandis qu'un résultat
 * terminal contradictoire est refusé.
 *
 * Contraintes SQL :
 *   - `documents_guard` autorise uniquement `scan_status`/`scanned_at`;
 *   - `documents_scanned_has_date` impose une date hors statut `pending`;
 *   - aucune ligne supprimée logiquement n'est modifiée.
 *
 * Dépend de : `../documents/documents.repository.ts`.
 * Ressources DB touchées : `documents`; audit HTTP produit par l'intercepteur
 * global uniquement pour les requêtes utilisateur (pas le callback interne).
 * Migration d'origine : `0004_accounting`, triggers `0010_guards_views`.
 *
 * @module features/documents/use-cases/scan-result.use-case
 */

import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  DocumentsRepository,
  type DocumentScanStatus,
  type DocumentsRow,
} from '../documents/documents.repository';

/** Résultat terminal reçu après validation du callback interne. */
export interface ScanResultInput {
  organizationId: string;
  documentId: string;
  status: Exclude<DocumentScanStatus, 'pending'>;
  scannedAt: Date;
}

/** État public retourné après application/idempotence du résultat. */
export interface ScanResultResult {
  documentId: string;
  scanStatus: Exclude<DocumentScanStatus, 'pending'>;
  scannedAt: string;
}

/**
 * Cas d'usage de réception du résultat antivirus.
 */
@Injectable()
export class ScanResultUseCase {
  /**
   * Injecte le dépôt de documents.
   *
   * @param documents Dépôt SQL du module.
   */
  constructor(private readonly documents: DocumentsRepository) {}

  /**
   * Applique ou rejoue un résultat d'analyse pour l'organisation signée.
   *
   * @param input Tenant, document et résultat validés par le contrôleur HMAC.
   * @returns État antivirus terminal.
   * @throws NotFoundException si le document n'existe pas dans ce tenant ou
   *   a été supprimé.
   * @throws ConflictException si un autre résultat terminal a déjà été écrit.
   * @throws BadRequestException si la date n'est pas valide.
   */
  async execute(input: ScanResultInput): Promise<ScanResultResult> {
    if (
      !(input.scannedAt instanceof Date) ||
      Number.isNaN(input.scannedAt.getTime())
    ) {
      throw new BadRequestException('Date de scan invalide.');
    }

    const updated = await this.documents.setScanResultFromInternal(
      input.organizationId,
      {
        documentId: input.documentId,
        status: input.status,
        scannedAt: input.scannedAt,
      },
    );
    if (updated) return this.toResult(updated);

    const existing = await this.documents.findByIdFromInternal(
      input.organizationId,
      input.documentId,
      true,
    );
    if (!existing || existing.deleted_at) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/documents.not_found',
        title: 'Document introuvable',
        status: 404,
        detail: 'Le document est absent ou supprimé dans cette organisation.',
      });
    }
    if (existing.scan_status === input.status && existing.scanned_at) {
      return this.toResult(existing);
    }
    throw new ConflictException({
      type: 'https://guc.cm/errors/documents.scan_result_conflict',
      title: 'Résultat antivirus déjà enregistré',
      status: 409,
      detail: 'Le document possède déjà un résultat d’analyse différent.',
    });
  }

  /**
   * Convertit une ligne DB en réponse stable.
   *
   * @param row Ligne terminale dont la date est garantie par CHECK SQL.
   * @returns Réponse sans clés internes ni organisation.
   */
  private toResult(row: DocumentsRow): ScanResultResult {
    if (row.scan_status === 'pending' || !row.scanned_at) {
      throw new InternalServerErrorException(
        'Le dépôt a retourné un résultat de scan non terminal.',
      );
    }
    return {
      documentId: row.id,
      scanStatus: row.scan_status,
      scannedAt: row.scanned_at.toISOString(),
    };
  }
}
