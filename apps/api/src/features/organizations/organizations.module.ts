/**
 * Rôle : Module NestJS de la feature **organizations** — point
 * d'agrégation de toutes les ressources de l'organisation (profil,
 * branding, marketplace, identifiants, vérifications, memberships,
 * access grants, invitations, exercices fiscaux, self-service).
 *
 * ⚠️ **13 contrôleurs, 9 repositories, 9 services, 7 use-cases** —
 *    chaque classe est fournie **ici** (feature-scoped) et n'est
 *    partagée cross-feature que via les `exports`.
 *
 * ⚠️ **Duplication cross-feature (temporaire)** :
 *    - `UsersRepository` (features/auth) — injecté par
 *      `CreateOrganizationUseCase` (vérifie que le créateur existe).
 *    - `BusinessPartiesRepository` (features/accounting) — injecté par
 *      `AcceptInvitationUseCase` (crée un client/fournisseur).
 *
 *    Les rôles ne sont pas dupliqués : `AccessControlModule` fournit son
 *    `RolesRepository` standard au `CreateOrganizationUseCase`.
 *
 *    **Pourquoi dupliquer au lieu d'importer les modules ?** →
 *    `AuthModule` importe DÉJÀ `OrganizationsModule` (pour
 *    `OrganizationsRepository`, `OrganizationMembershipsRepository`,
 *    `OrganizationsService`). Importer `AuthModule` ici créerait une
 *    dépendance circulaire (NestJS refuserait au boot).
 *
 *    Les deux classes sont des `SqlRepository` **sans état** : chaque
 *    instance ne fait que wrapper le `TenantContextRunner` `@Global()`
 *    (fourni par `DatabaseModule`). Deux instances en mémoire = deux
 *    pointeurs vers le même pool pg — pas de conflit, pas de fuite.
 *
 *    **Dette technique** : quand un module `IdentityCoreModule` (ou
 *    l'export `@Global()` de `UsersRepository`) sera créé, retirer les
 *    2 providers locaux et les remplacements par des `imports`.
 *
 * ⚠️ **Exports** : seuls `OrganizationsRepository`,
 *    `OrganizationMembershipsRepository` et `OrganizationsService`
 *    sont exportés — ce sont les 3 seules classes consommées par
 *    d'autres features (`auth` pour `LoginByOrgUseCase` /
 *    `RegisterForOrgUseCase`, `accounting` pour la résolution d'org).
 *    Les autres (identifiers, verifications, grants, invitations,
 *    fiscal-years) restent privés à cette feature.
 *
 * Dépend de :
 *   - `apps/api/src/database/database.module.ts` (`@Global()` — Pool,
 *     `TenantContextRunner`)
 *   - `apps/api/src/common/common.module.ts` (`@Global()` — filtre,
 *     guards, i18n)
 *   - `apps/api/src/features/access-control/access-control.module.ts`
 *     (`RolesRepository` pour le bootstrap du propriétaire)
 *   - `apps/api/src/config/configuration.ts` (via `ConfigModule.forRoot({isGlobal:true})`
 *     dans `AppModule` — pas d'import explicite nécessaire ici)
 *
 * Ressources DB touchées : `organizations`, `organization_identifiers`,
 *   `organization_verifications`, `organization_memberships`,
 *   `access_grants`, `invitations`, `fiscal_years`, `users` (lecture
 *   via `UsersRepository`), `business_parties` (INSERT via
 *   `BusinessPartiesRepository`.
 *
 * Stockage touché : bucket privé `guc-documents` via les primitives
 *   génériques de `StorageService` utilisées par l'organisation.
 *
 * Migrations d'origine :
 *   - `0003_organizations_access`
 *   - `0013_cemac_multicountry`
 *   - `0024_organization_marketplace`
 *   - `0030_organization_memberships_self_read`
 */

import { Module } from '@nestjs/common';

// ── Modules transverses (@Global) ──────────────────────────────────────
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';
import { ReferenceModule } from '../reference/reference.module';
import { SupabaseModule } from '../../supabase/supabase.module';
import { AccessControlModule } from '../access/access-control.module';

