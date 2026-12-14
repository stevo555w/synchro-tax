/**
 * Rôle : façade métier des rattachements documentaires. Les validations de
 * document sain/idempotence sont déléguées au use case; le dépôt assure les
 * FK composites et contraintes d'unicité.
 *
 * Dépend de :
 *   - `DocumentLinksRepository`;
 *   - `LinkDocumentUseCase`;
 *   - DTO Zod de `document-links.dto.ts`.
 *
 * Ressources DB touchées : `document_links`; lecture jointe `documents`.
 * Toute écriture HTTP est auditée par l'intercepteur global.
 *
 * @module features/documents/document-links/document-links.service
 */

import {
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateDocumentLinkDto,
  ListDocumentLinksQuery,
} from './document-links.dto';
import {
  DocumentLinksRepository,
  type DocumentLinksPage,
  type DocumentLinksRow,
  type ListDocumentLinksByDocumentQuery,
} from './document-links.repository';
import { LinkDocumentUseCase } from '../use-cases/link-document.use-case';

/** Représentation HTTP simplifiée d'un lien. */
export interface DocumentLinkResponse {
  id: string;
  documentId: string;
  targetType:
    | 'accounting_entry'
    | 'invoice'
    | 'declaration_case'
    | 'payment_attempt'
    | 'organization_profile';
  targetId: string | null;
  organizationProfile: boolean;
  linkedAt: string;
  document: {
    filename: string;
    mimeType: string;
    scanStatus: DocumentLinksRow['document_scan_status'];
  };
}

/** Page de liens avec curseur suivant facultatif. */
export interface DocumentLinksResponse {
  items: DocumentLinkResponse[];
  nextCursor: string | null;
}

/**
 * Convertit une ligne DB en réponse stable.
 *
 * @param row Rattachement accompagné du résumé document.
 * @returns DTO sans clés organisationnelles sensibles.
 */
function toResponse(row: DocumentLinksRow): DocumentLinkResponse {
  let targetType: DocumentLinkResponse['targetType'];
  let targetId: string | null;
  if (row.organization_profile) {
    targetType = 'organization_profile';
    targetId = null;
  } else if (row.accounting_entry_id) {
    targetType = 'accounting_entry';
    targetId = row.accounting_entry_id;
  } else if (row.invoice_id) {
    targetType = 'invoice';
    targetId = row.invoice_id;
  } else if (row.declaration_case_id) {
    targetType = 'declaration_case';
    targetId = row.declaration_case_id;
  } else if (row.payment_attempt_id) {
    targetType = 'payment_attempt';
    targetId = row.payment_attempt_id;
  } else {
    throw new InternalServerErrorException(
      'Le rattachement ne contient aucune cible valide.',
    );
  }
  return {
    id: row.id,
    documentId: row.document_id,
    targetType,
    targetId,
    organizationProfile: row.organization_profile,
    linkedAt: row.linked_at.toISOString(),
    document: {
      filename: row.document_filename,
      mimeType: row.document_mime_type,
      scanStatus: row.document_scan_status,
    },
  };
}

/**
 * Service d'application des liens documentaires.
 */
@Injectable()
export class DocumentLinksService {
  /**
   * Injecte le dépôt et le use case de création.
   *
   * @param repo Dépôt tenant-scopé.
   * @param linkDocument Use case de validation et rattachement idempotent.
   */
  constructor(
    private readonly repo: DocumentLinksRepository,
    private readonly linkDocument: LinkDocumentUseCase,
  ) {}

  /**
   * Liste les pièces rattachées à une cible donnée.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param query Cible, limite et curseur validés.
   * @returns Page de rattachements.
   */
  async list(
    ctx: RequestContext,
    query: ListDocumentLinksQuery,
  ): Promise<DocumentLinksResponse> {
    const page: DocumentLinksPage = await this.repo.list(ctx, query);
    return {
      items: page.items.map(toResponse),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Liste les liens d'un document pour son endpoint de détail.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document.
   * @param query Pagination keyset.
   * @returns Page de cibles avec résumé du document.
   */
  async listByDocument(
    ctx: RequestContext,
    documentId: string,
    query: ListDocumentLinksByDocumentQuery = { limit: 50 },
  ): Promise<DocumentLinksResponse> {
    const page = await this.repo.listByDocument(ctx, documentId, query);
    return {
      items: page.items.map(toResponse),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Rattache une pièce propre; un lien déjà existant est renvoyé tel quel.
   *
   * @param ctx Contexte utilisateur et organisation.
   * @param documentId UUID du document parent.
   * @param target Cible discriminée.
   * @returns Nouveau lien ou lien identique préexistant.
   */
  create(
    ctx: RequestContext,
    documentId: string,
    target: CreateDocumentLinkDto,
  ) {
    return this.linkDocument.execute(ctx, { documentId, target });
  }

  /**
   * Détache un lien tout en conservant la pièce documentaire.
   *
   * @param ctx Contexte utilisateur/RLS.
   * @param documentId UUID du document parent.
   * @param linkId UUID du lien.
   * @returns Promise résolue après suppression du lien.
   * @throws NotFoundException si le lien n'appartient pas à ce document/tenant.
   */
  async delete(
    ctx: RequestContext,
    documentId: string,
    linkId: string,
  ): Promise<void> {
    const existing = await this.repo.findById(ctx, documentId, linkId);
    if (!existing) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/documents.link_not_found',
        title: 'Rattachement introuvable',
        status: 404,
        detail: 'Le rattachement est absent de ce document.',
      });
    }
    const deleted = await this.repo.delete(ctx, documentId, linkId);
    if (deleted !== 1) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/documents.link_not_found',
        title: 'Rattachement introuvable',
        status: 404,
        detail: 'Le rattachement a déjà été supprimé.',
      });
    }
  }
}
