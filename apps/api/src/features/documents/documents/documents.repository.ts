/**
 * Rôle : accès SQL tenant-scopé à la table `documents`, seul endroit du
 * module autorisé à lire ou modifier ses métadonnées.
 *
 * Garanties SQL reprises par le dépôt :
 *   - `documents_guard` interdit le DELETE physique et les modifications des
 *     métadonnées immuables;
 *   - `documents_deletion` impose la mise à jour simultanée de `deleted_at`
 *     et `deleted_by`;
 *   - `scan_status`/`scanned_at` ne sont modifiés que par
 *     `setScanResult`;
 *   - RLS est appliquée par `TenantContextRunner`; les lectures ordinaires
 *     excluent explicitement les lignes supprimées.
 *
 * Dépend de :
 *   - `../../../database/sql-repository.ts` pour les requêtes paramétrées;
 *   - `../../../database/tenant-context.ts` pour le contexte RLS;
 *   - `../documents.constants.ts` et `./documents.dto.ts` pour les contrats.
 *
 * Ressources DB touchées : `documents`.
 * Migration d'origine : `0004_accounting` (index de hachage inclus).
 *
 * @module features/documents/documents/documents.repository
 */

import { Injectable } from '@nestjs/common';

import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { DocumentKind } from '../documents.constants';
import type { ListDocumentsQuery } from './documents.dto';

/** Statuts d'analyse permis par l'enum/contrat de la table. */
export type DocumentScanStatus = 'pending' | 'clean' | 'infected' | 'failed';

/**
 * Projection typée de la table `documents`.
 *
 * Les timestamps sont des `Date` (mapping standard du driver PostgreSQL
 * `timestamptz`) et `size_bytes` est une chaîne pour préserver `bigint`.
 */
export interface DocumentsRow {
  id: string;
  organization_id: string;
  uploaded_by: string;
  kind: DocumentKind;
  original_filename: string;
  mime_type: string;
  size_bytes: string;
  sha256: string;
  storage_key: string;
  scan_status: DocumentScanStatus;
  scanned_at: Date | null;
  created_at: Date;
  deleted_at: Date | null;
  deleted_by: string | null;
}

/** Entrée serveur de l'INSERT, après contrôle du flux et calcul du hash. */
export interface CreateUploadedDocument {
  id: string;
  organizationId: string;
  uploadedBy: string;
  kind: DocumentKind;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  storageKey: string;
}

/** Résultat d'une page keyset avec curseur suivant facultatif. */
export interface DocumentsPage {
  items: DocumentsRow[];
  nextCursor: string | null;
}

/** Paramètres privés de suppression logique, attribués côté serveur. */
export interface SoftDeleteDocumentInput {
  documentId: string;
  deletedBy: string;
}

/** Paramètres privés de mise à jour du callback antivirus vérifié. */
export interface SetDocumentScanResultInput {
  documentId: string;
  status: Exclude<DocumentScanStatus, 'pending'>;
  scannedAt: Date;
}

/** Colonnes explicitement projetées pour éviter toute dépendance à `SELECT *`. */
const DOCUMENT_COLUMNS = `
  id, organization_id, uploaded_by, kind, original_filename, mime_type,
  size_bytes, sha256, storage_key, scan_status, scanned_at, created_at,
  deleted_at, deleted_by
`;

/**
 * Dépôt SQL tenant-scopé des documents.
 */
@Injectable()
export class DocumentsRepository extends SqlRepository {
  /**
   * Injecte le runner PostgreSQL partagé et compatible RLS.
   *
   * @param runner Runner de requêtes avec contexte tenant.
   * @returns Une instance liée au runner.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche un document actif ou, seulement si demandé par un use case,
   * inclut une ligne déjà supprimée logiquement.
   *
   * @param ctx Contexte tenant/RLS.
   * @param id UUID du document.
   * @param includeDeleted Autorise la lecture d'une ligne supprimée.
   * @returns Ligne accessible ou `null`.
   */
  async findById(
    ctx: TenantContext,
    id: string,
    includeDeleted = false,
  ): Promise<DocumentsRow | null> {
    return this.queryOne<DocumentsRow>(
      ctx,
      `SELECT ${DOCUMENT_COLUMNS}
         FROM documents
        WHERE id = $1${includeDeleted ? '' : ' AND deleted_at IS NULL'}`,
      [id],
    );
  }

  /**
   * Lecture sans contexte utilisateur réservée au callback signé FastAPI.
   *
   * @param organizationId Tenant fourni par le callback authentifié.
   * @param id UUID du document.
   * @param includeDeleted Inclut une suppression logique pour l'idempotence.
   * @returns Ligne du tenant ou `null`.
   */
  async findByIdFromInternal(
    organizationId: string,
    id: string,
    includeDeleted = false,
  ): Promise<DocumentsRow | null> {
    return this.queryOneAsSystem<DocumentsRow>(
      `SELECT ${DOCUMENT_COLUMNS}
         FROM documents
        WHERE organization_id = $1 AND id = $2${includeDeleted ? '' : ' AND deleted_at IS NULL'}`,
      [organizationId, id],
    );
  }

