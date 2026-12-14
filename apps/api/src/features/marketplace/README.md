# Module `marketplace` — plan de réécriture

Document vivant : cocher au fur et à mesure. Chaque case = un fichier
à **réécrire** (stub → implémentation complète) ou à **créer**.

**État actuel** : **6 fichiers présents** (stubs), **+7 fichiers déplacés
depuis `accounting/catalog-items`**, **~35 manquants** (specs + nouveaux
sous-modules).

---

## 🎯 Portée fonctionnelle du module

Le module `marketplace` couvre **deux publics distincts** :

1. **Admin d'organisation** (authentifié, org-scoped) — gère le catalogue
   de son organisation : produits/services, catégories hiérarchiques,
   attributs (couleur, taille, matière…), galerie d'images, suggestions
   IA de type de produit.
   Endpoints : `POST/PATCH/DELETE /v1/marketplace/catalog-items`, etc.
   Guards : `SessionGuard` + `OrganizationGuard` + `PermissionsGuard`
   (`marketplace.read` / `marketplace.write`).

2. **Client marketplace publique** (anonyme ou authentifié) — navigue la
   marketplace **d'UNE organisation publiée** via son slug
   (`<slug>.guc.cm` ou `/marketplace/:slug`) : liste des produits,
   filtres catégorie, détail d'un produit avec galerie + attributs.
   Endpoints : `GET /v1/marketplace/organizations/:slug/catalog-items`,
   `GET /v1/marketplace/organizations/:slug`, etc.
   Guards : `@Public()` (RLS bypass via `v_public_catalog_items`).

⚠️ **Aucune route globale `GET /v1/marketplace/catalog-items`** — la
marketplace est **toujours org-scoped**. Un client qui visite `acme.guc.cm`
voit uniquement les produits d'ACME. Voir §Correction V1 ci-dessous.

---

## ⚠️ Prérequis bloquants

- [ ] **Déplacement `catalog-items`** — sortir `catalog-items/` de
      `apps/api/src/features/accounting/catalog-items/` et le placer
      sous `apps/api/src/features/marketplace/catalog-items/`.
      Modifier : - `accounting.module.ts` — retirer `CatalogItemsController`,
      `CatalogItemsRepository`, `CatalogItemsService`, et les
      exports `CatalogItemsRepository`. - `marketplace.module.ts` — les importer à la place. - Tout consommateur (futur `InvoicingModule`) — import depuis
      `marketplace`, pas `accounting`.

- [ ] **`marketplace.permissions.ts` — À CRÉER** — la seed ne définit
      PAS encore `marketplace.*`. En V1, réutiliser `accounting.read` /
      `accounting.write` comme pour `catalog-items` actuel (dette
      documentée). Ajouter une note TODO pour ajouter `marketplace.read`,
      `marketplace.write`, `marketplace.publish`, `marketplace.suggest`
      dans une migration de seed V2.

- [ ] **Vue `v_public_catalog_items` — CORRIGER la sémantique** :
      la vue elle-même est correcte (projette les articles actifs des
      organisations publiées), **mais l'API ne doit JAMAIS l'exposer
      via un endpoint global**. Voir §Correction V1.

---

## 🔧 Correction V1 — la marketplace est org-scoped, pas globale

**Décision** : le repository `CatalogItemsRepository` (mode public)
expose **uniquement** :

```typescript
// ✅ Autorisé (org-scoped)
findPublicByOrganizationSlug(ctx, slug, filters): Promise<PaginatedResult>
findPublicById(ctx, organizationId, catalogItemId): Promise<Row | null>

// ❌ INTERDIT (V1 fix)
listAllPublic(ctx, filters): Promise<PaginatedResult>  // ← NE PAS CRÉER
```

**Impact contrôleur** :

- ✅ `GET /v1/marketplace/organizations/:slug/catalog-items` (public, org-scoped)
- ✅ `GET /v1/marketplace/organizations/:slug/catalog-items/:itemSlug` (public, org-scoped)
- ❌ `GET /v1/marketplace/catalog-items` (public, **NE PAS CRÉER**)

**Impact RLS** : la policy `catalog_items_public_read` reste inchangée —
elle permet la lecture anonyme des articles actifs des orgs publiées,
mais le repository DOIT toujours filtrer par `organization_id = $1`.

