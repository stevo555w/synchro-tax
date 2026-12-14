/**
 * Rôle : Règles métier HTTP-facing de `accounting_categories` — CRUD du
 * catalogue de catégories comptables (recettes / dépenses). Aucune
 * requête SQL ici : tout est délégué à
 * `AccountingCategoriesRepository`.
 *
 * ⚠️ **Pas de use-case pour ce module** — les catégories sont de la
 *    configuration pure (pas de workflow, pas d'audit trail obligatoire,
 *    pas de transaction multi-tables). Le service fait le **mapping
 *    row → DTO** et le **404 mapping**. C'est le seul niveau de
 *    logique métier nécessaire.
 *
 * ⚠️ **Contexte org-scoped** — `ctx.organizationId` est posé par
 *    `SessionGuard` (depuis `user_sessions.organization_id`). Son
 *    absence est un bug de câblage (500). Le repo reçoit explicitement
 *    `organizationId` pour les méthodes `create` ; les autres méthodes
 *    (`findById`, `list`, `update`, `delete`) utilisent le filtre RLS
 *    `organization_id = ANY(app_organization_ids())` posé par le
 *    runner.
 *
 * ⚠️ **404 vs 400 vs 409** :
 *    - 404 → row absente (catégorie inconnue, ou hors périmètre RLS)
 *    - 400 → contrainte Zod violée (gérée par le `ZodValidationPipe`
 *      du contrôleur, pas par le service)
 *    - 409 → conflit DB :
 *      - `(organization_id, kind, code)` déjà pris → 23505
 *      - `DELETE` d'une catégorie référencée par une écriture → 23503
 *      Ces deux cas sont mappés par le filtre global — le service
 *      laisse passer.
 *
 * ⚠️ **`create` — `organizationId` déduit du contexte** — le body
 *    `CreateAccountingCategoryDto` n'expose PAS `organizationId`
 *    (Zod `.strict()`). Le service le récupère depuis `ctx`.
 *
 * Dépend de :
 *   - `./accounting-categories.repository.ts` (`findById`, `list`,
 *     `create`, `update`, `delete`, type `AccountingCategoriesRow`)
 *   - `./accounting-categories.dto.ts` (`AccountingCategoryResponse`,
 *     `ListAccountingCategoriesResponseDto`,
 *     `ListAccountingCategoriesQuery`, `CreateAccountingCategoryDto`,
 *     `UpdateAccountingCategoryDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `accounting_categories` (via repo).
 *
 * Migrations d'origine :
 *   - `0004_accounting`
 *   - `0011_row_level_security`
 *   - `0046_accounting_category_posting_config`
 */

import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  AccountingCategoryResponse,
  CreateAccountingCategoryDto,
  CreatePlatformAccountingCategoryDto,
  ListAccountingCategoriesQuery,
  ListAccountingCategoriesResponseDto,
  ListPlatformAccountingCategoriesQuery,
  UpdateAccountingCategoryDto,
} from './accounting-categories.dto';
import {
  AccountingCategoriesRepository,
  type AccountingCategoriesRow,
} from './accounting-categories.repository';

@Injectable()
export class AccountingCategoriesService {
  private readonly logger = new Logger(AccountingCategoriesService.name);

