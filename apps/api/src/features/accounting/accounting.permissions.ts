/**
 * Rôle : Catalogue des permissions de la feature `accounting`.
 *
 * ⚠️ Chaque code DOIT exister dans `database/seeds/reference/001_reference_data.sql`
 *    (table `permissions`, section « Permissions », scope `organization`).
 *    **Ne JAMAIS créer une permission ad hoc** — si un nouveau code est
 *    nécessaire, ajouter la ligne correspondante au seed **avant** de
 *    l'utiliser ici.
 *
 * Le guard `PermissionsGuard` lit `v_user_effective_permissions` — la vue
 * filtre déjà les `access_grants` révoqués/expirés/hors-période. Un code
 * absent de la vue = refus 403 + audit `access.denied` (best-effort).
 *
 * Mapping endpoints ↔ permissions (contrôleurs de cette feature) :
 *
 *   | Contrôleur                     | Endpoint                        | Permission             |
 *   |--------------------------------|---------------------------------|------------------------|
 *   | `accounting-categories`        | `GET`                           | `ACCOUNTING_READ`      |
 *   | `accounting-categories`        | `POST/PATCH/DELETE`             | `ACCOUNTING_WRITE`     |
 *   | `accounting-entries`           | `GET`                           | `ACCOUNTING_READ`      |
 *   | `accounting-entries`           | `POST` (draft)                  | `ACCOUNTING_WRITE`     |
 *   | `accounting-entries`           | `POST /:id/validate`            | `ACCOUNTING_VALIDATE`  |
 *   | `accounting-entries`           | `POST /:id/correct`             | `ACCOUNTING_CORRECT`   |
 *   | `accounting-entries`           | `POST /:id/cancel`              | `ACCOUNTING_CORRECT`   |
 *   | `accounting-periods`           | `GET`                           | `ACCOUNTING_READ`      |
 *   | `accounting-periods`           | `POST` (open)                   | `ACCOUNTING_WRITE`     |
 *   | `accounting-periods`           | `POST /:id/close`               | `ACCOUNTING_CLOSE_PERIOD` |
 *   | `business-parties`             | `GET`                           | `PARTIES_READ`         |
 *   | `business-parties`             | `POST/PATCH/DELETE`             | `PARTIES_WRITE`        |
 *   | `catalog-items`                | `GET`                           | `ACCOUNTING_READ` ⚠️   |
 *   | `catalog-items`                | `POST/PATCH/DELETE`             | `ACCOUNTING_WRITE` ⚠️  |
 *   | `document-sequences`           | `GET`                           | `ACCOUNTING_READ`      |
 *
 * ⚠️ **`catalog-items` — dette technique** : la seed ne définit PAS de
 *    code `catalog.*`. Les contrôleurs `catalog-items` utilisent
 *    `accounting.read`/`accounting.write` (permission « fourre-tout »
 *    de la feature). Quand le catalogue deviendra une entité
 *    cross-feature (utilisée par invoicing), ajouter `catalog.read` /
 *    `catalog.write` à la seed + migration + remplacer ici.
 *
 * ⚠️ **`documents.*` absent** — la seed définit `documents.read` /
 *    `documents.write`, mais le module `documents` est une feature
 *    séparée (Vague ultérieure). Ne pas les référencer dans ce
 *    catalogue.
 *
 * Dépend de :
 *   - `database/seeds/reference/001_reference_data.sql` (source de vérité)
 *
 * Ressources DB touchées : `permissions`, `role_permissions`, `access_grants`
 *   (via `v_user_effective_permissions` — lecture par le guard uniquement).
 *
 * Migrations d'origine : `0003_organizations_access`,
 *   `001_reference_data` (seed)
 */

/**
 * Catalogue des permissions de la feature `accounting`.
 *
 * Chaque constante est référencée par les décorateurs `@RequirePermission(...)`
 * des contrôleurs. Les valeurs DOIVENT correspondre à `permissions.code` en
 * base — vérifier via :
 *   ```bash
 *   grep "accounting\.\|parties\." \
 *     database/seeds/reference/001_reference_data.sql
 *   ```
 */
export const ACCOUNTING_PERMISSIONS = {
  // ── Comptabilité générale ──────────────────────────────────────────
  // Lecture : catégories, écritures, périodes, catalogue, séquences,
  //          dashboard
  ACCOUNTING_READ: 'accounting.read',

  // Écriture : créer/modifier brouillons, catégories, catalogue, ouvrir
  //            une période
  ACCOUNTING_WRITE: 'accounting.write',

  // Validation d'une écriture (transition draft → validated)
  ACCOUNTING_VALIDATE: 'accounting.validate',

  // Correction ou annulation d'une écriture validée
  ACCOUNTING_CORRECT: 'accounting.correct',

  // Clôture d'une période comptable (opération sensible — immuabilité
  // post-clôture ; clôt implicitement les périodes de l'exercice fiscal
  // si la période couvre un exercice complet)
  ACCOUNTING_CLOSE_PERIOD: 'accounting.close_period',

  // ── Tiers (clients + fournisseurs) ─────────────────────────────────
  // Lecture : liste + détail
  PARTIES_READ: 'parties.read',

  // Écriture : créer/modifier/archiver un tiers
  PARTIES_WRITE: 'parties.write',
} as const;

/** Union type des valeurs du catalogue. */
export type AccountingPermission =
  (typeof ACCOUNTING_PERMISSIONS)[keyof typeof ACCOUNTING_PERMISSIONS];
