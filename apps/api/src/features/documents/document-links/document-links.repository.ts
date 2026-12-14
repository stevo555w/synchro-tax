/**
 * Rôle : dépôt SQL de `document_links`; assure le filtrage tenant, les
 * rattachements polymorphes et les suppressions physiques de liens (le
 * document lui-même reste conservé).
 *
 * Contraintes SQL :
 *   - FK composites sur le document et les cibles, toutes tenant-scopées;
 *   - `document_links_exactly_one_target` impose une cible;
 *   - index uniques partiels par cible rendent une répétition concurrente
 *     détectable en `23505`;
 *   - `document_links_guard` refuse un document supprimé ou infecté;
 *   - les opérations SQL restent paramétrées, sauf identifiants de colonne
 *     choisis exclusivement dans la constante locale exhaustive.
 *
 * Dépend de :
 *   - `SqlRepository`, `TenantContextRunner`, helpers keyset;
 *   - DTO discriminé de `document-links.dto.ts`.
 *
 * Ressources DB touchées : `document_links`, lecture jointe de `documents`.
 * Migration d'origine : `0008_payments_links`; garde `0010_guards_views`.
 *
 * @module features/documents/document-links/document-links.repository
 */

import { BadRequestException, Injectable } from '@nestjs/common';

import { decodeCursor, encodeCursor } from '../../../common/pagination/cursor';
import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  DocumentLinkTarget,
  ListDocumentLinksQuery,
} from './document-links.dto';
import { DocumentLinkTargetSchema } from './document-links.dto';

/** Projection du rattachement avec juste assez de détails UI sur la pièce. */
export interface DocumentLinksRow {
  id: string;
  organization_id: string;
  document_id: string;
  accounting_entry_id: string | null;
  invoice_id: string | null;
  declaration_case_id: string | null;
  payment_attempt_id: string | null;
  organization_profile: boolean;
  linked_by: string;
  linked_at: Date;
  document_filename: string;
  document_mime_type: string;
  document_scan_status: 'pending' | 'clean' | 'infected' | 'failed';
}

/** Page keyset des liens d'une cible. */
export interface DocumentLinksPage {
  items: DocumentLinksRow[];
  nextCursor: string | null;
}

/** Pagination d'une liste de liens rattachés directement à un document. */
export interface ListDocumentLinksByDocumentQuery {
  limit: number;
  cursor?: string;
}

/** Cible déjà normalisée en colonnes SQL. */
export interface DocumentLinkTargetColumns {
  targetType: DocumentLinkTarget['targetType'];
  targetId?: string;
}

/** Colonne SQL pour un target type autorisé par le DTO, jamais user-defined. */
const TARGET_COLUMN: Partial<Record<DocumentLinkTarget['targetType'], string>> =
  {
    accounting_entry: 'accounting_entry_id',
    invoice: 'invoice_id',
    declaration_case: 'declaration_case_id',
    payment_attempt: 'payment_attempt_id',
  };

/** Colonnes explicites de la projection utilisée par les handlers. */
const LINK_COLUMNS = `
  l.id, l.organization_id, l.document_id, l.accounting_entry_id,
  l.invoice_id, l.declaration_case_id, l.payment_attempt_id,
  l.organization_profile, l.linked_by, l.linked_at,
  d.original_filename AS document_filename,
  d.mime_type AS document_mime_type,
  d.scan_status AS document_scan_status
`;

/**
 * Transforme une cible typée en nom de colonne statique et valeur SQL.
 *
 * @param target Cible issue du schéma discriminé.
 * @returns Colonne et valeur à utiliser dans une requête paramétrée.
 * @throws BadRequestException si l'identifiant requis manque.
 */
function targetPredicate(target: DocumentLinkTargetColumns): {
  sql: string;
  value?: string;
} {
  if (target.targetType === 'organization_profile') {
    return { sql: 'l.organization_profile = true' };
  }
  const column = TARGET_COLUMN[target.targetType];
  if (!column || !target.targetId) {
    throw new BadRequestException('La cible du rattachement est invalide.');
  }
  return { sql: `l.${column} = $1`, value: target.targetId };
}

