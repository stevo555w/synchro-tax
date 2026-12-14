/**
 * @module features/accounting/categories/table/types
 *
 * @description Contrats typés de la table d'administration des **catégories
 * comptables** (`accounting_categories`) — vue **bi-portée** :
 *
 *   - **`organization`** — un org admin consulte les catégories système
 *     partagées et celles de son organisation
 *     (`GET /v1/accounting/categories`). Les filtres métier sont
 *     disponibles, mais pas `organizationId`.
 *   - **`platform`** — un admin plateforme gère les catégories
 *     **SYSTÈME** partagées + les catégories de N'IMPORTE QUELLE
 *     organisation (`GET /v1/platform/accounting/categories`).
 *     Tous les filtres sont disponibles.
 *
 * **Fusion** — ce module reprend l'intégralité de la version
 * `reference/accounting-categories/table/types` (portée plateforme seule)
 * ET de la version `accounting/categories/table/types` (bi-portée). Tous
 * les symboles exportés par l'une ou l'autre sont conservés (avec alias
 * courts `Category*` ET longs `AccountingCategory*`). Aucun code
 * consommateur existant ne casse.
 *
 * ════════════════════════════════════════════════════════════════════════
 * DÉCISIONS DE MODÉLISATION
 * ════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ **Aucun UUID brut affiché** — la colonne « Organisation » résout
 *    `organizationId` via `organizationName` (fourni par l'API
 *    plateforme) ET un lien vers la fiche détail
 *    (`/admin/organizations/:id`). Fallback sur `usePlatformOrganization`
 *    si `organizationName` est absent. Pas d'UUID nu visible.
 *
 * ⚠️ **`kind` immuable** — `income` ou `expense`, jamais modifiable après
 *    création (casserait la sémantique des écritures comptables passées).
 *    Le formulaire `<CategoryForm>` masque le champ en mode édition.
 *
 * ⚠️ **`code` immuable** — référence stable utilisée par les seeds, les
 *    tests backend, les exports comptables et les payloads de webhooks.
 *
 * ⚠️ **`isActive` — type `'true' | 'false'` (string)** — choix délibéré
 *    pour éviter une couche de conversion dans le consumer. C'est la
 *    forme attendue par les hooks
 *    (`useAccountingCategories` / `usePlatformAccountingCategories`)
 *    qui passent la query directement à `accountingApi.*.list()`.
 *    La facette `<FacetedFilter>` émet déjà des `'true' | 'false'` en
 *    interne.
 *
 * ⚠️ **`scope` — prop, PAS filtre** — la portée de la vue est un choix
 *    structurel (qui décide quelles colonnes sont affichées et quels
 *    hooks sont utilisés). Elle est donc portée par
 *    `AccountingCategoriesTableProps.scope`, PAS par
 *    `AccountingCategoriesTableQuery`. Le filtre `scopeKind` reste dans
 *    la query — il filtre les LIGNES (system vs org), pas la vue.
 *
 * ⚠️ **`isSystem` détermine les actions selon la portée** — les
 *    catégories système ne sont jamais modifiables ni supprimables dans
 *    la vue organisationnelle. En vue plateforme, leur suppression
 *    reste masquée; la plateforme peut toutefois les modifier. La table
 *    filtre les actions selon `scope` et `isSystem`.
 *
 * ════════════════════════════════════════════════════════════════════════
 *
 * Dépend de :
 *   - `@workspace/contracts` (`AccountingCategoryResponse`,
 *     `PlatformAccountingCategoriesControllerListQuery`)
 *
 * Utilisé par :
 *   - `features/accounting/categories/table/columns.tsx`
 *   - `features/accounting/categories/table/table.tsx`
 *   - `features/accounting/categories/details.tsx`
 *   - `features/accounting/categories/form.tsx`
 *   - `app/[locale]/(app)/o/[organizationId]/accounting/categories/page.tsx`
 *   - `app/[locale]/(app)/admin/accounting/categories/page.tsx`
 *
 * Migrations d'origine :
 *   - `0004_accounting` (accounting_categories)
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening` (RLS)
 *   - `0046_accounting_category_posting_config` (config comptable)
 */

