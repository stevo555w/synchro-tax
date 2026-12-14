/**
 * @module features/ledger/ledger-accounts/table/types
 *
 * @description Contrats publics de la table des comptes du grand livre,
 * partagés entre les vues `platform` et `organization`.
 *
 * La table consomme directement les DTO et paramètres de requête générés
 * depuis OpenAPI. La portée détermine le hook utilisé par la page appelante,
 * les métadonnées de plan affichées et les actions disponibles. La table ne
 * déclenche aucun fetch.
 *
 * Les réponses incluent les informations lisibles du parent immédiat; un
 * `parentLookup` facultatif peut résoudre les parents présents sur la page.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`LedgerAccountResponse`,
 *     `PlatformLedgerAccountResponse` et queries de liste OpenAPI).
 *
 * Utilisé par :
 *   - `./columns.tsx` pour les colonnes, leurs actions et leur visibilité ;
 *   - `./table.tsx` pour la recherche, les facettes et la pagination ;
 *   - les pages Ledger qui fournissent les données depuis leurs hooks.
 */
import type {
  LedgerAccountResponse,
  LedgerAccountsControllerListQuery,
  PlatformLedgerAccountResponse,
  PlatformLedgerAccountsControllerListQuery,
} from '@workspace/contracts';

/** Portée d'accès de la table de comptes. */
export type LedgerAccountTableScope = 'organization' | 'platform';

/**
 * Ligne affichable dans les deux portées.
 *
 * Le DTO plateforme enrichit le DTO organisationnel des champs `planCode`
 * et `planName`; ils sont accessibles après narrow avec
 * {@link isPlatformLedgerAccount}.
 */
export type LedgerAccountRow = LedgerAccountResponse | PlatformLedgerAccountResponse;

/** Type comptable autorisé par le contrat OpenAPI. */
export type LedgerAccountKind = LedgerAccountResponse['kind'];

/** Classe comptable autorisée par le contrat OpenAPI. */
export type LedgerAccountClass = LedgerAccountResponse['class'];

/** Origine d'un compte global ou auxiliaire. */
export type LedgerAccountOrigin = LedgerAccountResponse['origin'];

/**
 * Query contrôlée de la table, basée sur le contrat plateforme qui contient
 * le sous-ensemble commun des filtres organisationnels ainsi que `planId`.
 *
 * `planId` est uniquement transmis par la portée plateforme; la page
 * organisationnelle conserve son query propre et ne doit pas l'envoyer.
 */
export type LedgerAccountsTableQuery = PlatformLedgerAccountsControllerListQuery;

/**
 * Référence parent résolue pour l'affichage lorsqu'elle est déjà en mémoire.
 */
export interface LedgerAccountReference {
  /** UUID utilisé uniquement comme clé de résolution interne. */
  id: string;
  /** Numéro comptable lisible du compte référencé. */
  number: string;
  /** Libellé du compte référencé. */
  label: string;
}

/** Callbacks des actions contextuelles d'une ligne. */
export interface LedgerAccountRowActions {
  /** Ouvre la fiche de détail du compte. */
  onViewDetails?: (account: LedgerAccountRow) => void;
  /** Ouvre le formulaire d'édition d'un compte modifiable. */
  onEdit?: (account: LedgerAccountRow) => void;
  /** Supprime un compte global supprimable (portée plateforme). */
  onDelete?: (account: LedgerAccountRow) => void;
  /** Désactive un compte auxiliaire (portée organisation). */
  onDisable?: (account: LedgerAccountRow) => void;
}

/** Identifiants connus des colonnes, utilisables avec `hiddenColumns`. */
export type LedgerAccountColumnId =
  | 'identity'
  | 'class'
  | 'kind'
  | 'parent'
  | 'plan'
  | 'origin'
  | 'isPostable'
  | 'isActive'
  | 'actions';

/** Options d'inclusion des colonnes facultatives. */
export interface LedgerAccountColumnConfig {
  /** Inclure la colonne de classe comptable. */
  showClass?: boolean;
  /** Inclure la colonne de nature du compte. */
  showKind?: boolean;
  /** Inclure la référence du compte parent. */
  showParent?: boolean;
  /** Inclure les métadonnées du plan (plateforme uniquement). */
  showPlan?: boolean;
  /** Inclure l'origine system/custom. */
  showOrigin?: boolean;
  /** Inclure l'indicateur de comptabilisation. */
  showPostable?: boolean;
  /** Inclure l'état actif/désactivé. */
  showStatus?: boolean;
  /** Inclure le menu des actions si des callbacks sont fournis. */
  showActions?: boolean;
}

