/**
 * Rôle : Cas d'usage « résoudre les permissions effectives d'un
 * utilisateur » — lit la vue PostgreSQL `v_user_effective_permissions`
 * pour les organisations, et résout séparément les droits de plateforme.
 *
 * ⚠️ **Source de vérité = la VUE, pas l'application** — la vue
 *    `v_user_effective_permissions` consolide :
 *      - `access_grants` actifs (via `organization_memberships`
 *        actifs, `roles` org-scoped, `role_permissions`) ;
 *      - filtre déjà : grants révoqués (`revoked_at`), grants hors
 *        période (`period_from`/`period_to`), grants expirés
 *        (`valid_until`), memberships `suspended`/`revoked`.
 *    Le use-case **NE RECONSTRUIT PAS** ces permissions côté
 *    application — il interroge la vue. Toute correction de logique
 *    (ex. « un grant expiré ne compte plus ») se fait dans la
 *    migration DB, pas ici.
 *
 * ⚠️ **Scopes strictement séparés** — une permission plateforme ne
 *    devient jamais une permission d'organisation, y compris quand
 *    l'utilisateur n'a aucun grant organisation. Les accès plateforme
 *    sont chargés par `executePlatform()` et ne doivent pas autoriser
 *    les routes `/o/:organizationId/*`.
 *
 * ⚠️ **Cache limité aux read models self-service** :
 *    Ce use-case n'est PAS utilisé par `PermissionsGuard` (qui garde
 *    sa query inline dans `CommonModule` pour éviter un cycle de
 *    dépendances modules). Les méthodes `executeForCurrentUserRead()` et
 *    `executePlatformForCurrentUserRead()` peuvent mettre en cache pendant
 *    30 secondes les réponses d'affichage du compte courant. Les méthodes
 *    `execute()` et `executePlatform()` restent toujours fraîches pour les
 *    vérifications métier et ne consultent jamais Redis.
 *
 *    Le cache inclut le user, le scope organisationnel et la période dans
 *    sa clé. Les droits réellement appliqués par les guards restent
 *    recalculés depuis PostgreSQL.
 *
 *    Le use-case est aussi destiné à :
 *      - futurs endpoints `GET /v1/me/permissions` ;
 *      - vérifications programmatiques dans les use-cases métier
 *        (`if (!(await resolve.execute(ctx, input)).has('x')) throw…`) ;
 *      - tests d'intégration (assertions « l'utilisateur X a
 *        effectivement la permission Y après une mutation »).
 *
 * ⚠️ **`periodFrom` / `periodTo` (optionnels)** — filtrent les
 *    permissions par période de données accessibles. Suppose que la
 *    vue expose `period_from` / `period_to` (colonnes dérivées de
 *    `access_grants`). Si absentes côté vue, le filtre échouera à
 *    l'exécution — dans ce cas retirer les bornes (le contrat de la
 *    vue doit être revu).
 *
 * ⚠️ **`organizationId = null` → Set vide** — le use-case n'a pas
 *    de contexte org pour résoudre. Aucun fallback plateforme n'est
 *    tenté (contrairement au cas `organizationId` non-null). Pour une
 *    résolution « plateforme pure », utiliser directement
 *    `PlatformRoleAssignmentsRepository.findActiveByUser` +
 *    `RolePermissionsRepository.listByRoleIds` (hors périmètre ce
 *    use-case).
 *
 * Dépend de :
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`,
 *     `TenantContextRunner`)
 *
 * Ressources DB touchées :
 *   - `v_user_effective_permissions` (SELECT)
 *   - `platform_role_assignments`, `role_permissions`, `permissions`
 *     (SELECT dans `executePlatform`)
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 *   - `0015_integration_routing` (pour la vue)
 */

import { Injectable, Logger, Optional } from '@nestjs/common';

import { RedisCacheService } from '../../../common/redis/redis-cache.service';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';

