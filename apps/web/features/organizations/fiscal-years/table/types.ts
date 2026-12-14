/**
 * Contrats de la table réutilisable des exercices fiscaux.
 *
 * Ce module définit les lignes partagées entre plateforme et organisation,
 * les filtres, la visibilité des colonnes et les actions contrôlées par la
 * page. Il ne contient ni chargement, ni navigation, ni mutation.
 *
 * @module organizations/fiscal-years/table/types
 */

import type {
  FiscalYearResponse,
  FiscalYearsControllerListQuery,
  PlatformOrganizationsControllerListFiscalYearsQuery,
  PlatformFiscalYearResponse,
} from '@workspace/contracts';

import type { CustomRowAction } from '@/components/tables/types';

/** États acceptés par l’API des exercices fiscaux. */
export const FISCAL_YEAR_STATUSES = [
  'open',
  'closed',
] as const satisfies readonly FiscalYearResponse['status'][];

/** Type d’état affiché sur une ligne d’exercice fiscal. */
export type FiscalYearStatus = (typeof FISCAL_YEAR_STATUSES)[number];

/**
 * Forme d’une période telle qu’elle est décrite par l’API.
 *
 * Le type OpenAPI généré décrit actuellement cet objet comme
 * `Record<string, never>`. La table valide donc la valeur à l’exécution
 * avant de lire l’une ou l’autre de ses bornes.
 */
export interface FiscalYearPeriod {
  /** Première date incluse, au format `YYYY-MM-DD`. */
  from: string;
  /** Date de fin exclue, au format `YYYY-MM-DD`. */
  to: string;
}

/**
 * Données d’exercice fiscal partagées entre les API organisationnelle et plateforme.
 *
 * `period` reste de type `unknown` pour ne pas dépendre du contrat généré
 * inexact. L’appelant plateforme peut fournir les identités facultatives.
 */
export type FiscalYearRow = Omit<FiscalYearResponse, 'period'> & {
  /** Période à valider avant tout affichage de ses bornes. */
  period: unknown;
  /** Nom principal de l’organisation, résolu par la liste plateforme. */
  organizationName?: PlatformFiscalYearResponse['organizationName'] | null;
  /** Nom secondaire ou commercial de l’organisation. */
  organizationSecondaryName?: string | null;
  /** URL du logo de l’organisation. */
  organizationLogoUrl?: string | null;
  /** Nom lisible de la personne ayant clôturé l’exercice. */
  closedByFullName?: string | null;
  /** URL de l’avatar de la personne ayant clôturé l’exercice. */
  closedByAvatarUrl?: string | null;
  /** Adresse électronique de la personne ayant clôturé l’exercice. */
  closedByEmail?: string | null;
};

/** Valeurs d’état prises en charge par le filtre serveur. */
export type FiscalYearStatusFilter = FiscalYearStatus;

/**
 * Query partagée entre les listes organisationnelle et plateforme.
 *
 * La recherche textuelle est optionnelle et réservée à l’audit plateforme;
 * les listes organisationnelles continuent d’envoyer uniquement les champs
 * qu’elles supportent.
 */
export type FiscalYearsTableQuery = Pick<FiscalYearsControllerListQuery, 'cursor' | 'limit'> & {
  /** État des exercices à inclure dans la page. */
  status?: FiscalYearStatusFilter;
  /** Recherche serveur du libellé, utilisée uniquement par l’audit plateforme. */
  q?: PlatformOrganizationsControllerListFiscalYearsQuery['q'];
};

/** Callbacks et références fournis par la page qui possède la table. */
export interface FiscalYearRowActions {
  /** Ouvre l’organisation propriétaire dans le contexte de navigation courant. */
  onViewOrganization?: (fiscalYear: FiscalYearRow) => void;
  /** Construit l’URL de l’organisation selon les routes de l’appelant. */
  getOrganizationHref?: (organizationId: string, fiscalYear: FiscalYearRow) => string | undefined;
  /** Construit l’URL de la personne ayant clôturé l’exercice. */
  getClosedByHref?: (userId: string, fiscalYear: FiscalYearRow) => string | undefined;
  /**
   * Démarre le parcours de clôture de la page, avec confirmation et note
   * d’audit facultative. La table ne réalise jamais cette mutation terminale.
   */
  onClose?: (fiscalYear: FiscalYearRow) => void;
  /** Actions localisées supplémentaires fournies par l’appelant. */
  customActions?: CustomRowAction<FiscalYearRow>[];
}