import type {
  AccountingCategoryResponse,
  PlatformAccountingCategoriesControllerListQuery,
} from '@workspace/contracts';

// ════════════════════════════════════════════════════════════════════════════
// PORTÉE DE LA VUE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Portée de la vue catégories comptables.
 *
 * - **`organization`** — l'org admin consulte les catégories système
 *   partagées et celles de son organisation. La colonne `scope` et sa
 *   facette restent disponibles ; la colonne `organization` est masquée.
 * - **`platform`** — l'admin plateforme gère les catégories système
 *   partagées + celles de toutes les organisations. Toutes les
 *   colonnes et facettes sont disponibles.
 *
 * ⚠️ **Différente de `AccountingCategoryScopeKind`** — cette dernière
 *    décrit la portée EFFECTIVE d'une ligne (system vs org), pas la
 *    portée de la VUE.
 */
export type CategoryScope = 'organization' | 'platform';

// ════════════════════════════════════════════════════════════════════════════
// ALIAS DTO — NATURE (kind)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Nature métier d'une catégorie comptable.
 *
 * La palette du badge dépend du type de grand livre associé; en son
 * absence, income utilise le vert et expense le rouge.
 *
 * Alias de `AccountingCategoryResponse['kind']` — un ajout côté backend
 * propage automatiquement le type.
 */
export type AccountingCategoryKind = AccountingCategoryResponse['kind'];

/** Alias court de `AccountingCategoryKind`. */
export type CategoryKind = AccountingCategoryKind;

/**
 * Type du `ledgerKind` d'une catégorie — `asset`, `liability`,
 * `equity`, `income`, `expense`, ou `null` (non configuré).
 *
 * Alias de `NonNullable<AccountingCategoryResponse['ledgerKind']>` —
 * utile pour construire le `<Select>` du formulaire sans importer
 * `LedgerAccountKind` depuis `@workspace/contracts` directement.
 */
export type CategoryLedgerKind = NonNullable<AccountingCategoryResponse['ledgerKind']>;

// ════════════════════════════════════════════════════════════════════════════
// ALIAS DTO — PORTÉE EFFECTIVE (scopeKind)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Portée effective d'une catégorie (système partagée vs propre à une
 * org).
 *
 * ⚠️ **Dérivée de `isSystem`** — les catégories système ont
 *    `organizationId = null`. Les catégories org ont
 *    `organizationId != null`.
 */
export type AccountingCategoryScopeKind = 'system' | 'organization';

/** Alias court de `AccountingCategoryScopeKind`. */
export type CategoryScopeKind = AccountingCategoryScopeKind;

