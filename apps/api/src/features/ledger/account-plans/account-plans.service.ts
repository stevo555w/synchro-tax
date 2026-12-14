/**
 * Rôle : couche applicative HTTP des plans comptables. Elle orchestre les
 * repositories et le use case de publication, extrait les identifiants
 * d'organisation/utilisateur du contexte authentifié, traduit les résultats
 * métier en erreurs NestJS et convertit les lignes SQL en DTOs.
 *
 * Répartition des responsabilités :
 *   - `AccountPlansRepository` porte toutes les requêtes SQL.
 *   - `PublishAccountPlanUseCase` porte les invariants de validation
 *     indépendante et l'audit de publication.
 *   - Ce service orchestre les opérations et construit les réponses; il ne
 *     contient pas de SQL.
 *
 * Portée :
 *   - Les méthodes organisationnelles appellent `requireOrganizationId` et
 *     n'acceptent pas d'identifiant d'organisation provenant du client.
 *   - Les méthodes plateforme dépendent du rôle/permission vérifiés par le
 *     contrôleur et utilisent le contexte pour l'acteur et l'audit.
 *
 * Erreurs métier exposées :
 *   - 404 `account_plans.not_found` pour un plan absent;
 *   - 409 `account_plans.already_assigned` si un autre plan est affecté;
 *   - 409 `account_plans.not_selectable` si statut ou pays est incompatible;
 *   - 409 `account_plans.draft_only` si une mutation cible un plan non brouillon.
 *
 * Audit :
 *   - création, modification et suppression sont journalisées par `audit`;
 *   - l'audit de validation est orchestré par `PublishAccountPlanUseCase`;
 *   - l'affectation initiale est auditée dans la transaction du dépôt.
 *   - `audit` est best-effort : en cas d'échec, l'opération métier est
 *     conservée et l'erreur est signalée dans le logger.
 *
 * Dépend de :
 *   - `./account-plans.repository.ts` (lecture et mutations SQL).
 *   - `../use-cases/publish-account-plan.use-case.ts` (publication).
 *   - `TenantContextRunner` (écriture des événements d'audit).
 *   - `RequestContext` (identité utilisateur, organisation et corrélation).
 *
 * Ressources DB touchées indirectement :
 *   `account_plans`, `organizations`, `journals`,
 *   `accounting_categories`, `ledger_accounts`,
 *   `accounting_category_accounts`, `audit_events`.
 */
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { TenantContextRunner } from '../../../database/tenant-context';
import type {
  AccountPlanResponse,
  CreateAccountPlanDto,
  ListAccountPlansQuery,
  ListAccountPlansResponseDto,
  ListSelectableAccountPlansQuery,
  OrganizationAccountPlanResponse,
  UpdateAccountPlanDto,
} from './account-plans.dto';
import {
  AccountPlansRepository,
  type AccountPlansRow,
} from './account-plans.repository';
import { PublishAccountPlanUseCase } from '../use-cases/publish-account-plan.use-case';

@Injectable()
export class AccountPlansService {
  /** Logger Nest utilisé pour signaler les échecs d'audit non bloquants. */
  private readonly logger = new Logger(AccountPlansService.name);

  /**
   * Injecte les composants applicatifs et d'accès aux données du sous-module.
   *
   * @param repo Dépôt SQL des plans et de l'affectation organisationnelle.
   * @param publishUseCase Use case qui contrôle et publie un plan.
   * @param runner Runner tenant utilisé pour écrire les audits de mutations.
   */
  constructor(
    private readonly repo: AccountPlansRepository,
    private readonly publishUseCase: PublishAccountPlanUseCase,
    private readonly runner: TenantContextRunner,
  ) {}