/**
 * Dépôt SQL des rattachements documentaires.
 */
@Injectable()
export class DocumentLinksRepository extends SqlRepository {
  /**
   * Injecte le runner RLS partagé.
   *
   * @param runner Runner de requêtes PostgreSQL.
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Recherche un rattachement sous son document.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document parent.
   * @param linkId UUID du lien.
   * @returns Lien actif du document ou `null`.
   */
  async findById(
    ctx: TenantContext,
    documentId: string,
    linkId: string,
  ): Promise<DocumentLinksRow | null> {
    return this.queryOne<DocumentLinksRow>(
      ctx,
      `SELECT ${LINK_COLUMNS}
         FROM document_links l
         JOIN documents d
           ON d.id = l.document_id
          AND d.organization_id = l.organization_id
        WHERE l.document_id = $1
          AND l.id = $2
          AND d.deleted_at IS NULL`,
      [documentId, linkId],
    );
  }

  /**
   * Recherche le lien exact pour idempotence fonctionnelle.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID de la pièce.
   * @param target Cible normalisée.
   * @returns Lien existant ou `null`.
   */
  async findByTarget(
    ctx: TenantContext,
    documentId: string,
    target: DocumentLinkTarget,
  ): Promise<DocumentLinksRow | null> {
    const predicate = targetPredicate(target);
    const values: unknown[] = [documentId];
    let targetFilter = predicate.sql;
    if (predicate.value) {
      values.push(predicate.value);
      targetFilter = targetFilter.replace('$1', `$${values.length}`);
    }
    return this.queryOne<DocumentLinksRow>(
      ctx,
      `SELECT ${LINK_COLUMNS}
         FROM document_links l
         JOIN documents d
           ON d.id = l.document_id
          AND d.organization_id = l.organization_id
        WHERE l.document_id = $1
          AND ${targetFilter}
          AND d.deleted_at IS NULL
        LIMIT 1`,
      values,
    );
  }

