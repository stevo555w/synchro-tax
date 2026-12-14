/**
 * Types for the prop-driven administration table of published marketplace
 * organizations. Rows and list-query parameters reuse the platform API DTOs.
 */

import type { PlatformOrganizationsControllerListQuery } from '@workspace/contracts';

import type { OrganizationRow } from '@/features/organizations/components/table/types';

/** Organization DTO returned by the platform organization-list endpoint. */
export type PublishedMarketplaceRow = OrganizationRow;

/** Platform API query contract used to filter and paginate marketplace rows. */
export type PublishedMarketplacesTableQuery = PlatformOrganizationsControllerListQuery;

/** Optional actions exposed by each published-marketplace row. */
export interface PublishedMarketplaceRowActions {
  /** Opens the organization's administrative detail view. */
  onViewDetails?: (organization: PublishedMarketplaceRow) => void;
  /** Opens editorial feature curation for the organization. */
  onUpdateFeature?: (organization: PublishedMarketplaceRow) => void;
  /** Opens the reason-required unpublish form in the Marketplace resource overlay. */
  onForceUnpublish?: (organization: PublishedMarketplaceRow) => void;
  /** Opens the organization's public marketplace page. */
  onViewPublicPage?: (organization: PublishedMarketplaceRow) => void;
}

/** Column identifiers supported by visibility configuration. */
export type PublishedMarketplaceColumnId = keyof PublishedMarketplaceRow | 'actions';

/** Toggles the prominent identity and metadata columns. */
export interface PublishedMarketplacesColumnConfig {
  /** Shows the organization name and accompanying cover/logo imagery. */
  showName?: boolean;
  /** Shows the marketplace cover image in the name cell when available. */
  showCover?: boolean;
  /** Shows the organization logo in the name cell when available. */
  showLogo?: boolean;
  /** Shows the organization's country. */
  showCountryCode?: boolean;
  /** Shows the public marketplace slug. */
  showSlug?: boolean;
  /** Shows publication status. */
  showStatus?: boolean;
  /** Shows editorial featured status. */
  showFeatured?: boolean;
  /** Shows the publication date. */
  showPublishedAt?: boolean;
  /** Shows the row action menu when callbacks are provided. */
  showActions?: boolean;
}

/**
 * Props for `PublishedMarketplacesTable`. The consumer owns fetching,
 * mutations, errors, and synchronization with the platform list API.
 */
export interface PublishedMarketplacesTableProps {
  /** Organizations on the currently loaded page. */
  data: PublishedMarketplaceRow[];
  /** Controlled API query; the table keeps `isPublished` set to `"true"`. */
  query: PublishedMarketplacesTableQuery;
  /** Opaque next-page cursor, or `null` when the current page is the last. */
  nextCursor?: string | null;
  /** Replaces the rows with shared loading skeletons while true. */
  isLoading?: boolean;
  /** Notifies the consumer when search, filters, or pagination change. */
  onQueryChange: (query: PublishedMarketplacesTableQuery) => void;
  /** Optional contextual callbacks for row actions. */
  actions?: PublishedMarketplaceRowActions;
  /** Controls which organization metadata columns are rendered. */
  columnConfig?: PublishedMarketplacesColumnConfig;
  /** Columns hidden initially in addition to the built-in defaults. */
  hiddenColumns?: PublishedMarketplaceColumnId[];
  /** Optional callback when a row itself is selected. */
  onRowClick?: (organization: PublishedMarketplaceRow) => void;
  /** Additional class applied to the shared table container. */
  className?: string;
  /** Overrides the localized no-results heading. */
  emptyTitle?: string;
  /** Overrides the localized no-results description. */
  emptyDescription?: string;
  /** Overrides the compact no-results message. */
  emptyMessage?: string;
  /** Number of shared skeleton rows displayed while loading. */
  skeletonRows?: number;
}