/**
 * Entrée du use-case. Le `userId` peut être différent du `ctx.userId`
 * (cas admin qui vérifie les permissions d'un tiers) — la RLS du
 * runner s'applique selon le contexte appelant, et le filtre `WHERE
 * user_id = $1` détermine les lignes retournées.
 */
export interface ResolvePermissionsInput {
  /** UUID de l'utilisateur cible (celui dont on résout les permissions). */
  userId: string;
  /**
   * UUID de l'organisation cible. `null` = pas de contexte org
   * (retourne un Set vide — voir JSDoc en tête de fichier).
   */
  organizationId: string | null;
  /**
   * Date de début de la période de données (YYYY-MM-DD).
   * Optionnel — si non fourni, pas de filtre bas.
   */
  periodFrom?: string;
  /**
   * Date de fin de la période de données (YYYY-MM-DD).
   * Optionnel — si non fourni, pas de filtre haut.
   */
  periodTo?: string;
}

/**
 * Row typée d'une permission résolue — la vue ne retourne que le code
 * (la consolidation a déjà eu lieu en amont).
 */
interface PermissionCodeRow {
  permission_code: string;
}

@Injectable()
export class ResolvePermissionsUseCase {
  private readonly logger = new Logger(ResolvePermissionsUseCase.name);

  constructor(
    private readonly runner: TenantContextRunner,
    @Optional() private readonly cache?: RedisCacheService,
  ) {}

  /**
   * Résout uniquement les permissions effectives dans une organisation.
   *
   * @param ctx   Contexte tenant (RLS appliquée par le runner)
   * @param input Cible de la résolution (`userId`, `organizationId?`,
   *              `periodFrom?`, `periodTo?`)
   * @returns Set des codes de permission organisationnels.
   */
  async execute(
    ctx: TenantContext,
    input: ResolvePermissionsInput,
  ): Promise<Set<string>> {
    // ── 1. Sans contexte org, retour vide ────────────────────────────
    if (input.organizationId === null) {
      this.logger.debug(
        `resolve-permissions : organizationId null pour user=${input.userId} → Set vide`,
      );
      return new Set();
    }

    return this.queryOrgPermissions(ctx, input);
  }

  /**
   * Résout les permissions plateforme actives, sans contexte organisation.
   * Les lignes révoquées et les rôles organisationnels sont exclus côté SQL.
   */
  async executePlatform(
    ctx: TenantContext,
    userId: string,
  ): Promise<Set<string>> {
    return this.queryPlatformPermissions(ctx, userId);
  }

  /**
   * Résout les permissions organisationnelles pour l'UI du compte courant.
   * Seul ce read model est mis en cache; les appels pour un tiers et les
   * décisions métier passent par `execute()` sans cache.
   *
   * @param ctx Contexte RLS de la requête.
   * @param input Utilisateur, organisation et période demandés.
   * @returns Les codes de permissions effectifs.
   */
  async executeForCurrentUserRead(
    ctx: TenantContext,
    input: ResolvePermissionsInput,
  ): Promise<Set<string>> {
    if (
      !this.cache ||
      !ctx.userId ||
      ctx.userId !== input.userId ||
      input.organizationId === null
    ) {
      return this.execute(ctx, input);
    }

    const cacheScope = JSON.stringify([
      ctx.userId,
      [...ctx.organizationIds].sort(),
      input.organizationId,
      input.periodFrom ?? null,
      input.periodTo ?? null,
    ]);
    const codes = await this.cache.rememberJson(
      `guc:read-model:permissions:organization:v1:${encodeURIComponent(cacheScope)}`,
      30,
      async () => [...(await this.queryOrgPermissions(ctx, input))],
    );
    return new Set(codes);
  }

