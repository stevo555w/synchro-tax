/**
 * Rôle : rattacher de manière idempotente un document sain à exactement une
 * ressource polymorphe de la même organisation.
 *
 * Avant insertion, le cas d'usage vérifie l'existence/état actif du document
 * et exige `scan_status = 'clean'`. Les FK composites vérifient ensuite que
 * la cible appartient au tenant courant; le trigger `document_links_guard`
 * fournit une seconde défense contre une pièce supprimée/infectée.
 *
 * Dépend de :
 *   - `DocumentsRepository`;
 *   - `DocumentLinksRepository`;
 *   - DTO discriminé de `document-links.dto.ts`.
 *
 * Ressources DB touchées : lecture `documents`, INSERT/lecture
 * `document_links`; l'audit est assuré par l'intercepteur global.
 * Migrations d'origine : `0004_accounting`, `0008_payments_links`,
 * garde `0010_guards_views`.
 *
 * @module features/documents/use-cases/link-document.use-case
 */

import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { DocumentsRepository } from '../documents/documents.repository';
import type { DocumentLinkTarget } from '../document-links/document-links.dto';
import {
  DocumentLinksRepository,
  type DocumentLinksRow,
} from '../document-links/document-links.repository';

/** Entrée préparée par le contrôleur; le tenant et l'utilisateur viennent du contexte. */
export interface LinkDocumentInput {
  documentId: string;
  target: DocumentLinkTarget;
}

/** Projection stable d'un rattachement retourné au client. */
export interface LinkDocumentResult {
  id: string;
  documentId: string;
  target: DocumentLinkTarget;
  linkedAt: string;
  document: {
    filename: string;
    mimeType: string;
    scanStatus: DocumentLinksRow['document_scan_status'];
  };
}

/**
 * Convertit la projection SQL vers une cible polymorphe discriminée.
 *
 * @param row Ligne de lien issue du dépôt.
 * @returns Cible exacte garantie par la contrainte SQL.
 */
function rowTarget(row: DocumentLinksRow): DocumentLinkTarget {
  if (row.organization_profile) {
    return { targetType: 'organization_profile' };
  }
  if (row.accounting_entry_id) {
    return {
      targetType: 'accounting_entry',
      targetId: row.accounting_entry_id,
    };
  }
  if (row.invoice_id) {
    return { targetType: 'invoice', targetId: row.invoice_id };
  }
  if (row.declaration_case_id) {
    return {
      targetType: 'declaration_case',
      targetId: row.declaration_case_id,
    };
  }
  if (row.payment_attempt_id) {
    return {
      targetType: 'payment_attempt',
      targetId: row.payment_attempt_id,
    };
  }
  throw new ConflictException(
    'Le lien documentaire ne contient pas de cible valide.',
  );
}

/**
 * Convertit une ligne DB en réponse de rattachement.
 *
 * @param row Rattachement accompagné des métadonnées documentaires.
 * @returns DTO sans données sensibles d'organisation ou de stockage.
 */
function toResult(row: DocumentLinksRow): LinkDocumentResult {
  return {
    id: row.id,
    documentId: row.document_id,
    target: rowTarget(row),
    linkedAt: row.linked_at.toISOString(),
    document: {
      filename: row.document_filename,
      mimeType: row.document_mime_type,
      scanStatus: row.document_scan_status,
    },
  };
}

/**
 * Cas d'usage de rattachement tenant-scopé.
 */
@Injectable()
export class LinkDocumentUseCase {
  /**
   * Injecte les dépôts nécessaires à la validation et à l'INSERT.
   *
   * @param documents Dépôt de métadonnées documentaires.
   * @param links Dépôt des liens polymorphes.
   */
  constructor(
    private readonly documents: DocumentsRepository,
    private readonly links: DocumentLinksRepository,
  ) {}

  /**
   * Crée un lien ou renvoie le lien identique déjà présent.
   *
   * @param ctx Contexte authentifié et tenant actif.
   * @param input UUID du document et cible discriminée.
   * @returns Lien existant ou nouvellement créé.
   * @throws UnauthorizedException si l'utilisateur/organisation manque.
   * @throws NotFoundException si le document est absent ou supprimé.
   * @throws UnprocessableEntityException si le scan n'est pas `clean`.
   */
  async execute(
    ctx: RequestContext,
    input: LinkDocumentInput,
  ): Promise<LinkDocumentResult> {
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
      throw new UnprocessableEntityException({
        type: 'https://guc.cm/errors/documents.not_linkable',
        title: 'Document non rattachable',
        status: 422,
        detail:
          'Seul un document dont le scan est marqué clean peut être rattaché.',
      });
    }

    const existing = await this.links.findByTarget(
      ctx,
      input.documentId,
      input.target,
    );
    if (existing) return toResult(existing);

    try {
      const created = await this.links.create(
        ctx,
        ctx.organizationId,
        input.documentId,
        ctx.userId,
        input.target,
      );
      return toResult(created);
    } catch (error) {
      if (getSqlState(error) !== '23505') throw error;

      const concurrent = await this.links.findByTarget(
        ctx,
        input.documentId,
        input.target,
      );
      if (concurrent) return toResult(concurrent);
      throw error;
    }
  }
}

/**
 * Extrait le SQLSTATE d'une erreur PostgreSQL sans transformer les autres
 * erreurs ni en propager le message brut dans les journaux.
 *
 * @param error Erreur quelconque d'un adaptateur SQL.
 * @returns Code SQLSTATE si présent.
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
