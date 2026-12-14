/**
 * Rôle : Règles d'application de `notification_preferences` : autorisation, mapping DTO ↔ Row, appel du dépôt, publication d'audit. Les transitions de statut passent OBLIGATOIREMENT par les cas d'usage de notifications/use-cases/. Ne fait aucun SQL — toute requête est déléguée au dépôt.
 *
 * Dépend de :
 *   - apps/api/src/features/notifications/notification-preferences/notification-preferences.repository.ts
 *   - apps/api/src/features/notifications/notification-preferences/notification-preferences.dto.ts
 *   - apps/api/src/common/interceptors/audit.interceptor.ts
 *
 * Ressources DB touchées : notification_preferences
 *
 * À implémenter :
 *   - findById(ctx: TenantContext, id: string): Promise<NotificationPreferencesRow | null>
 *   - list(ctx: TenantContext, query: ListNotificationPreferencesQuery): Promise<NotificationPreferencesRow[]>
 *   - create(ctx: TenantContext, dto: CreateNotificationPreferencesDto): Promise<NotificationPreferencesRow>
 *   - update(ctx: TenantContext, id: string, dto: UpdateNotificationPreferencesDto): Promise<NotificationPreferencesRow>
 *   - delete(ctx: TenantContext, id: string): Promise<void>
 *
 * À respecter :
 *   - Vérifier la permission AVANT toute opération (PermissionsGuard).
 *   - Toute écriture doit produire une ligne audit_events.
 *   - Ne jamais écrire le statut directement : utiliser un cas d'usage dédié.
 *   - Injecter le repository via constructor(private readonly repo: ...).
 *   - Erreurs métier : throw new ConflictException() / NotFoundException() / BadRequestException().
 *
 * Migrations d'origine : 0019_channels_security
 */
import { Injectable, NotFoundException } from '@nestjs/common';

import {
  NotificationPreferencesRepository,
  NotificationPreferencesRow,
} from './notification-preferences.repository';
import type { TenantContext } from '../../../database/tenant-context';

/**
 * Service métier de `notification_preferences`.
 * Vérifie les permissions, mappe les DTO, appelle le dépôt.
 */
@Injectable()
export class NotificationPreferencesService {
  constructor(private readonly repo: NotificationPreferencesRepository) {}

  /**
   * Retourne une ligne par ID, ou lance NotFoundException.
   */
  async findById(
    ctx: TenantContext,
    id: string,
  ): Promise<NotificationPreferencesRow> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw new NotFoundException();
    return row;
  }

  /** Liste paginée. */
  list(ctx: TenantContext, limit?: number) {
    return this.repo.list(ctx, limit);
  }

  setEnabled(
    ctx: TenantContext,
    eventType: string,
    channel: 'in_app' | 'email' | 'sms' | 'push',
    isEnabled: boolean,
  ) {
    return this.repo.setEnabled(ctx, eventType, channel, isEnabled);
  }

  // TODO: create/update/delete si exposés
}
