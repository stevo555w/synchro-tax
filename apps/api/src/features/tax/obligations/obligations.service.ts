/**
 * Service applicatif des lectures et de l'administration des obligations
 * générées.
 *
 * Les lectures organisationnelles exigent l'organisation déjà vérifiée par
 * les gardes et passent par les tables protégées par RLS. Les méthodes
 * plateforme ne sont appelées que par `PlatformObligationsController`,
 * protégé par un rôle plateforme et `platform.validate_rules`; elles
 * s'appuient sur la vue prévue pour l'administration globale.
 *
 * Aucune mutation CRUD n'est proposée : la génération appartient à son
 * use-case, l'acceptation d'une déclaration clôt l'obligation via le trigger
 * SQL, et aucune transition de statut arbitraire n'est permise.
 *
 * Dépend de `OrganizationObligationsRepository` et des contrats Zod/OpenAPI
 * de `organization-obligations.dto.ts`.
 *
 * Ressources DB touchées indirectement : `organization_obligations`,
 * `tax_obligation_types`, `declaration_cases`, `v_obligations_overview`.
 *
 * Migrations d'origine : `0007_tax_declarations`, `0010_guards_views`,
 * `0011_row_level_security`.
 */
import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  ListOrganizationObligationsQuery,
  ListOrganizationObligationsResponseDto,
  ListPlatformObligationsQuery,
  ListPlatformObligationsResponseDto,
  OrganizationObligationResponse,
  PlatformOrganizationObligationResponse,
} from './obligations.dto';
import {
  OrganizationObligationsRepository,
  type OrganizationObligationRow,
  type PlatformObligationRow,
} from './obligations.repository';

/** Service des consultations organisationnelles et plateforme des obligations. */
@Injectable()
export class OrganizationObligationsService {
  /**
   * @param repository Dépôt SQL des projections tenant et plateforme.
   */
  constructor(private readonly repository: OrganizationObligationsRepository) {}

  /**
   * Liste les obligations de l'organisation active.
   *
   * @param ctx Contexte enrichi par les gardes globaux.
   * @param query Filtres et pagination validés par Zod.
   * @returns Une page d'obligations et son curseur éventuel.
   * @throws InternalServerErrorException si aucun tenant n'a été posé.
   */
  async list(
    ctx: RequestContext,
    query: ListOrganizationObligationsQuery,
  ): Promise<ListOrganizationObligationsResponseDto> {
    const organizationId = this.requireOrganizationContext(ctx);
    const result = await this.repository.list(ctx, organizationId, query);
    return {
      items: result.rows.map((row) => this.toOrganizationResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Charge une obligation appartenant au tenant actif.
   *
   * @param ctx Contexte authentifié et limité aux organisations accessibles.
   * @param id UUID de l'obligation.
   * @returns La projection complète pour l'organisation.
   * @throws InternalServerErrorException si le contexte tenant manque.
   * @throws NotFoundException si l'obligation est absente ou hors tenant.
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<OrganizationObligationResponse> {
    const organizationId = this.requireOrganizationContext(ctx);
    const row = await this.repository.findById(ctx, organizationId, id);
    if (!row) throw this.organizationNotFound();
    return this.toOrganizationResponse(row);
  }

  /**
   * Liste les obligations de toutes les organisations dans le périmètre
   * plateforme.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres incluant éventuellement `organizationId` en query.
   * @returns Une page d'obligations et son curseur de continuation.
   */
  async listForPlatform(
    ctx: RequestContext,
    query: ListPlatformObligationsQuery,
  ): Promise<ListPlatformObligationsResponseDto> {
    const result = await this.repository.listForPlatform(ctx, query);
    return {
      items: result.rows.map((row) => this.toPlatformResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Consulte une obligation depuis la vue plateforme, avec filtre tenant
   * facultatif fourni dans la query-string.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de l'obligation.
   * @param organizationId Filtre d'organisation facultatif.
   * @returns La projection globale ou 404 si elle ne correspond pas au filtre.
   * @throws NotFoundException si l'obligation n'existe pas dans ce périmètre.
   */
  async findByIdForPlatform(
    ctx: RequestContext,
    id: string,
    organizationId?: string,
  ): Promise<PlatformOrganizationObligationResponse> {
    const row = await this.repository.findByIdForPlatform(
      ctx,
      id,
      organizationId,
    );
    if (!row) throw this.platformNotFound();
    return this.toPlatformResponse(row);
  }

  /**
   * Exige le tenant posé par `OrganizationGuard` ou par la session active.
   *
   * @param ctx Contexte de requête construit par les gardes.
   * @returns UUID de l'organisation active.
   * @throws InternalServerErrorException si le contexte manque.
   */
  private requireOrganizationContext(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'OrganizationObligationsService : organizationId absent; vérifier OrganizationGuard.',
      );
    }
    return ctx.organizationId;
  }

  /** Convertit les dates SQL et les valeurs nullables en contrat HTTP. */
  private toOrganizationResponse(
    row: OrganizationObligationRow,
  ): OrganizationObligationResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      obligationTypeId: row.obligationTypeId,
      obligationCode: row.obligationCode,
      obligationLabel: row.obligationLabel,
      frequency: row.frequency,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      dueDate: row.dueDate,
      status: row.status,
      generatedAt: row.generatedAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
      waivedReason: row.waivedReason,
      declarationCaseId: row.declarationCaseId,
      declarationReference: row.declarationReference,
      declarationStatus: row.declarationStatus,
      daysUntilDue: row.daysUntilDue,
      isOverdue: row.isOverdue,
    };
  }

  /** Convertit la projection globale de la vue sans lire les tables tenant. */
  private toPlatformResponse(
    row: PlatformObligationRow,
  ): PlatformOrganizationObligationResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      obligationCode: row.obligationCode,
      obligationLabel: row.obligationLabel,
      frequency: row.frequency,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      dueDate: row.dueDate,
      status: row.status,
      declarationCaseId: row.declarationCaseId,
      declarationReference: row.declarationReference,
      declarationStatus: row.declarationStatus,
      daysUntilDue: row.daysUntilDue,
      isOverdue: row.isOverdue,
    };
  }

  /** 404 uniforme pour une obligation hors organisation active. */
  private organizationNotFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-obligation-not-found',
      title: 'Obligation fiscale introuvable',
      status: 404,
      detail:
        'Aucune obligation ne correspond à cet identifiant dans cette organisation.',
      code: 'tax_obligations.not_found',
    });
  }

  /** 404 pour une entrée absente de la vue plateforme. */
  private platformNotFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-obligation-not-found',
      title: 'Obligation fiscale introuvable',
      status: 404,
      detail: 'Aucune obligation ne correspond à cet identifiant.',
      code: 'tax_obligations.not_found',
    });
  }
}