**Raison** : le modèle est « chaque organisation a sa propre vitrine »,
pas « un Amazon GUC ». Un client qui visite `acme.guc.cm` ne doit pas
pouvoir énumérer les produits de `beta.guc.cm` via une API publique
partagée (fuite concurrentielle + UX confuse).

Si un jour on veut un « annuaire de produits toutes orgs confondues »,
ce sera un **nouveau** module (`marketplace-directory`) avec sa propre
policy et son propre view — hors périmètre V1.

---

## Dépendances cross-feature

| Dépendance            | Path                                             | Statut              | Raison                                                  |
| --------------------- | ------------------------------------------------ | ------------------- | ------------------------------------------------------- |
| `DatabaseModule`      | `database/database.module.ts`                    | ✅ `@Global()`      | `Pool` + `TenantContextRunner`                          |
| `CommonModule`        | `common/common.module.ts`                        | ✅ `@Global()`      | Filtre, guards, pipes                                   |
| `OrganizationsModule` | `features/organizations/organizations.module.ts` | ✅ **à importer**   | Résolution slug → organization_id                       |
| `AccountingModule`    | `features/accounting/accounting.module.ts`       | ❌ **PAS d'import** | Catalog-items est DÉPLACÉ ici ; plus de dépendance      |
| `AuthFeatureModule`   | `features/auth/auth.module.ts`                   | ❌ **PAS d'import** | Cycle évité par duplication locale de `UsersRepository` |

**Ce qui est exporté** (pour les features consommatrices) :

| Export                               | Consommateur              | Usage                                 |
| ------------------------------------ | ------------------------- | ------------------------------------- |
| `CatalogItemsRepository`             | `InvoicingModule` (futur) | Lignes de facture                     |
| `ProductCategoriesRepository`        | `InvoicingModule` (futur) | Filtres catalogue dans les factures   |
| `MarketplaceOrganizationsRepository` | (public)                  | Résolution slug pour le proxy Next.js |
| `SuggestProductTypeUseCase`          | (futur)                   | Assistant IA                          |

---

## Ordre de génération (7 vagues)

Règle : une vague ne démarre que quand la précédente est verte
(`pnpm --filter api typecheck` + `pnpm --filter api test -- marketplace`).

---

### Vague 0 — Déplacement (1 case, pas de test)

- [ ] **Déplacer** `accounting/catalog-items/` → `marketplace/catalog-items/`
  - Renommer le dossier et les 8 fichiers (`catalog-items.controller.ts`,
    `catalog-items.controller.spec.ts`, `catalog-items.dto.ts`,
    `catalog-items.repository.ts`, `catalog-items.repository.spec.ts`,
    `catalog-items.service.ts`, `catalog-items.service.spec.ts`,
    `catalog-items.module.ts` si présent).
  - Mettre à jour les imports internes (`../../shared/...` →
    `../../../shared/...` selon la profondeur).
  - `accounting.module.ts` : retirer les références.
  - `marketplace.module.ts` : ajouter `CatalogItemsController`,
    `CatalogItemsRepository`, `CatalogItemsService`.

**Vérification** : `pnpm --filter api typecheck`.

---

### Vague 1 — DTOs (Zod + OpenAPI) — 5 nouveaux

Aucun test unitaire. Ordre alphabétique.

- [ ] `marketplace/organizations/organizations.dto.ts` (déjà existant — **renommer** de `marketplace.dto.ts`)
- [ ] `marketplace/catalog-items/catalog-items.dto.ts` (déplacé — **enrichi** : `slug`, `categoryId`, `productTypeCode`, `metadata`, `tags`, `isFeatured`, `stockQuantity`)
- [ ] `marketplace/categories/categories.dto.ts`
- [ ] `marketplace/attributes/attributes.dto.ts`
- [ ] `marketplace/images/images.dto.ts`
- [ ] `marketplace/product-types/product-types.dto.ts`
- [ ] `marketplace/suggestions/suggestions.dto.ts`

**Vérification** : `pnpm --filter api typecheck`.

---

### Vague 2 — Repositories + specs

- [ ] `marketplace/organizations/organizations.repository.ts` + `.spec.ts` (renommer de `marketplace.repository.ts`)
  - `list` (keyset `sort_order, is_featured DESC, id ASC`), `findBySlug`, `findById`
  - Lit `v_public_organizations`

