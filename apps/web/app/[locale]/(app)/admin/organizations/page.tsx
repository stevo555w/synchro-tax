'use client';

/**
 * Rôle : **Page d'administration des organisations plateforme** —
 * annuaire global (`/admin/organizations`).
 *
 * **Architecture** — Client Component avec `<Suspense>` boundary :
 *
 *   - **`AdminOrganizationsPage`** (export default) — wrappe dans
 *     `<Suspense>` (requirement Next.js 15 pour tout composant
 *     utilisant des hooks de navigation futurs).
 *   - **`OrganizationsPageInner`** — lit les searchParams URL pour
 *     restaurer l'état des filtres (deep-linkable), parse en
 *     `initialQuery`.
 *   - **`OrganizationsManagementView`** — composant principal :
 *     state de query, fetch via `usePlatformOrganizations`,
 *     `PageHeader`, bannière d'erreur, table.
 *
 * ⚠️ **`PlatformPermissionLayout` retiré** — la vérification de
 *    permission est désormais portée par
 *    `app/[locale]/(app)/admin/organizations/layout.tsx`
 *    (`PlatformPermissionLayout` avec `PERMISSION.PLATFORM_MANAGE_USERS`).
 *    La page ne duplique plus ce check (sinon double rendu du spinner
 *    et double vérification API).
 *
 *    ⚠️ **Note sécurité** — Le layout vérifie `platform.manage_users`.
 *    Le backend `list()` exige `platform.manage_users AND
 *    platform.manage_marketplace` (AND sémantique). Si un rôle
 *    plateforme n'a que `manage_users`, il accédera à la page mais le
 *    backend retournera 403. Pour aligner, modifier le layout pour
 *    exiger les deux permissions. (Hors périmètre de ce fichier.)
 *
 * ⚠️ **Parsing URL** — Les filtres `kind`, `verificationStatus`,
 *    `isPublished`, `isFeatured`, `includeClosed`, `countryCode`,
 *    `search`, `cursor`, `limit` sont lus depuis `?query=...`.
 *    Toute valeur invalide est silencieusement ignorée (défaut
 *    appliqué).
 *
 * ⚠️ **`key={queryKey}` sur `<OrganizationsManagementView>`** —
 *    Remount propre quand l'URL change structurellement (filtres
 *    modifiés via lien externe). Les changements de filtre via la
 *    table (`onQueryChange`) ne touchent PAS l'URL → pas de remount.
 *
 * ⚠️ **`loadedCount` — count de la page courante** — pas le total
 *    global. Le label i18n `table.page.currentPageCount` précise "sur
 *    cette page".
 *
 * ⚠️ **`resolved` — non fourni** — Pour résoudre `createdBy`,
 *    `taxAuthorityId`, etc. en libellés humains, la page pourrait
 *    batcher des lookups via des hooks (`useUser(id)`,
 *    `useTaxAuthority(id)`). V1 : la table affiche les UUIDs comme
 *    liens cliquables vers leur fiche. À activer V2.
 *
 * Dépend de :
 *   - `react` (`Suspense`, `useMemo`, `useState`, `useCallback`)
 *   - `next/navigation` (`useSearchParams`)
 *   - `next-intl` (`useTranslations`)
 *   - `@tanstack/react-query` (`keepPreviousData`)
 *   - `@hugeicons/core-free-icons` (`Building03Icon`,
 *     `RefreshIcon`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/page-header` (`PageHeader`)
 *   - `@/features/organizations/organizations/table/table`
 *     (`PlatformOrganizationsTable`)
 *   - `@/features/organizations/organizations/table/types`
 *     (`OrganizationRow`, `OrganizationsTableQuery`)
 *   - `@/features/organizations/hooks/use-platform`
 *     (`usePlatformOrganizations`)
 *   - `@/i18n/navigation` (`useRouter`)
 *   - `@/lib/constants/routes` (`setOverlayTarget`)
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/organizations`
 *
 * Migrations d'origine :
 *   - `0003_organizations_access` (organizations)
 *   - `0024_organization_marketplace`
 *   - `0011_row_level_security` + `0021_rls_supabase_hardening`
 */

