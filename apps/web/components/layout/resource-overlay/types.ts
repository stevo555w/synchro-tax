/**
 * @module layout/resource-overlay/types
 *
 * @description **Contrats du système d'overlay générique** — Sheet
 * (desktop) / Drawer (mobile) réutilisable pour TOUTE route admin
 * (`/admin/reference/*`, `/admin/users/*`, `/admin/marketplace/*`, etc.).
 *
 * **Rôle** — définir les props des composants enregistrés (Details /
 * Form), la structure du registry, et les modes d'affichage dérivés
 * des query params.
 *
 * **Modèle** — chaque feature (countries, users, invoices…) fournit :
 *   1. Un composant `Details` — lecture seule, fetch par ID.
 *   2. Un composant `Form` — édition OU création.
 *   3. Une entrée dans un registry (`ResourceRegistry`).
 *
 * La route layout qui souhaite activer l'overlay déclare :
 *
 *   ```tsx
 *   // app/[locale]/(app)/admin/reference/layout.tsx
 *   <ResourceOverlay registry={referenceRegistry} basePath="/admin/reference" />
 *   ```
 *
 * **Découplage registry/overlay** — L'overlay reçoit le registry en
 * prop. Aucun import statique de `features/*` dans l'overlay lui-même
 * (bundle bloat évité). Chaque section monte son propre registry.
 *
 * ⚠️ **Loading N'EST PAS géré par l'overlay** — Les composants
 *    `Details` / `Form` gèrent leur propre état :
 *    - `useQuery().isPending` → `<LoadingState variant="centered"
 *      label={...} />`
 *    - `useQuery().isError` → `<ErrorState error={...} />`
 *    - Chargé → rendu des données.
 *    Cette séparation garantit que l'overlay reste UI pur (pas de
 *    connaissance du modèle de données).
 *
 * ⚠️ **Pas de Suspense interne** — Les query TanStack Query ne
 *    suspendent pas ; l'overlay n'a donc pas besoin de frontière
 *    interne. Le seul `<Suspense>` requis est celui du layout parent
 *    pour `useSearchParams()` (Next.js 15+).
 *
 * Dépend de :
 *   - **react** : `ComponentType`
 *
 * Utilisé par :
 *   - `components/layout/resource-overlay/resource-overlay.tsx`
 *   - `features/_/overlay/registry.tsx` (chaque section)
 */

import type { ComponentType } from 'react';

// ════════════════════════════════════════════════════════════════════════════
// MODES & PARAMS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Mode d'affichage de l'overlay — dérivé des query params :
 *   - `view`   ⟸ `?view=<id>`
 *   - `edit`   ⟸ `?edit=<id>`
 *   - `create` ⟸ `?create`
 */
export type ResourceOverlayMode = 'view' | 'edit' | 'create';

/**
 * Paramètres décodés depuis l'URL, passés à l'overlay et au registry.
 */
