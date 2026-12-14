/**
 * Rôle : Dépôt SQL des associations permission d’un rôle, intégré à la
 * ressource `roles`. Seul
 * point d'accès à la table depuis l'API. Toutes les requêtes passent
 * par `TenantContextRunner` (RLS appliquée par la base).
 *
 * ⚠️ **Table de jointure PURE** — 2 colonnes (`role_id`,
 *    `permission_code`), PK composite, pas de colonne `id`,
 *    `created_at`, `updated_at`, ni `row_version`. Conséquence :
 *      - **Aucune méthode `create` / `update` / `delete` unitaire**
 *        (il n'y a pas de ligne isolée à manipuler).
 *      - La seule écriture est `setPermissions(roleId, codes[])` —
 *        remplacement **bulk et atomique** (voir JSDoc ci-dessous).
 *      - Les lectures sont des `listBy*` (bulk read).
 *
 * ⚠️ **`setPermissions` = remplacement atomique et sérialisé** —
 *    exécuté dans une transaction qui verrouille le rôle, supprime les
 *    permissions retirées, ajoute seulement les permissions manquantes,
 *    puis relit l'ensemble obtenu. `ON CONFLICT DO NOTHING` protège
 *    également contre une association préexistante/concurrente.
 *    Conséquences côté contrat :
 *      - **Idempotent** — renvoyer la même liste 2 fois produit le
 *        même état (les permissions sont un **set**, pas une liste
 *        ordonnée).
 *      - **Atomique** — impossible de se retrouver dans un état
 *        intermédiaire « anciennes permissions supprimées, nouvelles
 *        pas encore insérées ».
 *      - **Concurrent-safe** — deux `setPermissions` simultanés sur
 *        le même rôle sont sérialisés par un verrou explicite `FOR
 *        UPDATE` sur la ligne du rôle. Le dernier à commiter gagne.
 *      - **Tableau vide accepté** — `setPermissions(roleId, [])`
 *        dépouille le rôle de toutes ses permissions (retour à
 *        « rôle coquille »).
 *
 * ⚠️ **FK `permission_code` NON vérifiée en amont** — la DB rejette
 *    avec SQLSTATE 23503 → **400/409** via le filtre global si un
 *    code n'existe pas dans `permissions.code`. Le repo est
 *    transparent (pas de pré-check applicatif — la DB est la source
 *    de vérité, et la pré-vérification créerait un TOCTOU inutile :
 *    une permission pourrait être supprimée entre le SELECT et
 *    l'INSERT).
 *
 * ⚠️ **RLS de `role_permissions`** (migration `0034_scoped_role_management`) :
 *    - SELECT : hérite du scope du rôle porteur (rôles système
 *      universels, rôles custom filtrés par organisation).
 *    - INSERT/DELETE : `platform.manage_users` pour les rôles système;
 *      `members.manage` dans l'organisation propriétaire pour les rôles
 *      personnalisés. Les permissions doivent avoir le même scope que le rôle.
 *
 * ⚠️ **Pagination — AUCUNE** — la table est bornée par
 *    `nbRoles × 36 permissions`. Un rôle porte au plus 36 codes, une
 *    organisation a < 20 rôles custom. Les volumes restent sous
 *    quelques centaines de lignes.
 *
 * ⚠️ **Tri `permission_code ASC`** — contrat documenté, utilisé pour
 *    garantir la stabilité de la réponse `RolePermissionsResponseDto`
 *    (le frontend peut afficher les permissions dans l'ordre
 *    alphabétique sans re-trier).
 *
 * Dépend de :
 *   - `apps/api/src/database/sql-repository.ts` (`query`, `queryOne`,
 *     `withTenant`)
 *   - `apps/api/src/database/tenant-context.ts` (`TenantContext`, `TenantContextRunner`)
 *
 * Ressources DB touchées : `role_permissions`.
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 */

import { ConflictException, Injectable } from '@nestjs/common';

import { SqlRepository } from '../../../database/sql-repository';
import type { TenantContext } from '../../../database/tenant-context';
import { TenantContextRunner } from '../../../database/tenant-context';

// ══════════════════════════════════════════════════════════════════════════════
// TYPES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Row typée d'une ligne de `role_permissions` — projection exacte des
 * 2 colonnes (camelCase). Aucun champ sensible.
 */
