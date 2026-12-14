/**
 * Rôle : orchestre la validation indépendante puis la publication d'un jeu
 * de règles fiscales.
 *
 * Le flux est réellement multi-composant : charge le jeu, ses règles et ses
 * scénarios persistés; soumet chaque règle au moteur FastAPI signé;
 * n'accepte la publication que si tous les scénarios réussissent; puis
 * effectue une transition atomique protégée par un verrou SQL et une
 * empreinte de contenu. Aucun appel réseau ne se déroule dans une
 * transaction PostgreSQL. Tout échec du moteur ou de la comparaison conserve
 * le jeu en `in_validation` et ne crée aucun état de publication partielle.
 *
 * Le validateur est l'utilisateur de la session et doit être différent du
 * créateur (séparation des pouvoirs imposée aussi par la base). Les jeux de
 * démonstration sont refusés avant tout appel distant.
 *
 * Dépend de :
 *   - `RuleSetsRepository` pour le chargement, l'empreinte finale sous
 *     verrou et la transition de statut ;
 *   - `RulesRepository` et `RuleTestCasesRepository` pour la photographie
 *     envoyée au moteur ;
 *   - `TaxEngineClient` pour l'exécution signée des scénarios ;
 *   - `RequestContext` pour l'identité authentifiée et la traçabilité.
 *
 * Ressources DB touchées : `tax_rule_sets`, `tax_rules`,
 * `tax_rule_test_cases`.
 * Service distant appelé : FastAPI `tax-engine`, route
 * `POST /v1/run-test-cases`.
 * Migrations d'origine : `0005_tax_reference`, `0010_guards_views`,
 * `0013_cemac_multicountry`.
 */
import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { TaxEngineClient } from '../tax-engine.client';
import { RuleSetsRepository } from '../rule-sets/rule-sets.repository';
import {
  fingerprintRuleSetSnapshot,
  type RuleSetPublicationSnapshot,
} from '../rule-sets/publication-snapshot';
import { RulesRepository } from '../rules/rules.repository';
import { RuleTestCasesRepository } from '../rule-test-cases/rule-test-cases.repository';
import { getExpectedTaxAmountEntry } from '../rule-test-cases/expected-tax-amount';
import type {
  PublishRuleSetResultDto,
  RuleSetResponse,
} from '../rule-sets/rule-sets.dto';
import type { RuleSetRow } from '../rule-sets/rule-sets.repository';

/** Identité et UUID du jeu soumis au workflow de publication. */
export interface PublishRuleSetInput {
  /** UUID du jeu de règles à valider. */
  ruleSetId: string;
  /** Clé stable de l'action, utilisée pour l'idempotence de l'appel interne. */
  idempotencyKey?: string;
}

/** Exécute les tests et publie le jeu uniquement si tous les résultats passent. */
@Injectable()
export class PublishRuleSetUseCase {
  /**
   * @param ruleSets Dépôt contrôlant l'état, les verrous et la publication.
   * @param rules Dépôt des règles et des formules versionnées.
   * @param testCases Dépôt des scénarios persistés.
   * @param taxEngine Client HTTP HMAC vers le moteur stateless.
   */
  constructor(
    private readonly ruleSets: RuleSetsRepository,
    private readonly rules: RulesRepository,
    private readonly testCases: RuleTestCasesRepository,
    private readonly taxEngine: TaxEngineClient,
  ) {}

