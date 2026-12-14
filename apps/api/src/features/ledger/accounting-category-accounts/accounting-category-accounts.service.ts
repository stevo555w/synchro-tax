/**
 * Couche applicative de gestion des correspondances catégorie → compte.
 *
 * Le service applique la portée organisationnelle à partir de
 * `RequestContext`, orchestre le dépôt et convertit ses projections SQL en
 * contrats HTTP. Il ne contient pas de SQL et ne permet jamais de choisir
 * l'organisation depuis le corps ou le chemin de la requête.
 *
 * Règles d'application :
 *   - les organisations peuvent consulter les catégories système et leurs
 *     propres catégories locales, sans voir celles d'autres organisations;
 *   - chaque mapping est privé à l'organisation, même lorsque la catégorie
 *     source est partagée;
 *   - un compte doit appartenir au plan sélectionné, être actif et imputable;
 *   - une catégorie inactive peut être consultée et effacée, mais pas
 *     recevoir une nouvelle correspondance;
 *   - effacer une correspondance est idempotent et ne supprime jamais la
 *     catégorie ni son compte;
 *   - les erreurs de contraintes inattendues du dépôt sont propagées à la
 *     couche HTTP commune, sans être transformées en succès.
 *
 * Intégration comptable :
 *   - la sélection du plan pré-remplit, dans sa transaction de bootstrap,
 *     les mappings système pour lesquels un compte suggéré existe;
 *   - les mappings personnalisés sont ensuite gérés par ces endpoints;
 *   - la validation d'une écriture de trésorerie les consomme lors de la
 *     génération atomique de l'écriture et des lignes du journal. Un mapping
 *     absent bloque la validation avec `mapping_required`.
 *
 * Dépend de :
 *   - `AccountingCategoryAccountsRepository` pour les lectures/écritures SQL;
 *   - `RequestContext` pour l'organisation authentifiée;
 *   - les schémas et DTOs de `accounting-category-accounts.dto.ts`.
 *
 * Ressources DB touchées indirectement :
 *   `accounting_categories`, `accounting_category_accounts`,
 *   `ledger_accounts`, `organizations`.
 */
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccountingCategoryAccountResponse,
  ListAccountingCategoryAccountsQuery,
  ListAccountingCategoryAccountsResponseDto,
  SetAccountingCategoryAccountDto,
} from './accounting-category-accounts.dto';
import {
  AccountingCategoryAccountsRepository,
  type AccountingCategoryAccountsRow,
} from './accounting-category-accounts.repository';

@Injectable()
export class AccountingCategoryAccountsService {
  /**
   * Injecte le dépôt responsable de l'accès aux correspondances.
   *
   * @param repo Dépôt SQL du mapping organisationnel et des catégories visibles.
   */
  constructor(private readonly repo: AccountingCategoryAccountsRepository) {}