  /**
   * Liste et pagine les pièces actuellement rattachées à une seule cible.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param query Cible, limite et curseur validés.
   * @returns Page triée par `linked_at DESC, id DESC`.
   * @throws BadRequestException si le curseur contient une date invalide.
   */
  async list(
    ctx: TenantContext,
    query: ListDocumentLinksQuery,
  ): Promise<DocumentLinksPage> {
    const target = DocumentLinkTargetSchema.parse({
      targetType: query.targetType,
      ...(query.targetId ? { targetId: query.targetId } : {}),
    });
    const predicate = targetPredicate(target);
    const values: unknown[] = [];
    let targetFilter = predicate.sql;
    if (predicate.value) {
      values.push(predicate.value);
      targetFilter = targetFilter.replace('$1', `$${values.length}`);
    }
    const filters = [targetFilter, 'd.deleted_at IS NULL'];

    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      if (
        !Number.isFinite(Date.parse(cursor.createdAt)) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          cursor.id,
        )
      ) {
        throw new BadRequestException('Curseur de rattachement invalide.');
      }
      values.push(cursor.createdAt, cursor.id);
      filters.push(
        `(l.linked_at, l.id) < ($${values.length - 1}, $${values.length})`,
      );
    }

    values.push(query.limit + 1);
    const rows = await this.query<DocumentLinksRow>(
      ctx,
      `SELECT ${LINK_COLUMNS}
         FROM document_links l
         JOIN documents d
           ON d.id = l.document_id
          AND d.organization_id = l.organization_id
        WHERE ${filters.join(' AND ')}
        ORDER BY l.linked_at DESC, l.id DESC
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
          ? encodeCursor({ createdAt: last.linked_at, id: last.id })
          : null,
    };
  }

  /**
   * Liste tous les rattachements d'une pièce, indépendamment de leur cible.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document parent.
   * @param query Pagination keyset.
   * @returns Page des liens actifs avec curseur suivant.
   */
  async listByDocument(
    ctx: TenantContext,
    documentId: string,
    query: ListDocumentLinksByDocumentQuery,
  ): Promise<DocumentLinksPage> {
    const values: unknown[] = [documentId];
    const filters = ['l.document_id = $1', 'd.deleted_at IS NULL'];
    const cursorClause = query.cursor ? decodeCursor(query.cursor) : undefined;
    if (cursorClause) {
      if (
        !Number.isFinite(Date.parse(cursorClause.createdAt)) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          cursorClause.id,
        )
      ) {
        throw new BadRequestException('Curseur de rattachement invalide.');
      }
      values.push(cursorClause.createdAt, cursorClause.id);
      filters.push(
        `(l.linked_at, l.id) < ($${values.length - 1}, $${values.length})`,
      );
    }
    values.push(query.limit + 1);
    const rows = await this.query<DocumentLinksRow>(
      ctx,
      `SELECT ${LINK_COLUMNS}
         FROM document_links l
         JOIN documents d
           ON d.id = l.document_id
          AND d.organization_id = l.organization_id
        WHERE ${filters.join(' AND ')}
        ORDER BY l.linked_at DESC, l.id DESC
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
          ? encodeCursor({ createdAt: last.linked_at, id: last.id })
          : null,
    };
  }

  /**
   * Crée un lien en laissant les contraintes SQL arbitrer la cohérence des FK.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param organizationId Tenant fourni par le RequestContext.
   * @param documentId UUID du document.
   * @param linkedBy UUID de l'utilisateur courant.
   * @param target Cible discriminée.
   * @returns Lien créé et nom/MIME du document.
   */
  async create(
    ctx: TenantContext,
    organizationId: string,
    documentId: string,
    linkedBy: string,
    target: DocumentLinkTarget,
  ): Promise<DocumentLinksRow> {
    const commonColumns = ['organization_id', 'document_id', 'linked_by'];
    const values: unknown[] = [organizationId, documentId, linkedBy];
    const targetColumns: string[] = [];
    if (target.targetType === 'organization_profile') {
      targetColumns.push('organization_profile');
      values.push(true);
    } else {
      const column = TARGET_COLUMN[target.targetType];
      if (!column || !target.targetId) {
        throw new BadRequestException('La cible du rattachement est invalide.');
      }
      targetColumns.push(column);
      values.push(target.targetId);
    }
    const columns = [...commonColumns, ...targetColumns];
    const placeholders = values.map((_, index) => `$${index + 1}`);
    return this.queryOne<DocumentLinksRow>(
      ctx,
      `WITH inserted AS (
         INSERT INTO document_links (${columns.join(', ')})
         VALUES (${placeholders.join(', ')})
         RETURNING id, organization_id, document_id, accounting_entry_id,
           invoice_id, declaration_case_id, payment_attempt_id,
           organization_profile, linked_by, linked_at
       )
       SELECT i.id, i.organization_id, i.document_id, i.accounting_entry_id,
         i.invoice_id, i.declaration_case_id, i.payment_attempt_id,
         i.organization_profile, i.linked_by, i.linked_at,
         d.original_filename AS document_filename,
         d.mime_type AS document_mime_type,
         d.scan_status AS document_scan_status
       FROM inserted i
       JOIN documents d
         ON d.id = i.document_id AND d.organization_id = i.organization_id`,
      values,
    ).then((row) => {
      if (!row) throw new Error('Insertion de lien sans ligne retournée.');
      return row;
    });
  }

  /**
   * Détache physiquement un lien; la pièce documentaire demeure immuable.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document parent.
   * @param linkId UUID du lien à détacher.
   * @returns Nombre de liens supprimés (0 ou 1).
   */
  async delete(
    ctx: TenantContext,
    documentId: string,
    linkId: string,
  ): Promise<number> {
    return this.execute(
      ctx,
      `DELETE FROM document_links
        WHERE document_id = $1 AND id = $2`,
      [documentId, linkId],
    );
  }
}
