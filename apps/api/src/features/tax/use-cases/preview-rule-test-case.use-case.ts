/**
 * Rôle : calculer côté serveur les résultats attendus d'un scénario non
 * encore enregistré, à partir de la règle et du jeu canoniques.
 *
 * Le client fournit uniquement l'identifiant de la règle et ses entrées.
 * La formule et la version sont toujours relues depuis les dépôts. Seuls
 * les jeux en brouillon sont prévisualisables; aucune donnée n'est écrite.
 *
 * Dépend de `RulesRepository`, `RuleSetsRepository` et `TaxEngineClient`.
 *
 * Ressources DB lues : `tax_rules`, `tax_rule_sets`.
 * Service distant appelé : FastAPI `tax-engine`, route `POST /v1/calculate`.
 */
import {
  BadGatewayException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { getExpectedTaxAmount } from '../rule-test-cases/expected-tax-amount';
import type {
  PreviewRuleTestCaseDto,
  PreviewRuleTestCaseResponse,
} from '../rule-test-cases/rule-test-cases.dto';
import { RuleSetsRepository } from '../rule-sets/rule-sets.repository';
import { RulesRepository } from '../rules/rules.repository';
import { TaxEngineClient } from '../tax-engine.client';

/** Prévisualise des attendus sans accepter formule ni résultat du navigateur. */
@Injectable()
export class PreviewRuleTestCaseUseCase {
  /**
   * @param rules Dépôt des définitions de règles fiscales.
   * @param ruleSets Dépôt des versions et statuts de jeux de règles.
   * @param taxEngine Client signé vers l'évaluateur fiscal stateless.
   */
  constructor(
    private readonly rules: RulesRepository,
    private readonly ruleSets: RuleSetsRepository,
    private readonly taxEngine: TaxEngineClient,
  ) {}

  /**
   * Calcule les sorties acceptées comme attendus d'un scénario enregistré.
   *
   * @param ctx Contexte authentifié et identifiant de corrélation HTTP.
   * @param input Identifiant de règle et seules entrées utilisateur.
   * @returns Sorties fiscales calculées et étapes explicatives.
   * @throws NotFoundException si la règle ou son jeu est absent.
   * @throws ConflictException si le jeu n'est plus en brouillon.
   * @throws BadGatewayException si le moteur ne fournit aucun montant principal.
   */
  async execute(
    ctx: RequestContext,
    input: PreviewRuleTestCaseDto,
  ): Promise<PreviewRuleTestCaseResponse> {
    const rule = await this.rules.findById(ctx, input.ruleId);
    if (!rule) throw this.notFound('Règle introuvable.');

    const ruleSet = await this.ruleSets.findById(ctx, rule.ruleSetId);
    if (!ruleSet) throw this.notFound('Jeu de règles introuvable.');
    if (ruleSet.status !== 'draft') {
      throw new ConflictException({
        type: 'https://guc.cm/errors/tax-rule-set-not-editable',
        title: 'Jeu de règles non modifiable',
        status: 409,
        detail:
          'Les résultats attendus ne peuvent être prévisualisés que pour un jeu en brouillon.',
        code: 'tax_rule_sets.not_editable',
      });
    }

    const result = await this.taxEngine.calculate(
      {
        ruleVersion: ruleSet.version,
        formula: rule.formula,
        inputs: input.inputs,
      },
      ctx.correlationId,
    );
    const outputKeys = this.getPreviewOutputKeys(rule.formula);
    const expected = Object.fromEntries(
      outputKeys.flatMap((key) => {
        const value = result.outputs[key];
        return value === undefined ? [] : [[key, value]];
      }),
    );
    if (getExpectedTaxAmount(expected) === null) {
      throw new BadGatewayException({
        type: 'https://guc.cm/errors/tax-engine-result-incomplete',
        title: 'Résultat de calcul incomplet',
        status: 502,
        detail:
          'Le moteur n’a retourné aucun montant principal à utiliser comme attendu.',
        code: 'tax_engine.result_incomplete',
      });
    }

    return {
      ruleId: rule.id,
      ruleVersion: result.ruleVersion,
      expected,
      explanation: result.explanation,
    };
  }

  private getPreviewOutputKeys(
    formula: Record<string, unknown>,
  ): readonly string[] {
    if (formula.type === 'percentage') {
      if (formula.base === 'monthly_turnover') {
        return ['acompte', 'rate'];
      }
      if (
        formula.base === 'amount_ht' ||
        formula.base === 'taxable_income' ||
        formula.base === 'taxable_profit' ||
        formula.base === 'annual_result'
      ) {
        return formula.base === 'amount_ht'
          ? ['tax_amount', 'total_ttc', 'rate']
          : ['tax_amount', 'rate'];
      }
      return ['total_amount', 'employee_amount', 'employer_amount', 'rate'];
    }
    if (formula.type === 'progressive') {
      return ['tax_amount', 'effective_rate'];
    }
    if (
      (formula.type === 'rate' || formula.type === 'rate_on_base') &&
      formula.base === 'monthly_turnover'
    ) {
      return ['acompte', 'rate'];
    }
    if (formula.type === 'rate_on_base' && formula.base === 'amount_ht') {
      return ['tax_amount', 'total_ttc', 'rate'];
    }
    if (formula.type === 'rate' || formula.type === 'rate_on_base') {
      return ['tax_amount', 'rate'];
    }
    return ['amount'];
  }

  private notFound(detail: string): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-rule-not-found',
      title: 'Règle fiscale introuvable',
      status: 404,
      detail,
      code: 'tax_rules.not_found',
    });
  }
}