// ════════════════════════════════════════════════════════════════════════════
// LIGNE DE LA TABLE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ligne du tableau catégories comptables.
 *
 * Alias direct du DTO OpenAPI `AccountingCategoryResponse` — tous les
 * champs sont accessibles :
 *   - `id`, `organizationId`, `isSystem` ;
 *   - `organizationName` (fourni par l'API plateforme, `null` côté org) ;
 *   - `kind`, `code`, `label`, `description` ;
 *   - `defaultAccountNumber`, `accountClass`,
 *     `counterpartyAccountNumber`, `ledgerKind` ;
 *   - `isActive`, `createdAt`.
 */
export type AccountingCategoryRow = AccountingCategoryResponse;

/** Alias court de `AccountingCategoryRow`. */
export type CategoryRow = AccountingCategoryRow;

// ════════════════════════════════════════════════════════════════════════════
// QUERY DE LA TABLE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Query contrôlée de la table catégories comptables.
 *
 * **Base** — `Omit` du query OpenAPI plateforme (sur-ensemble du query
 * org) pour :
 *   - rester aligné sur les évolutions OpenAPI (champs ajoutés
 *     automatiquement) ;
 *   - hériter de `limit` et `cursor` correctement typés.
 *
 * **Overrides** — 3 champs resserrés pour l'ergonomie UI :
 *   - `kind` — union stricte `'income' | 'expense'` (au lieu de `string`
 *     parfois généré).
 *   - `scopeKind` — union stricte `'system' | 'organization'`.
 *   - `isActive` — conservé en `'true' | 'false'` (string) pour éviter
 *     une couche de conversion. La facette UI émet déjà cette forme.
 *   - `ledgerKind` — union issue du DTO de réponse pour valider la facette.
 *
 * ⚠️ **Champ platform-only** — `organizationId` est ignoré en portée
 *    `organization`. Le filtre `scopeKind` est pris en charge dans les
 *    deux portées.
 */
export type AccountingCategoriesTableQuery = Omit<
  PlatformAccountingCategoriesControllerListQuery,
  'kind' | 'scopeKind' | 'isActive' | 'ledgerKind'
> & {
  /** Filtre nature — `income` (recette) ou `expense` (dépense). */
  kind?: AccountingCategoryKind;
  /** Filtre portée — `system` ou `organization`. **Platform uniquement.** */
  scopeKind?: AccountingCategoryScopeKind;
  /**
   * Filtre statut — `'true'` = actives seulement, `'false'` =
   * désactivées seulement, absent = toutes.
   *
   * ⚠️ Type `string` (pas `boolean`) — c'est la forme attendue par les
   *    hooks et l'API HTTP.
   */
  isActive?: 'true' | 'false';
  /** Filtre sur la classe comptable (1–8). */
  accountClass?: number;
  /** Filtre sur le type de compte du grand livre. */
  ledgerKind?: CategoryLedgerKind;
};

// ════════════════════════════════════════════════════════════════════════════
// ACTIONS DE LIGNE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks du menu contextuel d'une ligne catégorie.
 *
 * ⚠️ **Suppression masquée pour les catégories système** — le composant
 *    `<DataTableRowActions>` filtre `onDelete` selon `row.isSystem` :
 *    les catégories système ne sont jamais supprimables (elles sont
 *    gérées par seed plateforme). Le consumer n'a PAS à conditionner
 *    le callback — la table s'en charge.
 *
 * ⚠️ **Suppression NON forcée** — le backend refuse (409) si la
 *    catégorie est référencée par au moins une écriture comptable
 *    (`accounting_entries_category_id_organization_id_fkey`, NO ACTION).
 *    Le dialog de confirmation doit afficher un message clair sur cette
 *    contrainte.
 */
export interface AccountingCategoryRowActions {
  /** Ouvre la fiche détail (`?view=<id>`). */
  onViewDetails?: (category: AccountingCategoryRow) => void;
  /** Ouvre l'édition (`?edit=<id>`). */
  onEdit?: (category: AccountingCategoryRow) => void;
  /**
   * Ouvre la confirmation de suppression.
   *
   * ⚠️ **Hard delete** — refusé si référencée (409). Préférer
   *    `isActive: false` (soft-disable) pour retirer une catégorie
   *    d'usage sans casser les écritures historiques.
   */
  onDelete?: (category: AccountingCategoryRow) => void;
}

/** Alias court de `AccountingCategoryRowActions`. */
export type CategoryRowActions = AccountingCategoryRowActions;

// ════════════════════════════════════════════════════════════════════════════
// CONFIGURATION COLONNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Identifiants des colonnes de la table catégories comptables.
 *
 * Utilisé par `hiddenColumns` (masquage initial) et le column selector
 * (masquage dynamique côté utilisateur via `<DataTable>`).
 *
 * ⚠️ **Portée `organization`** — la colonne `organization` est
 *    TOUJOURS masquée, indépendamment de `hiddenColumns` (voir
 *    `getCategoriesInitialColumnVisibility` dans `columns.tsx`).
 */
export type AccountingCategoryColumnId =
  | 'label'
  | 'code'
  | 'kind'
  | 'defaultAccountNumber'
  | 'accountClass'
  | 'counterpartyAccountNumber'
  | 'ledgerKind'
  | 'description'
  | 'scope'
  | 'organization'
  | 'isActive'
  | 'createdAt'
  | 'actions';

/** Alias court de `AccountingCategoryColumnId`. */
export type CategoryColumnId = AccountingCategoryColumnId;

/**
 * Configuration d'inclusion/exclusion des colonnes.
 *
 * ⚠️ **Colonne platform-only** — `showOrganization` n'a d'effet qu'en
 *    portée `platform`. En portée `organization`, cette colonne est
 *    TOUJOURS masquée. `showScope` s'applique aux deux portées.
 *
 * ⚠️ **Valeurs par défaut** — tous les flags à `true` (colonne
 *    visible). Passer `false` pour exclure. Les flags platform-only
 *    sont ignorés en mode org.
 */
export interface AccountingCategoryColumnConfig {
  /** Inclure le code technique, dans une colonne distincte du libellé. */
  showCode?: boolean;
  /** Inclure la colonne « Nature » (icône et couleur selon le type comptable). */
  showKind?: boolean;
  /** Inclure le numéro de compte d'imputation par défaut. */
  showDefaultAccountNumber?: boolean;
  /** Inclure la classe du compte par défaut. */
  showAccountClass?: boolean;
  /** Inclure le numéro de compte de contrepartie. */
  showCounterpartyAccountNumber?: boolean;
  /** Inclure la nature du compte de grand livre. */
  showLedgerKind?: boolean;
  /** Inclure la description de la catégorie. */
  showDescription?: boolean;
  /** Inclure la colonne « Portée » (system / organization). **Platform only.** */
  showScope?: boolean;
  /** Inclure la colonne « Organisation » (nom + lien). **Platform only.** */
  showOrganization?: boolean;
  /** Inclure la colonne « Statut » (actif / désactivé). */
  showStatus?: boolean;
  /** Inclure la colonne « Créé le » (date localisée). */
  showCreatedAt?: boolean;
  /** Inclure le menu d'actions (voir / éditer / supprimer). */
  showActions?: boolean;
}

/** Alias court de `AccountingCategoryColumnConfig`. */
export type CategoryColumnConfig = AccountingCategoryColumnConfig;

// ════════════════════════════════════════════════════════════════════════════
// PROPS DE LA TABLE
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du composant `<AccountingCategoriesTable>`.
 *
 * **Prop-driven** — la table ne fait AUCUN fetch. Le consumer (page)
 * charge les données via `useAccountingCategories` (org) ou
 * `usePlatformAccountingCategories` (platform) et passe `data` +
 * `query` + `nextCursor` + `onQueryChange`.
 *
 * La table gère uniquement l'UI :
 *   - debounce de recherche (350ms) ;
 *   - facettes (`kind`, `isActive`, `accountClass`, `ledgerKind` et
 *     `scopeKind`) ;
 *   - pagination curseur (historique keyset) ;
 *   - column selector (TanStack natif) ;
 *   - état vide (recherche vs liste initiale).
 *
 * ⚠️ **`scope` requis** — conditionne :
 *    - la colonne `organization` réservée à la plateforme ;
 *    - les colonnes et facettes adaptées à chaque portée ;
 *    - les actions contextuelles (édition et suppression des catégories
 *      système masquées en vue organisationnelle).
 *
 * ⚠️ **`data` et `nextCursor` lus depuis le hook** — le parent passe
 *    `hook.data?.items ?? []` et `hook.data?.nextCursor ?? null`.
 *    Une absence de `nextCursor` indique la dernière page (pagination
 *    keyset sans total artificiel).
 *
 * ⚠️ **`emptyTitle` / `emptyDescription`** — si omis, la table utilise
 *    les clés i18n par défaut (`admin.accounting.categories.table.*`).
 *    Quand `query.q` est défini, une clé dédiée
 *    `emptySearchTitle` / `emptySearchDescription` prend le dessus
 *    automatiquement.
 */
export interface AccountingCategoriesTableProps {
  /**
   * Portée de la vue. Conditionne :
   *   - la colonne `organization` réservée à la plateforme ;
   *   - la portée de catégorie (`scopeKind`) et ses facettes ;
   *   - les actions contextuelles (catégories système en lecture seule
   *     dans la vue organisationnelle).
   */
  scope: CategoryScope;

  /** Lignes de la page courante, déjà chargées par le parent. */
  data: AccountingCategoryRow[];

  /** Filtres et curseur actuellement utilisés pour charger `data`. */
  query: AccountingCategoriesTableQuery;

  /**
   * Curseur opaque de la page suivante retourné par l'API.
   * `null` indique qu'il n'y a pas de page suivante.
   */
  nextCursor: string | null;

  /** Affiche l'état de chargement à la place des lignes. */
  isLoading?: boolean;

  /**
   * Callback obligatoire — relaie la nouvelle query au parent qui
   * déclenche le refetch via le hook. La table réinitialise son
   * historique de curseurs quand `filterKey` change.
   */
  onQueryChange: (query: AccountingCategoriesTableQuery) => void;

  /** Actions du menu contextuel (voir / éditer / supprimer). */
  actions?: AccountingCategoryRowActions;

  /** Configuration d'inclusion/exclusion des colonnes. */
  columnConfig?: AccountingCategoryColumnConfig;

  /**
   * Colonnes masquées initialement (activables via le column selector).
   *
   * ⚠️ En portée `organization`, la colonne `organization` est masquée
   *    indépendamment de cette prop.
   */
  hiddenColumns?: AccountingCategoryColumnId[];

  /** Ouvre le formulaire de création (`?create`). */

  /** Callback facultatif exécuté au clic sur une ligne. */
  onRowClick?: (category: AccountingCategoryRow) => void;

  /** Classe CSS additionnelle appliquée au wrapper. */
  className?: string;

  /**
   * Titre personnalisé de l'état sans résultat.
   * ⚠️ Surchargé par `emptySearchTitle` quand `query.q` est défini.
   */
  emptyTitle?: string;

  /**
   * Description personnalisée de l'état sans résultat.
   * ⚠️ Surchargée par `emptySearchDescription` quand `query.q` est défini.
   */
  emptyDescription?: string;

  /** Nombre de lignes du squelette pendant le chargement (défaut 8). */
  skeletonRows?: number;
}

/** Alias court de `AccountingCategoriesTableProps`. */
export type CategoriesTableProps = AccountingCategoriesTableProps;

// ════════════════════════════════════════════════════════════════════════════
// PRÉDICATS DE TYPE (narrowing pour facettes et URL params)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Prédicat — vérifie qu'une valeur est un `AccountingCategoryKind` valide.
 *
 * Utilisé par `table.tsx` pour narrow les valeurs de facette (émises en
 * `string | undefined` par `<FacetedFilter>`) et par les pages pour
 * parser les `searchParams` URL.
 *
 * @example
 *   ```ts
 *   const kind = sp.get('kind') ?? undefined;
 *   if (isAccountingCategoryKind(kind)) query.kind = kind;
 *   ```
 */
export function isAccountingCategoryKind(
  value: string | undefined | null,
): value is AccountingCategoryKind {
  return value === 'income' || value === 'expense';
}

/**
 * Prédicat — vérifie qu'une valeur est un
 * `AccountingCategoryScopeKind` valide (`system` | `organization`).
 */
export function isAccountingCategoryScopeKind(
  value: string | undefined | null,
): value is AccountingCategoryScopeKind {
  return value === 'system' || value === 'organization';
}

/**
 * Prédicat — vérifie qu'une valeur est un type de compte du grand livre
 * pris en charge par les catégories comptables.
 */
export function isAccountingCategoryLedgerKind(
  value: string | undefined | null,
): value is CategoryLedgerKind {
  return (
    value === 'asset' ||
    value === 'liability' ||
    value === 'equity' ||
    value === 'income' ||
    value === 'expense' ||
    value === 'other'
  );
}

/**
 * Prédicat — vérifie qu'une valeur est un `CategoryScope` valide
 * (`organization` | `platform`).
 *
 * Utile pour parser le segment d'URL ou un prop dynamique.
 */
export function isCategoryScope(value: unknown): value is CategoryScope {
  return value === 'organization' || value === 'platform';
}