// ── Cross-feature repositories (dupliqués — voir JSDoc) ────────────────
import { UsersRepository } from '../auth/users/users.repository';
import { BusinessPartiesRepository } from '../accounting/business-parties/business-parties.repository';

// ── Controllers ────────────────────────────────────────────────────────
// org-scoped
import { OrganizationsController } from './organizations.controller';
import { OrganizationAuthoritiesController } from './authorities/authorities.controller';
import { OrganizationIdentifiersController } from './identifiers/identifiers.controller';
import { OrganizationVerificationsController } from './verifications/verifications.controller';
import { OrganizationMembershipsController } from './memberships/memberships.controller';
import { AccessGrantsController } from './grants/grants.controller';
import {
  InvitationsController,
  InvitationsPublicController,
} from './invitations/invitations.controller';
import { FiscalYearsController } from './fiscal-years/fiscal-years.controller';
import { OrganizationRolesController } from './roles/roles.controller';
// self-service
import { MyOrganizationsController } from '../auth/organizations/organizations.controller';
// plateforme
import { PlatformOrganizationsController } from './platform.controller';
import { PlatformOrganizationAuthoritiesController } from './authorities/platform.controller';

// ── Repositories ───────────────────────────────────────────────────────
import { OrganizationsRepository } from './organizations.repository';
import { OrganizationAuthoritiesRepository } from './authorities/authorities.repository';
import { OrganizationIdentifiersRepository } from './identifiers/identifiers.repository';
import { OrganizationVerificationsRepository } from './verifications/verifications.repository';
import { OrganizationMembershipsRepository } from './memberships/memberships.repository';
import { AccessGrantsRepository } from './grants/grants.repository';
import { InvitationsRepository } from './invitations/invitations.repository';
import { FiscalYearsRepository } from './fiscal-years/fiscal-years.repository';
import { MyOrganizationsRepository } from '../auth/organizations/organizations.repository';

// ── Services ───────────────────────────────────────────────────────────
import { OrganizationsService } from './organizations.service';
import { OrganizationAuthoritiesService } from './authorities/authorities.service';
import { OrganizationIdentifiersService } from './identifiers/identifiers.service';
import { OrganizationVerificationsService } from './verifications/verifications.service';
import { OrganizationMembershipsService } from './memberships/memberships.service';
import { AccessGrantsService } from './grants/grants.service';
import { InvitationsService } from './invitations/invitations.service';
import { FiscalYearsService } from './fiscal-years/fiscal-years.service';
import { MyOrganizationsService } from '../auth/organizations/organizations.service';

// ── Use-cases ──────────────────────────────────────────────────────────
import { CreateOrganizationUseCase } from './use-cases/create-organization.use-case';
import { OpenCloseFiscalYearUseCase } from './use-cases/open-close-fiscal-year.use-case';
import { PreviewInvitationUseCase } from './use-cases/preview-invitation.use-case';
import { VerifyIdentifierUseCase } from './use-cases/verify-identifier.use-case';
import { InviteMemberUseCase } from './use-cases/invite-member.use-case';
import { AcceptInvitationUseCase } from './use-cases/accept-invitation.use-case';
import { RevokeAccessUseCase } from './use-cases/revoke-access.use-case';

/**
 * Module NestJS de la feature `organizations`.
 *
 * Déclare **13 contrôleurs** (admin org-scoped + self-service
 * `/v1/me/organizations` + plateforme `platform/organizations` et
 * `platform/organization-authorities` +
 * public `invitations/:token/*` et images de marque), **9 repositories**,
 * **9 services**,
 * **7 use-cases**, et **2 repositories cross-feature** (dupliqués pour
 * éviter le cycle avec `AuthModule` — voir JSDoc du fichier).
 */
