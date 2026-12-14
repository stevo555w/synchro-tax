/**
 * Rôle : Règles métier de `permissions` — CRUD du catalogue de
 * permissions. Aucune requête SQL ici : tout est délégué à
 * `PermissionsRepository`.
 *
 * ⚠️ **Table plateforme-managed** :
 *    - La lecture est ouverte à tout utilisateur authentifié
 *      (`SessionGuard` global, pas de `@RequirePermission`) — le
 *      frontend doit pouvoir construire l'UI de gestion des rôles.
 *    - Les écritures sont réservées aux admins plateforme via
 *      `PlatformRoleGuard` au niveau contrôleur. La RLS de
 *      `permissions` (policy `permissions_platform_admin_write`)
 *      refuse aussi en dernier recours (42501 → 403).
 *
 * ⚠️ **`PermissionsGuard` est no-op sur ce module** — les routes
 *    `/v1/access/permissions/*` ne portent PAS `:organizationId` dans
 *    le path, donc `ctx.membershipId = null`. Le `@RequirePermission`
 *    posé sur les routes d'écriture est **documentation-only** (voir
 *    contrôleur). L'enforcement réel = `PlatformRoleGuard`.
 *
 * ⚠️ **Pas de `create` dans le sens "créer une permission pour une
 *    org"** — la table est globale, `scopeKind` (`organization` vs
 *    `platform`) est porté par la row elle-même. Le `create` du
 *    service ajoute une entrée au catalogue (une nouvelle permission
 *    disponible pour tous les rôles).
 *
 * ⚠️ **Codes de permission INVARIABLES une fois seedés** — un code
 *    `organization.read` référencé par un rôle custom de 50 orgs ne
 *    peut pas être supprimé sans casser ces rôles (FK
 *    `role_permissions.permission_code` NO ACTION → 409). Le service
 *    supprime la row si elle n'est référencée par AUCUN rôle.
 *
 * Dépend de :
 *   - `./permissions.repository.ts` (`findByCode`, `list`, `listAll`,
 *     `create`, `update`, `delete`, type `PermissionsRow`)
 *   - `./permissions.dto.ts` (`PermissionResponse`,
 *     `ListPermissionsResponseDto`, `ListPermissionsQuery`,
 *     `CreatePermissionDto`, `UpdatePermissionDto`)
 *   - `apps/api/src/common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *
 * Ressources DB touchées : `permissions` (via repo).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 *   - `001_reference_data` (seed — 36 codes)
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import type {
  CreatePermissionDto,
  ListPermissionsQuery,
  ListPermissionsResponseDto,
  PermissionResponse,
  UpdatePermissionDto,
} from './permissions.dto';
import {
  PermissionsRepository,
  type PermissionsRow,
} from './permissions.repository';

@Injectable()
export class PermissionsService {
  private readonly logger = new Logger(PermissionsService.name);

  constructor(private readonly repo: PermissionsRepository) {}

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Retourne une permission par son code.
   *
   * Utilisé par `GET /v1/access/permissions/:code` — un admin (ou un
   * frontend qui prépare un formulaire d'édition de rôle) consulte le
   * détail d'un code avant décision.
   *
   * @param ctx  Contexte tenant (RLS, mais SELECT passe pour tout user)
   * @param code Code `domaine.verbe` (ex. `organization.read`)
   * @returns Le DTO complet
   *
   * @throws NotFoundException (404, `permissions.not_found`) si le
   *         code n'existe pas dans le catalogue
   */
  async findByCode(
    ctx: RequestContext,
    code: string,
  ): Promise<PermissionResponse> {
    const row = await this.repo.findByCode(ctx, code);
    if (!row) throw this.notFound();
    return this.toResponse(row);
  }

  /**
   * Liste paginée avec filtres.
   *
   * Filtres :
   *   - `scopeKind` — `organization` ou `platform`
   *   - `q`         — recherche ILIKE sur `code` et `description`
   *
   * Tri : `code ASC` (curseur brut, pas d'encodage).
   *
   * ⚠️ **Aucun throw** — une page vide est un résultat valide.
   *
   * @param ctx   Contexte tenant
   * @param query Filtres + pagination (validés par Zod)
   * @returns `{ items, nextCursor }` — `nextCursor` null si dernière page
   */
  async list(
    ctx: RequestContext,
    query: ListPermissionsQuery,
  ): Promise<ListPermissionsResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return {
      items: rows.map((r) => this.toResponse(r)),
      nextCursor,
    };
  }

  /**
   * Retourne **toutes** les permissions (sans pagination), triées par
   * `code ASC`.
   *
   * Utilisé par `GET /v1/access/permissions/catalog` — le frontend
   * charge l'intégralité du catalogue en une fois pour construire
   * l'UI de gestion des rôles (cases à cocher par rôle). Le volume
   * est borné (< 100 entrées).
   *
   * ⚠️ **Aucun throw** — vide OK (théoriquement impossible grâce à la
   *    seed, mais cas dégradé acceptable).
   */
  async listAll(ctx: RequestContext): Promise<PermissionResponse[]> {
    const rows = await this.repo.listAll(ctx);
    return rows.map((r) => this.toResponse(r));
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE (admin plateforme — via PlatformRoleGuard au contrôleur)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Crée une nouvelle permission dans le catalogue.
   *
   * ⚠️ **Conflit DB géré par le filtre global** (pas de pré-check
   *    applicatif) :
   *      - `code` déjà existant → SQLSTATE 23505 → **409**
   *      - convention `platform.*` → `scopeKind='platform'` violée →
   *        rejetée par le `.refine()` de `CreatePermissionSchema`
   *        (400 avant d'atteindre le service)
   *
   * ⚠️ **`PermissionsGuard` no-op** — le contrôleur porte
   *    `@RequirePermission('platform.manage_references')` à titre
   *    documentaire, mais l'enforcement réel est fait par
   *    `PlatformRoleGuard` (local). Voir JSDoc du contrôleur.
   *
   * @param ctx   Contexte tenant
   * @param input Champs validés par `CreatePermissionSchema`
   * @returns Le DTO créé
   *
   * @throws ConflictException (409) si `code` existe déjà
   * @throws ForbiddenException (403) si la RLS rejette l'INSERT
   *         (appelant non-admin plateforme)
   */
  async create(
    ctx: RequestContext,
    input: CreatePermissionDto,
  ): Promise<PermissionResponse> {
    const row = await this.repo.create(ctx, input);
    this.logger.log(
      `Permission créée (code=${row.code}, scope=${row.scopeKind}, ` +
        `by=${ctx.userId})`,
    );
    return this.toResponse(row);
  }

  /**
   * Met à jour partiellement une permission (`description` uniquement).
   *
   * ⚠️ **`code` et `scopeKind` immuables** — exclus du
   *    `UpdatePermissionDto` par construction. Toute tentative →
   *    400 (`.strict()`).
   *
   * ⚠️ **Body vide accepté** — le repo retourne l'état courant sans
   *    UPDATE inutile (PATCH idempotent).
   *
   * @param ctx  Contexte tenant
   * @param code Code à modifier (PK)
   * @param dto  Champs à modifier (validés par `UpdatePermissionSchema`)
   * @returns Le DTO mis à jour
   *
   * @throws NotFoundException (404) si le code n'existe pas
   * @throws ForbiddenException (403) si la RLS rejette l'UPDATE
   */
  async update(
    ctx: RequestContext,
    code: string,
    dto: UpdatePermissionDto,
  ): Promise<PermissionResponse> {
    const row = await this.repo.update(ctx, code, dto);
    if (!row) throw this.notFound();
    this.logger.log(`Permission mise à jour (code=${code}, by=${ctx.userId})`);
    return this.toResponse(row);
  }

  /**
   * Supprime définitivement une permission (hard DELETE).
   *
   * ⚠️ **FK bloquante** — si la permission est assignée à au moins un
   *    rôle (`role_permissions.permission_code`), le DELETE échoue
   *    avec SQLSTATE 23503 → **409 Conflict** via le filtre global.
   *    Aucune alternative (pas de soft-disable sur cette table). Le
   *    service ne fait aucun pré-check — la DB est la source de
   *    vérité.
   *
   * ⚠️ **Aucun body de retour** — `void` (204 No Content au
   *    contrôleur). Le client sait que la ressource a disparu par le
   *    code HTTP.
   *
   * @param ctx  Contexte tenant
   * @param code Code à supprimer (PK)
   *
   * @throws NotFoundException (404) si le code n'existe pas
   * @throws ConflictException (409) si la permission est référencée
   *         par au moins un rôle
   * @throws ForbiddenException (403) si la RLS rejette le DELETE
   */
  async delete(ctx: RequestContext, code: string): Promise<void> {
    const deleted = await this.repo.delete(ctx, code);
    if (!deleted) throw this.notFound();
    this.logger.log(`Permission supprimée (code=${code}, by=${ctx.userId})`);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Fabrique une `NotFoundException` uniforme pour les 404.
   */
  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Permission introuvable',
      status: 404,
      detail:
        'Aucune permission ne correspond à ce code. Utiliser GET ' +
        '/v1/access/permissions/catalog pour la liste complète.',
      code: 'permissions.not_found',
    });
  }

  /**
   * Mapping exhaustif `PermissionsRow → PermissionResponse`.
   *
   * Aucune colonne sensible sur cette table (catalogue public aux
   * clients authentifiés). Le mapping est explicite (3 champs) pour
   * garantir la type safety.
   */
  private toResponse(row: PermissionsRow): PermissionResponse {
    return {
      code: row.code,
      scopeKind: row.scopeKind,
      description: row.description,
    };
  }
}
