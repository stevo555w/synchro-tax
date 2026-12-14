/**
 * Rôle : service applicatif de l'administration des règles fiscales.
 *
 * Il transforme les projections SQL en contrats API, vérifie que les règles
 * ne sont créées, modifiées ou supprimées que dans un jeu en brouillon et
 * traduit les violations métier connues en erreurs HTTP stables. Le dépôt
 * verrouille à nouveau le jeu parent dans la même transaction que chaque
 * mutation, afin que ce contrôle applicatif ne soit pas sujet à une course
 * avec la soumission ou la publication.
 *
 * Les opérations de définition d'une règle ne justifient pas un UseCase :
 * elles n'orchestrent qu'une mutation atomique sur une table et son parent.
 * La validation de plusieurs règles et cas de test, qui appelle tax-engine,
 * est déléguée au UseCase `PublishRuleSetUseCase`.
 *
 * Dépend de `RulesRepository` et `RuleSetsRepository`; le contexte est fourni
 * par `CurrentContext` et la permission est appliquée au contrôleur.
 *
 * Ressources DB touchées indirectement : `tax_rules`, `tax_rule_sets`,
 * `tax_obligation_types`.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { hasTaxSqlState } from '../tax-sql-state';
import type {
  ListRulesQuery,
  RuleResponse,
  ListRulesResponseDto,
  CreateRuleDto,
  UpdateRuleDto,
} from './rules.dto';
import { RulesRepository, type RuleRow } from './rules.repository';
import { RuleSetsRepository } from '../rule-sets/rule-sets.repository';

/** Service applicatif des règles déclaratives rattachées aux jeux fiscaux. */
@Injectable()
export class RulesService {
  /**
   * @param repository Dépôt SQL des règles.
   * @param ruleSets Dépôt du catalogue parent, utilisé pour distinguer un
   *   brouillon modifiable d'un jeu absent ou déjà soumis.
   */
  constructor(
    private readonly repository: RulesRepository,
    private readonly ruleSets: RuleSetsRepository,
  ) {}

