/**
 * Rôle : Module NestJS de la feature **access-control** — point
 * d'agrégation du système d'autorisation (catalogue de permissions,
 * rôles système + custom, associations rôle↔permission, assignations
 * de rôles plateforme).
 *
 * ⚠️ **3 contrôleurs, 4 repositories, 3 services, 2 use-cases** —
 *    chaque classe est fournie **ici** (feature-scoped).
 *
 * ⚠️ **Contrôleurs exposés** :
 *    - `PermissionsController`              → `/v1/access/permissions/*` (CRUD admin plateforme + lecture)
 *    - `RolesController`                    → `/v1/access/roles/*` (CRUD + permissions)
 *    - `PlatformRoleAssignmentsController`  → `/v1/access/platform-roles/*` (plateforme-only)
 *
 * ⚠️ **Duplication cross-feature (temporaire)** :
 *    `UsersRepository` (features/auth) — injecté par
 *    `AssignPlatformRoleUseCase` (vérifie que l'utilisateur cible
 *    existe et est `active` avant de créer l'assignation).
 *
 *    **Pourquoi dupliquer au lieu d'importer `AuthModule` ou
 *    `AuthFeatureModule` ?** → Par symétrie avec
 *    `OrganizationsModule` (même pattern, même JSDoc). La raison
 *    précise de la non-importabilité dépend de l'état réel de
 *    `features/auth/auth.module.ts` — si ce module importe déjà
 *    `AccessControlModule` (pour hydrater `ctx.permissions` au login,
 *    par exemple), importer `AuthFeatureModule` ici créerait une
 *    **dépendance circulaire** (NestJS refuserait au boot).
 *
 *    `UsersRepository` est un `SqlRepository` **sans état** : chaque
 *    instance ne fait que wrapper le `TenantContextRunner` `@Global()`
 *    fourni par `DatabaseModule`. Deux instances en mémoire = deux
 *    pointeurs vers le même pool pg — pas de conflit, pas de fuite,
 *    pas de duplication de connexion.
 *
 *    **Dette technique** : quand un module `IdentityCoreModule`
 *    (ou l'export `@Global()` de `UsersRepository`) sera créé,
 *    retirer le provider local et le remplacer par `imports:
 *    [IdentityCoreModule]` (ou `AuthFeatureModule` s'il exporte le
 *    repo et n'importe pas `AccessControlModule`).
 *
 * ⚠️ **Pas d'import de `ReferenceModule`** — contrairement à
 *    `OrganizationsModule`, cette feature ne consulte AUCUNE table
 *    de référence (`countries`, `currencies`, `locales`,
 *    `tax_authorities`, `tax_centres`, `identifier_schemes`,
 *    `exchange_rates`). Les FK `platform_role_assignments.user_id`
 *    et `.role_id` pointent uniquement sur `users` et `roles` (même
 *    feature auth + cette feature).
 *
 * ⚠️ **Exports** : la surface cross-feature est composée de :
 *      - Les 4 repositories — pour les lookups ponctuels en use-case
 *        (ex. `RolesRepository.findById` dans
 *        `InviteMemberUseCase` de `organizations`, ou
 *        `RolePermissionsRepository.listByRoleIds` dans
 *        `LoginUseCase` de `auth`).
 *      - `PermissionsService` + `RolesService` — lookups fréquents
 *        avec mapping DTO.
 *      - `ResolvePermissionsUseCase` — résolution des permissions
 *        effectives (fallback plateforme inclus).
 *      - `AssignPlatformRoleUseCase` — attribution atomique du rôle
 *        plateforme courant à un compte administrateur.
 *    **NON exportés** (privés à cette feature) :
 *      - `PlatformRoleAssignmentsService` (lecture + révocation,
 *        consommée via son contrôleur uniquement).
 *      - Les 3 contrôleurs (NestJS les expose via le routing HTTP,
 *        pas via `exports`).
 *
 * Dépend de :
 *   - `apps/api/src/database/database.module.ts` (`@Global()` —
 *     Pool, `TenantContextRunner`)
 *   - `apps/api/src/common/common.module.ts` (`@Global()` — filtre
 *     RFC 9457, guards globaux `SessionGuard` / `OrganizationGuard` /
 *     `PermissionsGuard`, i18n, `ZodValidationPipe`)
 *
 * Ressources DB touchées : `permissions`, `roles`,
 *   `role_permissions`, `platform_role_assignments`, `users` (lecture
 *   via `UsersRepository` — vérification existence + statut actif),
 *   `audit_events` (INSERT best-effort via `TenantContextRunner` pour
 *   tracer les attributions et révocations).
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0011_row_level_security`
 *   - `001_reference_data` (seed — 36 permissions, 9 rôles système)
 */

