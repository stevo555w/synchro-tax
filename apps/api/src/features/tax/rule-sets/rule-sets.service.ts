/**
 * Rôle : service applicatif du catalogue des jeux de règles fiscales.
 *
 * Il expose la lecture et les opérations unitaires du cycle de vie, mappe les
 * dates SQL vers les contrats OpenAPI et transforme les contraintes
 * PostgreSQL connues en erreurs métier stables. Il n'exécute pas la
 * validation à distance : la publication multi-étape et l'appel signé à
 * tax-engine sont réservés au `PublishRuleSetUseCase`.
 *
 * Le cycle de statut est contrôlé à la fois par les requêtes conditionnelles
 * du dépôt et par `state_transitions`/les triggers de la base. Le service ne
 * propose aucun PATCH de statut générique.
 *
 * Dépend de `RuleSetsRepository`; les gardes du contrôleur vérifient le rôle
 * plateforme et `platform.validate_rules`.
 *
 * Ressources DB touchées indirectement : `tax_rule_sets`, `tax_authorities`,
 * `tax_rules`, `tax_rule_test_cases`.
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
  CreateRuleSetDto,
  ListRuleSetsQuery,
  ListRuleSetsResponseDto,
  RuleSetResponse,
  UpdateRuleSetDto,
} from './rule-sets.dto';
import { RuleSetsRepository, type RuleSetRow } from './rule-sets.repository';

/** Service applicatif du catalogue versionné et du cycle de statut des jeux. */
@Injectable()
export class RuleSetsService {
  /**
   * @param repository Dépôt global de persistance et transitions de statut.
   */
  constructor(private readonly repository: RuleSetsRepository) {}