  /**
   * Charge un plan par son UUID et le convertit au format HTTP.
   *
   * Principalement utilisé par l'administration plateforme.
   *
   * @param ctx Contexte de requête de l'opérateur.
   * @param id UUID du plan.
   * @returns Représentation HTTP du plan.
   * @throws NotFoundException avec le code `account_plans.not_found` si absent.
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<AccountPlanResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Retourne une page plateforme avec les filtres demandés.
   *
   * @param ctx Contexte de l'opérateur plateforme.
   * @param query Filtres validés par le DTO de liste plateforme.
   * @returns Les éléments convertis en DTO et le curseur de continuation.
   */
  async list(
    ctx: RequestContext,
    query: ListAccountPlansQuery,
  ): Promise<ListAccountPlansResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return { items: rows.map((row) => this.toResponse(row)), nextCursor };
  }

  /**
   * Retourne les plans validés compatibles avec l'organisation courante.
   *
   * L'UUID d'organisation est toujours extrait du contexte; le service ne
   * prend pas d'identifiant tenant fourni par l'appelant.
   *
   * @param ctx Contexte authentifié, incluant l'organisation courante.
   * @param query Filtres de recherche et de pagination organisationnels.
   * @returns Page de plans compatibles et curseur de continuation.
   * @throws InternalServerErrorException si le guard n'a pas fourni
   *   `organizationId`.
   */
  async listAvailableForOrganization(
    ctx: RequestContext,
    query: Pick<ListAccountPlansQuery, 'limit' | 'cursor' | 'q'>,
  ): Promise<ListAccountPlansResponseDto> {
    const organizationId = this.requireOrganizationId(ctx);
    const { rows, nextCursor } = await this.repo.listAvailableForOrganization(
      ctx,
      organizationId,
      query,
    );
    return { items: rows.map((row) => this.toResponse(row)), nextCursor };
  }

  /**
   * Retourne les plans validés compatibles avec le pays choisi avant création.
   *
   * Cette lecture ne nécessite pas `organizationId`; elle sert uniquement au
   * parcours d'onboarding. La sélection ultérieure reste une mutation distincte
   * et réutilise `selectPlanForOrganization` après activation de la session.
   *
   * @param ctx Contexte de session authentifiée.
   * @param query Pays, recherche et pagination validés.
   * @returns Page de plans compatibles et curseur de continuation.
   */
  async listSelectableForCountry(
    ctx: RequestContext,
    query: ListSelectableAccountPlansQuery,
  ): Promise<ListAccountPlansResponseDto> {
    const { rows, nextCursor } = await this.repo.listSelectableForCountry(
      ctx,
      query,
    );
    return { items: rows.map((row) => this.toResponse(row)), nextCursor };
  }

  /**
   * Retourne le plan de l'organisation courante, ou `null` avant sélection.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @returns Enveloppe `{ accountPlan }` avec plan ou `null`.
   * @throws InternalServerErrorException si `organizationId` manque au contexte.
   */
  async currentForOrganization(
    ctx: RequestContext,
  ): Promise<OrganizationAccountPlanResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const row = await this.repo.currentForOrganization(ctx, organizationId);
    return { accountPlan: row ? this.toResponse(row) : null };
  }

  /**
   * Sélectionne initialement le plan pour l'organisation courante.
   *
   * Le repository effectue l'affectation et le bootstrap transactionnel. Le
   * service transforme les résultats discriminés en réponses ou erreurs HTTP
   * stables; une sélection identique retourne le plan existant.
   *
   * @param ctx Contexte authentifié avec utilisateur, organisation et
   *   identifiant de corrélation.
   * @param planId UUID du plan à sélectionner.
   * @returns Le plan affecté ou déjà sélectionné.
   * @throws InternalServerErrorException si utilisateur ou organisation
   *   manque au contexte.
   * @throws NotFoundException si le plan n'existe pas.
   * @throws ConflictException si un autre plan est déjà affecté ou si le
   *   plan n'est pas validé/compatible.
   */
  async selectPlanForOrganization(
    ctx: RequestContext,
    planId: string,
  ): Promise<OrganizationAccountPlanResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const userId = this.requireUserId(ctx);
    const result = await this.repo.selectAndBootstrapOrganization(
      ctx,
      organizationId,
      planId,
      userId,
      ctx.correlationId,
    );
    if (result.kind === 'not-found') throw this.notFound();
    if (result.kind === 'already-assigned') {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Plan comptable déjà sélectionné',
        status: 409,
        detail: 'Le plan déjà affecté ne peut pas être remplacé directement.',
        code: 'account_plans.already_assigned',
      });
    }
    if (result.kind === 'not-selectable') {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Plan non sélectionnable',
        status: 409,
        detail:
          'Le plan doit être validé et compatible avec le pays de l’organisation.',
        code: 'account_plans.not_selectable',
      });
    }
    return { accountPlan: this.toResponse(result.plan) };
  }

  /**
   * Crée un brouillon et consigne un événement d'audit best-effort.
   *
   * La contrainte d'unicité `(code, version)` est appliquée par PostgreSQL;
   * les erreurs de contrainte sont traduites par la couche d'erreur globale.
   *
   * @param ctx Contexte de l'opérateur plateforme.
   * @param input Données validées du nouveau plan.
   * @returns DTO du brouillon nouvellement créé.
   * @throws InternalServerErrorException si l'identité utilisateur manque.
   */
  async create(
    ctx: RequestContext,
    input: CreateAccountPlanDto,
  ): Promise<AccountPlanResponse> {
    const userId = this.requireUserId(ctx);
    const row = await this.repo.create(ctx, userId, input);
    await this.audit(ctx, 'ledger.account_plan_created', row.id, {
      code: row.code,
      version: row.version,
    });
    return this.toResponse(row);
  }

  /**
   * Met à jour un brouillon et audite les champs fournis.
   *
   * Si le dépôt ne modifie aucune ligne, une relecture distingue un UUID
   * inconnu (404) d'un plan existant dont le statut interdit la modification
   * (409).
   *
   * @param ctx Contexte de l'opérateur plateforme.
   * @param id UUID du plan à modifier.
   * @param input Champs partiels validés par le schéma Zod.
   * @returns DTO actualisé du plan.
   * @throws NotFoundException si le plan n'existe pas.
   * @throws ConflictException si le plan existe mais n'est plus un brouillon.
   */
  async update(
    ctx: RequestContext,
    id: string,
    input: UpdateAccountPlanDto,
  ): Promise<AccountPlanResponse> {
    const row = await this.repo.update(ctx, id, input);
    if (!row) {
      const current = await this.repo.findById(ctx, id);
      if (!current) throw this.notFound();
      throw this.draftOnlyConflict();
    }
    await this.audit(ctx, 'ledger.account_plan_updated', row.id, {
      changedFields: Object.keys(input),
    });
    return this.toResponse(row);
  }

  /**
   * Délègue la validation à `PublishAccountPlanUseCase`.
   *
   * @param ctx Contexte de l'opérateur validateur.
   * @param id UUID du plan à valider.
   * @returns DTO du plan au statut `validated`.
   * @throws NotFoundException si le plan n'existe pas.
   * @throws BadRequestException si sa source officielle est incomplète.
   * @throws ConflictException si le plan n'est pas un brouillon ou si son
   *   créateur tente de le valider.
   */
  async validate(
    ctx: RequestContext,
    id: string,
  ): Promise<AccountPlanResponse> {
    const row = await this.publishUseCase.execute(ctx, { id });
    return this.toResponse(row);
  }

  /**
   * Supprime un brouillon et enregistre l'action dans l'audit best-effort.
   *
   * @param ctx Contexte de l'opérateur plateforme.
   * @param id UUID du plan à supprimer.
   * @returns `void` après suppression réussie.
   * @throws NotFoundException si le plan n'existe pas.
   * @throws ConflictException si le plan n'est pas un brouillon ou est référencé.
   */
  async deleteDraft(ctx: RequestContext, id: string): Promise<void> {
    const deleted = await this.repo.deleteDraft(ctx, id);
    if (!deleted) {
      const current = await this.repo.findById(ctx, id);
      if (!current) throw this.notFound();
      throw this.draftOnlyConflict();
    }
    await this.audit(ctx, 'ledger.account_plan_deleted', id, {});
  }

  /**
   * Extrait l'utilisateur authentifié requis par les mutations plateforme.
   *
   * Cette vérification protège aussi les appels internes qui contourneraient
   * le contrôleur; l'absence de valeur est un défaut de contexte, non une
   * erreur de validation client.
   *
   * @param ctx Contexte de requête.
   * @returns UUID utilisateur présent dans le contexte.
   * @throws InternalServerErrorException si `userId` est absent.
   */
  private requireUserId(ctx: RequestContext): string {
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'AccountPlansService : userId manquant malgré le guard plateforme.',
      );
    }
    return ctx.userId;
  }

  /**
   * Extrait l'organisation sélectionnée par la session courante.
   *
   * @param ctx Contexte d'organisation produit par les guards globaux.
   * @returns UUID de l'organisation courante.
   * @throws InternalServerErrorException si `organizationId` est absent.
   */
  private requireOrganizationId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'AccountPlansService : organizationId manquant malgré le guard.',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Écrit un événement d'audit utilisateur pour une mutation plateforme.
   *
   * L'audit ne porte pas d'organisation car les plans sont des référentiels
   * globaux. Une panne d'audit est journalisée mais ne transforme pas une
   * mutation métier déjà réussie en échec HTTP.
   *
   * @param ctx Contexte utilisateur et de corrélation.
   * @param action Code d'action stable, par exemple
   *   `ledger.account_plan_updated`.
   * @param id UUID de l'objet plan audité.
   * @param metadata Données additionnelles sérialisées en JSONB.
   */
  private async audit(
    ctx: RequestContext,
    action: string,
    id: string,
    metadata: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.runner.run(
        { userId: ctx.userId, organizationIds: ctx.organizationIds },
        async (q) => {
          await q.query(
            `INSERT INTO audit_events
               (actor_type, actor_user_id, organization_id, action,
                object_type, object_id, outcome, correlation_id, metadata)
             VALUES ('user', $1, NULL, $2, 'account_plan', $3,
                     'success', $4, $5::jsonb)`,
            [
              ctx.userId,
              action,
              id,
              ctx.correlationId,
              JSON.stringify(metadata),
            ],
          );
        },
      );
    } catch (error) {
      this.logger.warn(`Audit ${action} ignoré : ${(error as Error).message}`);
    }
  }

  /**
   * Construit l'exception 404 uniforme des opérations sur les plans.
   *
   * @returns Exception Problem Details portant `account_plans.not_found`.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Plan comptable introuvable',
      status: 404,
      detail: 'Aucun plan comptable ne correspond à cet identifiant.',
      code: 'account_plans.not_found',
    });
  }

  /**
   * Construit le conflit utilisé lorsque seul un brouillon est modifiable.
   *
   * @returns Exception 409 portant `account_plans.draft_only`.
   */
  private draftOnlyConflict(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Modification impossible',
      status: 409,
      detail:
        'Seuls les plans comptables au statut brouillon sont modifiables.',
      code: 'account_plans.draft_only',
    });
  }

  /**
   * Convertit les types SQL en contrat JSON de l'API.
   *
   * Les timestamps sont sérialisés au format ISO-8601; une date de validation
   * absente reste `null`.
   *
   * @param row Ligne retournée par le repository.
   * @returns Réponse HTTP documentée par `AccountPlanResponse`.
   */
  private toResponse(row: AccountPlansRow): AccountPlanResponse {
    return {
      id: row.id,
      code: row.code,
      version: row.version,
      name: row.name,
      countryCode: row.countryCode,
      status: row.status,
      sourceReference: row.sourceReference,
      sourceUrl: row.sourceUrl,
      validatedBy: row.validatedBy,
      validatedAt: row.validatedAt?.toISOString() ?? null,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