import { Module } from '@nestjs/common';

// ── Modules transverses (@Global) ──────────────────────────────────────
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';

// ── Cross-feature repository (dupliqué — voir JSDoc) ───────────────────
import { UsersRepository } from '../auth/users/users.repository';

// ── Controllers (3) ────────────────────────────────────────────────────
import { PermissionsController } from './permissions/permissions.controller';
import { RolesController } from './roles/roles.controller';
import { PlatformRoleAssignmentsController } from './grants/grants.controller';

// ── Repositories (4) ───────────────────────────────────────────────────
import { PermissionsRepository } from './permissions/permissions.repository';
import { RolesRepository } from './roles/roles.repository';
import { RolePermissionsRepository } from './roles/role-permissions.repository';
import { PlatformRoleAssignmentsRepository } from './grants/grants.repository';

// ── Services (3) ───────────────────────────────────────────────────────
import { PermissionsService } from './permissions/permissions.service';
import { RolesService } from './roles/roles.service';
import { PlatformRoleAssignmentsService } from './grants/grants.service';

// ── Use-cases (2) ──────────────────────────────────────────────────────
import { AssignPlatformRoleUseCase } from './use-cases/assign-platform-role.use-case';
import { ResolvePermissionsUseCase } from './use-cases/resolve-permissions.use-case';

/**
 * Module NestJS de la feature `access-control`.
 *
 * Déclare **3 contrôleurs** (admin plateforme `/v1/access/*`,
 * plateforme-only `/v1/access/platform-roles/*`), **4 repositories**, **3 services**,
 * **2 use-cases**, et **`UsersRepository`** (dupliqué pour éviter le
 * cycle avec `AuthFeatureModule` — voir JSDoc du fichier).
 */
