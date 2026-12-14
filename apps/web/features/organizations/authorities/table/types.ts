/**
 * Props partagées par les vues tabulaire et carte des administrations
 * rattachées à une organisation.
 *
 * @module features/organizations/authorities/table/types
 */

import type { OrganizationAuthorityResponse } from '@workspace/contracts';
import type { ReactNode } from 'react';
import type { FacetedFilterConfig } from '@/components/tables/types';

/** Rattachement administratif complet renvoyé par l'API organisationnelle. */
export type OrganizationAuthorityRow = OrganizationAuthorityResponse;

/** Query locale des rattachements, alignée sur les filtres du endpoint. */
export interface OrganizationAuthoritiesQuery {
  limit?: number;
  cursor?: string;
  status?: 'active' | 'suspended' | 'deregistered';
  kind?: 'tax' | 'customs' | 'social_security' | 'treasury' | 'other';
  isPrimary?: 'true' | 'false';
  q?: string;
}

/** Données et interactions contrôlées de la liste des administrations liées. */
export interface OrganizationAuthoritiesTableProps {
  /** Rattachements actifs et historiques, administration principale en tête. */
  data: OrganizationAuthorityRow[];
  /** Affiche un état de chargement tant que la première page est demandée. */
  isLoading?: boolean;
  /** Ouvre la fiche du rattachement sélectionné. */
  onRowClick?: (authority: OrganizationAuthorityRow) => void;
  /** Titre de l'état vide, différenciant liste vide et recherche sans résultat. */
  emptyTitle?: string;
  /** Explication affichée sous le titre de l'état vide. */
  emptyDescription?: string;
  /** Recherche textuelle contrôlée par la vue carte/table. */
  searchValue?: string;
  /** Met à jour la recherche lorsque le tableau la reçoit. */
  onSearchChange?: (value: string) => void;
  /** Texte affiché dans la recherche native du tableau. */
  searchPlaceholder?: string;
  /** Actions placées à côté de la recherche du tableau. */
  extraActions?: ReactNode;
  /** Taille de page partagée avec la vue cartes. */
  pageSize?: number;
  /** Met à jour la taille de page commune aux deux vues. */
  onPageSizeChange?: (size: number) => void;
  /** Query active pilotée par la page ou par la table. */
  query?: OrganizationAuthoritiesQuery;
  /** Curseur suivant renvoyé par l'API. */
  nextCursor?: string | null;
  /** Index de page keyset partagé entre cartes et tableau. */
  pageIndex?: number;
  /** Navigue entre les pages keyset. */
  onPageChange?: (pageIndex: number) => void;
  /** Réémet une modification de query. */
  onQueryChange?: (query: OrganizationAuthoritiesQuery) => void;
  /** Facettes disponibles sur les vues carte/table. */
  facetedFilters?: FacetedFilterConfig[];
}