  /**
   * Consulte une catégorie visible et sa correspondance pour l'organisation.
   *
   * @param ctx Contexte de requête contenant l'organisation authentifiée.
   * @param categoryId UUID de la catégorie système ou locale.
   * @returns Métadonnées de catégorie, suggestion et compte lié éventuel.
   * @throws InternalServerErrorException si `organizationId` manque au contexte.
   * @throws NotFoundException si la catégorie est absente ou hors périmètre.
   */
  async findByCategoryId(
    ctx: RequestContext,
    categoryId: string,
  ): Promise<AccountingCategoryAccountResponse> {
    const row = await this.repo.findByCategoryId(
      ctx,
      this.requireOrganizationId(ctx),
      categoryId,
    );
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Retourne une page de catégories accessibles avec leur état de mapping.
   *
   * @param ctx Contexte de requête contenant l'organisation authentifiée.
   * @param query Filtres Zod validés : pagination, type et activité.
   * @returns Items convertis en DTO et curseur de continuation ou `null`.
   * @throws InternalServerErrorException si `organizationId` manque au contexte.
   */
  async list(
    ctx: RequestContext,
    query: ListAccountingCategoryAccountsQuery,
  ): Promise<ListAccountingCategoryAccountsResponseDto> {
    const { rows, nextCursor } = await this.repo.list(
      ctx,
      this.requireOrganizationId(ctx),
      query,
    );
    return {
      items: rows.map((row) => this.toResponse(row)),
      nextCursor,
    };
  }

  /**
   * Crée ou remplace la correspondance d'une catégorie pour l'organisation.
   *
   * Après l'écriture, relit la projection complète afin de renvoyer le
   * libellé et les métadonnées du compte nouvellement associé. Si le dépôt
   * n'a rien écrit, une relecture distingue catégorie absente/hors périmètre,
   * catégorie inactive et compte non disponible.
   *
   * @param ctx Contexte de requête contenant l'organisation authentifiée.
   * @param categoryId UUID de la catégorie à configurer.
   * @param input UUID du compte actif et imputable du plan de l'organisation.
   * @returns Représentation de la catégorie après remplacement du mapping.
   * @throws InternalServerErrorException si `organizationId` manque au contexte.
   * @throws NotFoundException si la catégorie est absente ou hors périmètre.
   * @throws ConflictException si la catégorie est inactive.
   * @throws BadRequestException si le compte ne satisfait pas le plan/la portée
   *   ou n'est pas actif et imputable.
   */
  async set(
    ctx: RequestContext,
    categoryId: string,
    input: SetAccountingCategoryAccountDto,
  ): Promise<AccountingCategoryAccountResponse> {
    const organizationId = this.requireOrganizationId(ctx);
    const saved = await this.repo.set(ctx, organizationId, categoryId, input);
    if (!saved) {
      const category = await this.repo.findByCategoryId(
        ctx,
        organizationId,
        categoryId,
      );
      if (!category) throw this.notFound();
      if (!category.isActive) throw this.categoryInactive();
      throw this.accountNotAvailable();
    }
    return this.findByCategoryId(ctx, categoryId);
  }

  /**
   * Retire la correspondance de l'organisation sans supprimer la catégorie.
   *
   * La vérification préalable empêche de distinguer l'absence d'une catégorie
   * hors périmètre de l'absence d'un mapping. Une fois la catégorie visible,
   * l'absence de ligne à supprimer est considérée comme un succès idempotent.
   *
   * @param ctx Contexte de requête contenant l'organisation authentifiée.
   * @param categoryId UUID de la catégorie dont le mapping doit être effacé.
   * @returns `void` après suppression ou si le mapping était déjà absent.
   * @throws InternalServerErrorException si `organizationId` manque au contexte.
   * @throws NotFoundException si la catégorie est absente ou hors périmètre.
   */
  async clear(ctx: RequestContext, categoryId: string): Promise<void> {
    const organizationId = this.requireOrganizationId(ctx);
    const category = await this.repo.findByCategoryId(
      ctx,
      organizationId,
      categoryId,
    );
    if (!category) throw this.notFound();
    await this.repo.delete(ctx, organizationId, categoryId);
  }

  /**
   * Extrait l'identifiant d'organisation fixé par les guards de session.
   *
   * Cette vérification protège aussi les appels internes qui contourneraient
   * le contrôleur; l'absence de tenant est une incohérence serveur.
   *
   * @param ctx Contexte de requête.
   * @returns UUID de l'organisation courante.
   * @throws InternalServerErrorException si le guard n'a pas établi
   *   l'organisation.
   */
  private requireOrganizationId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'AccountingCategoryAccountsService : organizationId manquant malgré le guard.',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Convertit la projection SQL en DTO public sans exposer `createdAt`.
   *
   * Les propriétés de mapping restent nulles si la catégorie n'est pas encore
   * personnalisée par l'organisation; la suggestion de référence demeure
   * visible séparément.
   *
   * @param row Ligne projetée par le dépôt.
   * @returns Objet sérialisable selon `AccountingCategoryAccountResponse`.
   */
  private toResponse(
    row: AccountingCategoryAccountsRow,
  ): AccountingCategoryAccountResponse {
    return {
      categoryId: row.categoryId,
      categoryCode: row.categoryCode,
      categoryLabel: row.categoryLabel,
      kind: row.kind,
      isSystem: row.isSystem,
      isActive: row.isActive,
      description: row.description,
      defaultAccountNumber: row.defaultAccountNumber,
      counterpartyAccountNumber: row.counterpartyAccountNumber,
      accountClass: row.accountClass,
      ledgerKind: row.ledgerKind,
      ledgerAccountId: row.ledgerAccountId,
      ledgerAccountNumber: row.ledgerAccountNumber,
      ledgerAccountLabel: row.ledgerAccountLabel,
      ledgerAccountKind: row.ledgerAccountKind,
      ledgerAccountOrganizationId: row.ledgerAccountOrganizationId,
      ledgerAccountIsActive: row.ledgerAccountIsActive,
    };
  }

  /**
   * Construit l'erreur uniforme lorsqu'une catégorie n'est pas visible.
   *
   * @returns Problem Details 404 sans révéler l'existence hors tenant.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Catégorie comptable introuvable',
      status: 404,
      detail:
        'La catégorie est absente ou n’appartient pas à cette organisation.',
      code: 'accounting_category_accounts.category_not_found',
    });
  }

  /**
   * Construit le conflit utilisé pour une catégorie inactive.
   *
   * @returns Problem Details 409 `category_inactive`.
   */
  private categoryInactive(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Catégorie désactivée',
      status: 409,
      detail: 'Une catégorie désactivée ne peut pas recevoir de compte.',
      code: 'accounting_category_accounts.category_inactive',
    });
  }

  /**
   * Construit l'erreur de validation lorsque le compte ne peut être associé.
   *
   * Le dépôt peut refuser l'écriture pour un compte hors plan, hors portée,
   * inactif ou non imputable; le détail client reste volontairement stable.
   *
   * @returns Problem Details 400 `account_not_available`.
   */
  private accountNotAvailable(): BadRequestException {
    return new BadRequestException({
      type: 'https://guc.cm/errors/validation-failed',
      title: 'Compte non disponible',
      status: 400,
      detail:
        'Le compte doit être actif, imputable et appartenir au plan comptable de l’organisation.',
      code: 'accounting_category_accounts.account_not_available',
    });
  }
}
