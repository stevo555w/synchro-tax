/**
 * Couche applicative des comptes comptables globaux et organisationnels.
 *
 * Le service orchestre les préconditions de plan, les règles de numérotation
 * hiérarchique, la traduction des résultats du repository en réponses HTTP
 * et la distinction entre absence, immutabilité et dépendances métier.
 * Il ne construit pas de SQL et n'accepte jamais l'identifiant du tenant
 * depuis le corps d'une mutation organisationnelle : celui-ci vient de
 * `RequestContext`.
 *
 * Les comptes globaux ne sont modifiables que dans un plan en brouillon.
 * Les comptes organisationnels prolongent un compte parent du plan validé;
 * ceux qui sont référencés par des écritures, correspondances de catégories
 * ou comptes financiers ne peuvent être désactivés ni rendus non imputables.
 *
 * Dépendances :
 *   - `LedgerAccountsRepository` pour les lectures et écritures SQL;
 *   - `AccountPlansRepository` pour vérifier l'état des plans plateforme;
 *   - `RequestContext` pour le tenant actif et l'identité authentifiée;
 *   - DTO inférés des schémas `ledger-accounts.dto.ts`.
 *
 * Ressources DB indirectes : `account_plans`, `organizations`,
 * `ledger_accounts`, `journal_lines`, `accounting_category_accounts`,
 * `financial_accounts`.
 */
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { AccountPlansRepository } from '../account-plans/account-plans.repository';
import type {
  CreatePlatformLedgerAccountDto,
  CreateOrganizationLedgerAccountDto,
  LedgerAccountResponse,
  ListLedgerAccountsQuery,
  ListPlatformLedgerAccountsQuery,
  ListPlatformLedgerAccountsResponseDto,
  OrganizationLedgerAccountsResponseDto,
  PlatformLedgerAccountResponse,
  UpdatePlatformLedgerAccountDto,
  UpdateLedgerAccountDto,
} from './accounts.dto';
import {
  LedgerAccountsRepository,
  type LedgerAccountsRow,
  type PlatformLedgerAccountsRow,
} from './accounts.repository';

/**
 * Orchestre le cycle de vie des comptes globaux et auxiliaires.
 *
 * Les règles d'accès HTTP restent dans les contrôleurs; les règles de
 * propriété, de plan, de hiérarchie et de dépendances sont appliquées ici et
 * renforcées par les requêtes conditionnelles du repository.
 */
@Injectable()
export class LedgerAccountsService {
  /**
   * Construit le service avec les deux repositories nécessaires aux règles
   * plateforme et organisationnelles.
   *
   * @param repo Accès SQL aux comptes, plans affectés et dépendances.
   * @param plans Lecture des états de plan pour les mutations plateforme.
   */
  constructor(
    private readonly repo: LedgerAccountsRepository,
    private readonly plans: AccountPlansRepository,
  ) {}

