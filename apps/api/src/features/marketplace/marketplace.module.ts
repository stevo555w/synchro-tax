/**
 * Rôle : Module NestJS de la feature **marketplace** — point
 * d'agrégation du **catalogue produits** (articles, catégories,
 * attributs, galerie, types de produits, suggestions IA).
 *
 * ⚠️ **PÉRIMÈTRE CONSOLIDÉ** — depuis la refonte des modules
 *    (`organizations` devenu canonique), ce module ne contient **PLUS**
 *    les entités « organisation marketplace » (publication, listing
 *    public des orgs, curation plateforme). Ces responsabilités ont
 *    été **absorbées** dans `OrganizationsModule` :
 *
 *    | Ancienne localisation | Nouvelle localisation |
 *    |---|---|
 *    | `marketplace/organizations/` (controller + service + repo) | `organizations/organizations/` |
 *    | `marketplace/publication/` (publish/unpublish) | `organizations/organizations/organizations.service.ts` |
 *    | `marketplace/platform/` (curation + force-unpublish) | `organizations/organizations/platform.controller.ts` |
 *
 *    ⚠️ **Les dossiers `marketplace/organizations/`,
 *       `marketplace/publication/`, `marketplace/platform/` doivent
 *       être SUPPRIMÉS.** Le `marketplace.permissions.ts` reste
 *       (utilisé par les controllers du catalogue).
 *
 * ⚠️ **6 contrôleurs, 6 repositories, 6 services, 2 use-cases** —
 *    chaque classe est fournie **ici** (feature-scoped) et seule
 *    `UsersRepository` est dupliquée localement (pour éviter le cycle
 *    avec `AuthModule`).
 *
 *    Le détail par sous-domaine :
 *
 *    | Sous-domaine | Controller | Service | Repository |
 *    |---|---|---|---|
 *    | `catalog-items` | `CatalogItemsController` | `CatalogItemsService` | `CatalogItemsRepository` |
 *    | `categories` | `CategoriesController` | `CategoriesService` | `CategoriesRepository` |
 *    | `attributes` | `AttributesController` | `AttributesService` | `AttributesRepository` |
 *    | `images` | `ImagesController` | `ImagesService` | `ImagesRepository` |
 *    | `product-types` | `ProductTypesController` | `ProductTypesService` | `ProductTypesRepository` |
 *    | `suggestions` | `SuggestionsController` | `SuggestionsService` | `SuggestionsRepository` |
 *
 * ⚠️ **Routes effectives** — tous les contrôleurs héritent du préfixe
 *    `/v1/marketplace/*` (le préfixe `v1` est posé par `main.ts`).
 *
 *    | Controller | Routes |
 *    |---|---|
 *    | `CatalogItemsController` | `/catalog-items`, `/catalog-items/:id`, `/:slug/catalog-items`, `/:slug/catalog-items/:itemSlug` (+ admin CRUD sur `/catalog-items/*`) |
 *    | `CategoriesController` | `/categories`, `/categories/tree`, `/categories/:id` |
 *    | `AttributesController` | `/attribute-definitions`, `/attribute-definitions/:id`, `/catalog-items/:itemId/attributes`, `/catalog-items/:itemId/attributes/:definitionId` |
 *    | `ImagesController` | `/catalog-items/:itemId/images`, `/catalog-items/:itemId/images/reorder`, `/catalog-items/:itemId/images/:id`, `/catalog-items/:itemId/images/:id/primary` |
 *    | `ProductTypesController` | `/product-types`, `/product-types/:code` |
 *    | `SuggestionsController` | `/suggestions/suggest`, `/suggestions/:id/accept`, `/suggestions/:id/reject`, `/suggestions` |
 *
 * ⚠️ **Duplication cross-feature (temporaire)** :
 *    - `UsersRepository` (features/auth) — injecté par
 *      `SuggestProductTypeUseCase` et `AcceptSuggestionUseCase` (vérif
 *      `user.status === 'active'` avant les opérations sensibles).
 *
 *    **Pourquoi dupliquer au lieu d'importer `AuthModule` ?** →
 *    `AuthModule` importe DÉJÀ `OrganizationsModule` (pour
 *    `OrganizationsRepository`, `OrganizationMembershipsRepository`,
 *    `OrganizationsService`). Importer `AuthModule` ici créerait une
 *    dépendance circulaire (NestJS refuserait au boot).
 *
 *    `UsersRepository` est un `SqlRepository` **sans état** : chaque
 *    instance ne fait que wrapper le `TenantContextRunner` `@Global()`
 *    (fourni par `DatabaseModule`). Deux instances en mémoire = deux
 *    pointeurs vers le même pool pg — pas de conflit, pas de fuite.
 *
 *    **Dette technique** : quand un module `IdentityCoreModule` (ou
 *    l'export `@Global()` de `UsersRepository`) sera créé, retirer le
 *    provider local et le remplacer par un `imports`.
 *
 * ⚠️ **`LlmService` — dépendance transverse @Global() attendue** —
 *    `SuggestProductTypeUseCase` importe `LlmService` depuis
 *    `common/llm/llm.service.ts`. Deux cas :
 *      1. **`LlmService` est fourni par `CommonModule` (@Global)** ou
 *         par un `LlmModule` `@Global()` — import inutile ici,
 *         résolution automatique au runtime.
 *      2. **`LlmService` est fourni par un module NON-global** —
 *         ajouter l'import explicite (voir commentaire dans `imports`).
 *
 *    Vérification : `pnpm --filter api typecheck`. Si erreur
 *    `Nest can't resolve dependencies of SuggestProductTypeUseCase`,
 *    décommenter l'import `LlmModule` ci-dessous.
 *
 * ⚠️ **PAS d'import de `OrganizationsModule`** — les repos publics du
 *    catalogue (`CatalogItemsRepository.findPublicByOrgSlug`,
 *    `findPublicBySlugAndId`) résolvent `slug → organization_id` **en
 *    interne** via un JOIN SQL sur `organizations` (dans la requête
 *    `v_public_catalog_items`). Aucune méthode du service
 *    `CatalogItemsService` n'appelle `OrganizationsService` ou
 *    `OrganizationsRepository` (anti-régression testée dans la spec
 *    du service).
 *
 *    ⚠️ Si un futur besoin émerge (ex. vérification d'existence de
 *       l'org avant opération), importer `OrganizationsModule` —
 *       `OrganizationsRepository` et `OrganizationsService` sont
 *       exportés par ce module (voir `organizations.module.ts`).
 *
 * ⚠️ **Exports** : seuls `CatalogItemsRepository` et
 *    `CategoriesRepository` sont exportés — ce sont les 2 seules
 *    classes consommées par d'autres features (`InvoicingModule`
 *    futur pour les lignes de facture + filtres catalogue).
 *
 *    ⚠️ **`SuggestionsRepository` NON exporté** — pas de consommateur
 *       externe actuellement. Un futur module analytics pourra l'ajouter
 *       s'il en a besoin.
 *
 * ⚠️ **Guards globaux** — `SessionGuard` + `OrganizationGuard` +
 *    `PermissionsGuard` (déclarés `APP_GUARD` dans `AppModule`). Aucun
 *    `@UseGuards(...)` local. Les routes `@Public()` des controllers
 *    (`product-types`, `catalog-items` public `:slug/*`) skippent les
 *    3 guards via `PublicGuard`.
 *
 * ⚠️ **Pas d'import `AccountingModule`** — `catalog-items` a été
 *    déplacé depuis `accounting/` vers `marketplace/` (Vague 0 du plan
 *    de réécriture). Toute dépendance résiduelle doit être supprimée
 *    dans `accounting.module.ts`.
 *
 * Dépend de :
 *   - `apps/api/src/database/database.module.ts` (`@Global()` — Pool,
 *     `TenantContextRunner`)
 *   - `apps/api/src/common/common.module.ts` (`@Global()` — filtre,
 *     guards, i18n, `LlmService` si global)
 *   - `apps/api/src/common/llm/llm.module.ts` (si `LlmService` n'est
 *     pas exporté par un module `@Global()` — voir §LlmService)
 *
 * Ressources DB touchées (via les repositories) :
 *   `catalog_items`, `product_categories`, `product_attribute_definitions`,
 *   `catalog_item_attribute_values`, `catalog_item_images`,
 *   `product_types` (global), `product_type_suggestions`,
 *   `v_public_catalog_items` (vue publique), `organizations` (JOIN
 *   interne pour la résolution slug → org_id), `users` (SELECT via
 *   `UsersRepository` dupliqué).
 *
 * Migrations d'origine :
 *   - `0018_commerce_payroll` (create + seed `product_types`,
 *     `product_categories`, `catalog_items`, attributs, images)
 *   - `0021_rls_supabase_hardening` (RLS tenant_isolation +
 *     REVOKE sur `product_types`)
 *   - `0024_organization_marketplace` (vues publiques +
 *     trigger `catalog_item_images_sync`)
 *
 * Migration future requise (V2 — pour `reorder` images) :
 *   - `ALTER TABLE catalog_item_images ... CONSTRAINT ... DEFERRABLE`
 *     (cf. JSDoc `images.service.ts`)
 */