  /**
   * Retourne un jeu de règles par UUID, quel que soit son statut.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu.
   * @returns Le contrat complet, y compris les métadonnées de validation.
   * @throws NotFoundException si le jeu n'existe pas.
   */
  async findById(ctx: RequestContext, id: string): Promise<RuleSetResponse> {
    const row = await this.repository.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Filtre les versions par code, pays, statut, démonstration ou texte.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param query Paramètres de recherche et curseur validés.
   * @returns La page demandée et son curseur de continuation éventuel.
   */
  async list(
    ctx: RequestContext,
    query: ListRuleSetsQuery,
  ): Promise<ListRuleSetsResponseDto> {
    const result = await this.repository.list(ctx, query);
    return {
      items: result.rows.map((row) => this.toResponse(row)),
      nextCursor: result.nextCursor,
    };
  }

  /**
   * Crée une nouvelle version en brouillon.
   *
   * Le statut initial et l'auteur sont imposés par la base et la session;
   * aucune création directe en validation ou en publication n'est possible.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param input Code/version, pays, nom et références documentaires validés.
   * @returns Le brouillon créé.
   * @throws BadRequestException si l'autorité fiscale ou le code pays
   *   référencé n'existe pas.
   * @throws ConflictException si le couple code/version existe déjà.
   */
  async create(
    ctx: RequestContext,
    input: CreateRuleSetDto,
  ): Promise<RuleSetResponse> {
    if (!ctx.userId) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/tax-rule-set-creator-required',
        title: 'Créateur requis',
        status: 400,
        code: 'tax_rule_sets.creator_required',
      });
    }

    try {
      const row = await this.repository.create(ctx, input, ctx.userId);
      return this.toResponse(row);
    } catch (error) {
      if (hasTaxSqlState(error, '23505')) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-rule-set-version-conflict',
          title: 'Version de jeu déjà existante',
          status: 409,
          detail: 'Une version porte déjà ce code et ce pays.',
          code: 'tax_rule_sets.version_conflict',
        });
      }
      if (hasTaxSqlState(error, '23503')) {
        throw this.invalidReference();
      }
      if (hasTaxSqlState(error, '23514')) {
        throw this.invalidDefinition();
      }
      throw error;
    }
  }

  /**
   * Modifie les métadonnées d'un jeu en brouillon sans changer son identité.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu à modifier.
   * @param input Patch descriptif validé.
   * @returns Le brouillon modifié.
   * @throws NotFoundException si le jeu est absent.
   * @throws ConflictException si le jeu a déjà quitté l'état draft.
   */
  async update(
    ctx: RequestContext,
    id: string,
    input: UpdateRuleSetDto,
  ): Promise<RuleSetResponse> {
    try {
      const row = await this.repository.update(ctx, id, input);
      if (!row) {
        const current = await this.repository.findById(ctx, id);
        if (!current) throw this.notFound();
        throw this.notDraft();
      }
      return this.toResponse(row);
    } catch (error) {
      if (hasTaxSqlState(error, '23503')) throw this.invalidReference();
      if (hasTaxSqlState(error, '23514')) throw this.invalidDefinition();
      if (hasTaxSqlState(error, '55000')) throw this.notDraft();
      throw error;
    }
  }

  /**
   * Supprime un jeu brouillon encore sans références enfants.
   *
   * Cette opération ne contourne jamais les clés étrangères : un brouillon
   * contenant déjà des règles doit être conservé ou vidé explicitement avant
   * suppression.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu.
   * @returns Confirmation sans corps.
   * @throws NotFoundException si le jeu n'existe pas.
   * @throws ConflictException si le statut n'est plus draft ou si des règles
   *   le référencent.
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    try {
      if (await this.repository.deleteDraft(ctx, id)) return;
      const current = await this.repository.findById(ctx, id);
      if (!current) throw this.notFound();
      throw this.notDraft();
    } catch (error) {
      if (hasTaxSqlState(error, '23503')) {
        throw new ConflictException({
          type: 'https://guc.cm/errors/tax-rule-set-in-use',
          title: 'Jeu de règles référencé',
          status: 409,
          detail:
            'Le jeu contient des règles ou des données historiques et ne peut pas être supprimé.',
          code: 'tax_rule_sets.in_use',
        });
      }
      if (hasTaxSqlState(error, '55000')) throw this.notDraft();
      throw error;
    }
  }

  /**
   * Soumet un brouillon à une revue séparée de son créateur.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu à soumettre.
   * @returns Le jeu en statut `in_validation`.
   * @throws NotFoundException si le jeu est absent.
   * @throws ConflictException si le jeu n'est plus un brouillon.
   */
  async submitForValidation(
    ctx: RequestContext,
    id: string,
  ): Promise<RuleSetResponse> {
    const row = await this.repository.submitForValidation(ctx, id);
    if (row) return this.toResponse(row);
    return await this.throwForMissingOrWrongStatus(ctx, id);
  }

  /**
   * Renvoie un jeu en validation à son auteur pour correction.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu.
   * @returns Le jeu revenu en statut `draft`.
   * @throws NotFoundException si le jeu est absent.
   * @throws ConflictException s'il ne se trouve pas en validation.
   */
  async returnToDraft(
    ctx: RequestContext,
    id: string,
  ): Promise<RuleSetResponse> {
    const row = await this.repository.returnToDraft(ctx, id);
    if (row) return this.toResponse(row);
    return await this.throwForMissingOrWrongStatus(ctx, id);
  }

  /**
   * Retire du catalogue une version officiellement validée.
   *
   * La retraite est terminale; la ligne, ses règles et ses cas de test restent
   * conservés pour les obligations et calculs historiques. Les jeux de
   * démonstration ne sont pas publiables et ne peuvent pas être retirés.
   *
   * @param ctx Contexte authentifié de l'opérateur plateforme.
   * @param id UUID du jeu.
   * @returns Le jeu en statut `retired` avec son horodatage.
   * @throws NotFoundException si le jeu est absent.
   * @throws ConflictException si le jeu n'est pas publié ou est une démo.
   */
  async retire(ctx: RequestContext, id: string): Promise<RuleSetResponse> {
    const row = await this.repository.retire(ctx, id);
    if (row) return this.toResponse(row);
    return await this.throwForMissingOrWrongStatus(ctx, id);
  }

  private async throwForMissingOrWrongStatus(
    ctx: RequestContext,
    id: string,
  ): Promise<never> {
    const current = await this.repository.findById(ctx, id);
    if (!current) throw this.notFound();
    throw new ConflictException({
      type: 'https://guc.cm/errors/tax-rule-set-transition-invalid',
      title: 'Transition de statut invalide',
      status: 409,
      detail: `Le jeu ne peut pas effectuer cette opération depuis le statut « ${current.status} ».`,
      code: 'tax_rule_sets.transition_invalid',
    });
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

  private notDraft(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/tax-rule-set-locked',
      title: 'Jeu de règles non modifiable',
      status: 409,
      detail:
        'Le contenu du jeu ne peut être modifié que lorsqu’il est en brouillon.',
      code: 'tax_rule_sets.not_draft',
    });
  }

  private invalidReference(): BadRequestException {
    return new BadRequestException({
      type: 'https://guc.cm/errors/tax-rule-set-reference-invalid',
      title: 'Référence fiscale invalide',
      status: 400,
      detail: 'Le code pays ou l’autorité fiscale référencée est inconnu.',
      code: 'tax_rule_sets.reference_invalid',
    });
  }

  private invalidDefinition(): BadRequestException {
    return new BadRequestException({
      type: 'https://guc.cm/errors/tax-rule-set-definition-invalid',
      title: 'Métadonnées de jeu invalides',
      status: 400,
      detail:
        'Les métadonnées fournies ne respectent pas les contraintes fiscales.',
      code: 'tax_rule_sets.definition_invalid',
    });
  }
}