  /**
   * Retourne une règle par UUID, quelle que soit la version de son jeu.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de la règle.
   * @returns La projection API, incluant le code et le libellé de l'obligation.
   * @throws NotFoundException si la règle n'existe pas.
   */
  async findById(ctx: RequestContext, id: string): Promise<RuleResponse> {
    const row = await this.repository.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Recherche les règles par jeu, type d'obligation ou code/libellé.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Filtres et curseur validés par Zod.
   * @returns Page de résultats et curseur suivant éventuel.
   */
  async list(
    ctx: RequestContext,
    query: ListRulesQuery,
  ): Promise<ListRulesResponseDto> {
    const result = await this.repository.list(ctx, query);
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Ajoute une règle à un jeu en brouillon.
   *
   * L'unicité `(rule_set_id, obligation_type_id)` interdit deux règles du
   * même type dans une version. Le propriétaire du jeu n'est pas modifiable
   * par cette opération.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param input Référence du jeu et expressions structurées validées.
   * @returns La règle persistée.
   * @throws NotFoundException si le jeu demandé n'existe pas.
   * @throws ConflictException si le jeu n'est plus un brouillon ou si une
   *   règle de ce type existe déjà dans cette version.
   * @throws BadRequestException si l'identifiant de type d'obligation est
   *   inconnu.
   */
  async create(
    ctx: RequestContext,
    input: CreateRuleDto,
  ): Promise<RuleResponse> {
    await this.assertDraftRuleSet(ctx, input.ruleSetId);
    try {
      const row = await this.repository.create(ctx, input);
      if (!row) {
        await this.assertDraftRuleSet(ctx, input.ruleSetId);
        throw this.notFound();
      }
      return this.toResponse(row);
    } catch (error) {
      if (hasTaxSqlState(error, '23505')) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-rule-conflict',
          title: 'Règle déjà définie',
          status: 409,
          detail: 'Ce type d’obligation possède déjà une règle dans ce jeu.',
          code: 'tax_rules.rule_conflict',
        });
      }
      if (hasTaxSqlState(error, '23503')) {
        throw this.invalidReference();
      }
      throw error;
    }
  }

  /**
   * Remplace un ou plusieurs objets de définition d'une règle en brouillon.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de la règle à modifier.
   * @param input Patch non vide validé par Zod.
   * @returns La projection actualisée.
   * @throws NotFoundException si la règle ou son jeu est absent.
   * @throws ConflictException si le jeu est soumis, publié ou retiré.
   */
  async update(
    ctx: RequestContext,
    id: string,
    input: UpdateRuleDto,
  ): Promise<RuleResponse> {
    const current = await this.repository.findById(ctx, id);
    if (!current) throw this.notFound();
    await this.assertDraftRuleSet(ctx, current.ruleSetId);

    try {
      const row = await this.repository.update(ctx, id, input);
      if (!row) {
        await this.assertRuleStillExists(ctx, id);
        throw this.locked();
      }
      return this.toResponse(row);
    } catch (error) {
      if (hasTaxSqlState(error, '55000')) throw this.locked();
      if (hasTaxSqlState(error, '23514')) throw this.invalidDefinition();
      throw error;
    }
  }

  /**
   * Retire une règle d'un jeu encore en brouillon.
   *
   * Les références historiques d'obligations et de calculs peuvent empêcher
   * la suppression; le contrat retourne alors un conflit explicite et ne
   * contourne pas l'intégrité référentielle.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID de la règle à retirer.
   * @returns Confirmation de suppression sans corps.
   * @throws NotFoundException si la règle est absente.
   * @throws ConflictException si le jeu n'est pas modifiable ou si des
   *   données historiques référencent la règle.
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    const current = await this.repository.findById(ctx, id);
    if (!current) throw this.notFound();
    await this.assertDraftRuleSet(ctx, current.ruleSetId);

    try {
      if (!(await this.repository.delete(ctx, id))) {
        await this.assertRuleStillExists(ctx, id);
        throw this.locked();
      }
    } catch (error) {
      if (hasTaxSqlState(error, '55000')) throw this.locked();
      if (hasTaxSqlState(error, '23503')) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-rule-in-use',
          title: 'Règle référencée',
          status: 409,
          detail:
            'La règle est référencée par des données fiscales conservées et ne peut pas être supprimée.',
          code: 'tax_rules.rule_in_use',
        });
      }
      throw error;
    }
  }

  /** Charge le jeu parent et exige le statut draft, sinon distingue 404/409. */
  private async assertDraftRuleSet(
    ctx: RequestContext,
    ruleSetId: string,
  ): Promise<void> {
    const parent = await this.ruleSets.findById(ctx, ruleSetId);
    if (!parent) throw this.notFoundRuleSet();
    if (parent.status !== 'draft') throw this.locked();
  }

  /** Détermine le résultat d'une mutation conditionnelle en cas de course. */
  private async assertRuleStillExists(
    ctx: RequestContext,
    id: string,
  ): Promise<void> {
    if (!(await this.repository.findById(ctx, id))) throw this.notFound();
  }

  /** Convertit les types PostgreSQL vers le contrat JSON public. */
  private toResponse(row: RuleRow): RuleResponse {
    return {
      id: row.id,
      ruleSetId: row.ruleSetId,
      obligationTypeId: row.obligationTypeId,
      obligationCode: row.obligationCode,
      obligationLabel: row.obligationLabel,
      applicability: row.applicability,
      formula: row.formula,
      dueDateRule: row.dueDateRule,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private notFound(): NotFoundException {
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
        'Les règles ne peuvent être modifiées que lorsque le jeu est en brouillon.',
      code: 'tax_rule_sets.not_draft',
    });
  }

  private invalidReference(): BadRequestException {
    return new BadRequestException({
      type: 'https://guc.cm/errors/tax-rule-reference-invalid',
      title: 'Référence fiscale invalide',
      status: 400,
      detail: 'Le jeu de règles ou le type d’obligation est introuvable.',
      code: 'tax_rules.reference_invalid',
    });
  }

  private invalidDefinition(): BadRequestException {
    return new BadRequestException({
      type: 'https://guc.cm/errors/tax-rule-definition-invalid',
      title: 'Définition fiscale invalide',
      status: 400,
      detail:
        'La définition structurée de la règle est refusée par le schéma fiscal.',
      code: 'tax_rules.definition_invalid',
    });
  }
}
