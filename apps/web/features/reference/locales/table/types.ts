/**
 * Rôle : **contrats TypeScript de la table d’administration des langues**.
 *
 * Les lignes, réponses de liste, paramètres et corps de mutation sont
 * dérivés des types OpenAPI partagés. `LocalesTableQuery` conserve
 * explicitement `q`, recherche serveur (code ou nom) dont le champ peut
 * être facultatif dans certaines versions générées du contrat.
 *
 * **Sémantique du référentiel**
 *
 * - `code` est le code ISO 639 de 2 ou 3 lettres minuscules et sert de clé
 *   stable; il est non modifiable après création.
 * - `name` est le libellé affiché; `logoUrl` est nullable.
 * - `isRtl` et `isEnabled` sont booléens et correspondent respectivement
 *   au sens d’écriture et à l’activation du référentiel.
 * - Les mutations inline utilisent `UpdateLocaleRequest`; la page décide
 *   de leur persistance et du traitement des erreurs.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`LocalesControllerListQuery`,
 *     `LocalesControllerListResponse`, `UpdateLocaleRequest`)
 *
 * Utilisé par :
 *   - `./columns.tsx`
 *   - `./table.tsx`
 *   - `app/[locale]/(app)/admin/reference/locales/page.tsx`
 *
 * Ressources DB touchées : `locales` via les hooks fournis par la page;
 * ce module ne fait aucun accès réseau.
 * Migrations d'origine : `0004_reference_data`.
 */

import type {
  LocalesControllerListQuery,
  LocaleResponse,
  UpdateLocaleRequest,
} from '@workspace/contracts';

/**
 * Ligne affichable telle que renvoyée par `GET /v1/reference/locales`.
 *
 * @remarks Le type est dérivé de la réponse OpenAPI pour rester aligné
 * avec la génération des contrats et éviter un DTO frontend parallèle.
 */
export type LocaleRow = LocaleResponse;

/**
 * Paramètres serveur de la table, incluant la recherche textuelle `q`.
 *
 * La query est contrôlée par la page: la table n’en conserve pas une
 * copie autoritaire et remet `cursor` à zéro dès qu’un filtre change.
 */
export type LocalesTableQuery = LocalesControllerListQuery & { q?: string };

/**
 * Actions facultatives proposées dans le menu contextuel de chaque ligne.
 *
 * Les callbacks reçoivent la ligne courante afin que le parent puisse
 * ouvrir la fiche, lancer une modification, basculer le statut ou demander
 * confirmation avant suppression.
 */
export interface LocaleRowActions {
  /** Ouvre la fiche de la langue. */
  onViewDetails?: (locale: LocaleRow) => void;
  /** Ouvre l’édition complète de la langue. */
  onEdit?: (locale: LocaleRow) => void;
  /** Active ou désactive immédiatement la langue. */
  onSetEnabled?: (locale: LocaleRow, enabled: boolean) => void;
  /** Demande confirmation avant suppression. */
  onDelete?: (locale: LocaleRow) => void;
}

/**
 * Visibilité des colonnes de la table.
 *
 * Toutes les colonnes sont visibles par défaut; seules les valeurs
 * explicitement égales à `false` les masquent.
 */
export interface LocaleColumnConfig {
  /** Code ISO 639 immuable (défaut `true`). */
  showCode?: boolean;
  /** Nom de la langue et logo (défaut `true`). */
  showName?: boolean;
  /** Direction d’écriture LTR/RTL (défaut `true`). */
  showDirection?: boolean;
  /** Disponibilité de la langue (défaut `true`). */
  showEnabled?: boolean;
  /** Menu d’actions (défaut `true`). */
  showActions?: boolean;
}

/**
 * Options d’assemblage passées au hook `useLocaleColumns`.
 *
 * La variante `editable` n’active des contrôles que si une callback de
 * persistance `onUpdateLocale` est fournie.
 */
export interface LocaleColumnsOptions {
  /** Actions proposées dans le menu. */
  actions?: LocaleRowActions;
  /** Rendu simple ou cellules modifiables. */
  variant?: 'simple' | 'editable';
  /** Persiste les changements inline. */
  onUpdateLocale?: (locale: LocaleRow, body: UpdateLocaleRequest) => Promise<void>;
  /** Colonnes à masquer explicitement. */
  columnConfig?: LocaleColumnConfig;
}

/**
 * API publique du composant prop-driven `<LocalesTable>`.
 *
 * Les propriétés de query et de mutation sont fournies par le parent;
 * le composant ne possède que l’état de saisie/de pagination transitoire.
 */
export interface LocalesTableProps {
  /** Données de la page courante. */
  data: LocaleRow[];
  /** Query contrôlée par la page parente. */
  query: LocalesTableQuery;
  /** Curseur de continuation ou `undefined` en fin de liste. */
  nextCursor?: string;
  /** État de chargement de la requête serveur. */
  isLoading?: boolean;
  /** Remonte chaque changement de filtre, recherche ou pagination. */
  onQueryChange: (query: LocalesTableQuery) => void;
  /** Callbacks du menu d’actions. */
  actions?: LocaleRowActions;
  /** Ouvre la route de création. */
  /** Ouvre la fiche lors d’un clic sur la ligne. */
  onRowClick?: (locale: LocaleRow) => void;
  /** Persiste une modification inline. */
  onUpdateLocale?: (locale: LocaleRow, body: UpdateLocaleRequest) => Promise<void>;
  /** Configuration facultative des colonnes. */
  columnConfig?: LocaleColumnConfig;
  /** Classes CSS additionnelles du tableau. */
  className?: string;
  /** Titre de l’état vide. */
  emptyTitle?: string;
  /** Description de l’état vide. */
  emptyDescription?: string;
  /** Nombre de lignes skeleton. */
  skeletonRows?: number;
}