  /**
   * Valide tous les scénarios d'une version puis approuve sa publication.
   *
   * @param ctx Contexte authentifié de l'opérateur, comprenant le userId et
   *   le correlationId posés par les guards globaux.
   * @param input UUID du jeu et éventuellement clé stable d'idempotence.
   * @returns Le jeu publié et un reçu synthétique de tous les résultats.
   * @throws NotFoundException si le jeu demandé est absent.
   * @throws ConflictException si le jeu n'est pas en validation, est une
   *   démonstration, a été modifié pendant le contrôle, ou viole la
   *   séparation créateur/validateur.
   * @throws UnprocessableEntityException si des règles/scénarios manquent ou
   *   si au moins un scénario n'est pas satisfait.
   * @throws ServiceUnavailableException ou BadGatewayException propagée si
   *   tax-engine est inaccessible ou renvoie un contrat invalide.
   */
  async execute(
    ctx: RequestContext,
    input: PublishRuleSetInput,
  ): Promise<PublishRuleSetResultDto> {
    if (!ctx.userId) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/tax-rule-set-validator-required',
        title: 'Validateur absent',
        status: 409,
        code: 'tax_rule_sets.validator_required',
      });
    }

    const ruleSet = await this.ruleSets.findById(ctx, input.ruleSetId);
    if (!ruleSet) throw this.notFound();
    if (ruleSet.status !== 'in_validation') throw this.wrongStatus();
    if (ruleSet.isDemonstration) {
      throw this.notPublishable(
        'Un jeu de démonstration ne peut jamais être publié.',
      );
    }
    if (ruleSet.createdBy === ctx.userId) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/tax-rule-set-separation-of-duties',
        title: 'Séparation des pouvoirs requise',
        status: 409,
        detail: 'Le créateur du jeu ne peut pas valider sa propre version.',
        code: 'tax_rule_sets.separation_of_duties',
      });
    }
    if (!ruleSet.sourceReference?.trim() || !ruleSet.validDuring) {
      throw this.notPublishable(
        'Une référence de source et une période de validité sont requises.',
      );
    }

    const rules = await this.rules.listForRuleSet(ctx, ruleSet.id);
    if (rules.length === 0) {
      throw this.notPublishable(
        'Le jeu doit contenir au moins une règle avant sa validation.',
      );
    }
    const cases = await this.testCases.listForRuleSet(ctx, ruleSet.id);
    const casesByRule = new Map<string, typeof cases>();
    for (const testCase of cases) {
      const current = casesByRule.get(testCase.ruleId) ?? [];
      current.push(testCase);
      casesByRule.set(testCase.ruleId, current);
    }
    if (rules.some((rule) => (casesByRule.get(rule.id)?.length ?? 0) === 0)) {
      throw this.notPublishable(
        'Chaque règle doit posséder au moins un scénario de test.',
      );
    }

    const snapshot: RuleSetPublicationSnapshot = {
      ruleSet: {
        id: ruleSet.id,
        code: ruleSet.code,
        version: ruleSet.version,
        name: ruleSet.name,
        status: ruleSet.status,
        countryCode: ruleSet.countryCode,
        authorityId: ruleSet.authorityId,
        isDemonstration: ruleSet.isDemonstration,
        sourceReference: ruleSet.sourceReference,
        sourceUrl: ruleSet.sourceUrl,
        publishedOn: ruleSet.publishedOn,
        validDuring: ruleSet.validDuring,
        createdBy: ruleSet.createdBy,
      },
      rules: rules.map((rule) => ({
        id: rule.id,
        ruleSetId: rule.ruleSetId,
        obligationTypeId: rule.obligationTypeId,
        applicability: rule.applicability,
        formula: rule.formula,
        dueDateRule: rule.dueDateRule,
      })),
      testCases: cases.map((testCase) => ({
        id: testCase.id,
        ruleId: testCase.ruleId,
        name: testCase.name,
        inputs: testCase.inputs,
        expected: testCase.expected,
      })),
    };
    const expectedFingerprint = fingerprintRuleSetSnapshot(snapshot);
    const engineResults: {
      ruleId: string;
      testCaseId: string;
      name: string;
      passed: boolean;
      expectedAmount: string;
      actualAmount: string;
      explanation: Array<Record<string, string>>;
    }[] = [];

    for (const rule of rules) {
      const ruleCases = casesByRule.get(rule.id) ?? [];
      for (let offset = 0; offset < ruleCases.length; offset += 100) {
        const batch = ruleCases.slice(offset, offset + 100);
        const testCases = batch.map(({ name, inputs, expected }) => {
          const expectedAmount = getExpectedTaxAmountEntry(expected);
          if (expectedAmount === null) {
            throw this.notPublishable(
              `Le scénario « ${name} » doit définir un montant attendu décimal reconnu.`,
            );
          }
          return {
            name,
            inputs,
            expected: {
              ...expected,
              amount: expectedAmount.amount,
              _primaryAmountKey: expectedAmount.key,
            },
          };
        });
        const result = await this.taxEngine.runTestCases(
          {
            ruleVersion: ruleSet.version,
            formula: rule.formula,
            testCases,
          },
          ctx.correlationId,
          input.idempotencyKey
            ? createHash('sha256')
                .update(`${input.idempotencyKey}.${rule.id}.${offset}`)
                .digest('hex')
            : randomUUID(),
        );
        engineResults.push(
          ...result.results.map((caseResult) => ({
            ruleId: rule.id,
            testCaseId:
              batch.find((testCase) => testCase.name === caseResult.name)?.id ??
              '',
            ...caseResult,
          })),
        );
      }
    }

    const failed = engineResults.filter((result) => !result.passed);
    if (failed.length > 0) {
      throw new UnprocessableEntityException({
        type: 'https://guc.cm/errors/tax-rule-test-failed',
        title: 'Échec des scénarios de validation',
        status: 422,
        detail:
          'Au moins un scénario persisté ne correspond pas au résultat attendu. Le jeu reste en validation.',
        code: 'tax_rule_sets.test_cases_failed',
        failedCount: failed.length,
        total: engineResults.length,
        failures: failed.map(({ ruleId, testCaseId, name }) => ({
          ruleId,
          testCaseId,
          name,
        })),
      });
    }

    const publication = await this.ruleSets.publishIfUnchanged(
      ctx,
      ruleSet.id,
      ctx.userId,
      expectedFingerprint,
    );
    switch (publication.kind) {
      case 'not_found':
        throw this.notFound();
      case 'wrong_status':
        throw this.wrongStatus();
      case 'changed':
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-rule-set-changed-during-validation',
          title: 'Contenu modifié pendant la validation',
          status: 409,
          detail:
            'Le contenu du jeu a changé pendant les tests; soumettez-le à nouveau pour vérifier la version courante.',
          code: 'tax_rule_sets.changed_during_validation',
        });
      case 'not_publishable':
        throw this.notPublishable(
          'Les conditions de publication ne sont plus satisfaites.',
        );
      case 'published':
        return {
          ruleSet: this.toResponse(publication.row),
          validation: {
            total: engineResults.length,
            passed: engineResults.length,
            failed: 0,
            results: engineResults.map((result) => ({
              ruleId: result.ruleId,
              testCaseId: result.testCaseId,
              name: result.name,
              passed: result.passed,
              expectedAmount: result.expectedAmount,
              actualAmount: result.actualAmount,
            })),
          },
        };
    }
  }

  private toResponse(row: RuleSetRow): RuleSetResponse {
    return {
      id: row.id,
      code: row.code,
      version: row.version,
      name: row.name,
      status: row.status,
      countryCode: row.countryCode,
      authorityId: row.authorityId,
      isDemonstration: row.isDemonstration,
      sourceReference: row.sourceReference,
      sourceUrl: row.sourceUrl,
      publishedOn: row.publishedOn,
      validDuring: row.validDuring,
      createdBy: row.createdBy,
      createdByName: row.createdByName,
      createdAt: row.createdAt.toISOString(),
      validatedBy: row.validatedBy,
      validatedAt: row.validatedAt?.toISOString() ?? null,
      retiredAt: row.retiredAt?.toISOString() ?? null,
    };
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-rule-set-not-found',
      title: 'Jeu de règles introuvable',
      status: 404,
      code: 'tax_rule_sets.not_found',
    });
  }

  private wrongStatus(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/tax-rule-set-transition-invalid',
      title: 'Jeu non soumis à validation',
      status: 409,
      detail: 'Le jeu doit être en cours de validation pour être publié.',
      code: 'tax_rule_sets.transition_invalid',
    });
  }

  private notPublishable(detail: string): UnprocessableEntityException {
    return new UnprocessableEntityException({
      type: 'https://guc.cm/errors/tax-rule-set-not-publishable',
      title: 'Jeu incomplet pour publication',
      status: 422,
      detail,
      code: 'tax_rule_sets.not_publishable',
    });
  }
}