import * as React from 'react';
import { Suspense } from 'react';
import { keepPreviousData } from '@tanstack/react-query';
import { Building03Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { usePlatformOrganizations } from '@/features/organizations/hooks/use-platform';
import { organizationScopedResourceHref } from '@/features/organizations/components/scoped-resource-catalog';
import { PlatformOrganizationsTable } from '@/features/organizations/components/table/table';
import type {
  OrganizationRow,
  OrganizationScopedResource,
  OrganizationsTableQuery,
} from '@/features/organizations/components/table/types';
import { useRouter } from '@/i18n/navigation';
import { setOverlayTarget } from '@/lib/constants/routes';

// ════════════════════════════════════════════════════════════════════════════
// PAGE (Suspense boundary)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Page admin `/admin/organizations`. Entrée Suspense-wrapped pour
 * `useSearchParams()`.
 */
export default function AdminOrganizationsPage() {
  return (
    <Suspense fallback={null}>
      <OrganizationsPageInner />
    </Suspense>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INNER — parsing URL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Parse les searchParams URL en `OrganizationsTableQuery` validée.
 *
 * @param sp `URLSearchParams` de l'URL courante.
 * @returns Query object validé (vide si aucun filtre).
 */
function parseQueryFromURL(sp: URLSearchParams | null): OrganizationsTableQuery {
  if (!sp) return {};

  const query: OrganizationsTableQuery = {};

  const search = sp.get('search') || undefined;
  const cursor = sp.get('cursor') || undefined;
  const limitValue = Number(sp.get('limit'));
  const kind = sp.get('kind') || undefined;
  const verificationStatus = sp.get('verificationStatus') || undefined;
  const isPublished = sp.get('isPublished') || undefined;
  const isFeatured = sp.get('isFeatured') || undefined;
  const includeClosed = sp.get('includeClosed') || undefined;
  const countryCode = sp.get('countryCode') || undefined;

  if (search) query.q = search;
  if (cursor) query.cursor = cursor;
  if (Number.isInteger(limitValue) && limitValue >= 1 && limitValue <= 200) {
    query.limit = limitValue;
  }
  if (kind === 'individual' || kind === 'legal_entity') {
    query.kind = kind;
  }
  if (
    verificationStatus === 'to_complete' ||
    verificationStatus === 'in_verification' ||
    verificationStatus === 'verified' ||
    verificationStatus === 'to_correct' ||
    verificationStatus === 'suspended'
  ) {
    query.verificationStatus = verificationStatus;
  }
  if (isPublished === 'true' || isPublished === 'false') {
    query.isPublished = isPublished;
  }
  if (isFeatured === 'true' || isFeatured === 'false') {
    query.isFeatured = isFeatured;
  }
  if (includeClosed === 'true' || includeClosed === 'false') {
    query.includeClosed = includeClosed;
  }
  if (countryCode && /^[A-Z]{2}$/.test(countryCode)) {
    query.countryCode = countryCode;
  }

  return query;
}

/**
 * Composant interne — sépare la lecture de `useSearchParams()` (dans
 * `<Suspense>`) du rendu principal.
 */
function OrganizationsPageInner() {
  const searchParams = useSearchParams();
  const initialQuery = React.useMemo(() => parseQueryFromURL(searchParams), [searchParams]);
  const queryKey = React.useMemo(() => JSON.stringify(initialQuery), [initialQuery]);

  return <OrganizationsManagementView key={queryKey} initialQuery={initialQuery} />;
}

// ════════════════════════════════════════════════════════════════════════════
// VIEW — composant principal
// ════════════════════════════════════════════════════════════════════════════

interface OrganizationsManagementViewProps {
  initialQuery: OrganizationsTableQuery;
}

/**
 * Vue principale — orchestre queries, filtres, header, table et
 * actions d'overlay.
 *
 * @param props `initialQuery` parsé depuis l'URL.
 * @returns Page complète (header, bannière erreur, table).
 */
function OrganizationsManagementView({ initialQuery }: OrganizationsManagementViewProps) {
  const tableT = useTranslations('admin.organizations.table');
  const router = useRouter();

  const [query, setQuery] = React.useState<OrganizationsTableQuery>(() => ({
    limit: 50,
    ...initialQuery,
  }));

  const list = usePlatformOrganizations(query, {
    placeholderData: keepPreviousData,
  });

  const handleRefresh = React.useCallback(() => {
    void list.refetch();
  }, [list]);

  // ── Actions de ligne ─────────────────────────────────────────────
  const rowActions = React.useMemo(
    () => ({
      onViewDetails: (org: OrganizationRow) => setOverlayTarget({ mode: 'view', id: org.id }),

      onViewScopedResource: (org: OrganizationRow, resource: OrganizationScopedResource) =>
        router.push(organizationScopedResourceHref(org.id, resource)),

      onEdit: (org: OrganizationRow) =>
        setOverlayTarget({
          mode: 'edit',
          id: org.id,
          formView: 'profile',
        }),

      onEditBranding: (org: OrganizationRow) =>
        setOverlayTarget({
          mode: 'edit',
          id: org.id,
          formView: 'branding',
        }),

      onUpdateFeature: (org: OrganizationRow) =>
        setOverlayTarget({
          mode: 'edit',
          id: org.id,
          formView: 'feature',
        }),

      onForceUnpublish: (org: OrganizationRow) =>
        setOverlayTarget({
          mode: 'edit',
          id: org.id,
          formView: 'forceUnpublish',
        }),

      onClose: (org: OrganizationRow) =>
        setOverlayTarget({
          mode: 'edit',
          id: org.id,
          formView: 'close',
        }),

      onViewPublicPage: (org: OrganizationRow) => {
        if (org.slug) {
          window.open(`https://${org.slug}.guc.cm`, '_blank', 'noopener,noreferrer');
        }
      },
    }),
    [router],
  );

  // ── Badges header ────────────────────────────────────────────────
  const loadedCount = list.data?.items?.length ?? 0;
  const kindLabel =
    query.kind === 'individual'
      ? tableT('kinds.individual')
      : query.kind === 'legal_entity'
        ? tableT('kinds.legal_entity')
        : undefined;
  const verificationStatusLabel = (() => {
    switch (query.verificationStatus) {
      case 'to_complete':
        return tableT('verificationStatuses.to_complete');
      case 'in_verification':
        return tableT('verificationStatuses.in_verification');
      case 'verified':
        return tableT('verificationStatuses.verified');
      case 'to_correct':
        return tableT('verificationStatuses.to_correct');
      case 'suspended':
        return tableT('verificationStatuses.suspended');
      default:
        return undefined;
    }
  })();

  const headerBadges = [
    ...(list.data && !list.isError
      ? [{ label: tableT('page.currentPageCount', { count: loadedCount }) }]
      : []),
    ...(kindLabel ? [{ label: `${tableT('filters.kind')}: ${kindLabel}` }] : []),
    ...(verificationStatusLabel
      ? [
          {
            label: `${tableT('filters.verificationStatus')}: ${verificationStatusLabel}`,
          },
        ]
      : []),
    ...(query.countryCode
      ? [{ label: `${tableT('filters.countryCode')}: ${query.countryCode}` }]
      : []),
    ...(query.isPublished !== undefined
      ? [
          {
            label: `${tableT('filters.isPublished')}: ${
              query.isPublished ? tableT('values.published') : tableT('values.unpublished')
            }`,
          },
        ]
      : []),
    ...(query.isFeatured !== undefined
      ? [
          {
            label: `${tableT('filters.isFeatured')}: ${
              query.isFeatured ? tableT('values.featured') : tableT('values.notFeatured')
            }`,
          },
        ]
      : []),
    ...(query.includeClosed !== undefined
      ? [
          {
            label: `${tableT('filters.includeClosed')}: ${
              query.includeClosed ? tableT('values.includeClosed') : tableT('values.activeOnly')
            }`,
          },
        ]
      : []),
  ];

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={tableT('eyebrow')}
        eyebrowIcon={Building03Icon}
        title={tableT('title')}
        description={tableT('description')}
        badges={headerBadges}
        className="mb-6"
        actions={
          <Button
            type="button"
            variant="outline"
            className="h-10 w-fit shrink-0 gap-2 rounded-lg px-4"
            onClick={handleRefresh}
            disabled={list.isFetching}
          >
            <HugeiconsIcon
              icon={RefreshIcon}
              className={list.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden
            />
            {list.isFetching ? tableT('page.refreshing') : tableT('page.refresh')}
          </Button>
        }
      />

      {/* ── Erreur de chargement ────────────────────────────────── */}
      {list.isError && (
        <ErrorState
          error={list.error}
          onRetry={() => void list.refetch()}
          isPending={list.isFetching}
          retryLabel={tableT('page.retry')}
          variant="inline"
          className="mb-5"
        />
      )}

      {/* ── Table ────────────────────────────────────────────────── */}
      {!list.isError && (
        <PlatformOrganizationsTable
          data={list.data?.items ?? []}
          query={query}
          nextCursor={list.data?.nextCursor}
          isLoading={list.isFetching}
          onQueryChange={setQuery}
          actions={rowActions}
          onRowClick={(org) => setOverlayTarget({ mode: 'view', id: org.id })}
          className="w-full"
          emptyTitle={tableT('emptyTitle')}
          emptyDescription={tableT('emptyDescription')}
          skeletonRows={8}
        />
      )}
    </PageContainer>
  );
}
