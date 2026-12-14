/**
 * Rôle : Catalogue des permissions de la feature `marketplace`.
 *
 * ⚠️ Chaque code DOIT exister dans `database/seeds/reference/001_reference_data.sql`
 *    (table `permissions`, section « Marketplace »).
 *    **Ne JAMAIS créer une permission ad hoc** — si un nouveau code est
 *    nécessaire, ajouter la ligne correspondante au seed **avant** de
 *    l'utiliser ici.
 *
 * Le guard `PermissionsGuard` lit `v_user_effective_permissions` — la vue
 * filtre déjà les `access_grants` révoqués/expirés/hors-période. Un code
 * absent de la vue = refus 403 + audit `access.denied` (best-effort).
 *
 * ⚠️ **Marketplace = deux périmètres de permissions distincts** :
 *
 *    1. **Org-scoped** (`marketplace.read`, `marketplace.write`,
 *       `marketplace.publish`) — l'admin d'une organisation gère SON
 *       catalogue et publie SON organisation dans la marketplace.
 *       Guards : `SessionGuard` + `OrganizationGuard` + `PermissionsGuard`.
 *
 *    2. **Platform-scoped** (`platform.manage_marketplace`) — un
 *       administrateur plateforme met en avant (`is_featured`), retire
 *       (`is_marketplace_public = FALSE`) ou réordonne (`sort_order`)
 *       une organisation dans l'annuaire public. Guards :
 *       `PlatformRoleGuard`.
 *
 * Mapping endpoints ↔ permissions (contrôleurs de cette feature) :
 *
 *   | Contrôleur                     | Endpoint                          | Permission              |
 *   |--------------------------------|-----------------------------------|-------------------------|
 *   | `catalog-items` (admin)        | `GET /`                           | `MARKETPLACE_READ`      |
 *   | `catalog-items` (admin)        | `GET /:id`                        | `MARKETPLACE_READ`      |
 *   | `catalog-items` (admin)        | `POST /`                          | `MARKETPLACE_WRITE`     |
 *   | `catalog-items` (admin)        | `PATCH /:id`                      | `MARKETPLACE_WRITE`     |
 *   | `catalog-items` (admin)        | `DELETE /:id`                     | `MARKETPLACE_WRITE`     |
 *   | `categories`                   | `GET /`, `GET /:id`               | `MARKETPLACE_READ`      |
 *   | `categories`                   | `POST/PATCH/DELETE`               | `MARKETPLACE_WRITE`     |
 *   | `attributes` (definitions)     | `GET`                             | `MARKETPLACE_READ`      |
 *   | `attributes` (definitions)     | `POST/PATCH/DELETE`               | `MARKETPLACE_WRITE`     |
 *   | `attributes` (values)          | `GET`                             | `MARKETPLACE_READ`      |
 *   | `attributes` (values)          | `PUT/DELETE`                      | `MARKETPLACE_WRITE`     |
 *   | `images`                       | `GET`                             | `MARKETPLACE_READ`      |
 *   | `images`                       | `POST/PATCH/DELETE`               | `MARKETPLACE_WRITE`     |
 *   | `product-types` (référentiel)  | `GET`                             | `MARKETPLACE_READ` (ou `@Public()`) |
 *   | `suggestions`                  | `GET /suggestions`                | `MARKETPLACE_READ`      |
 *   | `suggestions`                  | `POST /suggest`, `POST /:id/accept`, `POST /:id/reject` | `MARKETPLACE_WRITE` |
 *
 * ⚠️ **V1 — permissions enforced via endpoints dédiés** :
 *    - `MARKETPLACE_PUBLISH` : `POST /v1/marketplace/me/publish` +
 *      `POST /v1/marketplace/me/unpublish`
 *    - `PLATFORM_MANAGE_MARKETPLACE` : `PATCH /v1/platform/marketplace/
 *      organizations/:id/feature` + `POST /v1/platform/marketplace/
 *      organizations/:id/unpublish`
 *
 * ⚠️ **`catalog-items` — dette technique RÉSOLUE** : avant le
 *    déplacement du module `catalog-items` d'`accounting` vers
 *    `marketplace`, les contrôleurs utilisaient `accounting.read` /
 *    `accounting.write` (fallback documenté dans
 *    `accounting/accounting.permissions.ts`). Depuis le déplacement
 *    (Vague 0 du README marketplace), les contrôleurs utilisent
 *    `MARKETPLACE_READ` / `MARKETPLACE_WRITE`. Les rôles qui avaient
 *    accès via `accounting.*` (`accountant`, `preparer`, `viewer`,
 *    `org_owner`, `org_admin`) ont reçu les permissions marketplace
 *    correspondantes dans la seed.
 *
 * ⚠️ **Routes publiques = AUCUNE permission** — la lecture publique de
 *    la marketplace (`GET /v1/marketplace/organizations`,
 *    `/organizations/:slug`, `/organizations/:slug/catalog-items`) est
 *    protégée exclusivement par RLS (vue `v_public_organizations` +
 *    policy `catalog_items_public_read`). Aucun `PermissionsGuard` n'est
 *    appliqué — `@Public()` bypass les 3 guards.
 *
 * ⚠️ **Pas de `MARKETPLACE_SUGGEST`** — l'assistant IA de classification
 *    (`POST /v1/marketplace/suggestions/suggest`) écrit dans la table
 *    `product_type_suggestions`, mais l'action fait partie du flux
 *    « créer un produit », donc couverte par `MARKETPLACE_WRITE`. Pas de
 *    permission granulaire distincte (évite la prolifération).
 *
 * Dépend de :
 *   - `database/seeds/reference/001_reference_data.sql` (source de vérité)
 *
 * Ressources DB touchées : `permissions`, `role_permissions`,
 *   `access_grants` (via `v_user_effective_permissions` — lecture par le
 *   guard uniquement).
 *
 * Migrations d'origine : `0003_organizations_access`,
 *   `001_reference_data` (seed)
 */

/**
 * Catalogue des permissions de la feature `marketplace`.
 *
 * Chaque constante est référencée par les décorateurs
 * `@RequirePermission(...)` des contrôleurs. Les valeurs DOIVENT
 * correspondre à `permissions.code` en base — vérifier via :
 *   ```bash
 *   grep "marketplace\.\|platform\.manage_marketplace" \
 *     database/seeds/reference/001_reference_data.sql
 *   ```
 */
export const MARKETPLACE_PERMISSIONS = {
  // ── Périmètre organisation ────────────────────────────────────────
  // Lecture : catalogue, catégories, attributs, images, suggestions
  MARKETPLACE_READ: 'marketplace.read',

  // Écriture : créer/modifier/supprimer articles, catégories, attributs,
  //            images ; lancer une suggestion IA et l'accepter/refuser
  MARKETPLACE_WRITE: 'marketplace.write',
} as const;

/** Union type des valeurs du catalogue. */
export type MarketplacePermission =
  (typeof MARKETPLACE_PERMISSIONS)[keyof typeof MARKETPLACE_PERMISSIONS];
