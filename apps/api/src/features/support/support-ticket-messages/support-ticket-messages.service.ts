/**
 * Rôle : Règles d'application de `support_ticket_messages` : autorisation, mapping DTO ↔ Row, appel du dépôt, publication d'audit. Les transitions de statut passent OBLIGATOIREMENT par les cas d'usage de support/use-cases/. Ne fait aucun SQL — toute requête est déléguée au dépôt.
 *
 * Dépend de :
 *   - apps/api/src/features/support/support-ticket-messages/support-ticket-messages.repository.ts
 *   - apps/api/src/features/support/support-ticket-messages/support-ticket-messages.dto.ts
 *   - apps/api/src/common/interceptors/audit.interceptor.ts
 *
 * Ressources DB touchées : support_ticket_messages
 *
 * À implémenter :
 *   - findById(ctx: TenantContext, id: string): Promise<SupportTicketMessagesRow | null>
 *   - list(ctx: TenantContext, query: ListSupportTicketMessagesQuery): Promise<SupportTicketMessagesRow[]>
 *   - create(ctx: TenantContext, dto: CreateSupportTicketMessagesDto): Promise<SupportTicketMessagesRow>
 *   - update(ctx: TenantContext, id: string, dto: UpdateSupportTicketMessagesDto): Promise<SupportTicketMessagesRow>
 *   - delete(ctx: TenantContext, id: string): Promise<void>
 *
 * À respecter :
 *   - Vérifier la permission AVANT toute opération (PermissionsGuard).
 *   - Toute écriture doit produire une ligne audit_events.
 *   - Ne jamais écrire le statut directement : utiliser un cas d'usage dédié.
 *   - Injecter le repository via constructor(private readonly repo: ...).
 *   - Erreurs métier : throw new ConflictException() / NotFoundException() / BadRequestException().
 *
 * Migrations d'origine : 0009_platform
 */
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { SupportTicketMessagesRepository } from './support-ticket-messages.repository';
import type { TenantContext } from '../../../database/tenant-context';

/**
 * Service métier de `support_ticket_messages`.
 * Vérifie les permissions, mappe les DTO, appelle le dépôt.
 */
@Injectable()
export class SupportTicketMessagesService {
  constructor(private readonly repo: SupportTicketMessagesRepository) {}

  /**
   * Retourne une ligne par ID, ou lance NotFoundException.
   */
  async listForTicket(ctx: TenantContext, ticketId: string) {
    const rows = await this.repo.listForTicket(ctx, ticketId);
    return rows;
  }

  async reply(
    ctx: TenantContext,
    ticketId: string,
    body: string,
    isInternal = false,
  ) {
    if (body.trim().length < 1 || body.trim().length > 5000)
      throw new BadRequestException();
    const row = await this.repo.reply(ctx, ticketId, body, isInternal);
    if (!row) throw new NotFoundException();
    return row;
  }

  // TODO: create/update/delete si exposés
}
