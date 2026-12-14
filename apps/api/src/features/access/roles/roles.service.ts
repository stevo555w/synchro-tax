/**
 * Rôle : Règles métier de `roles` — CRUD du catalogue de rôles et
 * lecture/remplacement atomique des permissions d'un rôle.
 * Aucune requête SQL ici : tout est délégué à `RolesRepository` +
 * `RolePermissionsRepository`.
 *
 * ⚠️ **Table à deux natures** :
 *    - **Système** (`is_system = TRUE`, `organizationId = NULL`) — modèles
 *      GUC seedés ou ajoutés par un administrateur plateforme. Leur libellé
 *      et leurs permissions sont gérables; leur identité reste immuable et
 *      leur suppression est refusée.
 *    - **Custom** (`is_system = FALSE`, `organizationId` non null) —
 *      propres à une organisation. Renommables, supprimables et leur
 *      set de permissions est mutable.
 *
 * ⚠️ **Frontières de responsabilité** — cette feature expose les rôles
 *    système globaux et fournit la lecture plateforme des rôles
 *    personnalisés d'organisation. Leur gestion reste exclusivement
 *    dans `features/organizations/roles`.
 *
 * ⚠️ **`create` — pas de pré-check de collision** — l'unicité
 *    `(code, COALESCE(organization_id, '000…'))` est garantie par
 *    l'index partiel `roles_code_key`. Un doublon → SQLSTATE 23505 →
 *    **409** via le filtre global.
 *
 * ⚠️ **`update` / `setPermissions`** — le pré-check d'existence distingue
 *    un rôle introuvable (404). Le DTO de mise à jour n'expose que le
 *    libellé; le remplacement complet des permissions utilise son propre
 *    DTO. Le code, la portée, l'organisation et `is_system` restent immuables.
 *
 * ⚠️ **`delete`** — le service refuse les rôles système (409), même pour
 *    un administrateur plateforme.
 *
 * ⚠️ **`delete` — FK bloquante** — si le rôle est référencé par un
 *    `access_grant`, une `invitation` ou un `platform_role_assignment`,
 *    le DELETE échoue en SQLSTATE 23503 → **409** via le filtre. Le
 *    service ne fait pas de pré-check applicatif (la DB est la source
 *    de vérité).
 *
 * ⚠️ **`setPermissions` — remplace tout** — pas de mutation granulaire.
 *    Le repo `RolePermissionsRepository.setPermissions` verrouille le
 *    rôle puis réconcilie les permissions dans une transaction, sans
 *    réinsérer celles qui sont conservées. Un code inconnu dans
 *    `permissionCodes` → SQLSTATE
 *    23503 (FK `role_permissions.permission_code`) → **400/409** via
 *    le filtre.
 *
 * Dépend de :
 *   - `./roles.repository.ts` (`findById`, `findByCode`, `list`,
 *     `listSystem`, `listCustom`, `create`, `update`, `delete`,
 *     type `RolesRow`)
 *   - `./role-permissions.repository.ts`
 *     (`setPermissions`)
 *   - `./roles.dto.ts` (`RoleResponse`, `ListRolesResponseDto`,
 *     `ListRolesQuery`, `CreateRoleDto`, `UpdateRoleDto`,
 *     `SetRolePermissionsDto`, `RolePermissionsResponseDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *
 * Ressources DB touchées : `roles`, `role_permissions` (via repos).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 *   - `001_reference_data` (seed — 9 rôles système)
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreateRoleDto,
  CreateOrganizationRoleDto,
  ListRolesQuery,
  ListRolesResponseDto,
  RolePermissionsResponseDto,
  RoleResponse,
  SetRolePermissionsDto,
  UpdateRoleDto,
} from './roles.dto';
import { RolePermissionsRepository } from './role-permissions.repository';
import { RolesRepository, type RolesRow } from './roles.repository';

@Injectable()
export class RolesService {
  private readonly logger = new Logger(RolesService.name);

  constructor(
    private readonly repo: RolesRepository,
    private readonly rolePermissions: RolePermissionsRepository,
  ) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne un rôle par son UUID (PK).
   *
   * @param ctx Contexte tenant
   * @param id  UUID du rôle
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `roles.not_found`) si introuvable
   *         ou hors du périmètre RLS
   */
  async findById(ctx: RequestContext, id: string): Promise<RoleResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Lit un rôle système uniquement depuis le catalogue global Access.
   */
  async findSystemById(ctx: RequestContext, id: string): Promise<RoleResponse> {
    const row = await this.repo.findById(ctx, id);
    if (!row?.isSystem || row.organizationId !== null) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Retourne un rôle par son `code` dans un contexte donné.
   *
   * **Deux modes** :
   *   - `organizationId` absent → cherche le **rôle système**
   *     (`organization_id IS NULL`) ;
   *   - `organizationId` fourni → cherche un **rôle custom** propre à
   *     l'org (`organization_id = X`).
   *
   * ⚠️ **`org_owner` avec `organizationId` fourni → 404** — le code
   *    `org_owner` n'existe qu'en système, la collision d'index interdit
   *    un custom de ce code. Comportement attendu.
   *
   * @throws NotFoundException (404) si introuvable
   */
  async findByCode(
    ctx: RequestContext,
    code: string,
    organizationId?: string | null,
  ): Promise<RoleResponse> {
    const row = await this.repo.findByCode(ctx, code, organizationId);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtres. Jamais de throw — une page vide est
   * un résultat valide.
   */
  async list(
    ctx: RequestContext,
    query: ListRolesQuery,
  ): Promise<ListRolesResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Liste **tous les rôles système** (modèles GUC disponibles pour
   * toutes les orgs). Pas de pagination — 9 seedés, jamais plus de
   * quelques dizaines.
   */
  async listSystem(ctx: RequestContext): Promise<RoleResponse[]> {
    const rows = await this.repo.listSystem(ctx);
    return rows.map((r) => this.toResponse(r));
  }

  /**
   * Liste les rôles personnalisés d’une organisation avec pagination keyset.
   * Le contexte doit déjà être limité à l’organisation demandée.
   */
  async listOrganization(
    ctx: RequestContext,
    organizationId: string,
    query: ListRolesQuery,
  ): Promise<ListRolesResponseDto> {
    this.assertOrganizationContext(ctx, organizationId);
    const { rows, nextCursor } = await this.repo.list(ctx, {
      ...query,
      organizationId,
      isSystem: false,
    });
    return { items: rows.map((row) => this.toResponse(row)), nextCursor };
  }

  /**
   * Liste en lecture seule les rôles personnalisés d'une organisation
   * depuis le contexte plateforme.
   */
  async listOrganizationForPlatform(
    ctx: RequestContext,
    organizationId: string,
    query: ListRolesQuery,
  ): Promise<ListRolesResponseDto> {
    const { rows, nextCursor } = await this.repo.listForPlatform(
      ctx,
      organizationId,
      query,
    );
    return { items: rows.map((row) => this.toResponse(row)), nextCursor };
  }

  /**
   * Lit un rôle personnalisé uniquement depuis la route de son organisation.
   */
  async findOrganizationRole(
    ctx: RequestContext,
    organizationId: string,
    roleId: string,
  ): Promise<RoleResponse> {
    return this.toResponse(
      await this.findOrganizationRoleRow(ctx, organizationId, roleId),
    );
  }

  /**
   * Lit les permissions d’un rôle personnalisé après validation de son
   * propriétaire organisationnel.
   */
  async listOrganizationRolePermissions(
    ctx: RequestContext,
    organizationId: string,
    roleId: string,
  ): Promise<RolePermissionsResponseDto> {
    await this.findOrganizationRoleRow(ctx, organizationId, roleId);
    const rows = await this.rolePermissions.listByRole(ctx, roleId);
    return { roleId, permissionCodes: rows.map((row) => row.permissionCode) };
  }

  /**
   * Lit les codes de permission associés à un rôle après vérification de
   * son existence et de son accessibilité RLS.
   *
   * Le repository retourne les lignes dans l'ordre alphabétique; le service
   * préserve cet ordre et projette uniquement `permissionCode`. Un rôle
   * existant sans association renvoie `{ roleId, permissionCodes: [] }`.
   *
   * @param ctx Contexte tenant utilisé par les deux repositories.
   * @param roleId UUID d'un rôle système ou personnalisé.
   * @returns Réponse partagée par le GET et le PUT.
   * @throws NotFoundException si le rôle est absent ou hors périmètre RLS.
   */
  async listByRole(
    ctx: RequestContext,
    roleId: string,
  ): Promise<RolePermissionsResponseDto> {
    const role = await this.repo.findById(ctx, roleId);
    if (!role) throw this.notFound();

    const rows = await this.rolePermissions.listByRole(ctx, roleId);
    return {
      roleId,
      permissionCodes: rows.map((r) => r.permissionCode),
    };
  }

  /**
   * Lit les permissions d'un rôle système uniquement depuis Access.
   */
  async listSystemRolePermissions(
    ctx: RequestContext,
    roleId: string,
  ): Promise<RolePermissionsResponseDto> {
    const role = await this.repo.findById(ctx, roleId);
    if (!role?.isSystem || role.organizationId !== null) throw this.notFound();
    const rows = await this.rolePermissions.listByRole(ctx, roleId);
    return {
      roleId,
      permissionCodes: rows.map((row) => row.permissionCode),
    };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE (admin plateforme — via PlatformRoleGuard au contrôleur)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée un rôle après validation des invariants métier.
   *
   * ⚠️ **Aucun pré-check applicatif de collision** — l'index partiel
   *    `roles_code_key` protège contre les doublons
   *    `(code, COALESCE(orgId, '000…'))`. Un doublon → SQLSTATE 23505
   *    → 409 via le filtre.
   *
   * ⚠️ **Contraintes DB enforce-side** (rejetées par le `.superRefine()`
   *    de `CreateRoleSchema` en amont — 400 explicite) :
   *      - `roles_custom_needs_organization`
   *      - `roles_platform_has_no_organization`
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreateRoleSchema`
   * @returns Le DTO créé
   *
   * @throws ConflictException (409) si `code` existe déjà pour le scope
   *         (système global, ou org si custom)
   * @throws ForbiddenException (403) si la RLS rejette l'INSERT
   *         (appelant non-admin plateforme)
   */
  async create(
    ctx: RequestContext,
    input: CreateRoleDto,
  ): Promise<RoleResponse> {
    const row = await this.repo.create(ctx, input);
    this.logger.log(
      `Rôle créé (id=${row.id}, code=${row.code}, ` +
        `scope=${row.scopeKind}, system=${row.isSystem}, ` +
        `org=${row.organizationId ?? 'null'}, by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Crée un rôle système global de portée plateforme. Les rôles
   * organisationnels sont créés uniquement dans leur périmètre.
   */
  async createSystem(
    ctx: RequestContext,
    input: CreateRoleDto,
  ): Promise<RoleResponse> {
    if (
      !input.isSystem ||
      input.organizationId != null ||
      input.scopeKind !== 'platform'
    ) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/invalid-role-scope',
        title: 'Création de rôle invalide',
        status: 400,
        detail:
          'La route plateforme ne peut créer que des rôles système de portée plateforme.',
        code: 'roles.platform_route_platform_only',
      });
    }
    return this.create(ctx, input);
  }

  /**
   * Crée un rôle personnalisé dont l’organisation est imposée par la route.
   */
  async createOrganizationRole(
    ctx: RequestContext,
    organizationId: string,
    input: CreateOrganizationRoleDto,
  ): Promise<RoleResponse> {
    this.assertOrganizationMemberContext(ctx, organizationId);
    const row = await this.repo.create(ctx, {
      ...input,
      scopeKind: 'organization',
      organizationId,
      isSystem: false,
    });
    this.logger.log(
      `Rôle d’organisation créé (id=${row.id}, org=${organizationId}, by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour le `label` d'un rôle système uniquement. Les rôles
   * personnalisés passent par `updateOrganizationRole`.
   *
   * Le DTO n'expose que ce champ : `code`, `scopeKind`, `organizationId`
   * et `isSystem` restent immuables, afin de préserver l'identité et les
   * références du rôle.
   *
   * ⚠️ **Body vide accepté** — si aucun champ, le repo retourne
   *    l'état courant (PATCH idempotent).
   *
   * @throws NotFoundException (404) si introuvable
   * @throws ForbiddenException (403) si le rôle n’est pas un rôle système
   */
  async update(
    ctx: RequestContext,
    id: string,
    dto: UpdateRoleDto,
  ): Promise<RoleResponse> {
    const existing = await this.repo.findById(ctx, id);
    if (!existing) throw this.notFound();
    if (!existing.isSystem) throw this.systemRoleRequired();
    const row = await this.repo.update(ctx, id, dto);
    if (!row) throw this.notFound();
    this.logger.log(`Rôle ${id} mis à jour (by=${ctx.userId})`);
    return this.toResponse(row);
  }

  /** Met à jour le libellé d’un rôle personnalisé dans son organisation. */
  async updateOrganizationRole(
    ctx: RequestContext,
    organizationId: string,
    roleId: string,
    dto: UpdateRoleDto,
  ): Promise<RoleResponse> {
    this.assertOrganizationMemberContext(ctx, organizationId);
    await this.findOrganizationRoleRow(ctx, organizationId, roleId);
    const row = await this.repo.update(ctx, roleId, dto);
    if (!row) throw this.notFound();
    this.logger.log(
      `Rôle d’organisation ${roleId} mis à jour (org=${organizationId}, by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Supprime définitivement un rôle custom (hard DELETE).
   *
   * ⚠️ **Rôles système refusés (409)** — check applicatif avant le
   *    repo.
   *
   * ⚠️ **FK bloquante** — si le rôle est référencé par un
   *    `access_grant`, une `invitation` pending, ou un
   *    `platform_role_assignment`, le DELETE échoue en SQLSTATE 23503
   *    → 409 via le filtre. Aucune alternative (pas de soft-disable).
   *
   * @throws NotFoundException (404) si introuvable
   * @throws ConflictException (409) si `is_system = TRUE` ou si
   *         référencé par une autre table
   */
  async delete(ctx: RequestContext, id: string): Promise<void> {
    const existing = await this.repo.findById(ctx, id);
    if (!existing) throw this.notFound();
    if (!existing.isSystem) throw this.notFound();
    throw this.systemRoleImmutable();
  }

  /**
   * Supprime normalement un rôle personnalisé de l’organisation courante.
   * Les clés étrangères actives restent bloquantes; aucune suppression forcée.
   */
  async deleteOrganizationRole(
    ctx: RequestContext,
    organizationId: string,
    roleId: string,
  ): Promise<void> {
    this.assertOrganizationMemberContext(ctx, organizationId);
    await this.findOrganizationRoleRow(ctx, organizationId, roleId);
    const deleted = await this.repo.delete(ctx, roleId);
    if (!deleted) throw this.notFound();
    this.logger.log(
      `Rôle d’organisation ${roleId} supprimé (org=${organizationId}, by=${ctx.userId})`,
    );
  }

  /**
   * Remplace **atomiquement** la liste complète des permissions d'un
   * rôle (`role_permissions` : verrouillage du rôle, suppression des
   * codes retirés, ajout des codes absents et lecture de l'état final
   * dans une transaction unique).
   *
   * ⚠️ **Idempotent** — renvoyer la même liste 2 fois produit le même
   *    état (les permissions sont un `set`).
   *
   * ⚠️ **Tableau vide accepté** — dépouille le rôle de toutes ses
   *    permissions (rôle « coquille »).
   *
   * ⚠️ **Codes inconnus** — si un `permissionCode` n'existe pas dans
   *    `permissions.code`, la FK échoue en SQLSTATE 23503 → 400/409
   *    via le filtre. Pas de pré-check applicatif (Zod valide le
   *    format, la DB valide l'existence).
   *
   * @param ctx  Contexte tenant
   * @param id   UUID du rôle
   * @param dto  Liste complète des codes à assigner (validée par
   *             `SetRolePermissionsSchema`)
   * @returns `{ roleId, permissionCodes[] }` — les codes effectivement
   *          insérés, triés alphabétiquement
   *
   * @throws NotFoundException (404) si le rôle est introuvable
   * @throws BadRequestException (400) si un `permissionCode` n'existe
   *         pas dans le catalogue (SQLSTATE 23503)
   */
  async setPermissions(
    ctx: RequestContext,
    id: string,
    dto: SetRolePermissionsDto,
  ): Promise<RolePermissionsResponseDto> {
    const existing = await this.repo.findById(ctx, id);
    if (!existing) throw this.notFound();
    if (!existing.isSystem) throw this.notFound();
    const codes = await this.rolePermissions.setPermissions(
      ctx,
      id,
      dto.permissionCodes,
    );
    this.logger.log(
      `Permissions du rôle ${id} remplacées (${codes.length} codes, ` +
        `by=${ctx.userId})`,
    );
    return { roleId: id, permissionCodes: codes };
  }

  /**
   * Remplace les permissions d’un rôle personnalisé d’organisation.
   * La RLS limite les codes insérables aux permissions organisationnelles.
   */
  async setOrganizationRolePermissions(
    ctx: RequestContext,
    organizationId: string,
    roleId: string,
    dto: SetRolePermissionsDto,
  ): Promise<RolePermissionsResponseDto> {
    this.assertOrganizationMemberContext(ctx, organizationId);
    await this.findOrganizationRoleRow(ctx, organizationId, roleId);
    const codes = await this.rolePermissions.setPermissions(
      ctx,
      roleId,
      dto.permissionCodes,
    );
    this.logger.log(
      `Permissions du rôle d’organisation ${roleId} remplacées ` +
        `(${codes.length} codes, org=${organizationId}, by=${ctx.userId})`,
    );
    return { roleId, permissionCodes: codes };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fabrique une `NotFoundException` uniforme.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Rôle introuvable',
      status: 404,
      detail:
        'Aucun rôle ne correspond à cet identifiant. Utiliser GET ' +
        '/v1/access/roles pour la liste paginée.',
      code: 'roles.not_found',
    });
  }

  private systemRoleRequired(): ForbiddenException {
    return new ForbiddenException({
      type: 'https://guc.cm/errors/forbidden',
      title: 'Rôle géré par une organisation',
      status: 403,
      detail:
        'Ce rôle personnalisé doit être modifié par l’organisation qui en est propriétaire.',
      code: 'roles.system_role_required',
    });
  }

  private assertOrganizationContext(
    ctx: RequestContext,
    organizationId: string,
  ): void {
    if (ctx.organizationId === null) {
      if (!ctx.permissions.has('platform.manage_users')) throw this.notFound();
      return;
    }
    if (ctx.organizationId !== organizationId) {
      throw this.notFound();
    }
  }

  private assertOrganizationMemberContext(
    ctx: RequestContext,
    organizationId: string,
  ): void {
    if (ctx.organizationId !== organizationId || ctx.membershipId === null) {
      throw this.notFound();
    }
  }

  private async findOrganizationRoleRow(
    ctx: RequestContext,
    organizationId: string,
    roleId: string,
  ): Promise<RolesRow> {
    this.assertOrganizationContext(ctx, organizationId);
    const row = await this.repo.findById(ctx, roleId);
    if (!row || row.isSystem || row.organizationId !== organizationId) {
      throw this.notFound();
    }
    return row;
  }

  /**
   * Fabrique une `ConflictException` pour la suppression interdite d'un
   * rôle système.
   */
  private systemRoleImmutable(): ConflictException {
    return new ConflictException({
      type: 'https://guc.cm/errors/conflict',
      title: 'Rôle système immuable',
      status: 409,
      detail:
        'Un rôle système ne peut pas être supprimé. Son libellé et ses ' +
        'permissions restent gérables par un administrateur plateforme.',
      code: 'roles.system_role_immutable',
    });
  }

  /**
   * Mapping exhaustif `RolesRow → RoleResponse` avec conversion de
   * `createdAt` (Date → ISO 8601).
   */
  private toResponse(row: RolesRow): RoleResponse {
    return {
      id: row.id,
      code: row.code,
      label: row.label,
      scopeKind: row.scopeKind,
      organizationId: row.organizationId,
      isSystem: row.isSystem,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
