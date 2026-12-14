/**
 * Service applicatif en lecture seule des instantanés de calcul fiscal.
 *
 * Les calculs sont append-only. Leur création orchestre la résolution de la
 * règle, la validation des écritures comptables, l'appel à tax-engine et
 * l'insertion atomique des preuves dans `CalculateUseCase`; ce service ne
 * propose donc aucune méthode de création, de modification ou de suppression.
 *
 * Dépend de `TaxCalculationsRepository`, `RequestContext` et des contrats
 * OpenAPI/Zod de `tax-calculations.dto.ts`.
 *
 * Ressources DB touchées indirectement : `tax_calculations`.
 *
 * Migrations d'origine : `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`.
 */
import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  ListTaxCalculationsQuery,
  ListTaxCalculationsResponseDto,
  TaxCalculationResponse,
} from './tax-calculations.dto';
import {
  TaxCalculationsRepository,
  type TaxCalculationRow,
} from './tax-calculations.repository';

/** Service de lecture des calculs fiscaux de l'organisation active. */
@Injectable()
export class TaxCalculationsService {
  /**
   * @param repository Dépôt tenant-scoped des instantanés append-only.
   */
  constructor(private readonly repository: TaxCalculationsRepository) {}

  /**
   * Consulte un calcul par UUID dans l'organisation active.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du calcul.
   * @returns La photographie immuable du résultat, de ses entrées et de sa règle.
   * @throws InternalServerErrorException si le contexte tenant manque.
   * @throws NotFoundException si le calcul est absent ou appartient à un autre tenant.
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<TaxCalculationResponse> {
    const organizationId = this.requireOrganizationContext(ctx);
    const row = await this.repository.findById(ctx, organizationId, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste les calculs, éventuellement filtrés par obligation.
   *
   * @param ctx Contexte authentifié de l'organisation active.
   * @param query Filtres et pagination validés par Zod.
   * @returns Une page et le curseur de continuation éventuel.
   * @throws InternalServerErrorException si le contexte tenant manque.
   */
  async list(
    ctx: RequestContext,
    query: ListTaxCalculationsQuery,
  ): Promise<ListTaxCalculationsResponseDto> {
    const organizationId = this.requireOrganizationContext(ctx);
    const result = await this.repository.list(ctx, organizationId, query);
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Projette une ligne de persistance sur le contrat public sans exposer
   * les types internes du driver SQL.
   *
   * @param row Ligne typée renvoyée par le repository.
   * @returns Réponse JSON stable avec dates sérialisées au format ISO.
   */
  toResponse(row: TaxCalculationRow): TaxCalculationResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      obligationId: row.obligationId,
      ruleId: row.ruleId,
      periodStart: row.periodStart,
      periodEnd: row.periodEnd,
      inputs: row.inputs,
      resultAmount: row.resultAmount,
      currency: row.currency,
      explanation: row.explanation,
      isOfficial: row.isOfficial,
      isDemonstration: row.isDemonstration,
      calculatedBy: row.calculatedBy,
      calculatedAt: row.calculatedAt.toISOString(),
      supersedesId: row.supersedesId,
    };
  }

  /** Exige l'identifiant d'organisation validé par les gardes globaux. */
  private requireOrganizationContext(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'TaxCalculationsService : organizationId absent; vérifier OrganizationGuard.',
      );
    }
    return ctx.organizationId;
  }

  /** 404 uniforme pour un calcul absent ou hors organisation active. */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-calculation-not-found',
      title: 'Calcul fiscal introuvable',
      status: 404,
      detail:
        'Aucun calcul ne correspond à cet identifiant dans cette organisation.',
      code: 'tax_calculations.not_found',
    });
  }
}