@Module({
  imports: [
    // `@Global()` déjà, mais réimport explicite → garantit que
    // `TenantContextRunner` et `CommonModule` sont chargés AVANT ce
    // module (résolution d'ordre NestJS au boot).
    DatabaseModule,
    CommonModule,
    ReferenceModule,
    SupabaseModule,
    AccessControlModule,
  ],

  controllers: [
    // ── org-scoped (3 guards : Session + Organization + Permissions) ──
    OrganizationsController,
    OrganizationAuthoritiesController,
    OrganizationIdentifiersController,
    OrganizationVerificationsController,
    OrganizationMembershipsController,
    AccessGrantsController,
    InvitationsController,
    FiscalYearsController,
    OrganizationRolesController,

    // ── public + auth cross-org (SessionGuard seul sur accept) ────────
    // `@Public()` sur preview, SessionGuard sur accept.
    // Pas d'OrganizationGuard (pas de :organizationId dans le path).
    InvitationsPublicController,

    // ── self-service (`/v1/me/*`, SessionGuard seul) ──────────────────
    MyOrganizationsController,

    // ── plateforme (`/v1/platform/*`, SessionGuard + PlatformRoleGuard
    //    local `@UseGuards` sur le contrôleur) ─────────────────────────
    PlatformOrganizationsController,
    PlatformOrganizationAuthoritiesController,
  ],

  providers: [
    // ══════════════════════════════════════════════════════════════════
    // REPOSITORIES (9)
    // ══════════════════════════════════════════════════════════════════
    OrganizationsRepository,
    OrganizationAuthoritiesRepository,
    OrganizationIdentifiersRepository,
    OrganizationVerificationsRepository,
    OrganizationMembershipsRepository,
    AccessGrantsRepository,
    InvitationsRepository,
    FiscalYearsRepository,
    MyOrganizationsRepository,

    // ══════════════════════════════════════════════════════════════════
    // SERVICES (9)
    // ══════════════════════════════════════════════════════════════════
    OrganizationsService,
    OrganizationAuthoritiesService,
    OrganizationIdentifiersService,
    OrganizationVerificationsService,
    OrganizationMembershipsService,
    AccessGrantsService,
    InvitationsService,
    FiscalYearsService,
    MyOrganizationsService,

    // ══════════════════════════════════════════════════════════════════
    // USE-CASES (7)
    // ══════════════════════════════════════════════════════════════════
    CreateOrganizationUseCase,
    OpenCloseFiscalYearUseCase,
    PreviewInvitationUseCase,
    VerifyIdentifierUseCase,
    InviteMemberUseCase,
    AcceptInvitationUseCase,
    RevokeAccessUseCase,

    // ══════════════════════════════════════════════════════════════════
    // CROSS-FEATURE REPOSITORIES (dupliqués — voir JSDoc du fichier)
    // ══════════════════════════════════════════════════════════════════
    //
    // Requis par :
    //   - CreateOrganizationUseCase    → UsersRepository.findById
    //   - AcceptInvitationUseCase      → BusinessPartiesRepository
    //                                     (.findByOrgAndUser + .createForUser)
    //
    // Sans état (wrap TenantContextRunner @Global) → duplication sûre.
    // À remplacer par `imports: [AuthModule, AccountingModule]` dès
    // qu'un module partagé `IdentityCoreModule` sera créé.
    UsersRepository,
    BusinessPartiesRepository,
  ],

  exports: [
    // ══════════════════════════════════════════════════════════════════
    // EXPORTS (uniquement ce qui est consommé cross-feature)
    // ══════════════════════════════════════════════════════════════════
    //
    // Consommé par AuthModule :
    //   - LoginByOrgUseCase     → OrganizationsRepository.findBySlug
    //   - LoginByOrgUseCase     → OrganizationMembershipsRepository
    //                             .findByOrgAndUser
    //   - RegisterForOrgUseCase → OrganizationsRepository.findBySlug
    //   - AuthModule (futur)    → OrganizationsService
    //
    // Consommé par AccountingModule :
    //   - (futur) résolution d'org dans les use-cases facture
    OrganizationsRepository,
    OrganizationMembershipsRepository,
    OrganizationsService,
    MyOrganizationsService,
  ],
})
export class OrganizationsModule {}
