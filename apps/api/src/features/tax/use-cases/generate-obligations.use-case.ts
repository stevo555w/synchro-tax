/**
 * Use-case de génération des obligations périodiques d'une organisation.
 *
 * Il coordonne la période calendaire, les affectations de régime et les
 * règles publiées, valide le contrat d'applicabilité et d'échéance, puis
 * délègue une insertion idempotente au dépôt. Le flux est un véritable
 * workflow multi-table; aucun appel HTTP n'est exécuté dans une transaction.
 *
 * Contrats métier retenus :
 * - périodes mensuelles, trimestrielles et annuelles du calendrier civil;
 * - les obligations `one_off` ne sont pas générées automatiquement;
 * - une affectation et une version de règles doivent couvrir toute la période;
 * - `applicability: {}` s'applique à tous les régimes du pays;
 * - `applicability: { regimeCodes: [...] }` limite la règle aux codes indiqués;
 * - l'unique échéance automatisée est `day_of_next_month`, pour un jour de
 *   1 à 28, afin d'éviter les dates inexistantes.
 *
 * Dépend de `OrganizationObligationsRepository` et des contrats de règles
 * définis dans `rules/rules.dto.ts`.
 *
 * Ressources DB touchées indirectement : `organizations`,
 * `organization_regime_assignments`, `organization_authorities`,
 * `tax_regimes`, `tax_obligation_types`,
 * `tax_rule_sets`, `tax_rules`, `organization_obligations`.
 *
 * Migrations d'origine : `0005_tax_reference`, `0007_tax_declarations`,
 * `0010_guards_views`, `0011_row_level_security`,
 * `0013_cemac_multicountry`, `0047_tax_obligation_type_catalog`,
 * `0048_tax_regime_catalog_and_assignments`.
 */
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

import type { TenantContext } from '../../../database/tenant-context';
import {
  TaxDueDateRuleSchema,
  TaxRuleApplicabilitySchema,
} from '../rules/rules.dto';
import {
  OrganizationObligationsRepository,
  type GeneratedObligationCandidate,
  type ObligationGenerationCandidate,
  type ObligationGenerationPeriod,
} from '../obligations/obligations.repository';

/** Paramètres d'une génération déclenchée par le cron pour un tenant. */
export interface GenerateObligationsInput {
  /** UUID de l'organisation; le worker limite également `ctx` à ce tenant. */
  organizationId: string;
  /** Année calendaire à générer, comprise entre 1900 et 2200. */
  year: number;
}

/** Résultat idempotent d'une génération pour une organisation et une année. */
export interface GenerateObligationsResult {
  organizationId: string;
  year: number;
  periodsConsidered: number;
  candidates: number;
  inserted: number;
  alreadyExisted: number;
}

/** Génère des obligations depuis les règles applicables et publiées. */
@Injectable()
export class GenerateObligationsUseCase {
  /**
   * @param obligations Dépôt qui lit les règles applicables et insère
   * atomiquement les obligations sous RLS.
   */
  constructor(
    private readonly obligations: OrganizationObligationsRepository,
  ) {}