import { Module } from '@nestjs/common';

// ── Modules transverses (@Global) ──────────────────────────────────────
import { DatabaseModule } from '../../database/database.module';
import { CommonModule } from '../../common/common.module';

// ── Module LlmModule — SI LlmService n'est pas @Global() (voir JSDoc).
// Décommenter si nécessaire :
// import { LlmModule } from '../../common/llm/llm.module';

// ── Controllers (6) ────────────────────────────────────────────────────
import { CatalogItemsController } from './catalog-items/catalog-items.controller';
import { CategoriesController } from './categories/categories.controller';
import { AttributesController } from './attributes/attributes.controller';
import { PlatformProductTypeAttributeDefinitionsController } from './attributes/product-type-attribute-definitions.controller';
import { PlatformProductTypeAttributeLinksController } from './attributes/product-type-attribute-links.controller';
import { ImagesController } from './images/images.controller';
import { ProductTypesController } from './product-types/product-types.controller';
import { SuggestionsController } from './suggestions/suggestions.controller';

// ── Repositories (6) ───────────────────────────────────────────────────
import { CatalogItemsRepository } from './catalog-items/catalog-items.repository';
import { CategoriesRepository } from './categories/categories.repository';
import { AttributesRepository } from './attributes/attributes.repository';
import { ImagesRepository } from './images/images.repository';
import { ProductTypesRepository } from './product-types/product-types.repository';
import { SuggestionsRepository } from './suggestions/suggestions.repository';