export interface ResourceOverlayParams {
  /** Mode d'affichage. */
  mode: ResourceOverlayMode;
  /** Nom de la ressource — segment URL juste après `basePath`. */
  resource: string;
  /** ID de la ressource (uniquement `view` / `edit`). */
  id?: string;
  /** UUID de la ressource parente pour une route imbriquée (ex. centres fiscaux). */
  parentId?: string;
  /** Vue spécialisée d'un formulaire (ex. profil, statut ou anonymisation). */
  formView?: string;
  /** Clé qualifiée quand la ressource est ouverte depuis une autre route. */
  foreignResource?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// PROPS DES COMPOSANTS ENREGISTRÉS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du composant **Details** (mode `view`).
 *
 * Le composant est responsable de :
 *   - fetch la ressource par `id` (`useXxx(id)`) ;
 *   - afficher `<LoadingState>` si `isPending` ;
 *   - afficher `<ErrorState>` si `isError` ;
 *   - rendre les informations en lecture seule ;
 *   - exposer un bouton "Modifier" qui appelle `onEdit` (optionnel).
 */
export interface ResourceDetailsProps {
  /** ID de la ressource à afficher. */
  id: string;
  /** Identifiant de la ressource parente pour les détails imbriqués. */
  parentId?: string;
  /** Callback de fermeture — retire les params URL. */
  onClose: () => void;
  /**
   * Callback "passer en mode édition" — remplace `?view=` par
   * `?edit=`. Si absent, aucun bouton "Modifier" n'est rendu.
   */
  onEdit?: (formView?: string) => void;
}

/**
 * Props du composant **Form** (mode `edit` ou `create`).
 *
 * Le composant est responsable de :
 *   - fetch la ressource en mode `edit` (`useXxx(id)`) ;
 *   - afficher `<LoadingState>` pendant le fetch initial ;
 *   - gérer l'état du formulaire (`react-hook-form` + Zod) ;
 *   - appeler la mutation `useCreateXxx` / `useUpdateXxx` ;
 *   - appeler `onSuccess` après succès (fermeture + invalidation).
 */
export interface ResourceFormProps {
  /** Mode courant : `create` (aucun ID) ou `edit` (ID requis). */
  mode: 'create' | 'edit';
  /** ID de la ressource (uniquement en mode `edit`). */
  id?: string;
  /** Identifiant de l'entité parente extrait d'une route imbriquée. */
  parentId?: string;
  /** Vue ou sous-formulaire demandé par le paramètre `form` de l'URL. */
  formView?: string;
  /** Callback succès — ferme l'overlay + invalide les queries. */
  onSuccess: () => void;
  /** Callback annulation — ferme l'overlay sans sauvegarder. */
  onCancel: () => void;
}

// ════════════════════════════════════════════════════════════════════════════
// CONFIGURATION D'UNE RESSOURCE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration d'une ressource dans le registry.
 *
 * **Titre et description — deux niveaux de personnalisation** :
 *
 *   1. **`labelKey`** (obligatoire) — clé i18n du label singulier de la
 *      ressource (`"Pays"`, `"Utilisateur"`, `"Facture"`). Utilisée
 *      pour construire les titres composites par défaut :
 *        - view   → `t('overlay.viewTitle', { resource: label })`
 *        - edit   → `t('overlay.editTitle', { resource: label })`
 *        - create → `t('overlay.createTitle', { resource: label })`
 *
 *   2. **`titles`** / **`descriptions`** (optionnels) — overrides par
 *      mode. Une string statique remplace le titre composite. Utile
 *      pour les ressources avec un titre spécifique (ex. "Détails de
 *      l'utilisateur" au lieu de "Détails · Utilisateurs").
 *
 *   **Ordre de priorité** : `titles[mode]` > composite `labelKey`.
 */
export interface ResourceConfig {
  /**
   * Clé i18n du label singulier (ex. `"admin.reference.countries.singular"`).
   * Utilisée pour composer les titres par défaut.
   */
  labelKey:
    | 'admin.reference.countries.singular'
    | 'admin.reference.currencies.singular'
    | 'admin.reference.locales.singular'
    | 'admin.reference.exchangeRates.singular'
    | 'admin.reference.identifierSchemes.singular'
    | 'admin.reference.taxAuthorities.singular'
    | 'admin.reference.taxCentres.singular'
    | 'admin.tax.obligationTypes.singular'
    | 'admin.tax.regimes.singular'
    | 'admin.tax.ruleSets.singular'
    | 'admin.tax.rules.singular'
    | 'admin.tax.ruleTestCases.singular'
    | 'admin.reference.accountingCategories.singular'
    | 'admin.reference.accountPlans.singular'
    | 'navigation.sidebar.referenceResources.ledgerAccounts.singular'
    | 'marketplace.attributes.singular'
    | 'marketplace.categories.singular'
    | 'marketplace.productTypes.singular'
    | 'admin.accessControl.resources.permissions.singular'
    | 'admin.accessControl.resources.roles.singular'
    | 'admin.accessControl.resources.grants.singular'
    | 'auth.platformUsers.table.singular'
    | 'auth.userAdministration.sessions.singular'
    | 'auth.userAdministration.consents.singular'
    | 'admin.organizationAudits.organizations.singular'
    | 'admin.organizationAudits.authorities.title'
    | 'admin.organizationAudits.identifiers.title'
    | 'admin.organizationAudits.memberships.title'
    | 'admin.organizationAudits.invitations.title'
    | 'admin.organizationAudits.fiscalYears.title'
    | 'admin.organizationAudits.verifications.title'
    | 'admin.organizationAudits.grants.title';

  /**
   * Overrides de titre par mode. Optionnel — si absent, titre
   * composite avec `labelKey`.
   */
  titles?: Partial<Record<ResourceOverlayMode, string>>;

  /**
   * Overrides de description par mode. Optionnel — si absent,
   * aucune description. L'identifiant des modes `view` et `edit`
   * est affiché séparément dans l'en-tête.
   */
  descriptions?: Partial<Record<ResourceOverlayMode, string>>;

  /** Composant Details (mode `view`), absent tant que la feature n'est pas branchée. */
  Details?: ComponentType<ResourceDetailsProps>;

  /** Composant Form (mode `edit` / `create`), absent tant que la feature n'est pas branchée. */
  Form?: ComponentType<ResourceFormProps>;

  /** Désactive explicitement la création quand la ressource ne l'autorise pas. */
  allowCreate?: boolean;
}

/**
 * Map `resource name → ResourceConfig`.
 *
 * Le nom de la ressource DOIT correspondre au segment URL juste après
 * `basePath`. Exemple avec `basePath="/admin/reference"` :
 *   - `/admin/reference/countries` → clé `"countries"`
 *   - `/admin/reference/exchange-rates` → clé `"exchange-rates"`
 */
export type ResourceRegistry = Record<string, ResourceConfig>;

// ════════════════════════════════════════════════════════════════════════════
// PROPS DU COMPOSANT OVERLAY
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du composant `<ResourceOverlay>`.
 */
export interface ResourceOverlayProps {
  /**
   * Registry de la section courante.
   *
   * Chaque section (`reference`, `users`, `marketplace`…) fournit son
   * propre registry. Permet d'isoler les bundles et d'éviter les
   * imports statiques inter-features.
   */
  registry: ResourceRegistry;

  /**
   * Préfixe de route. L'overlay extrait `resource` du pathname en
   * retirant ce préfixe :
   *   - `basePath="/admin/reference"`
   *   - `pathname="/admin/reference/countries"`
   *   - → `resource="countries"`
   *
   * ⚠️ **Doit être locale-free** — `usePathname()` de
   *    `@/i18n/navigation` retire déjà la locale. Ne PAS inclure
   *    `/fr/` ou `/en/` dans `basePath`.
   */
  basePath: string;

  /**
   * Ressource utilisée lorsque le pathname correspond exactement à
   * `basePath`. Utile aux routes dont le segment ressource est déjà le
   * dernier segment du chemin (ex. `/admin/users`).
   */
  resourceAtBasePath?: string;

  /**
   * Identifiant du parent lorsque le chemin de base identifie déjà la
   * ressource imbriquée (ex. sessions d'un utilisateur).
   */
  parentIdAtBasePath?: string;

  /**
   * Ne résout que les ressources explicites, sans traiter un segment inconnu
   * comme une ressource ni interpréter une ressource parente sur une route
   * imbriquée. À utiliser sur les layouts racines qui partagent leur préfixe
   * avec des layouts enfants.
   */
  strictResourceMatch?: boolean;

  /**
   * Paramètre URL qui choisit explicitement une ressource étrangère.
   * Les overlays locaux ignorent ce paramètre; un overlay transversal le
   * déclare pour résoudre la cible sans modifier la route courante.
   */
  resourceParam?: string;
}