  /**
   * Exécute la génération idempotente pour l'organisation et l'année données.
   *
   * @param ctx Contexte RLS limité à l'organisation traitée; `userId` peut
   * être null pour le worker planifié.
   * @param input Organisation et année calendaire à traiter.
   * @returns Le nombre de périodes, candidats, insertions et doublons.
   * @throws NotFoundException si l'organisation n'est pas présente dans le
   * contexte tenant.
   * @throws UnprocessableEntityException si une règle publiée utilise une
   * applicabilité ou une échéance non prise en charge.
   * @throws ConflictException si plusieurs règles publiées s'appliquent au
   * même type et à la même période.
   */
  async execute(
    ctx: TenantContext,
    input: GenerateObligationsInput,
  ): Promise<GenerateObligationsResult> {
    if (!ctx.organizationIds.includes(input.organizationId)) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/tax-obligation-organization-not-found',
        title: 'Organisation introuvable',
        status: 404,
        code: 'tax_obligations.organization_not_found',
      });
    }
    if (
      !Number.isInteger(input.year) ||
      input.year < 1900 ||
      input.year > 2200
    ) {
      throw new UnprocessableEntityException({
        type: 'https://guc.cm/errors/tax-obligation-year-invalid',
        title: 'Année de génération invalide',
        status: 422,
        detail: 'L’année doit être comprise entre 1900 et 2200.',
        code: 'tax_obligations.year_invalid',
      });
    }

    const periods = this.buildCalendarPeriods(input.year);
    const candidates = await this.obligations.findGenerationCandidates(
      ctx,
      input.organizationId,
      periods,
    );
    const applicable = this.selectApplicableRules(candidates);
    const result = await this.obligations.insertGenerated(
      ctx,
      input.organizationId,
      applicable,
    );

    return {
      organizationId: input.organizationId,
      year: input.year,
      periodsConsidered: periods.length,
      candidates: applicable.length,
      ...result,
    };
  }

  /**
   * Produit les périodes civiles récurrentes; aucune hypothèse n'est faite
   * pour les obligations ponctuelles.
   */
  private buildCalendarPeriods(year: number): ObligationGenerationPeriod[] {
    const periods: ObligationGenerationPeriod[] = [];
    for (let month = 0; month < 12; month += 1) {
      periods.push({
        frequency: 'monthly',
        periodStart: this.date(year, month, 1),
        periodEnd: this.date(year, month + 1, 0),
      });
    }
    for (let quarter = 0; quarter < 4; quarter += 1) {
      const startMonth = quarter * 3;
      periods.push({
        frequency: 'quarterly',
        periodStart: this.date(year, startMonth, 1),
        periodEnd: this.date(year, startMonth + 3, 0),
      });
    }
    periods.push({
      frequency: 'annual',
      periodStart: this.date(year, 0, 1),
      periodEnd: this.date(year, 12, 0),
    });
    return periods;
  }

  /**
   * Valide la portée par code de régime, calcule l'échéance et refuse les
   * règles publiées ambiguës ou incompatibles avec le contrat actif.
   */
  private selectApplicableRules(
    candidates: ObligationGenerationCandidate[],
  ): GeneratedObligationCandidate[] {
    const groups = new Map<string, GeneratedObligationCandidate[]>();
    for (const candidate of candidates) {
      const applicability = TaxRuleApplicabilitySchema.safeParse(
        candidate.applicability,
      );
      const dueDateRule = TaxDueDateRuleSchema.safeParse(candidate.dueDateRule);
      if (!applicability.success || !dueDateRule.success) {
        throw new UnprocessableEntityException({
          type: 'https://guc.cm/errors/tax-rule-generation-contract-invalid',
          title: 'Règle publiée incompatible avec le générateur',
          status: 422,
          detail:
            'Une règle publiée utilise un format d’applicabilité ou d’échéance non pris en charge.',
          code: 'tax_rules.generation_contract_invalid',
        });
      }

      const regimeCodes = applicability.data.regimeCodes;
      const applies =
        !regimeCodes || regimeCodes.includes(candidate.regimeCode);
      if (!applies) continue;

      const dueDate = this.resolveDueDate(
        candidate.periodEnd,
        dueDateRule.data.day,
      );
      const generated: GeneratedObligationCandidate = {
        ...candidate,
        dueDate,
      };
      const key = [candidate.periodStart, candidate.obligationTypeId].join(':');
      const matches = groups.get(key) ?? [];
      if (!matches.some((match) => match.ruleId === generated.ruleId)) {
        matches.push(generated);
      }
      groups.set(key, matches);
    }

    for (const matches of groups.values()) {
      if (matches.length > 1) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-obligation-rule-ambiguous',
          title: 'Règles fiscales applicables ambiguës',
          status: 409,
          detail:
            'Plusieurs règles publiées s’appliquent au même type d’obligation et à la même période.',
          code: 'tax_obligations.rule_ambiguous',
        });
      }
    }
    return [...groups.values()].flat();
  }

  /** Applique l'échéance `day_of_next_month` à la fin de période incluse. */
  private resolveDueDate(periodEnd: string, day: number): string {
    const [yearText, monthText] = periodEnd.split('-');
    const year = Number(yearText);
    const month = Number(monthText);
    return this.date(year, month, day);
  }

  /** Formate une date civile UTC sans conversion de fuseau horaire. */
  private date(year: number, month: number, day: number): string {
    return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
  }
}