  /**
   * Liste les documents actifs selon les filtres validés avec un curseur
   * `(created_at, id)` décroissant. Aucune pagination par OFFSET.
   *
   * @param ctx Contexte tenant/RLS.
   * @param query Paramètres validés du DTO.
   * @returns Éléments de la page et curseur permettant de continuer.
   * @throws BadRequestException si le curseur fourni est invalide.
   */
  async list(
    ctx: TenantContext,
    query: ListDocumentsQuery,
  ): Promise<DocumentsPage> {
    const values: unknown[] = [];
    const filters = ['deleted_at IS NULL'];

    if (query.kind) {
      values.push(query.kind);
      filters.push(`kind = $${values.length}`);
    }
    if (query.scanStatus) {
      values.push(query.scanStatus);
      filters.push(`scan_status = $${values.length}`);
    }
    if (query.sha256) {
      values.push(query.sha256);
      filters.push(`sha256 = $${values.length}`);
    }
    if (query.search) {
      values.push(`%${query.search}%`);
      filters.push(`original_filename ILIKE $${values.length}`);
    }

    const cursorClause = buildCursorClause(query.cursor, values.length + 1);
    if (cursorClause) {
      filters.push(cursorClause.where);
      values.push(...cursorClause.params);
    }

    const limit = query.limit;
    values.push(limit + 1);
    const rows = await this.query<DocumentsRow>(
      ctx,
      `SELECT ${DOCUMENT_COLUMNS}
         FROM documents
        WHERE ${filters.join(' AND ')}
        ORDER BY created_at DESC, id DESC
        LIMIT $${values.length}`,
      values,
    );

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);
    return {
      items,
      nextCursor:
        hasMore && last
          ? encodeCursor({ createdAt: last.created_at, id: last.id })
          : null,
    };
  }

  /**
   * Recherche un doublon actif dans la même organisation par empreinte SHA-256.
   *
   * @param ctx Contexte tenant/RLS.
   * @param organizationId Organisation du document candidat.
   * @param sha256 Empreinte calculée sur les octets reçus.
   * @returns Document identique actif ou `null`.
   */
  async findActiveDuplicate(
    ctx: TenantContext,
    organizationId: string,
    sha256: string,
  ): Promise<DocumentsRow | null> {
    return this.queryOne<DocumentsRow>(
      ctx,
      `SELECT ${DOCUMENT_COLUMNS}
         FROM documents
        WHERE organization_id = $1
          AND sha256 = $2
          AND deleted_at IS NULL
        ORDER BY created_at DESC, id DESC
        LIMIT 1`,
      [organizationId, sha256],
    );
  }

  /**
   * Insère les métadonnées d'un objet déjà écrit dans le bucket privé.
   *
   * @param ctx Contexte tenant/RLS.
   * @param input Données vérifiées et calculées par le serveur.
   * @returns Ligne insérée en statut `pending`.
   * @throws Error si l'INSERT ne retourne aucune ligne.
   */
  async createUploaded(
    ctx: TenantContext,
    input: CreateUploadedDocument,
  ): Promise<DocumentsRow> {
    const row = await this.queryOne<DocumentsRow>(
      ctx,
      `INSERT INTO documents (
         id, organization_id, uploaded_by, kind, original_filename,
         mime_type, size_bytes, sha256, storage_key
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING ${DOCUMENT_COLUMNS}`,
      [
        input.id,
        input.organizationId,
        input.uploadedBy,
        input.kind,
        input.originalFilename,
        input.mimeType,
        input.sizeBytes,
        input.sha256,
        input.storageKey,
      ],
    );
    if (!row) {
      throw new Error('Insertion de document sans ligne retournée.');
    }
    return row;
  }

  /**
   * Applique un résultat d'analyse provenant du callback authentifié.
   *
   * @param ctx Contexte de service signé, limité à l'organisation du document.
   * @param input Statut terminal et date d'analyse.
   * @returns Ligne mise à jour, ou `null` si absente/supprimée.
   */
  async setScanResult(
    ctx: TenantContext,
    input: SetDocumentScanResultInput,
  ): Promise<DocumentsRow | null> {
    return this.queryOne<DocumentsRow>(
      ctx,
      `UPDATE documents
          SET scan_status = $1, scanned_at = $2
        WHERE id = $3
          AND deleted_at IS NULL
          AND scan_status = 'pending'
       RETURNING ${DOCUMENT_COLUMNS}`,
      [input.status, input.scannedAt, input.documentId],
    );
  }

  /**
   * Applique une analyse depuis le callback HMAC authentifié, en ciblant
   * explicitement le tenant dans la requête système.
   *
   * @param organizationId Tenant signé du callback.
   * @param input Statut terminal et date d'analyse.
   * @returns Ligne modifiée, ou `null` si non active/en attente.
   */
  async setScanResultFromInternal(
    organizationId: string,
    input: SetDocumentScanResultInput,
  ): Promise<DocumentsRow | null> {
    return this.queryOneAsSystem<DocumentsRow>(
      `UPDATE documents
          SET scan_status = $1, scanned_at = $2
        WHERE organization_id = $3
          AND id = $4
          AND deleted_at IS NULL
          AND scan_status = 'pending'
       RETURNING ${DOCUMENT_COLUMNS}`,
      [input.status, input.scannedAt, organizationId, input.documentId],
    );
  }

  /**
   * Marque un document comme supprimé sans effacer l'objet ni sa ligne.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param input Identifiant du document et utilisateur supprimant.
   * @returns Ligne modifiée; `null` signifie inexistante ou déjà supprimée.
   */
  async softDelete(
    ctx: TenantContext,
    input: SoftDeleteDocumentInput,
  ): Promise<DocumentsRow | null> {
    return this.queryOne<DocumentsRow>(
      ctx,
      `UPDATE documents
          SET deleted_at = now(), deleted_by = $1
        WHERE id = $2
          AND deleted_at IS NULL
       RETURNING ${DOCUMENT_COLUMNS}`,
      [input.deletedBy, input.documentId],
    );
  }
}
