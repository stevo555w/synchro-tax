/**
 * Rôle : service applicatif des scénarios de test des règles fiscales.
 *
 * Le service vérifie que chaque scénario appartient à une règle connue et
 * que le jeu de cette règle est encore en brouillon. Les dépôts répètent
 * l'exigence avec un verrou PostgreSQL sur le jeu parent dans la même
 * transaction que la mutation, ce qui évite qu'un scénario soit modifié ou
 * supprimé pendant l'exécution du workflow de validation.
 *
 * Il ne crée pas de UseCase pour une mutation mono-ressource. L'orchestration
 * de l'ensemble des scénarios vers tax-engine appartient au UseCase
 * `PublishRuleSetUseCase`.
 *
 * Dépend de `RuleTestCasesRepository`, `RulesRepository` et
 * `RuleSetsRepository`; l'authentification et `platform.validate_rules` sont
 * imposées par le contrôleur.
 *
 * Ressources DB touchées indirectement : `tax_rule_test_cases`, `tax_rules`,
 * `tax_rule_sets`.
 */
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { hasTaxSqlState } from '../tax-sql-state';
import { RuleSetsRepository } from '../rule-sets/rule-sets.repository';
import { RulesRepository } from '../rules/rules.repository';
import type {
  CreateRuleTestCaseDto,
  ListRuleTestCasesQuery,
  ListRuleTestCasesResponseDto,
  RuleTestCaseResponse,
  UpdateRuleTestCaseDto,
} from './rule-test-cases.dto';
import {
  RuleTestCasesRepository,
  type RuleTestCaseRow,
} from './rule-test-cases.repository';

/** Service applicatif des scénarios d'essai des règles déclaratives. */
@Injectable()
export class RuleTestCasesService {
  /**
   * @param repository Dépôt SQL des scénarios de test.
   * @param rules Dépôt utilisé pour vérifier la règle et son jeu parent.
   * @param ruleSets Dépôt du catalogue et de l'état du jeu parent.
   */
  constructor(
    private readonly repository: RuleTestCasesRepository,
    private readonly rules: RulesRepository,
    private readonly ruleSets: RuleSetsRepository,
  ) {}

  /**
   * Consulte un scénario par UUID.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du scénario.
   * @returns Le contrat API complet.
   * @throws NotFoundException si le scénario n'existe pas.
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<RuleTestCaseResponse> {
    const row = await this.repository.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Recherche les scénarios, éventuellement filtrés par règle ou jeu.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres keyset validés.
   * @returns Page de scénarios et curseur de continuation éventuel.
   */
  async list(
    ctx: RequestContext,
    query: ListRuleTestCasesQuery,
  ): Promise<ListRuleTestCasesResponseDto> {
    const result = await this.repository.list(ctx, query);
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Ajoute un cas de test à une règle d'un jeu en brouillon.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param input Identifiant de règle, nom, entrées et résultat attendu.
   * @returns Le scénario persisté.
   * @throws NotFoundException si la règle n'existe pas.
   * @throws ConflictException si le jeu a quitté le brouillon ou si le nom
   *   existe déjà pour cette règle.
   */
  async create(
    ctx: RequestContext,
    input: CreateRuleTestCaseDto,
  ): Promise<RuleTestCaseResponse> {
    const rule = await this.rules.findById(ctx, input.ruleId);
    if (!rule) throw this.notFoundRule();
    await this.assertDraftRuleSet(ctx, rule.ruleSetId);

    try {
      const row = await this.repository.create(ctx, input);
      if (!row) {
        await this.assertRuleStillExists(ctx, input.ruleId);
        throw this.locked();
      }
      return this.toResponse(row);
    } catch (error) {
      if (hasTaxSqlState(error, '23505')) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-rule-test-case-conflict',
          title: 'Nom de scénario déjà utilisé',
          status: 409,
          detail: 'Le nom doit être unique au sein de la règle.',
          code: 'tax_rule_test_cases.name_conflict',
        });
      }
      if (hasTaxSqlState(error, '23503')) throw this.notFoundRule();
      throw error;
    }
  }

  /**
   * Modifie le nom, les entrées ou les attendus d'un scénario en brouillon.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du scénario.
   * @param input Patch non vide validé par Zod.
   * @returns La projection actualisée.
   * @throws NotFoundException si le scénario n'existe pas.
   * @throws ConflictException si le jeu a quitté le brouillon ou si le nom
   *   entre en collision avec un autre cas de la même règle.
   */
  async update(
    ctx: RequestContext,
    id: string,
    input: UpdateRuleTestCaseDto,
  ): Promise<RuleTestCaseResponse> {
    const current = await this.repository.findById(ctx, id);
    if (!current) throw this.notFound();
    await this.assertDraftRuleSet(ctx, current.ruleSetId);

    try {
      const row = await this.repository.update(ctx, id, input);
      if (!row) {
        if (!(await this.repository.findById(ctx, id))) throw this.notFound();
        throw this.locked();
      }
      return this.toResponse(row);
    } catch (error) {
      if (hasTaxSqlState(error, '23505')) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-rule-test-case-conflict',
          title: 'Nom de scénario déjà utilisé',
          status: 409,
          detail: 'Le nom doit être unique au sein de la règle.',
          code: 'tax_rule_test_cases.name_conflict',
        });
      }
      if (hasTaxSqlState(error, '55000')) throw this.locked();
      throw error;
    }
  }

  /**
   * Supprime un scénario uniquement lorsque son jeu est encore un brouillon.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du scénario.
   * @returns Confirmation sans contenu.
   * @throws NotFoundException si le scénario n'existe pas.
   * @throws ConflictException si son jeu n'est plus modifiable.
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    const current = await this.repository.findById(ctx, id);
    if (!current) throw this.notFound();
    await this.assertDraftRuleSet(ctx, current.ruleSetId);
    if (!(await this.repository.delete(ctx, id))) {
      if (!(await this.repository.findById(ctx, id))) throw this.notFound();
      throw this.locked();
    }
  }

  private async assertDraftRuleSet(
    ctx: RequestContext,
    ruleSetId: string,
  ): Promise<void> {
    const ruleSet = await this.ruleSets.findById(ctx, ruleSetId);
    if (!ruleSet) throw this.notFoundRuleSet();
    if (ruleSet.status !== 'draft') throw this.locked();
  }

  private async assertRuleStillExists(
    ctx: RequestContext,
    ruleId: string,
  ): Promise<void> {
    if (!(await this.rules.findById(ctx, ruleId))) throw this.notFoundRule();
    throw this.locked();
  }

  private toResponse(row: RuleTestCaseRow): RuleTestCaseResponse {
    return {
      id: row.id,
      ruleId: row.ruleId,
      ruleSetId: row.ruleSetId,
      name: row.name,
      inputs: row.inputs,
      expected: row.expected,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-rule-test-case-not-found',
      title: 'Cas de test introuvable',
      status: 404,
      code: 'tax_rule_test_cases.not_found',
    });
  }

  private notFoundRule(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-rule-not-found',
      title: 'Règle fiscale introuvable',
      status: 404,
      code: 'tax_rules.not_found',
    });
  }

  private notFoundRuleSet(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/tax-rule-set-not-found',
      title: 'Jeu de règles introuvable',
      status: 404,
      code: 'tax_rule_sets.not_found',
    });
  }

  private locked(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/tax-rule-set-locked',
      title: 'Jeu de règles non modifiable',
      status: 409,
      detail:
        'Les scénarios de test ne peuvent être modifiés que si le jeu est en brouillon.',
      code: 'tax_rule_sets.not_draft',
    });
  }
}