- [ ] `marketplace/catalog-items/catalog-items.repository.ts` + `.spec.ts` (déplacé + enrichi)
  - Admin : `findById`, `list`, `create`, `update`, `softDisable`
  - **Public** : `findPublicByOrganizationSlug`, `findPublicById` — **PAS de `listAllPublic`** (correction V1)
  - Image primaire sync via trigger DB `catalog_item_images_sync`

- [ ] `marketplace/categories/categories.repository.ts` + `.spec.ts`
  - `findById`, `list` (keyset `sort_order, name`), `findByCode`, `listChildren`, `create`, `update`, `softDisable`

- [ ] `marketplace/attributes/attributes.repository.ts` + `.spec.ts`
  - `listDefinitions`, `createDefinition`, `updateDefinition`, `softDisableDefinition`
  - `listValuesForItem`, `upsertValue`, `deleteValue`

- [ ] `marketplace/images/images.repository.ts` + `.spec.ts`
  - `listForItem`, `create`, `update`, `delete`, `setPrimary` (le trigger DB propage `catalog_items.image_url`)

- [ ] `marketplace/product-types/product-types.repository.ts` + `.spec.ts`
  - `list` (global, `is_active`), `findByCode` (read-only)

- [ ] `marketplace/suggestions/suggestions.repository.ts` + `.spec.ts`
  - `create`, `findById`, `accept` (UPDATE accepted + accepted_at), `listByOrg`

**Vérification** : `pnpm --filter api test -- marketplace`.

---

### Vague 3 — Use-cases + specs (2) — **AVANT les services**

- [ ] `marketplace/use-cases/suggest-product-type.use-case.ts` + `.spec.ts`
  - Input : `inputText` (1–500), `inputImages` (URLs HTTPS)
  - Appel d'un `LlmService` (port à définir — stub V1 qui retourne
    un mock si `MARKETPLACE_AI_ENABLED=false`)
  - INSERT `product_type_suggestions` + retour `{ id, suggestedTypeCode, suggestedAttributes, confidence }`

- [ ] `marketplace/use-cases/accept-suggestion.use-case.ts` + `.spec.ts`
  - Vérifie `accepted IS NULL` (sinon 409 `suggestions.already_resolved`)
  - UPDATE `accepted=true/false` + `accepted_at`
  - Retour `{ id, accepted, acceptedAt }`

**Anti-régression** : pas de use-case pour le CRUD produit/catégorie/
attribut/image — service direct (mapping row → DTO + 404). La logique
est triviale, un use-case serait du bruit.

**Vérification** : `pnpm --filter api test -- use-cases`.

---

### Vague 4 — Services + specs (7)

Chaque service = wrapper HTTP-facing (mapping row → DTO, 404). **Aucune
logique métier** — l'orchestration vit dans les use-cases (ou direct
dans les controllers pour le CRUD pur).

- [ ] `marketplace/organizations/organizations.service.ts` + `.spec.ts` (renommer de `marketplace.service.ts`)
  - `list`, `findBySlug`, `findBySlugForLookup`

- [ ] `marketplace/catalog-items/catalog-items.service.ts` + `.spec.ts` (déplacé + enrichi)
  - `findById`, `list`, `create`, `update`, `softDisable`
  - **Public** : `listPublicBySlug`, `findPublicBySlugAndId`

- [ ] `marketplace/categories/categories.service.ts` + `.spec.ts`
- [ ] `marketplace/attributes/attributes.service.ts` + `.spec.ts`
- [ ] `marketplace/images/images.service.ts` + `.spec.ts`
- [ ] `marketplace/product-types/product-types.service.ts` + `.spec.ts`
- [ ] `marketplace/suggestions/suggestions.service.ts` + `.spec.ts`
  - `suggest` → `SuggestProductTypeUseCase`
  - `accept` → `AcceptSuggestionUseCase`

**Vérification** : `pnpm --filter api test -- marketplace`.

---

### Vague 5 — Controllers + specs (7)

`SessionGuard` + `OrganizationGuard` + `PermissionsGuard` globaux sur
les routes **admin**. `@Public()` sur les routes **client**.

