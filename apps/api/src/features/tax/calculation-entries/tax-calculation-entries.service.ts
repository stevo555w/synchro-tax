/**
 * Service applicatif en lecture seule des écritures justificatives d'un
 * calcul fiscal.
 *
 * La table est une trace append-only, créée dans le même workflow atomique
 * que le calcul parent. Ce service ne peut ni insérer ni supprimer de source;
 * il vérifie d'abord que le calcul existe dans l'organisation active, puis
 * mappe les lignes du repository.
 *
 * Dépend de `TaxCalculationEntriesRepository`,
 * `TaxCalculationsRepository`, `RequestContext` et des DTO OpenAPI/Zod.
 *
 * Ressources DB touchées indirectement : `tax_calculation_entries`,
 * `tax_calculations`.
 *
 * Migrations d'origine : `0007_tax_declarations`,
 * `0011_row_level_security`.
 */
import {
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  ListTaxCalculationEntriesQuery,
  ListTaxCalculationEntriesResponseDto,
  TaxCalculationEntryResponse,
} from './calculation-entries.dto';
import { TaxCalculationEntriesRepository } from './calculation-entries.repository';
import { TaxCalculationsRepository } from '../calculations/tax-calculations.repository';

/** Service de lecture des preuves attachées à des calculs immuables. */
@Injectable()
export class TaxCalculationEntriesService {
  /**
   * @param entries Dépôt tenant-scoped des preuves.
   * @param calculations Dépôt utilisé pour vérifier le calcul parent.
   */
  constructor(
    private readonly entries: TaxCalculationEntriesRepository,
    private readonly calculations: TaxCalculationsRepository,
  ) {}

  /**
   * Liste les pièces d'un calcul appartenant au tenant actif.
   *
   * @param ctx Contexte authentifié.
   * @param query UUID du calcul, limite et curseur validés.
   * @returns Une page des sources avec son curseur éventuel.
   * @throws InternalServerErrorException si aucun tenant n'est posé.
   * @throws NotFoundException si le calcul est absent ou hors tenant.
   */
  async list(
    ctx: RequestContext,
    calculationId: string,
    query: ListTaxCalculationEntriesQuery,
  ): Promise<ListTaxCalculationEntriesResponseDto> {
    const organizationId = this.requireOrganizationContext(ctx);
    await this.requireCalculation(ctx, organizationId, calculationId);
    const result = await this.entries.list(
      ctx,
      organizationId,
      calculationId,
      query,
    );
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Consulte une pièce par sa clé composée.
   *
   * @param ctx Contexte authentifié.
   * @param calculationId UUID du calcul parent.
   * @param accountingEntryId UUID de l'écriture justificative.
   * @returns La ligne de preuve.
   * @throws InternalServerErrorException si aucun tenant n'est posé.
   * @throws NotFoundException si le calcul ou la pièce est absent/hors tenant.
   */
  async findById(
    ctx: RequestContext,
    calculationId: string,
    accountingEntryId: string,
  ): Promise<TaxCalculationEntryResponse> {
    const organizationId = this.requireOrganizationContext(ctx);
    await this.requireCalculation(ctx, organizationId, calculationId);
    const row = await this.entries.findById(
      ctx,
      organizationId,
      calculationId,
      accountingEntryId,
    );
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /** Exige le tenant établi par la session et OrganizationGuard. */
  private requireOrganizationContext(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'TaxCalculationEntriesService : organizationId absent; vérifier OrganizationGuard.',
      );
    }
    return ctx.organizationId;
  }

  /** Masque uniformément l'absence et la visibilité inter-tenant du calcul. */
  private async requireCalculation(
    ctx: RequestContext,
    organizationId: string,
    calculationId: string,
  ): Promise<void> {
    if (
      !(await this.calculations.findById(ctx, organizationId, calculationId))
    ) {
      throw this.notFound();
    }
  }

  /** Convertit les valeurs SQL en projection JSON. */
  private toResponse(row: {
    calculationId: string;
    accountingEntryId: string;
    organizationId: string;
    amountUsed: string;
  }): TaxCalculationEntryResponse {
    return {
      calculationId: row.calculationId,
      accountingEntryId: row.accountingEntryId,
      organizationId: row.organizationId,
      amountUsed: row.amountUsed,
    };
  }

  /** 404 uniforme pour une pièce ou un calcul parent absent/hors tenant. */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-calculation-entry-not-found',
      title: 'Source de calcul fiscale introuvable',
      status: 404,
      detail:
        'Le calcul ou la source justificative est absent de cette organisation.',
      code: 'tax_calculation_entries.not_found',
    });
  }
}
