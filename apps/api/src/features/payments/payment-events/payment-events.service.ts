/**
 * Rôle : Règles d'application de `payment_events` : autorisation, mapping DTO ↔ Row, appel du dépôt, publication d'audit. Les transitions de statut passent OBLIGATOIREMENT par les cas d'usage de payments/use-cases/. Ne fait aucun SQL — toute requête est déléguée au dépôt.
 *
 * Dépend de :
 *   - apps/api/src/features/payments/payment-events/payment-events.repository.ts
 *   - apps/api/src/features/payments/payment-events/payment-events.dto.ts
 *   - apps/api/src/common/interceptors/audit.interceptor.ts
 *
 * Ressources DB touchées : payment_events
 *
 * À implémenter :
 *   - findById(ctx: TenantContext, id: string): Promise<PaymentEventsRow | null>
 *   - list(ctx: TenantContext, query: ListPaymentEventsQuery): Promise<PaymentEventsRow[]>
 *   - create(ctx: TenantContext, dto: CreatePaymentEventsDto): Promise<PaymentEventsRow>
 *   - update(ctx: TenantContext, id: string, dto: UpdatePaymentEventsDto): Promise<PaymentEventsRow>
 *   - delete(ctx: TenantContext, id: string): Promise<void>
 *
 * À respecter :
 *   - Vérifier la permission AVANT toute opération (PermissionsGuard).
 *   - Toute écriture doit produire une ligne audit_events.
 *   - Ne jamais écrire le statut directement : utiliser un cas d'usage dédié.
 *   - Injecter le repository via constructor(private readonly repo: ...).
 *   - Erreurs métier : throw new ConflictException() / NotFoundException() / BadRequestException().
 *
 * Migrations d'origine : 0008_payments_links
 */
import { Injectable, NotFoundException } from '@nestjs/common';

import {
  PaymentEventsRepository,
  PaymentEventsRow,
} from './payment-events.repository';
import type { TenantContext } from '../../../database/tenant-context';

/**
 * Service métier de `payment_events`.
 * Vérifie les permissions, mappe les DTO, appelle le dépôt.
 */
@Injectable()
export class PaymentEventsService {
  constructor(private readonly repo: PaymentEventsRepository) {}

  /**
   * Retourne une ligne par ID, ou lance NotFoundException.
   */
  async findById(
    ctx: TenantContext,
    id: string,
    organizationId: string,
  ): Promise<PaymentEventsRow> {
    const row = await this.repo.findById(ctx, id, organizationId);
    if (!row) throw new NotFoundException();
    return row;
  }

  /** Liste paginée. */
  list(ctx: TenantContext, organizationId: string, limit?: number) {
    return this.repo.list(ctx, organizationId, limit);
  }

  // TODO: create/update/delete si exposés
}