  constructor(private readonly repo: AccountingCategoriesRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une catégorie par son UUID (PK), scopée à l'organisation
   * courante (RLS).
   *
   * Utilisé par :
   *   - `GET /v1/accounting/categories/:id` — UI admin
   *   - `RecordEntryUseCase` — validation de `categoryId` (mais via le
   *     repo directement, pas le service — convention use-case → repo)
   *
   * @param ctx Contexte requête (RLS + `organizationId` posé par le
   *            `SessionGuard`)
   * @param id  UUID de la catégorie
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `accounting_categories.not_found`)
   *         si introuvable ou hors périmètre RLS
   */
  async findById(
    ctx: RequestContext,
    id: string,
  ): Promise<AccountingCategoryResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Charge le détail plateforme avec le nom de l'organisation propriétaire.
   *
   * @param ctx Contexte plateforme autorisé par `platform.manage_references`.
   * @param id UUID de la catégorie.
   * @returns Détail destiné à l'administration des référentiels.
   * @throws NotFoundException si la catégorie est introuvable.
   */
  async findByIdForPlatform(
    ctx: RequestContext,
    id: string,
  ): Promise<AccountingCategoryResponse> {
    const row = await this.repo.findByIdForPlatform(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtres (`kind`, `isActive`, `q`).
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide.
   *    L'appelant affiche « aucune catégorie » côté frontend.
   *
   * @param ctx   Contexte requête
   * @param query Filtres + pagination (validés par Zod côté contrôleur)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: RequestContext,
    query: ListAccountingCategoriesQuery,
  ): Promise<ListAccountingCategoriesResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Liste paginée de catégories système et organisationnelles pour
   * l'administration plateforme.
   *
   * @param ctx Contexte plateforme autorisé par
   *   `platform.manage_references`.
   * @param query Filtres métier, scope et pagination.
   * @returns Page de catégories, y compris les catégories système.
   */
  async listForPlatform(
    ctx: RequestContext,
    query: ListPlatformAccountingCategoriesQuery,
  ): Promise<ListAccountingCategoriesResponseDto> {
    const { rows, nextCursor } = await this.repo.listForPlatform(ctx, query);
    return {
      items: rows.map((row) => this.toResponse(row)),
      nextCursor,
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle catégorie comptable dans l'organisation courante.
   *
   * ⚠️ **`organizationId` déduit de `ctx`** — le body Zod n'expose PAS
   *    ce champ (`.strict()` rejette les clés inconnues). Le service le
   *    passe explicitement au repo.
   *
   * ⚠️ **Conflit `(orgId, kind, code)`** — un doublon remonte en
   *    SQLSTATE 23505 → **409** via le filtre global (aucun pré-check
   *    applicatif, la DB est la source de vérité — évite un TOCTOU).
   *
   * @param ctx   Contexte requête
   * @param input Body validé par `CreateAccountingCategorySchema`
   * @returns Le DTO créé
   *
   * @throws InternalServerErrorException (500) si `ctx.organizationId`
   *         absent (bug de câblage — `SessionGuard` manquant)
   * @throws ConflictException (409) si `code` déjà utilisé dans
   *         `(orgId, kind)` (23505 mappé par le filtre global)
   */
  async create(
    ctx: RequestContext,
    input: CreateAccountingCategoryDto,
  ): Promise<AccountingCategoryResponse> {
    const organizationId = this.requireOrgId(ctx);
    const row = await this.repo.create(ctx, organizationId, input);
    this.logger.log(
      `Catégorie créée (id=${row.id}, code=${row.code}, ` +
        `kind=${row.kind}, org=${organizationId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Crée une catégorie système partagée avec toutes les organisations.
   *
   * @param ctx Contexte utilisateur plateforme.
   * @param input Données validées par `CreatePlatformAccountingCategorySchema`.
   * @returns Catégorie créée.
   */
  async createForPlatform(
    ctx: RequestContext,
    input: CreatePlatformAccountingCategoryDto,
  ): Promise<AccountingCategoryResponse> {
    const row = await this.repo.createForPlatform(ctx, input);
    this.logger.log(
      `Catégorie ${row.isSystem ? 'système' : 'organisationnelle'} créée ` +
        `(id=${row.id}, code=${row.code}, kind=${row.kind}, ` +
        `org=${row.organizationId ?? 'null'}, by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Patch partiel des propriétés modifiables d'une catégorie. `kind`,
   * `code`, la portée et l'identité système restent immuables.
   *
   * ⚠️ **Body vide accepté** — le repo retourne l'état courant sans
   *    exécuter d'UPDATE inutile (PATCH idempotent).
   *
   * @param ctx  Contexte requête
   * @param id   UUID de la catégorie
   * @param dto  Champs validés par `UpdateAccountingCategorySchema`
   * @returns Le DTO mis à jour
   *
   * @throws NotFoundException (404) si la catégorie est introuvable ou
   *         hors du périmètre RLS
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateAccountingCategoryDto,
  ): Promise<AccountingCategoryResponse> {
    const row = await this.repo.update(ctx, id, dto);
    if (!row) throw this.notFound();
    this.logger.log(`Catégorie mise à jour (id=${id})`);
    return this.toResponse(row);
  }

  /**
   * Supprime définitivement une catégorie (hard DELETE).
   *
   * ⚠️ **FK bloquante** — si la catégorie est référencée par une
   *    écriture (`accounting_entries.category_id` — FK composite NO
   *    ACTION), le DELETE échoue en SQLSTATE 23503 → **409** via le
   *    filtre global. Le service ne catch PAS — la sémantique 409 est
   *    correcte (« ressource référencée »). Pour "retirer" la
   *    catégorie d'usage sans la supprimer : `PATCH { isActive: false }`.
   *
   * @param ctx Contexte requête
   * @param id  UUID de la catégorie
   * @returns void (204 No Content côté contrôleur)
   *
   * @throws NotFoundException (404) si la catégorie est introuvable
   * @throws ConflictException (409) si la catégorie est référencée par
   *         au moins une écriture
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    const deleted = await this.repo.delete(ctx, id);
    if (!deleted) throw this.notFound();
    this.logger.log(`Catégorie supprimée (id=${id})`);
  }

  /**
   * Supprime une catégorie organisationnelle depuis l'administration
   * plateforme. Les catégories système sont protégées explicitement ici et
   * par le trigger DB; les FK protègent les catégories déjà utilisées.
   *
   * @param ctx Contexte de session plateforme.
   * @param id UUID de la catégorie.
   * @throws NotFoundException si la catégorie n'existe pas.
   * @throws ConflictException si la catégorie est système.
   */
  async deleteForPlatform(ctx: RequestContext, id: string): Promise<void> {
    const category = await this.repo.findById(ctx, id);
    if (!category) throw this.notFound();
    if (category.isSystem) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Catégorie système protégée',
        status: 409,
        detail: 'Une catégorie système ne peut pas être supprimée.',
        code: 'accounting_categories.system_delete_forbidden',
      });
    }

    const deleted = await this.repo.delete(ctx, id);
    if (!deleted) throw this.notFound();
    this.logger.log(`Catégorie organisationnelle supprimée (id=${id})`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Garde défensive : `organizationId` doit être posé par `SessionGuard`
   * (depuis la session — `user_sessions.organization_id`). Son absence
   * est un bug de câblage (route sans session) → 500.
   *
   * @throws InternalServerErrorException
   */
  private requireOrgId(ctx: RequestContext): string {
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'AccountingCategoriesService : organizationId manquant. ' +
          'Le contrôleur doit être protégé par SessionGuard (session active).',
      );
    }
    return ctx.organizationId;
  }

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404 de catégorie.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Catégorie comptable introuvable',
      status: 404,
      detail:
        'Aucune catégorie comptable ne correspond à cet identifiant dans ' +
        'cette organisation.',
      code: 'accounting_categories.not_found',
    });
  }

  /**
   * Mapping exhaustif `AccountingCategoriesRow → AccountingCategoryResponse`.
   *
   * ⚠️ **Conversion `Date → ISO 8601`** sur `createdAt`.
   */
  private toResponse(row: AccountingCategoriesRow): AccountingCategoryResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      ...(row.organizationName !== undefined
        ? { organizationName: row.organizationName }
        : {}),
      isSystem: row.isSystem,
      kind: row.kind,
      code: row.code,
      label: row.label,
      defaultAccountNumber: row.defaultAccountNumber,
      accountClass: row.accountClass,
      description: row.description,
      counterpartyAccountNumber: row.counterpartyAccountNumber,
      ledgerKind: row.ledgerKind,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
