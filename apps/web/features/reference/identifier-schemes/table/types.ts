/**
 * @module reference/identifier-schemes/table/types
 * @description Types partagés de la table d'administration des
 * **schémas d'identifiant** (`identifier_schemes` — NIU, RCCM, CNI,
 * sécurité sociale, autres).
 *
 * **Relation avec les contrats** — les types de réponse, de requête
 * et de mise à jour viennent de `@workspace/contracts` (générés depuis
 * OpenAPI par le script `resources.ts`). Ce fichier ajoute :
 *   - le **vocabulaire UI du `kind`** (union fermée locale à la table,
 *     alignée sur `identifier_schemes_kind_check`),
 *   - le type row avec `kind` resserré,
 *   - les **options de colonnes** (visibilité + variante),
 *   - les **callbacks d'actions** (view/edit/delete),
 *   - les props de la **table prop-driven**.
 *
 * ⚠️ **`kind` — union fermée locale** — comme dans `tax-authorities/types.ts`,
 *    l'union `IdentifierSchemeKind` est définie ICI, pas dans
 *    `@workspace/contracts`. Le contrat expose `kind: string` (OpenAPI
 *    n'a pas d'`enum` typée exportée côté TS), et on resserre via
 *    `Omit<IdentifierSchemeResponse, 'kind'> & { kind: IdentifierSchemeKind }`.
 *    Ajouter une valeur = migration CHECK + mise à jour de cette union.
 *
 * ⚠️ **`code` ET `countryCode` sont IMMUABLES** — la PK est `code`
 *    (pas d'UUID, c'est la clé technique elle-même). `countryCode` ne
 *    peut pas être modifié après création (le backend le rejette via
 *    `.strict()` de `UpdateIdentifierSchemeSchema`). Les deux restent
 *    en lecture seule dans la table, jamais en édition inline.
 *
 * ⚠️ **`formatRegex` / `formatConfirmed` — invariant strict** —
 *    CHECK DB `identifier_schemes_regex_needs_confirmation` :
 *      - `formatRegex != null` ⟹ `formatConfirmed = true` ;
 *      - `formatConfirmed = false` ⟹ `formatRegex = null`.
 *    Ces deux champs sont **éditables uniquement dans le dialog**
 *    (jamais inline) — la cohérence des deux champs dans un même
 *    patch ne peut pas être garantie par une cellule unique. Colonne
 *    `format` en lecture seule.
 *
 * ⚠️ **`isEnabled` — formulaire complet uniquement** — les changements
 *    d'activation ne sont pas déclenchés directement par un toggle ou un
 *    menu d'action dans la table.
 *
 * ⚠️ **Pagination keyset sur `code ASC`** (pas `createdAt`) — cette
 *    table n'a ni `created_at` ni `id`. Le curseur est le dernier
 *    `code` de la page précédente.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`IdentifierSchemeResponse`,
 *     `IdentifierSchemesControllerListQuery`, `UpdateIdentifierSchemeRequest`)
 *   - `@/components/tables/types` (`CursorState`)
 */

import type {
  IdentifierSchemesControllerListQuery,
  IdentifierSchemeResponse,
  IdentifierSchemeResponseKind,
  UpdateIdentifierSchemeRequest,
} from '@workspace/contracts';

import type { CursorState } from '@/components/tables/types';

// ════════════════════════════════════════════════════════════════════════════
// VOCABULAIRE `kind`
// ════════════════════════════════════════════════════════════════════════════

/**
 * Union fermée des types d'identifiant.
 *
 * Alignée sur `identifier_schemes_kind_check` (CHECK SQL) et sur
 * `IDENTIFIER_SCHEME_KINDS` du DTO backend. Toute évolution nécessite :
 *   1. une migration SQL (`ALTER TABLE identifier_schemes DROP/ADD CONSTRAINT`) ;
 *   2. une mise à jour de cette union ;
 *   3. une mise à jour de `IDENTIFIER_SCHEME_KINDS` dans le DTO API.
 */
export const IDENTIFIER_SCHEME_KINDS = [
  'tax_id',
  'company_registry',
  'national_id',
  'social_security',
  'other',
] as const;

/** Union fermée des types d'identifiant affichés par la table. */
export type IdentifierSchemeKind = IdentifierSchemeResponseKind;

// ════════════════════════════════════════════════════════════════════════════
// ROW
// ════════════════════════════════════════════════════════════════════════════

/**
 * Row de la table dérivée du contrat API, avec `kind` resserré.
 *
 * Champs exposés (rappel contrat) :
 *   - `code`           : PK, snake_case, unique global
 *   - `countryCode`    : ISO 3166-1 alpha-2, `null` pour schéma global
 *   - `kind`           : `tax_id` | `company_registry` | `national_id` | `social_security` | `other`
 *   - `label`          : libellé affiché
 *   - `exampleValue`   : valeur fictive illustrant le format
 *   - `formatRegex`    : regex de validation, `null` si non défini
 *   - `formatConfirmed`: format confirmé (invariant avec `formatRegex`)
 *   - `isEnabled`      : schéma activé
 */
export type IdentifierSchemeRow = Omit<IdentifierSchemeResponse, 'kind'> & {
  kind: IdentifierSchemeKind;
};

// ════════════════════════════════════════════════════════════════════════════
// QUERY
// ════════════════════════════════════════════════════════════════════════════

/**
 * Query de la table — alias direct du contrat OpenAPI.
 *
 * Champs consommés par `useIdentifierSchemes(...)` :
 *   - `limit`, `cursor` (pagination keyset `code ASC`)
 *   - `q` (recherche serveur, ajoutée au backend — cf. diff en tête)
 *   - `countryCode`, `kind`, `isEnabled` (filtres facettés)
 */