**Ordre CRITIQUE** : routes statiques **AVANT** `:id` / `:slug`.

**Routes publiques** (`@Public()`) :

- `GET /v1/marketplace/organizations` (déjà existant)
- `GET /v1/marketplace/organizations/:slug` (déjà existant)
- `GET /v1/marketplace/org-by-slug/:slug/lookup` (déjà existant)
- **`GET /v1/marketplace/organizations/:slug/catalog-items`** (NOUVEAU — org-scoped, pas global)
- **`GET /v1/marketplace/organizations/:slug/catalog-items/:itemSlug`** (NOUVEAU)

**Routes admin** (`SessionGuard` + `PermissionsGuard`) :

- [ ] `marketplace/organizations/organizations.controller.ts` + `.spec.ts` (renommer de `marketplace.controller.ts`)
- [ ] `marketplace/catalog-items/catalog-items.controller.ts` + `.spec.ts` (déplacé + enrichi)
  - `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`
- [ ] `marketplace/categories/categories.controller.ts` + `.spec.ts`
  - `GET /`, `GET /:id`, `POST /`, `PATCH /:id`, `DELETE /:id`
- [ ] `marketplace/attributes/attributes.controller.ts` + `.spec.ts`
  - `GET /definitions`, `POST /definitions`, `PATCH /definitions/:id`, `DELETE /definitions/:id`
  - `GET /catalog-items/:itemId/values`, `PUT /catalog-items/:itemId/values/:definitionId`, `DELETE /catalog-items/:itemId/values/:definitionId`
- [ ] `marketplace/images/images.controller.ts` + `.spec.ts`
  - `GET /catalog-items/:itemId/images`, `POST /catalog-items/:itemId/images`, `PATCH /catalog-items/:itemId/images/:id`, `DELETE /catalog-items/:itemId/images/:id`, `POST /catalog-items/:itemId/images/:id/primary`
- [ ] `marketplace/product-types/product-types.controller.ts` + `.spec.ts`
  - `GET /`, `GET /:code` (read-only, `@Public()` — utile pour l'admin qui choisit un type)
- [ ] `marketplace/suggestions/suggestions.controller.ts` + `.spec.ts`
  - `POST /suggest`, `POST /suggestions/:id/accept`, `POST /suggestions/:id/reject`, `GET /suggestions`

**Vérification** : `pnpm --filter api test -- controller`.

---

### Vague 6 — Module d'agrégation

- [ ] `marketplace/marketplace.module.ts` — régénéré complet

```typescript
@Module({
  imports: [
    DatabaseModule, // @Global
    CommonModule, // @Global
    OrganizationsModule, // OrganizationsRepository (résolution slug)
  ],
  controllers: [
    // Public
    MarketplaceOrganizationsController,
    MarketplacePublicCatalogController,
    // Admin
    CatalogItemsController,
    CategoriesController,
    AttributesController,
    ImagesController,
    ProductTypesController,
    SuggestionsController,
  ],
  providers: [
    // Repositories (7)
    MarketplaceOrganizationsRepository,
    CatalogItemsRepository,
    CategoriesRepository,
    AttributesRepository,
    ImagesRepository,
    ProductTypesRepository,
    SuggestionsRepository,
    // Use-cases (2)
    SuggestProductTypeUseCase,
    AcceptSuggestionUseCase,
    // Services (7)
    MarketplaceOrganizationsService,
    CatalogItemsService,
    CategoriesService,
    AttributesService,
    ImagesService,
    ProductTypesService,
    SuggestionsService,
  ],
  exports: [
    // Consommés par invoicing (futur)
    CatalogItemsRepository,
    CategoriesRepository,
  ],
})
export class MarketplaceModule {}
```

**Vérification** : `pnpm --filter api test -- marketplace && pnpm --filter api typecheck`.

---

### Vague 7 — Wiring AppModule + tags OpenAPI

- [ ] `apps/api/src/app.module.ts` — ajouter `MarketplaceModule` dans `imports` (après `AccountingModule`)
- [ ] `apps/api/src/openapi.ts` — ajouter les 6 tags (voir §Tags OpenAPI ci-dessous)

**Vérification** : `pnpm --filter api start` + vérifier `http://localhost:3001/docs` (6 sections marketplace visibles, descriptives).

---