/**
 * Propriétés du tableau prop-driven des comptes Ledger.
 *
 * Le parent charge les données avec `usePlatformLedgerAccounts` ou
 * `useLedgerAccounts`, puis transmet la page courante, le curseur et le
 * callback de query. Les filtres disponibles dans l'interface sont ceux
 * réellement pris en charge par les deux routes : recherche, statut, classe
 * et nature. `planId` reste propre à la portée plateforme; `parentId` peut
 * également être fourni par le parent.
 */
export interface LedgerAccountsTableBaseProps {
  /** Comptes déjà chargés pour la page courante. */
  data: LedgerAccountRow[];
  /** Curseur opaque de la page suivante, ou `null` en fin de liste. */
  nextCursor: string | null;
  /** Remplace les lignes par des squelettes pendant le chargement. */
  isLoading?: boolean;
  /** Actions conditionnelles du menu de ligne. */
  actions?: LedgerAccountRowActions;
  /** Configuration des colonnes. */
  columnConfig?: LedgerAccountColumnConfig;
  /** Colonnes initialement masquées, activables dans le sélecteur. */
  hiddenColumns?: LedgerAccountColumnId[];
  /** Ouvre le formulaire de création lorsque la portée l'autorise. */
  /** Callback facultatif au clic sur une ligne. */
  onRowClick?: (account: LedgerAccountRow) => void;
  /** Résout les parents hors de la page courante sans afficher leur UUID. */
  parentLookup?: (parentId: string) => LedgerAccountReference | null;
  /** Code pays du plan déjà résolu par le parent de la table, si connu. */
  planCountryCode?: string | null;
  /** Classe additionnelle du wrapper. */
  className?: string;
  /** Titre personnalisé de la table vide, hors recherche. */
  emptyTitle?: string;
  /** Description personnalisée de la table vide, hors recherche. */
  emptyDescription?: string;
  /** Nombre de lignes skeleton, par défaut 8. */
  skeletonRows?: number;
}

/** Props de la table plateforme, incluant le filtre OpenAPI `planId`. */
export interface PlatformLedgerAccountsTableProps extends LedgerAccountsTableBaseProps {
  /** Portée déterminant le jeu de données et les colonnes plateforme. */
  scope: 'platform';
  /** Query OpenAPI plateforme, incluant éventuellement `planId`. */
  query: PlatformLedgerAccountsControllerListQuery;
  /** Relaye une query mise à jour au parent qui possède le hook plateforme. */
  onQueryChange: (query: PlatformLedgerAccountsControllerListQuery) => void;
}

/** Props de la table organisation, sans le filtre plateforme `planId`. */
export interface OrganizationLedgerAccountsTableProps extends LedgerAccountsTableBaseProps {
  /** Portée déterminant le jeu de données et les colonnes organisationnelles. */
  scope: 'organization';
  /** Query OpenAPI organisationnelle. */
  query: LedgerAccountsControllerListQuery;
  /** Relaye une query mise à jour au parent qui possède le hook organisationnel. */
  onQueryChange: (query: LedgerAccountsControllerListQuery) => void;
}

/**
 * Props discriminées par portée, afin que chaque page conserve le contrat de
 * query exact de son hook et ne puisse pas transmettre `planId` à l'API org.
 */
export type LedgerAccountsTableProps =
  PlatformLedgerAccountsTableProps | OrganizationLedgerAccountsTableProps;

/**
 * Vérifie qu'une ligne provient de la route plateforme et possède les
 * métadonnées de plan jointes par cette route.
 */
export function isPlatformLedgerAccount(
  account: LedgerAccountRow,
): account is PlatformLedgerAccountResponse {
  return 'planCode' in account && 'planName' in account;
}

/** Garde de type pour les valeurs remontées par la facette du statut. */
export function isLedgerAccountActiveFilter(
  value: string | undefined | null,
): value is NonNullable<LedgerAccountsTableQuery['isActive']> {
  return value === 'true' || value === 'false';
}

/** Garde de type pour les valeurs remontées par la facette des natures. */
export function isLedgerAccountKind(value: string | undefined): value is LedgerAccountKind {
  return (
    value === 'asset' ||
    value === 'liability' ||
    value === 'equity' ||
    value === 'income' ||
    value === 'expense' ||
    value === 'other'
  );
}