/** Identifiant d’une colonne de la table des exercices fiscaux. */
export type FiscalYearColumnId = keyof FiscalYearRow | 'period' | 'actions';

/** Configuration des colonnes visibles de la table. */
export interface FiscalYearColumnConfig {
  /** Affiche le libellé de l’exercice. */
  showLabel?: boolean;
  /** Affiche les bornes de la période. */
  showPeriod?: boolean;
  /** Affiche l’état ouvert ou clôturé. */
  showStatus?: boolean;
  /** Affiche l’organisation propriétaire. */
  showOrganization?: boolean;
  /** Affiche la date de clôture. */
  showClosedAt?: boolean;
  /** Affiche la personne ayant clôturé l’exercice. */
  showClosedBy?: boolean;
  /** Affiche le menu d’actions de la ligne. */
  showActions?: boolean;
}

/** Options transmises par la table à la fabrique de colonnes. */
export interface FiscalYearColumnFactoryOptions {
  /** Callbacks de navigation et de clôture gérés par l’appelant. */
  actions?: FiscalYearRowActions;
  /** Règles facultatives d’inclusion des colonnes. */
  columnConfig?: FiscalYearColumnConfig;
  /** Expose la clôture; les autres champs restent en lecture seule. */
  variant?: 'simple' | 'editable';
}

/** Props communes aux modes lecture seule et modifiable de la table. */
interface FiscalYearsTableBaseProps {
  /** Lignes de la page serveur courante. */
  data: FiscalYearRow[];
  /** Filtres serveur, limite et curseur opaque de la requête courante. */
  query: FiscalYearsTableQuery;
  /** Curseur de la page suivante, ou `null` à la fin de la liste. */
  nextCursor?: string | null;
  /** Indique le chargement ou l’actualisation de la requête courante. */
  isLoading?: boolean;
  /** Reçoit la query complète produite par un filtre ou la pagination. */
  onQueryChange: (query: FiscalYearsTableQuery) => void;
  /** Active la recherche serveur du libellé, réservée à l’audit plateforme. */
  searchable?: boolean;
  /** Règles facultatives d’inclusion des colonnes. */
  columnConfig?: FiscalYearColumnConfig;
  /** Colonnes supplémentaires masquées au premier affichage. */
  hiddenColumns?: FiscalYearColumnId[];
  /** Navigation facultative au clic sur une ligne. */
  onRowClick?: (fiscalYear: FiscalYearRow) => void;
  /** Classe CSS additionnelle appliquée au tableau. */
  className?: string;
  /** Titre facultatif de l’état vide. */
  emptyTitle?: string;
  /** Description facultative de l’état vide. */
  emptyDescription?: string;
  /** Message facultatif et compact pour l’état vide. */
  emptyMessage?: string;
  /** Nombre de lignes squelettes affichées pendant le chargement. */
  skeletonRows?: number;
}

/**
 * Props de la table des exercices fiscaux.
 *
 * Le mode lecture seule convient aux audits plateforme. Le mode modifiable
 * est explicite et exige un callback de clôture; la confirmation et la
 * mutation restent à la charge de l’appelant. Les libellés et périodes ne
 * sont jamais éditables, et la clôture est définitive.
 */
export type FiscalYearsTableProps = FiscalYearsTableBaseProps &
  (
    | {
        /** Présentation en lecture seule, notamment pour l’audit plateforme. */
        variant?: 'simple';
        /** Actions de navigation uniquement, sans clôture. */
        actions?: Omit<FiscalYearRowActions, 'onClose'>;
      }
    | {
        /** Présentation organisationnelle avec un parcours de clôture fourni. */
        variant: 'editable';
        /** Action obligatoire pour que le mode modifiable ne soit pas inerte. */
        actions: FiscalYearRowActions & {
          onClose: NonNullable<FiscalYearRowActions['onClose']>;
        };
      }
  );

/**
 * Vérifie qu’une période inconnue respecte la forme documentée par l’API.
 *
 * @param value Période candidate issue d’une réponse API générée.
 * @returns Période validée, ou `undefined` si l’une des bornes est invalide.
 */
export function readFiscalYearPeriod(value: unknown): FiscalYearPeriod | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }

  if (!('from' in value) || !('to' in value)) {
    return undefined;
  }

  const { from, to } = value;
  if (typeof from !== 'string' || typeof to !== 'string') {
    return undefined;
  }

  return { from, to };
}