  /**
   * Résout les permissions plateforme pour l'UI du compte courant.
   * Les appels portant sur un autre utilisateur restent non cachés.
   *
   * @param ctx Contexte RLS de la requête.
   * @param userId Utilisateur dont les droits plateforme sont demandés.
   * @returns Les codes de permissions plateforme.
   */
  async executePlatformForCurrentUserRead(
    ctx: TenantContext,
    userId: string,
  ): Promise<Set<string>> {
    if (!this.cache || !ctx.userId || ctx.userId !== userId) {
      return this.executePlatform(ctx, userId);
    }

    const cacheScope = JSON.stringify([
      ctx.userId,
      [...ctx.organizationIds].sort(),
    ]);
    const codes = await this.cache.rememberJson(
      `guc:read-model:permissions:platform:v1:${encodeURIComponent(cacheScope)}`,
      30,
      async () => [...(await this.queryPlatformPermissions(ctx, userId))],
    );
    return new Set(codes);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Query `v_user_effective_permissions` filtrée par user + org
   * (+ période optionnelle).
   *
   * Les `periodFrom`/`periodTo` sont injectés en paramètres `$3`/`$4`
   * **uniquement s'ils sont fournis** — sinon la clause est omise
   * (pas de `IS NULL OR` dynamique inutile).
   *
   * @param ctx   Contexte tenant
   * @param input Cible (userId + organizationId + période)
   * @returns Set des codes de permission org-scoped
   */
  private async queryOrgPermissions(
    ctx: TenantContext,
    input: ResolvePermissionsInput,
  ): Promise<Set<string>> {
    const params: unknown[] = [input.userId, input.organizationId];
    const periodClauses: string[] = [];

    if (input.periodFrom !== undefined) {
      params.push(input.periodFrom);
      periodClauses.push(
        `(period_from IS NULL OR period_from <= $${params.length}::date)`,
      );
    }
    if (input.periodTo !== undefined) {
      params.push(input.periodTo);
      periodClauses.push(
        `(period_to IS NULL OR period_to >= $${params.length}::date)`,
      );
    }

    const periodSql =
      periodClauses.length > 0 ? ` AND ${periodClauses.join(' AND ')}` : '';

    const rows = await this.runner.run(
      { userId: ctx.userId, organizationIds: ctx.organizationIds },
      async (q) => {
        const { rows: data } = await q.query<PermissionCodeRow>(
          `SELECT DISTINCT permission_code
             FROM v_user_effective_permissions
            WHERE user_id = $1
              AND organization_id = $2
              ${periodSql}`,
          params,
        );
        return data;
      },
    );
    return new Set(rows.map((r) => r.permission_code));
  }

  /**
   * Query platform permissions via `platform_role_assignments` +
   * `role_permissions` + `permissions` (fallback quand org vide).
   *
   * ⚠️ **Filtre `scope_kind = 'platform'`** — même si le trigger
   *    `platform_role_assignments_scope` empêche normalement qu'un
   *    rôle org-scoped soit dans `platform_role_assignments`, on
   *    ajoute la condition par défense en profondeur : une permission
   *    `organization.read` mal assignée à un rôle plateforme ne sera
   *    pas remontée par ce fallback.
   *
   * ⚠️ **`revoked_at IS NULL`** — seule la dernière assignation
   *    active par rôle compte. Un user avec 2 assignations actives
   *    (rôles différents) aura l'union des permissions des 2 rôles.
   *
   * @param ctx    Contexte tenant
   * @param userId UUID de l'utilisateur
   * @returns Set des codes de permission `scope_kind = 'platform'`
   */
  private async queryPlatformPermissions(
    ctx: TenantContext,
    userId: string,
  ): Promise<Set<string>> {
    const rows = await this.runner.run(
      { userId: ctx.userId, organizationIds: ctx.organizationIds },
      async (q) => {
        const { rows: data } = await q.query<PermissionCodeRow>(
          `SELECT DISTINCT p.code AS permission_code
             FROM platform_role_assignments pra
             JOIN role_permissions rp ON rp.role_id = pra.role_id
             JOIN permissions p      ON p.code = rp.permission_code
            WHERE pra.user_id = $1
              AND pra.revoked_at IS NULL
              AND p.scope_kind = 'platform'`,
          [userId],
        );
        return data;
      },
    );
    return new Set(rows.map((r) => r.permission_code));
  }
}
