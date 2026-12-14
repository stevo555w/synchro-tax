/**
 * @module reference/tax-authorities/table/types
 * @description Types partagés de la table d'administration des
 * **administrations fiscales** (`tax_authorities`).
 *
 * **Relation avec les contrats** — les types de réponse, de requête
 * et de mise à jour viennent de `@workspace/contracts` (OpenAPI). Ce
 * fichier définit localement le vocabulaire UI du `kind` et ajoute :
 *   - le type row consommé par la table (réponse avec `kind` resserré),
 *   - les **options de colonnes** (visibilité par colonne, variante
 *     simple/editable),
 *   - les **callbacks d'actions** (view/edit/delete),
 *   - les props de la **table prop-driven** (mêmes conventions que
 *     `CountriesTable` / `CurrenciesTable`),
 *   - le type `TaxAuthoritiesTableQuery`, alias du query OpenAPI incluant
 *     la recherche serveur `q`.
 *
 * ⚠️ **`kind` — union fermée locale à la table** — les options UI et
 *    le type `TaxAuthorityKind` sont définis ici, pas dans
 *    `@workspace/contracts`. Les 5 valeurs
 *    (`tax` / `customs` / `social_security` / `treasury` / `other`)
 *    sont alignées sur le CHECK PostgreSQL. Ajouter une valeur =
 *    migration + mise à jour de cette union.
 *
 * ⚠️ **`logoUrl` — éditable dans sa propre colonne** — le logo reste
 *    visible dans l'avatar du nom et son URL peut être modifiée inline.
 *
 * ⚠️ **`countryCode` et `code` éditables** — le backend valide le pays
 *    référencé et l’unicité globale du code avant la mise à jour.
 */

import type {
  TaxAuthoritiesControllerListQuery,
  TaxAuthorityResponse,
  TaxAuthorityResponseKind,
  UpdateTaxAuthorityRequest,
} from '@workspace/contracts';

import type { CursorState } from '@/components/tables/types';

// ════════════════════════════════════════════════════════════════════════════
// ROW
// ════════════════════════════════════════════════════════════════════════════

/**
 * Valeurs autorisées du type d’administration fiscale.
 *
 * Cette liste appartient au module de table frontend et n’est pas
 * importée des contrats générés. Elle doit rester synchronisée avec le
 * CHECK `tax_authorities_kind_check` et `TAX_AUTHORITY_KINDS` du DTO API.
 */
export const TAX_AUTHORITY_KINDS = [
  'tax',
  'customs',
  'social_security',
  'treasury',
  'other',
] as const;

/** Union fermée des types d’administration affichés par la table. */
export type TaxAuthorityKind = TaxAuthorityResponseKind;

/**
 * Row de la table dérivée du contrat API, avec `kind` resserré au
 * vocabulaire UI déclaré dans ce module.
 *
 * Champs exposés (rappel contrat) :
 *   - `id`           : UUID PK
 *   - `countryCode`  : ISO 3166-1 alpha-2
 *   - `code`         : code technique snake_case unique global
 *   - `name`         : libellé officiel
 *   - `kind`         : `tax` | `customs` | `social_security` | `treasury` | `other`
 *   - `logoUrl`      : URL HTTPS | null
 *   - `websiteUrl`   : URL HTTPS | null
 *   - `createdAt`    : ISO 8601
 */
export type TaxAuthorityRow = Omit<TaxAuthorityResponse, 'kind'> & {
  kind: TaxAuthorityKind;
};

// ════════════════════════════════════════════════════════════════════════════
// QUERY
// ════════════════════════════════════════════════════════════════════════════

/**
 * Query de la table, incluant la recherche serveur `q` documentée
 * dans le contrat OpenAPI généré.
 *
 * Le spread `{ ...query }` passé à `referenceKeys.taxAuthorities.list`
 * capture automatiquement `q` ⇒ clé cache et hooks déjà compatibles.
 */
export type TaxAuthoritiesTableQuery = TaxAuthoritiesControllerListQuery;

// ════════════════════════════════════════════════════════════════════════════
// ACTIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks d'actions de ligne.
 *
 * ⚠️ **`onDelete` peut renvoyer `void | Promise<void>`** — la
 *    confirmation de suppression est gérée par le parent (dialog
 *    `AlertDialog`). La table ne fait que transmettre.
 */
export interface TaxAuthorityRowActions {
  /** Ouvre la route détail `/admin/reference/tax-authorities/{id}`. */
  onViewDetails?: (taxAuthority: TaxAuthorityRow) => void;
  /** Ouvre la liste des centres rattachés à l’administration. */
  onViewCentres?: (taxAuthority: TaxAuthorityRow) => void;
  /** Ouvre le dialog d'édition. */
  onEdit?: (taxAuthority: TaxAuthorityRow) => void;
  /** Ouvre la confirmation de suppression (hard DELETE, FK bloquante ⇒ 409). */
  onDelete?: (taxAuthority: TaxAuthorityRow) => void | Promise<void>;
}