@Module({
  imports: [
    // `@Global()` déjà, mais réimport explicite → garantit que
    // `TenantContextRunner` et `CommonModule` sont chargés AVANT ce
    // module (résolution d'ordre NestJS au boot).
    DatabaseModule,
    CommonModule,
  ],

  controllers: [
    // ══════════════════════════════════════════════════════════════════
    // ADMIN PLATEFORME — `/v1/access/*`
    // ══════════════════════════════════════════════════════════════════
    //
    // PermissionsController :
    //   - GET    /v1/access/permissions              → liste paginée
    //   - GET    /v1/access/permissions/catalog      → catalogue complet
    //   - GET    /v1/access/permissions/:code        → détail
    //   - POST   /v1/access/permissions              → PlatformRoleGuard
    //   - PATCH  /v1/access/permissions/:code        → PlatformRoleGuard
    //   - DELETE /v1/access/permissions/:code        → PlatformRoleGuard, 204
    PermissionsController,

    // RolesController :
    //   - GET    /v1/access/roles                    → liste paginée
    //   - GET    /v1/access/roles/system             → rôles système
    //   - GET    /v1/access/roles/org/:organizationId → lecture historique des rôles d'une org
    //   - GET    /v1/access/roles/:id/permissions          → codes associés
    //   - GET    /v1/access/roles/:id                      → détail
    //   - POST   /v1/access/roles                    → rôle système, PlatformRoleGuard
    //   - PATCH  /v1/access/roles/:id                → rôle système, PlatformRoleGuard
    //   - DELETE /v1/access/roles/:id                → refusé (rôles système immuables)
    //   - PUT    /v1/access/roles/:id/permissions    → rôle système, PlatformRoleGuard
    RolesController,

    // PlatformRoleAssignmentsController :
    //   - GET    /v1/access/platform-roles           → PlatformRoleGuard
    //   - GET    /v1/access/platform-roles/:id       → PlatformRoleGuard
    //   - POST   /v1/access/platform-roles           → PlatformRoleGuard
    //   - DELETE /v1/access/platform-roles/:id       → PlatformRoleGuard, 200
    PlatformRoleAssignmentsController,
  ],

  providers: [
    // ══════════════════════════════════════════════════════════════════
    // REPOSITORIES (4)
    // ══════════════════════════════════════════════════════════════════
    PermissionsRepository,
    RolesRepository,
    RolePermissionsRepository,
    PlatformRoleAssignmentsRepository,

    // ══════════════════════════════════════════════════════════════════
    // SERVICES (3)
    // ══════════════════════════════════════════════════════════════════
    PermissionsService,
    RolesService,
    PlatformRoleAssignmentsService,

    // ══════════════════════════════════════════════════════════════════
    // USE-CASES (2)
    // ══════════════════════════════════════════════════════════════════
    //
    // AssignPlatformRoleUseCase — orchestration création d'assignation
    //   plateforme (validation user/role/revoke-active). Exporté
    //   ci-dessous (bootstrap seed scripts).
    // ResolvePermissionsUseCase — lecture seule via vue
    //   `v_user_effective_permissions`. Exporté (self-service +
    //   potentiel futur consommateur côté `auth`).
    AssignPlatformRoleUseCase,
    ResolvePermissionsUseCase,

    // ══════════════════════════════════════════════════════════════════
    // CROSS-FEATURE REPOSITORY (dupliqué — voir JSDoc du fichier)
    // ══════════════════════════════════════════════════════════════════
    //
    // Requis par :
    //   - AssignPlatformRoleUseCase → UsersRepository.findById
    //     (vérifie que l'utilisateur cible existe ET est `active`
    //     avant de créer l'assignation).
    //
    // Sans état (wrap TenantContextRunner @Global) → duplication sûre.
    // À remplacer par `imports: [IdentityCoreModule]` dès qu'un module
    // partagé sera créé (même dette que `OrganizationsModule`).
    UsersRepository,
  ],

  exports: [
    // ══════════════════════════════════════════════════════════════════
    // EXPORTS (uniquement ce qui est consommé cross-feature)
    // ══════════════════════════════════════════════════════════════════
    //
    // Consommé par :
    //   - AuthModule / AuthFeatureModule :
    //       - RolesRepository (résolution de rôle au register/login)
    //       - RolePermissionsRepository (hydratation si le guard
    //         interne venait à déléguer au repo)
    //       - ResolvePermissionsUseCase (hydratation `ctx.permissions`
    //         au login — si implémenté dans le use-case plutôt
    //         qu'inline dans le guard)
    //   - OrganizationsModule :
    //       - RolesRepository.findById (validation `roleId` dans
    //         `InviteMemberUseCase`)
    //       - RolesRepository.findByCode('org_owner') (dans
    //         `CreateOrganizationUseCase` — assignation automatique du
    //         rôle propriétaire)
    //   - Futur `AccountingModule` / autres features :
    //       - PermissionsService / RolesService (lookups DTO)
    //   - Seed scripts (bootstrap) :
    //       - AssignPlatformRoleUseCase (attribution du premier admin
    //         plateforme — sinon aucun admin ne peut exister)
    //
    // ⚠️ NE PAS exporter les contrôleurs — NestJS les enregistre via
    //    le routing HTTP (le `@Controller()` les rend accessibles), pas
    //    via `exports` du module.
    //
    // ⚠️ NE PAS exporter `PlatformRoleAssignmentsService` — ce service est
    //    strictement consommés par leurs contrôleurs respectifs. Un
    //    futur consommateur (rare) doit passer par les repositories
    //    exportés.
    PermissionsRepository,
    RolesRepository,
    RolePermissionsRepository,
    PlatformRoleAssignmentsRepository,
    PermissionsService,
    RolesService,
    ResolvePermissionsUseCase,
    AssignPlatformRoleUseCase,
  ],
})
export class AccessControlModule {}