export type IdentifierSchemesTableQuery = IdentifierSchemesControllerListQuery;

// ════════════════════════════════════════════════════════════════════════════
// ACTIONS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Callbacks d'actions de ligne.
 *
 * ⚠️ **`onDelete` peut renvoyer `void | Promise<void>`** — la
 *    confirmation est gérée par le parent (`<ConfirmDialog>`). La
 *    table ne fait que transmettre. Un 409 (FK référencée) est
 *    affiché dans le dialog ouvert.
 *
 * Les changements de format et d'activation passent par le formulaire
 * complet afin de valider ensemble les champs liés avant toute mutation.
 */
export interface IdentifierSchemeRowActions {
  /** Ouvre la route détail `/admin/reference/identifier-schemes/{code}`. */
  onViewDetails?: (scheme: IdentifierSchemeRow) => void;
  /** Ouvre le dialog d'édition complète (invariant format géré côté form). */
  onEdit?: (scheme: IdentifierSchemeRow) => void;
  /** Ouvre la confirmation de suppression (hard DELETE — 409 si référencé). */
  onDelete?: (scheme: IdentifierSchemeRow) => void | Promise<void>;
}

// ════════════════════════════════════════════════════════════════════════════
// COLONNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Configuration de visibilité des colonnes.
 *
 * Chaque flag à `false` retire la colonne. Défaut = toutes visibles.
 * `label` et `actions` ne sont **pas** désactivables :
 *   - `label` est la colonne pivot (avatar + libellé) ;
 *   - `actions` dépend de la présence de `actions` ET d'au moins un
 *     callback — pas d'un flag de config.
 */
export interface IdentifierSchemeColumnConfig {
  showCode?: boolean;
  showCountryCode?: boolean;
  showAuthority?: boolean;
  showKind?: boolean;
  showFormat?: boolean;
  showExampleValue?: boolean;
  showEnabled?: boolean;
  showActions?: boolean;
}

/**
 * Options du hook `useIdentifierSchemeColumns`.
 *
 * **Deux variantes** :
 *   - `'simple'` (défaut) — toutes colonnes en lecture seule.
 *   - `'editable'` — `label`, `kind`, `exampleValue` et les autres champs
 *     indépendants peuvent être édités inline. `formatRegex`,
 *     `formatConfirmed` et `isEnabled` restent en lecture; leurs changements
 *     passent par le formulaire complet.
 */
export interface IdentifierSchemeColumnsOptions {
  actions?: IdentifierSchemeRowActions;
  variant?: 'simple' | 'editable';
  /**
   * Callback de sauvegarde inline pour les champs indépendants.
   * **Requis** pour activer la variante `'editable'` — sinon la table
   * bascule en lecture seule (aucun crash, dégradation gracieuse).
   */
  onUpdateIdentifierScheme?: (
    scheme: IdentifierSchemeRow,
    body: UpdateIdentifierSchemeRequest,
  ) => Promise<void>;
  columnConfig?: IdentifierSchemeColumnConfig;
}

// ════════════════════════════════════════════════════════════════════════════
// TABLE (prop-driven)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props de `<IdentifierSchemesTable>`.
 *
 * **Contrat parent → enfant** (identique à `CountriesTable` /
 * `TaxAuthoritiesTable`) :
 *
 *   ```
 *   Parent (page)                        Enfant (IdentifierSchemesTable)
 *   ─────────────────────────────────────────────────────────────────────
 *   query           ──────── props ────► query + onQueryChange
 *   data            ──────── props ────► data
 *   nextCursor      ──────── props ────► nextCursor
 *   isLoading       ──────── props ────► isLoading
 *   mutations       ──────── props ────► actions + onUpdateIdentifierScheme
 *                   ◄──── onQueryChange ──── filter/search/limit change
 *                   ◄──── onEdit         ──── open dialog
 *                   ◄──── onDelete       ──── open confirmation
 *                   ◄──── onUpdateIdentifierScheme ── save label/kind
 *                   ◄──── onViewDetails  ──── route détail
 *                   ◄──── onRowClick     ──── route détail
 *   ```
 */
export interface IdentifierSchemesTableProps {
  /** Page courante de rows. */
  data: IdentifierSchemeRow[];
  /** Query active (source de vérité = parent). */
  query: IdentifierSchemesTableQuery;
  /** Curseur de la page suivante (dernier `code`), `null` sur la dernière. */
  nextCursor: string | null;
  /** Fetch en cours — désactive la toolbar et les rows. */
  isLoading?: boolean;
  /** Change la query (recherche, filtre, limite, curseur). */
  onQueryChange: (query: IdentifierSchemesTableQuery) => void;
  /** Masque le filtre pays lorsqu’une page est déjà scoppée à un pays. */
  showCountryFilter?: boolean;

  /** Actions de ligne (view / full edit / delete). */
  actions?: IdentifierSchemeRowActions;
  /** Clic sur une row (hors menu d'actions) — navigation route détail. */
  onRowClick?: (scheme: IdentifierSchemeRow) => void;
  /** Active l'édition inline sur les champs indépendants du format. */
  onUpdateIdentifierScheme?: (
    scheme: IdentifierSchemeRow,
    body: UpdateIdentifierSchemeRequest,
  ) => Promise<void>;

  /** Visibilité par colonne. */
  columnConfig?: IdentifierSchemeColumnConfig;

  className?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyMessage?: string;
  skeletonRows?: number;
}

/**
 * State de pagination keyset (ré-exporté pour clarté des consommateurs).
 */
export type { CursorState };