// ── Services (6) ───────────────────────────────────────────────────────
import { CatalogItemsService } from './catalog-items/catalog-items.service';
import { CategoriesService } from './categories/categories.service';
import { AttributesService } from './attributes/attributes.service';
import { ImagesService } from './images/images.service';
import { ProductTypesService } from './product-types/product-types.service';
import { SuggestionsService } from './suggestions/suggestions.service';

// ── Use-cases (2) ──────────────────────────────────────────────────────
import { SuggestProductTypeUseCase } from './use-cases/suggest-product-type.use-case';
import { AcceptSuggestionUseCase } from './use-cases/accept-suggestion.use-case';

// ── Cross-feature repositories (dupliqués — voir JSDoc du fichier) ─────
import { UsersRepository } from '../auth/users/users.repository';

/**
 * Module NestJS de la feature `marketplace` (catalogue uniquement).
 *
 * Déclare **6 contrôleurs** (catalogue articles + catégories + attributs
 * + galerie + types de produits + suggestions IA), **6 repositories**,
 * **6 services**, **2 use-cases**, et **1 repository cross-feature**
 * dupliqué (`UsersRepository` — voir JSDoc du fichier).
 *
 * ⚠️ **Les routes `/v1/marketplace/organizations/*` (public marketplace
 *    listing) et `/v1/platform/organizations/*` (curation plateforme)
 *    vivent dans `OrganizationsModule`.** Ce module ne les déclare PAS.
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
    // CATALOGUE — 6 contrôleurs, 34 endpoints au total
    // ══════════════════════════════════════════════════════════════════
    //
    // Ordre d'enregistrement non-critique : chaque contrôleur a un
    // préfixe distinct (`catalog-items`, `categories`, `attribute-
    // definitions`, `product-types`, `suggestions`) OU utilise un
    // pattern de segments non-chevauchant (`images` sous
    // `catalog-items/:itemId/images`, plus profond que
    // `catalog-items/:id`).
    //
    // Toutefois, `CatalogItemsController` utilise `@Controller('marketplace')`
    // avec des segments variables (`catalog-items`, `:slug/catalog-items`).
    // Les autres contrôleurs utilisent des préfixes plus spécifiques
    // (`marketplace/categories`, `marketplace/product-types`, etc.) — pas
    // de conflit NestJS (le matcher résout par préfixe de contrôleur).
    CatalogItemsController,
    CategoriesController,
    AttributesController,
    PlatformProductTypeAttributeDefinitionsController,
    PlatformProductTypeAttributeLinksController,
    ImagesController,
    ProductTypesController,
    SuggestionsController,
  ],

  providers: [
    // ══════════════════════════════════════════════════════════════════
    // REPOSITORIES (6)
    // ══════════════════════════════════════════════════════════════════
    CatalogItemsRepository,
    CategoriesRepository,
    AttributesRepository,
    ImagesRepository,
    ProductTypesRepository,
    SuggestionsRepository,

    // ══════════════════════════════════════════════════════════════════
    // SERVICES (6)
    // ══════════════════════════════════════════════════════════════════
    CatalogItemsService,
    CategoriesService,
    AttributesService,
    ImagesService,
    ProductTypesService,
    SuggestionsService,

    // ══════════════════════════════════════════════════════════════════
    // USE-CASES (2) — orchestrations multi-étapes (LLM, garde terminale)
    // ══════════════════════════════════════════════════════════════════
    //
    // `SuggestProductTypeUseCase` orchestre :
    //   vérif user actif → charge types → appel LLM → validation
    //   défensive → INSERT `product_type_suggestions`.
    //
    // `AcceptSuggestionUseCase` orchestre :
    //   vérif user actif → UPDATE `WHERE accepted IS NULL` (CAS)
    //   → distinction 404/409 en cas d'échec.
    //
    // Les 6 services restent **read-only / CRUD simple** — l'orchestration
    // métier lourde vit dans les use-cases (cf. JSDoc services).
    SuggestProductTypeUseCase,
    AcceptSuggestionUseCase,

    // ══════════════════════════════════════════════════════════════════
    // CROSS-FEATURE REPOSITORIES (dupliqués — voir JSDoc du fichier)
    // ══════════════════════════════════════════════════════════════════
    //
    // Requis par :
    //   - SuggestProductTypeUseCase  → UsersRepository.findById
    //                                   (vérif `status='active'`)
    //   - AcceptSuggestionUseCase    → UsersRepository.findById
    //                                   (idem)
    //
    // Sans état (wrap TenantContextRunner @Global) → duplication sûre.
    // À remplacer par `imports: [AuthModule]` dès qu'un module
    // partagé `IdentityCoreModule` sera créé.
    UsersRepository,
  ],

  exports: [
    // ══════════════════════════════════════════════════════════════════
    // EXPORTS — uniquement ce qui est consommé cross-feature
    // ══════════════════════════════════════════════════════════════════
    //
    // Consommés par `InvoicingModule` (futur) :
    //   - CatalogItemsRepository → lignes de facture
    //     (`catalog_item_id` FK)
    //   - CategoriesRepository   → filtres catalogue dans les factures
    //
    // ⚠️ `SuggestionsRepository` NON exporté — pas de consommateur
    //    externe. Un futur module analytics pourra l'ajouter.
    // ⚠️ `ProductTypesRepository` NON exporté — référentiel global,
    //    chaque module qui en a besoin l'instancie localement (comme
    //    `SuggestProductTypeUseCase` le fait déjà via son injecteur).
    CatalogItemsRepository,
    CategoriesRepository,
  ],
})
export class MarketplaceModule {}
