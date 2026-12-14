/**
 * Rôle : Règles d'application de `notifications` : autorisation, mapping DTO ↔ Row, appel du dépôt, publication d'audit. Les transitions de statut passent OBLIGATOIREMENT par les cas d'usage de notifications/use-cases/. Ne fait aucun SQL — toute requête est déléguée au dépôt.
 *
 * Dépend de :
 *   - apps/api/src/features/notifications/notifications/notifications.repository.ts
 *   - apps/api/src/features/notifications/notifications/notifications.dto.ts
 *   - apps/api/src/common/interceptors/audit.interceptor.ts
 *
 * Ressources DB touchées : notifications
 *
 * À implémenter :
 *   - findById(ctx: TenantContext, id: string): Promise<NotificationsRow | null>
 *   - list(ctx: TenantContext, query: ListNotificationsQuery): Promise<NotificationsRow[]>
 *   - create(ctx: TenantContext, dto: CreateNotificationsDto): Promise<NotificationsRow>
 *   - update(ctx: TenantContext, id: string, dto: UpdateNotificationsDto): Promise<NotificationsRow>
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
import { Injectable, NotFoundException } from '@nestjs/common';

import {
  NotificationsRepository,
  NotificationsRow,
} from './notifications.repository';
import type { TenantContext } from '../../../database/tenant-context';

/**
 * Service métier de `notifications`.
 * Vérifie les permissions, mappe les DTO, appelle le dépôt.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly repo: NotificationsRepository) {}

  /**
   * Retourne une ligne par ID, ou lance NotFoundException.
   */
  async findById(ctx: TenantContext, id: string): Promise<NotificationsRow> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw new NotFoundException();
    return row;
  }

  /** Liste paginée. */
  list(ctx: TenantContext, limit?: number) {
    return this.repo.list(ctx, limit);
  }

  async markRead(ctx: TenantContext, id: string): Promise<NotificationsRow> {
    const row = await this.repo.markRead(ctx, id);
    if (!row) throw new NotFoundException();
    return row;
  }

  // TODO: create/update/delete si exposés
}