  /**
   * Retourne une page de comptes globaux enrichis des informations de plan.
   *
   * @param ctx Contexte de requête de l'opérateur plateforme.
   * @param query Filtres et curseur validés.
   * @returns Réponses plateforme et curseur de continuation éventuel.
   */
  async listForPlatform(
    ctx: RequestContext,
    query: ListPlatformLedgerAccountsQuery,
  ): Promise<ListPlatformLedgerAccountsResponseDto> {
    const page = await this.repo.listForPlatform(ctx, query);
    return {
      items: page.rows.map((row) => this.toPlatformResponse(row)),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Recherche un compte global par UUID dans le périmètre plateforme.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du compte.
   * @returns Compte de référence enrichi des métadonnées de plan.
   * @throws NotFoundException si l'UUID ne désigne pas un compte global.
   */
  async findForPlatform(
    ctx: RequestContext,
    id: string,
  ): Promise<PlatformLedgerAccountResponse> {
    const row = await this.repo.findGlobalById(ctx, id);
    if (!row) throw this.accountNotFound();
    return this.toPlatformResponse(row);
  }

  /**
   * Crée un compte global dans un plan encore modifiable.
   *
   * Vérifie le plan, son état, le parent éventuel et la relation préfixe du
   * numéro avant insertion. Le compte est relu après écriture afin de fournir
   * la réponse enrichie des métadonnées du plan.
   *
   * @param ctx Contexte authentifié de l'opérateur.
   * @param input Corps validé, incluant le plan cible.
   * @returns Compte créé et enrichi du plan parent.
   * @throws NotFoundException si le plan ou le parent n'existe pas dans le
   * périmètre du plan.
   * @throws ConflictException si le plan n'est pas en brouillon ou si la
   * hiérarchie du numéro est invalide.
   */
  async createForPlatform(
    ctx: RequestContext,
    input: CreatePlatformLedgerAccountDto,
  ): Promise<PlatformLedgerAccountResponse> {
    const plan = await this.plans.findById(ctx, input.planId);
    if (!plan) throw this.planNotFound();
    if (plan.status !== 'draft') throw this.planImmutable();
    if (input.parentId) {
      const parent = await this.repo.findGlobalById(ctx, input.parentId);
      if (!parent || parent.planId !== plan.id || !parent.isActive) {
        throw this.parentNotFound();
      }
      this.assertChildNumber(input.number, parent.number);
    } else {
      this.assertRootNumber(input.number);
    }

    const row = await this.repo.createForPlatform(ctx, input);
    if (!row) throw this.planImmutable();
    const created = await this.repo.findGlobalById(ctx, row.id);
    if (!created) throw this.accountNotFound();
    return this.toPlatformResponse(created);
  }

  /**
   * Modifie un compte global d'un plan en brouillon.
   *
   * Lorsque le numéro ou le parent change, la relation hiérarchique est
   * vérifiée avant délégation; le repository et les contraintes de base
   * restent l'autorité finale pour la mutation concurrente.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du compte global.
   * @param input Champs partiels validés.
   * @returns Compte modifié et enrichi du plan.
   * @throws NotFoundException si le compte, son plan ou le parent demandé
   * n'existe pas.
   * @throws ConflictException si le plan est immuable ou si le parent/numéro
   * ne respecte pas la hiérarchie.
   */
  async updateForPlatform(
    ctx: RequestContext,
    id: string,
    input: UpdatePlatformLedgerAccountDto,
  ): Promise<PlatformLedgerAccountResponse> {
    const current = await this.repo.findGlobalById(ctx, id);
    if (!current) throw this.accountNotFound();
    const plan = await this.plans.findById(ctx, current.planId);
    if (!plan) throw this.planNotFound();
    if (plan.status !== 'draft') throw this.planImmutable();
    const number = input.number ?? current.number;
    const parentId =
      input.parentId === undefined ? current.parentId : input.parentId;
    if (parentId) {
      const parent = await this.repo.findGlobalById(ctx, parentId);
      if (!parent || parent.planId !== current.planId || !parent.isActive) {
        throw this.parentNotFound();
      }
      this.assertChildNumber(number, parent.number);
    } else {
      this.assertRootNumber(number);
    }
    const row = await this.repo.updateForPlatform(ctx, id, input);
    if (!row) throw this.planImmutable();
    const updated = await this.repo.findGlobalById(ctx, id);
    if (!updated) throw this.accountNotFound();
    return this.toPlatformResponse(updated);
  }

  /**
   * Supprime un compte global appartenant à un plan en brouillon.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du compte global.
   * @returns Promesse résolue après suppression.
   * @throws NotFoundException si le compte ou son plan est absent.
   * @throws ConflictException si le plan n'est plus modifiable ou si le
   * repository refuse la suppression.
   */
  async deleteForPlatform(ctx: RequestContext, id: string): Promise<void> {
    const current = await this.repo.findGlobalById(ctx, id);
    if (!current) throw this.accountNotFound();
    const plan = await this.plans.findById(ctx, current.planId);
    if (!plan) throw this.planNotFound();
    if (plan.status !== 'draft') throw this.planImmutable();
    const deleted = await this.repo.deleteForPlatform(ctx, id);
    if (!deleted) {
      throw this.planImmutable();
    }
  }

  /**
   * Liste les comptes système et auxiliaires du plan affecté au tenant.
   *
   * @param ctx Contexte authentifié; l'organisation active y est obligatoire.
   * @param query Filtres de statut, recherche, parent et pagination.
   * @returns Page fusionnée avec les informations du plan validé.
   * @throws InternalServerErrorException si le guard n'a pas établi
   * l'organisation.
   * @throws ConflictException si aucun plan validé n'est affecté.
   */
  async listForOrganization(
    ctx: RequestContext,
    query: ListLedgerAccountsQuery,
  ): Promise<OrganizationLedgerAccountsResponseDto> {
    const organizationId = this.requireOrganizationId(ctx);
    const page = await this.repo.listForOrganization(
      ctx,
      organizationId,
      query,
    );
    if (!page.plan) throw this.organizationPlanNotConfigured();
    return {
      planId: page.plan.id,
      planName: page.plan.name,
      items: page.rows.map((row) => this.toResponse(row)),
      nextCursor: page.nextCursor,
    };
  }

  /**
   * Lit un compte visible dans le plan de l'organisation courante.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du compte système ou auxiliaire.
   * @returns Projection publique du compte.
   * @throws InternalServerErrorException si l'organisation manque au contexte.
   * @throws NotFoundException si le compte est absent ou hors du plan affecté.
   */
  async findForOrganization(
    ctx: RequestContext,
    id: string,
  ): Promise<LedgerAccountResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const row = await this.repo.findForOrganization(ctx, organizationId, id);
    if (!row) throw this.accountNotFound();
    return this.toResponse(row);
  }

  /**
   * Crée un compte auxiliaire sous un parent actif du plan validé.
   *
   * @param ctx Contexte authentifié de l'organisation.
   * @param input Corps validé avec parent obligatoire.
   * @returns Sous-compte créé.
   * @throws InternalServerErrorException si l'organisation manque au contexte.
   * @throws ConflictException si le plan est absent, le parent est
   * indisponible, le numéro ne prolonge pas son parent ou la mutation devient
   * invalide concurrentiellement.
   * @throws NotFoundException si le parent n'est pas visible dans le plan.
   */
  async createForOrganization(
    ctx: RequestContext,
    input: CreateOrganizationLedgerAccountDto,
  ): Promise<LedgerAccountResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const plan = await this.repo.getOrganizationAccountPlan(
      ctx,
      organizationId,
    );
    if (!plan) throw this.organizationPlanNotConfigured();
    const parent = await this.repo.findForOrganization(
      ctx,
      organizationId,
      input.parentId,
    );
    if (!parent || !parent.isActive) throw this.parentNotFound();
    this.assertChildNumber(input.number, parent.number);

    const row = await this.repo.createForOrganization(
      ctx,
      organizationId,
      input,
    );
    if (!row) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Création du sous-compte impossible',
        status: 409,
        detail:
          'Le plan ou le compte parent a changé. Rechargez la liste et réessayez.',
        code: 'ledger_accounts.create_conflict',
      });
    }
    return this.toResponse(row);
  }

  /**
   * Met à jour le libellé, l'activité ou l'imputabilité d'un sous-compte.
   *
   * Les comptes système sont explicitement en lecture seule. Si une mutation
   * conditionnelle échoue, une relecture distingue un compte absent d'un
   * compte référencé qui ne peut plus être modifié.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du compte cible.
   * @param input Champs organisationnels modifiables.
   * @returns Compte après mutation.
   * @throws InternalServerErrorException si l'organisation manque au contexte.
   * @throws NotFoundException si le compte est absent ou hors tenant.
   * @throws ConflictException si le compte est système ou s'il est utilisé.
   */
  async updateForOrganization(
    ctx: RequestContext,
    id: string,
    input: UpdateLedgerAccountDto,
  ): Promise<LedgerAccountResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const row = await this.repo.updateOrganizationAccount(
      ctx,
      organizationId,
      id,
      input,
    );
    if (!row) {
      const current = await this.repo.findForOrganization(
        ctx,
        organizationId,
        id,
      );
      if (!current) throw this.accountNotFound();
      if (current.organizationId === null) throw this.systemAccountReadOnly();
      throw this.accountDependencyConflict();
    }
    return this.toResponse(row);
  }

  /**
   * Désactive un sous-compte sans supprimer son historique.
   *
   * @param ctx Contexte authentifié.
   * @param id UUID du compte auxiliaire.
   * @returns Compte désactivé.
   * @throws InternalServerErrorException si l'organisation manque au contexte.
   * @throws NotFoundException si le compte est absent ou hors tenant.
   * @throws ConflictException si le compte est système, déjà inactif ou
   * référencé par une ressource comptable.
   */
  async disableForOrganization(
    ctx: RequestContext,
    id: string,
  ): Promise<LedgerAccountResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const row = await this.repo.disableOrganizationAccount(
      ctx,
      organizationId,
      id,
    );
    if (!row) {
      const current = await this.repo.findForOrganization(
        ctx,
        organizationId,
        id,
      );
      if (!current) throw this.accountNotFound();
      if (current.organizationId === null) throw this.systemAccountReadOnly();
      if (!current.isActive) throw this.accountAlreadyInactive();
      throw this.accountDependencyConflict();
    }
    return this.toResponse(row);
  }

  /**
   * Extrait le tenant actif sans accepter de valeur de remplacement.
   *
   * @param ctx Contexte issu des guards globaux.
   * @returns UUID de l'organisation active.
   * @throws InternalServerErrorException si le contexte tenant est incomplet.
   */
  private requireOrganizationId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'LedgerAccountsService : organizationId manquant malgré le guard.',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Vérifie qu'un numéro d'enfant prolonge strictement le préfixe parent.
   *
   * @param number Numéro candidat.
   * @param parentNumber Numéro du compte parent actif.
   * @throws ConflictException si le candidat ne prolonge pas le parent.
   */
  private assertChildNumber(number: string, parentNumber: string): void {
    if (
      !number.startsWith(parentNumber) ||
      number.length <= parentNumber.length
    ) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Numéro de sous-compte invalide',
        status: 409,
        detail:
          'Le numéro du compte auxiliaire doit prolonger le numéro de son compte parent.',
        code: 'ledger_accounts.invalid_child_number',
      });
    }
  }

  /**
   * Vérifie qu'un compte sans parent représente exactement une classe.
   *
   * @param number Numéro candidat d'un compte racine.
   * @throws ConflictException si le numéro racine contient autre chose qu'un
   * seul chiffre.
   */
  private assertRootNumber(number: string): void {
    if (number.length !== 1) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Numéro de compte racine invalide',
        status: 409,
        detail:
          'Un compte sans parent doit correspondre à un numéro de classe à un seul chiffre.',
        code: 'ledger_accounts.invalid_root_number',
      });
    }
  }

  /**
   * Mappe une ligne de compte SQL vers la réponse publique commune.
   *
   * @param row Ligne normalisée du repository.
   * @returns DTO avec classe et origine prêtes pour le transport.
   */
  private toResponse(row: LedgerAccountsRow): LedgerAccountResponse {
    return {
      id: row.id,
      planId: row.planId,
      organizationId: row.organizationId,
      number: row.number,
      label: row.label,
      class: row.accountClass,
      kind: row.kind,
      parentId: row.parentId,
      parentNumber: row.parentNumber,
      parentLabel: row.parentLabel,
      isPostable: row.isPostable,
      isActive: row.isActive,
      origin: row.organizationId === null ? 'system' : 'custom',
    };
  }

  /**
   * Enrichit la réponse commune des métadonnées de plan plateforme.
   *
   * @param row Compte global joint au plan parent.
   * @returns Réponse plateforme complète.
   */
  private toPlatformResponse(
    row: PlatformLedgerAccountsRow,
  ): PlatformLedgerAccountResponse {
    const response = this.toResponse(row);
    return Object.assign(response, {
      planCode: row.planCode,
      planName: row.planName,
      planCountryCode: row.planCountryCode,
      planStatus: row.planStatus,
    });
  }

  /**
   * Construit le 404 uniforme d'un plan absent.
   *
   * @returns Exception HTTP portant le code stable de plan introuvable.
   */
  private planNotFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Plan comptable introuvable',
      status: 404,
      detail: 'Aucun plan comptable ne correspond à cet identifiant.',
      code: 'account_plans.not_found',
    });
  }

  /**
   * Construit le 404 uniforme d'un compte absent du périmètre demandé.
   *
   * @returns Exception HTTP sans divulgation inter-tenant.
   */
  private accountNotFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Compte comptable introuvable',
      status: 404,
      detail: 'Aucun compte ne correspond à cet identifiant dans ce périmètre.',
      code: 'ledger_accounts.not_found',
    });
  }

  /**
   * Construit le 404 uniforme d'un compte parent indisponible.
   *
   * @returns Exception HTTP pour parent absent, inactif ou hors plan.
   */
  private parentNotFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Compte parent introuvable',
      status: 404,
      detail:
        'Le compte parent doit appartenir au plan sélectionné et être actif.',
      code: 'ledger_accounts.parent_not_found',
    });
  }

  /**
   * Construit le conflit utilisé pour une mutation de plan non brouillon.
   *
   * @returns Exception HTTP 409 de plan immuable.
   */
  private planImmutable(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Plan comptable immuable',
      status: 409,
      detail:
        'Les comptes système ne peuvent être modifiés que tant que le plan est en brouillon.',
      code: 'account_plans.draft_only',
    });
  }

  /**
   * Signale qu'une organisation doit d'abord sélectionner un plan validé.
   *
   * @returns Exception HTTP 409 de précondition de plan.
   */
  private organizationPlanNotConfigured(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Plan comptable non configuré',
      status: 409,
      detail:
        'Sélectionnez un plan comptable validé avant de consulter ou créer des comptes.',
      code: 'account_plans.organization_plan_required',
    });
  }

  /**
   * Construit le conflit d'écriture sur un compte système partagé.
   *
   * @returns Exception HTTP 409 de lecture seule.
   */
  private systemAccountReadOnly(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Compte système en lecture seule',
      status: 409,
      detail:
        'Les comptes du référentiel sont partagés et ne peuvent pas être modifiés par une organisation.',
      code: 'ledger_accounts.system_read_only',
    });
  }

  /**
   * Construit le conflit lorsqu'une dépendance bloque la mutation du compte.
   *
   * @returns Exception HTTP 409 avec le code stable `ledger_accounts.in_use`.
   */
  private accountDependencyConflict(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Compte utilisé',
      status: 409,
      detail:
        'Un compte utilisé par une écriture, une catégorie ou un compte financier ne peut pas être désactivé ni rendu non imputable.',
      code: 'ledger_accounts.in_use',
    });
  }

  /**
   * Construit le conflit d'une nouvelle désactivation d'un compte déjà inactif.
   *
   * @returns Exception HTTP 409 d'état déjà atteint.
   */
  private accountAlreadyInactive(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Compte déjà désactivé',
      status: 409,
      detail: 'Le sous-compte est déjà désactivé.',
      code: 'ledger_accounts.already_inactive',
    });
  }
}