// ════════════════════════════════════════════════════════════════════════════
// COLONNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration de visibilité des colonnes.
 *
 * Chaque flag à `false` retire la colonne. Défaut = toutes visibles.
 * `name` et `actions` ne sont **pas** désactivables via ce flag :
 *   - `name` est la colonne pivot (avatar + nom + lien).
 *   - `actions` dépend de la présence de `actions` ET d'au moins un
 *     callback — pas d'un flag de config.
 */
export interface TaxAuthorityColumnConfig {
  showCode?: boolean;
  showCountryCode?: boolean;
  showKind?: boolean;
  showCreatedAt?: boolean;
  showActions?: boolean;
}

/**
 * Options du hook `useTaxAuthorityColumns`.
 *
 * Deux variantes :
 *   - `'simple'` (défaut) — toutes colonnes en lecture seule. Badges
 *     via `createBadgeColumn`, codes via `createCodeColumn`, date
 *     formatée.
 *   - `'editable'` — `name`, `logoUrl`, `websiteUrl` (via `name`
 *     secondary), `kind`, `code` et `countryCode` deviennent éditables
 *     inline. `createdAt` reste en lecture seule.
 */
export interface TaxAuthorityColumnsOptions {
  actions?: TaxAuthorityRowActions;
  variant?: 'simple' | 'editable';
  /**
   * Callback de sauvegarde inline. **Requis** pour activer la
   * variante `'editable'` — sinon la table bascule silencieusement
   * en lecture seule (aucun crash).
   */
  onUpdateTaxAuthority?: (
    taxAuthority: TaxAuthorityRow,
    body: UpdateTaxAuthorityRequest,
  ) => Promise<void>;
  columnConfig?: TaxAuthorityColumnConfig;
}

// ════════════════════════════════════════════════════════════════════════════
// TABLE (prop-driven)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props de `<TaxAuthoritiesTable>`.
 *
 * **Contrat parent → enfant** (identique à `CountriesTable`) :
 *   - Le parent possède la **source de vérité `query`** (state) et la
 *     passe en prop. La table émet des **intentions**
 *     (`onQueryChange`) — elle ne mute jamais `query` localement.
 *   - Le parent possède les mutations (`useUpdateTaxAuthority`,
 *     `useDeleteTaxAuthority`) et les expose via `actions` /
 *     `onUpdateTaxAuthority`.
 *   - La table ne fetch **pas** elle-même — elle reçoit `data`,
 *     `nextCursor`, `isLoading`.
 *
 * **State interne à la table** (NON exposé) :
 *   - `searchValue` (fallback local, débouncé vers `query.q` lorsque
 *     la liste parente ne fournit pas de recherche contrôlée).
 *   - `cursorState` (pile keyset pour prev sans re-fetch).
 *   - `queryRef` (miroir pour identité stable de `emitQueryChange`).
 */
export interface TaxAuthoritiesTableProps {
  /** Page courante de rows. */
  data: TaxAuthorityRow[];
  /** Query active (source de vérité = parent). */
  query: TaxAuthoritiesTableQuery;
  /** Curseur de la page suivante, `null` sur la dernière. */
  nextCursor: string | null;
  /** Fetch en cours — désactive la toolbar et les rows. */
  isLoading?: boolean;
  /** Index curseur contrôlé par la liste parente; sinon, pagination interne. */
  pageIndex?: number;
  /** Navigation contrôlée par la liste parente pour partager l’historique des curseurs. */
  onPageChange?: (pageIndex: number) => void;
  /** Changement contrôlé de taille de page. */
  onPageSizeChange?: (limit: number) => void;
  /** Recherche contrôlée par la liste afin de conserver sa valeur au changement de vue. */
  searchValue?: string;
  /** Émet la recherche quand le champ du tableau est contrôlé par la liste. */
  onSearchChange?: (value: string) => void;
  /** Change la query (recherche, filtre, limite, curseur). */
  onQueryChange: (query: TaxAuthoritiesTableQuery) => void;
  /** Masque le filtre pays lorsqu’une page est déjà scoppée à un pays. */
  showCountryFilter?: boolean;

  /** Actions de ligne (view / edit / delete). */
  actions?: TaxAuthorityRowActions;
  /** Ouvre le dialog de création (bouton toolbar). Absent ⇒ pas de bouton. */
  /** Clic sur une row (hors bouton d'action) — navigation route détail. */
  onRowClick?: (taxAuthority: TaxAuthorityRow) => void;
  /** Active l'édition inline sur `name`, `logoUrl`, `websiteUrl` et `kind`. */
  onUpdateTaxAuthority?: (
    taxAuthority: TaxAuthorityRow,
    body: UpdateTaxAuthorityRequest,
  ) => Promise<void>;

  /** Visibilité par colonne. */
  columnConfig?: TaxAuthorityColumnConfig;

  className?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyMessage?: string;
  skeletonRows?: number;
}

/**
 * State de pagination keyset (ré-exporté pour clarté des consommateurs
 * qui veulent typer un `useState<CursorState>` en local).
 */
export type { CursorState };
