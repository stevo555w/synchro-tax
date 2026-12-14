/**
 * Rôle : dépôt tenant-scopé des preuves `document_timestamps`. Les jetons
 * signés sont enregistrés en `bytea` et ne sont jamais modifiés/supprimés.
 *
 * Contraintes SQL :
 *   - FK composite `(document_id, organization_id)`;
 *   - unicité `(document_id, authority, stamped_at)`;
 *   - `document_timestamps_guard` refuse DELETE et toute mutation sauf la
 *     première écriture de `verified_at`;
 *   - vérification conditionnelle `verified_at IS NULL` protège le trigger.
 *
 * Dépend de :
 *   - `SqlRepository`, `TenantContextRunner`;
 *   - helpers keyset de `common/pagination/cursor`.
 *
 * Ressources DB touchées : `document_timestamps`.
 * Migration d'origine : `0016_declarations_advanced`.
 *
 * @module features/documents/document-timestamps/document-timestamps.repository
 */

import { Injectable } from '@nestjs/common';
import {
  buildCursorClause,
  encodeCursor,
} from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { ListDocumentTimestampsQuery } from './document-timestamps.dto';

/** Projection typée de la table immuable. */
export interface DocumentTimestampsRow {
  id: string;
  organization_id: string;
  document_id: string;
  authority: string;
  hash_algorithm: 'sha256';
  token: Buffer;
  stamped_at: Date;
  verified_at: Date | null;
  created_at: Date;
}

/** Page keyset des preuves d'un document. */
export interface DocumentTimestampsPage {
  items: DocumentTimestampsRow[];
  nextCursor: string | null;
}

/** Colonnes explicitement projetées depuis la table. */
const TIMESTAMP_COLUMNS = `
  id, organization_id, document_id, authority, hash_algorithm, token,
  stamped_at, verified_at, created_at
`;

/**
 * Dépôt SQL des preuves TSA immuables.
 */
@Injectable()
export class DocumentTimestampsRepository extends SqlRepository {
  /**
   * Injecte le runner PostgreSQL RLS.
   *
   * @param runner Runner de requêtes tenant-scopées.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche une preuve sous son document.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document parent.
   * @param timestampId UUID de la preuve.
   * @returns Preuve ou `null`.
   */
  async findById(
    ctx: TenantContext,
    documentId: string,
    timestampId: string,
  ): Promise<DocumentTimestampsRow | null> {
    return this.queryOne<DocumentTimestampsRow>(
      ctx,
      `SELECT ${TIMESTAMP_COLUMNS}
         FROM document_timestamps
        WHERE document_id = $1 AND id = $2`,
      [documentId, timestampId],
    );
  }

  /**
   * Recherche une preuve par clé naturelle pour absorber une répétition
   * concurrente de demande TSA.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document.
   * @param authority Autorité issue du jeton TSA.
   * @param stampedAt Date signée issue du jeton.
   * @returns Preuve existante ou `null`.
   */
  async findByIdentity(
    ctx: TenantContext,
    documentId: string,
    authority: string,
    stampedAt: Date,
  ): Promise<DocumentTimestampsRow | null> {
    return this.queryOne<DocumentTimestampsRow>(
      ctx,
      `SELECT ${TIMESTAMP_COLUMNS}
         FROM document_timestamps
        WHERE document_id = $1
          AND authority = $2
          AND stamped_at = $3
        LIMIT 1`,
      [documentId, authority, stampedAt],
    );
  }

  /**
   * Liste les preuves d'un document par pagination keyset décroissante.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document.
   * @param query Limite et curseur validés.
   * @returns Page et curseur suivant facultatif.
   */
  async listByDocument(
    ctx: TenantContext,
    documentId: string,
    query: ListDocumentTimestampsQuery,
  ): Promise<DocumentTimestampsPage> {
    const values: unknown[] = [documentId];
    const cursorClause = buildCursorClause(query.cursor, 2);
    const filters = ['document_id = $1'];
    if (cursorClause) {
      filters.push(cursorClause.where);
      values.push(...cursorClause.params);
    }
    values.push(query.limit + 1);
    const rows = await this.query<DocumentTimestampsRow>(
      ctx,
      `SELECT ${TIMESTAMP_COLUMNS}
         FROM document_timestamps
        WHERE ${filters.join(' AND ')}
        ORDER BY created_at DESC, id DESC
        LIMIT $${values.length}`,
      values,
    );
    const hasMore = rows.length > query.limit;
    const items = hasMore ? rows.slice(0, query.limit) : rows;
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
   * Insère une preuve TSA sans exposer de mise à jour générique.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param organizationId Tenant courant.
   * @param documentId UUID du document.
   * @param authority Nom contrôlé de l'autorité TSA.
   * @param token Jeton décodé, longueur validée par le use case.
   * @param stampedAt Date contenue dans le résultat TSA.
   * @returns Preuve insérée.
   * @throws Error si l'INSERT ne retourne aucune ligne.
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    documentId: string,
    authority: string,
    token: Buffer,
    stampedAt: Date,
  ): Promise<DocumentTimestampsRow> {
    const row = await this.queryOne<DocumentTimestampsRow>(
      ctx,
      `INSERT INTO document_timestamps (
         organization_id, document_id, authority, hash_algorithm, token,
         stamped_at
       ) VALUES ($1, $2, $3, 'sha256', $4, $5)
       RETURNING ${TIMESTAMP_COLUMNS}`,
      [organizationId, documentId, authority, token, stampedAt],
    );
    if (!row) {
      throw new Error('Insertion de preuve TSA sans ligne retournée.');
    }
    return row;
  }

  /**
   * Enregistre la première vérification cryptographique, une seule fois.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID parent.
   * @param timestampId UUID de la preuve.
   * @param verifiedAt Date de vérification validée.
   * @returns Ligne mise à jour, ou `null` si déjà vérifiée/absente.
   */
  async markVerified(
    ctx: TenantContext,
    documentId: string,
    timestampId: string,
    verifiedAt: Date,
  ): Promise<DocumentTimestampsRow | null> {
    return this.queryOne<DocumentTimestampsRow>(
      ctx,
      `UPDATE document_timestamps
          SET verified_at = $1
        WHERE document_id = $2
          AND id = $3
          AND verified_at IS NULL
       RETURNING ${TIMESTAMP_COLUMNS}`,
      [verifiedAt, documentId, timestampId],
    );
  }
}