export interface RolePermissionsRow {
  /** UUID du rôle (FK `roles.id`, PK composite). */
  roleId: string;
  /** Code de permission (FK `permissions.code`, PK composite). */
  permissionCode: string;
}

/**
 * Colonnes sélectionnées par les SELECT. Centralisé pour garantir
 * qu'on n'oublie pas une colonne et qu'on n'en ajoute pas une par
 * accident.
 */
const SELECT_COLUMNS = `
  role_id          AS "roleId",
  permission_code  AS "permissionCode"
`;

// ══════════════════════════════════════════════════════════════════════════════
// REPOSITORY
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Dépôt SQL de la table `role_permissions`.
 *
 * Les requêtes utilisent les helpers de `SqlRepository` (query,
 * queryOne, execute) qui posent le contexte RLS via le runner.
 */
@Injectable()
export class RolePermissionsRepository extends SqlRepository {
  /**
   * @param runner Exécuteur transactionnel RLS-aware (partagé avec
   *               `DatabaseModule`).
   */
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // LECTURE
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Liste **toutes les permissions** d'un rôle donné, triées par
   * `permission_code ASC`.
   *
   * Utilisé par :
   *   - `GET /v1/access/roles/:roleId/permissions` (frontend qui
   *     affiche les permissions d'un rôle)
   *   - `RolesService.setPermissions` (retour de l'état « après
   *     mutation » pour construire la réponse)
   *   - `ResolvePermissionsUseCase` (hydratation ciblée d'un rôle)
   *
   * ⚠️ **Pas de pagination** — un rôle porte au plus 36 codes
   *    (catalogue entier). La liste tient dans un payload trivial.
   *
   * ⚠️ **Retour vide légitime** — un rôle « coquille » (aucune
   *    permission assignée) retourne `[]`, pas une erreur. Le service
   *    doit gérer ce cas (typiquement en affichant « aucune
   *    permission » côté UI).
   *
   * @param ctx    Contexte tenant
   * @param roleId UUID du rôle
   * @returns Tableau de rows (`{ roleId, permissionCode }`), trié par
   *          `permissionCode` croissant. Vide si le rôle n'a aucune
   *          permission ou n'existe pas (le contrôleur distinguera les
   *          deux cas via un `findById` préalable côté service — pas
   *          de FK check ici).
   */
  async listByRole(
    ctx: TenantContext,
    roleId: string,
  ): Promise<RolePermissionsRow[]> {
    return this.query<RolePermissionsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM role_permissions
        WHERE role_id = $1
        ORDER BY permission_code ASC`,
      [roleId],
    );
  }

  /**
   * Liste **toutes les permissions** de **plusieurs rôles** en une
   * seule requête (`WHERE role_id = ANY($1::uuid[])`).
   *
   * Optimisation **bulk** pour `ResolvePermissionsUseCase` — évite
   * N+1 requêtes quand un utilisateur a plusieurs rôles
   * simultanément (cas typique : `org_owner` + `accountant` + un
   * rôle custom, ou staff d'une org + rôle plateforme).
   *
   * ⚠️ **Early return si `roleIds` est vide** — pas de round-trip
   *    SQL inutile. Le caller (`ResolvePermissionsUseCase`) peut
   *    arriver ici avec un tableau vide quand un utilisateur n'a
   *    aucun rôle actif dans son contexte.
   *
   * ⚠️ **Retour non groupé** — chaque ligne est une paire
   *    `(roleId, permissionCode)`. Le caller est responsable de
   *    grouper par `roleId` s'il en a besoin, ou de dédupliquer les
   *    codes pour construire un `Set<string>` (cas typique de
   *    `ResolvePermissionsUseCase`).
   *
   * ⚠️ **Tri `(role_id, permission_code) ASC`** — l'ordre composite
   *    garantit un résultat stable et facilite le débogage (les
   *    permissions d'un même rôle sont adjacentes).
   *
   * @param ctx     Contexte tenant
   * @param roleIds Tableau d'UUIDs de rôles
   * @returns Tableau de rows, trié par `(roleId, permissionCode)`.
   *          Vide si `roleIds` est vide ou si aucun rôle n'a de
   *          permissions.
   */
  async listByRoleIds(
    ctx: TenantContext,
    roleIds: readonly string[],
  ): Promise<RolePermissionsRow[]> {
    if (roleIds.length === 0) return [];

    return this.query<RolePermissionsRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM role_permissions
        WHERE role_id = ANY($1::uuid[])
        ORDER BY role_id ASC, permission_code ASC`,
      [roleIds],
    );
  }

  /**
   * Vérifie si un rôle porte **une permission donnée**.
   *
   * Utilisé par :
   *   - `RolesService.hasPermission` (assertion dans des use-cases
   *     métier qui vérifient une permission spécifique sans hydrater
   *     tout le set)
   *   - Tests d'intégration qui vérifient l'effet d'un
   *     `setPermissions` sans re-lister tout le rôle
   *
   * ⚠️ **`SELECT EXISTS`** — plus efficace qu'un `SELECT * LIMIT 1`
   *    (retourne immédiatement `false` si aucune ligne, pas d'I/O
   *    inutile sur les colonnes). Le driver pg retourne `boolean`
   *    natif — pas de cast nécessaire.
   *
   * ⚠️ **NON utilisé pour l'autorisation** — le guard
   *    `PermissionsGuard` (global) passe par
   *    `ResolvePermissionsUseCase` + cache, pas par cette méthode.
   *    Utiliser `hasPermission` dans un guard déclencherait un
   *    round-trip DB par requête HTTP (catastrophique en perf).
   *    Cette méthode est réservée aux **assertions ponctuelles en
   *    use-case** où le coût d'un round-trip est acceptable (ex.
   *    vérifier qu'un rôle fraîchement créé a bien reçu ses
   *    permissions dans un test).
   *
   * @param ctx            Contexte tenant
   * @param roleId         UUID du rôle
   * @param permissionCode Code `domaine.verbe`
   * @returns `true` si le rôle porte la permission, `false` sinon
   *          (rôle inexistant → `false`, pas d'erreur)
   */
  async hasPermission(
    ctx: TenantContext,
    roleId: string,
    permissionCode: string,
  ): Promise<boolean> {
    const row = await this.queryOne<{ exists: boolean }>(
      ctx,
      `SELECT EXISTS(
         SELECT 1
           FROM role_permissions
          WHERE role_id = $1
            AND permission_code = $2
       ) AS exists`,
      [roleId, permissionCode],
    );
    return row?.exists ?? false;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // ÉCRITURE — BULK ATOMIQUE (pas de create/update/delete unitaire)
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Remplace **atomiquement** la liste complète des permissions d'un
   * rôle.
   *
   * **Contrat transactionnel** — verrouille la ligne du rôle, puis
   * réconcilie le jeu de permissions dans une même transaction :
   *
   * ```sql
   * SELECT id FROM roles WHERE id = $1 FOR UPDATE;
   * DELETE FROM role_permissions
   *  WHERE role_id = $1 AND permission_code <> ALL($2::text[]);
   * INSERT INTO role_permissions (role_id, permission_code)
   * SELECT $1, requested.permission_code
   * FROM (SELECT DISTINCT unnest($2::text[]) AS permission_code) requested
   * WHERE NOT EXISTS (...)
   * ON CONFLICT (role_id, permission_code) DO NOTHING;
   * SELECT permission_code FROM role_permissions WHERE role_id = $1;
   * ```
   *
   * Toutes les étapes partagent une transaction :
   *   1. Le verrou du rôle sérialise les remplacements concurrents.
   *   2. Le `DELETE` retire uniquement les permissions désélectionnées.
   *   3. L'`INSERT` ajoute les codes distincts absents, sans réinsérer
   *      les associations conservées.
   *   4. `ON CONFLICT` rend l'ajout idempotent face à une association
   *      déjà présente.
   *   5. La lecture finale retourne l'état enregistré, pas seulement
   *      les lignes qui viennent d'être insérées.
   *
   * **Côté consommateur** :
   *   - **Idempotent** — renvoyer la même liste 2 fois produit le
   *     même état (les permissions sont un **set**).
   *   - **Atomique** — pas d'état intermédiaire visible; une FK invalide
   *     annule toutes les modifications de la transaction.
   *   - **Tableau vide accepté** — `setPermissions(roleId, [])`
   *     dépouille le rôle de toutes ses permissions (retour à
   *     « rôle coquille »); les permissions retirées sont toutes supprimées.
   *   - **Retour = état après mutation** — la liste renvoyée est
   *     **triée alphabétiquement** (contrat stable pour le
   *     frontend, qui peut afficher sans re-trier).
   *
   * **Comportement erreurs** :
   *   - `roleId` inexistant (`roles.id`) → SQLSTATE 23503 (FK) →
   *     **400/409** via le filtre global. Le service **devrait**
   *     pré-checker via `RolesRepository.findById` et retourner 404
   *     avant — mais si un appel direct atteint ce repo, la DB
   *     protège.
   *   - `permissionCode` inexistant (`permissions.code`) → SQLSTATE
   *     23503 → **400/409** via le filtre. Idem : Zod valide le
   *     format, la DB valide l'existence.
   *   - Conflit concurrent (2 `setPermissions` simultanés sur le
   *     même rôle) → le verrou explicite sur `roles` les sérialise.
   *     Chaque remplacement réconcilie l'état après obtention du verrou.
   *
   * **Anti-régression** : le repo **n'expose PAS** de méthode
   *   `create` / `update` / `delete` unitaire sur `role_permissions`.
   *   Tout ajout ou retrait passe **exclusivement** par
   *   `setPermissions` (pas de mutation granulaire, pas de race
   *   condition sur des add/remove ciblés). Un dev qui tente
   *   d'ajouter un `addPermission(roleId, code)` casserait ce
   *   contrat et devrait passer par le service (qui re-liste tout
   *   et appelle `setPermissions` avec la nouvelle liste complète).
   *
   * @param ctx             Contexte tenant
   * @param roleId          UUID du rôle à modifier
   * @param permissionCodes Liste **complète** des codes à assigner
   *                        (remplace l'existant). Tableau vide =
   *                        dépouiller le rôle. Les doublons sont
   *                        éliminés en SQL avant l'insertion.
   * @returns Liste des codes **effectivement enregistrés**, triée
   *          alphabétiquement. Vide si `permissionCodes` était vide.
   *
   * @throws SQLSTATE 23503 (FK) si `roleId` ou un `permissionCode`
   *         est inconnu → filtre global → 400/409
   * @throws ConflictException si l’état relu ne correspond pas à
   *         l’ensemble demandé (RLS ou association non supprimée).
   */
  async setPermissions(
    ctx: TenantContext,
    roleId: string,
    permissionCodes: readonly string[],
  ): Promise<string[]> {
    const rows = await this.withTenant(ctx, async (query) => {
      await query.query('SELECT id FROM roles WHERE id = $1 FOR UPDATE', [
        roleId,
      ]);
      await query.query(
        `DELETE FROM role_permissions
          WHERE role_id = $1
            AND permission_code <> ALL($2::text[])`,
        [roleId, permissionCodes],
      );
      await query.query(
        `INSERT INTO role_permissions (role_id, permission_code)
         SELECT $1, requested.permission_code
           FROM (
             SELECT DISTINCT unnest($2::text[]) AS permission_code
           ) requested
          WHERE NOT EXISTS (
            SELECT 1
              FROM role_permissions existing
             WHERE existing.role_id = $1
               AND existing.permission_code = requested.permission_code
          )
         ON CONFLICT (role_id, permission_code) DO NOTHING`,
        [roleId, permissionCodes],
      );
      const { rows: current } = await query.query<{ permissionCode: string }>(
        `SELECT permission_code AS "permissionCode"
           FROM role_permissions
          WHERE role_id = $1
          ORDER BY permission_code ASC`,
        [roleId],
      );
      return current;
    });
    const actualCodes = rows.map((row) => row.permissionCode);
    const requestedCodes = [...new Set(permissionCodes)].sort();
    if (
      actualCodes.length !== requestedCodes.length ||
      actualCodes.some((code, index) => code !== requestedCodes[index])
    ) {
      throw new ConflictException(
        'The role permissions could not be synchronized with the requested set.',
      );
    }
    return actualCodes;
  }
}
