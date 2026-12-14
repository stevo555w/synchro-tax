'use client';

/**
 * Rôle : **Page de gestion des comptes utilisateur** — vue admin
 * affichée sur `/admin/users`. Combine dans UN SEUL fichier :
 *
 *   1. **Parsing des searchParams** — lecture des filtres URL
 *      (`status`, `roleScopeKind`, `locale`, `hasEmail`, `hasPhone`,
 *      `emailVerified`, `phoneVerified`, `createdAfter`,
 *      `createdBefore`, `search`, `cursor`, `limit`).
 *   2. **État des filtres** — `query` (filtres et pagination), initialisé
 *      depuis l'URL et modifiable depuis la table.
 *   3. **Data fetching** — `useUsers(query)` (TanStack Query).
 *   4. **Interface admin** — PageHeader avec filtres actifs, actualisation,
 *      erreurs explicites et `<PlatformUsersTable>` paginée.
 *   5. **Actions de compte** — le menu ouvre l'overlay URL (`view`, `edit`
 *      et `form=status|anonymize`) ou navigue vers une ressource scoppée
 *      (permissions, sessions, consentements, appareils, MFA et identités
 *      OAuth). La création est désactivée.
 *
 * **Architecture mono-fichier** — 4 niveaux de composants/fonctions :
 *
 *   - `UsersPage` (export default) — `<Suspense>` boundary pour
 *     `useSearchParams()` (requirement Next.js 15).
 *   - `UsersPageInner` — lit `searchParams`, parse en `initialQuery`,
 *     force un remount via `key` quand l'URL change.
 *   - `UsersManagementView` — composant principal (state, mutations,
 *     UI admin). Reçoit `initialQuery` déjà parsé.
 *   - `parseQueryFromURL` — helper pur, testable isolément.
 *
 * ⚠️ **`'use client'` obligatoire** — le fichier utilise
 *    `useSearchParams`, `useState`, `useMutation`, `useTranslations`,
 *    tous client-only. Il n'y a plus de Server Component wrapper
 *    (l'ancien `UsersPage` async a été absorbé).
 *
 * ⚠️ **`useSearchParams()` + `<Suspense>`** — Next.js 15 exige que
 *    `useSearchParams()` soit rendu DANS un `<Suspense>` boundary,
 *    sinon le build échoue avec `Missing Suspense boundary with
 *    useSearchParams`. Le fallback `null` suffit — la résolution est
 *    quasi-instantanée côté client (parsing URL pur).
 *
 * ⚠️ **`key={queryKey}` sur `<UsersManagementView>`** — quand
 *    `initialQuery` change **structurellement** (navigation vers une
 *    autre URL `/admin/users?...`), le composant remonte avec un
 *    state frais. Sans `key`, le `useState` lazy init ne se
 *    re-déclencherait pas et la table afficherait les résultats de
 *    l'ancienne URL. Comportement attendu : URL = source de vérité
 *    pour les filtres initiaux.
 *
 *    ⚠️ **Trade-off** — le remount perd le scroll position et tout
 *    state UI transitoire (drawers ouverts). Acceptable car
 *    l'utilisateur qui change l'URL via un lien externe s'attend à
 *    une "nouvelle" page. Les changements de filtre DANS la table
 *    (via `<PlatformUsersTable onQueryChange>`) ne touchent PAS
 *    l'URL → pas de remount, pas de perte de state.
 *
 * ⚠️ **`parseQueryFromURL` vs `readSingleParam`** — l'ancien helper
 *    recevait `Record<string, string | string[] | undefined>` (prop
 *    Next.js server). Désormais on lit via `URLSearchParams.get()`
 *    qui renvoie `string | null`. La conversion `|| undefined`
 *    traite les chaînes vides comme absentes (comportement
 *    équivalent — `if (search)` échoue aussi sur `''`).
 *
 * ⚠️ **Validation stricte des filtres** — seuls les valeurs
 *    reconnues sont appliquées :
 *      - `status` doit être dans `PLATFORM_USER_STATUSES` ;
 *      - `roleScopeKind` doit être une portée reconnue ;
 *      - `locale` doit être une locale supportée (`routing.locales`) ;
 *      - `hasEmail` / `hasPhone` / `emailVerified` / `phoneVerified`
 *        doivent être `'true'` ou `'false'` ;
 *      - `limit` doit être un entier `1..200`.
 *    Toute valeur invalide est silencieusement ignorée → défaut
 *    appliqué. Empêche un utilisateur de forcer `?limit=99999` ou
 *    `?status=hacked` via manipulation d'URL.
 *
 * ⚠️ **Mutations dans le formulaire dédié** — profil, statut et
 *    anonymisation sont gérés par `UsersForm`. Les réponses réussies
 *    invalident les queries utilisateurs avant la fermeture de l'overlay.
 *
 * ⚠️ **`rowActions` mémoïsé** — la table conserve des callbacks stables;
 *    l'ouverture de l'overlay utilise `history.pushState` sans recharger
 *    la page ni relancer les queries de liste.
 *
 * ⚠️ **Badges header dynamiques** — le `<PageHeader>` reçoit un
 *    tableau de badges qui reflète les filtres ACTIFS (badge gris
 *    par filtre non-null). Permet à l'admin de voir d'un coup
 *    d'œil ce qui est filtré, sans lire l'URL.
 *
 * ⚠️ **`loadedCount` — count de la page courante, pas du total** —
 *    `usersQuery.data?.items?.length` renvoie le nombre d'items
 *    chargés sur CETTE page (≤ limit), pas le total global. Le
 *    label i18n `currentPageCount` précise "sur cette page".
 *
 * ⚠️ **i18n** — les libellés de filtres et de colonnes utilisent
 *    `auth.platformUsers.table.*`; les statuts utilisent `statuses.*`.
 *    Les détails, états de chargement et aides de formulaire sont
 *    localisés dans les six catalogues pris en charge.
 *
 * Dépend de :
 *   - `react` (`useMemo`, `useState`, `useCallback`, `Suspense`)
 *   - `next/navigation` (`useSearchParams`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `lucide-react` (`RefreshCw`)
 *   - `@hugeicons/core-free-icons` (`Shield01Icon`)
 *   - `@workspace/contracts` (type de la requête paginée)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/page-header` (`PageHeader`)
 *   - `@/components/tables/factory` (`getLocalePresentation`)
 *   - `@/features/auth/users/table/table` (`PlatformUsersTable`)
 *   - `@/features/auth/users/table/types` (`PlatformUser`,
 *     `PlatformUserColumnConfig`, `PlatformUserColumnId`,
 *     `USER_ROLE_SCOPE_FILTERS`, `PLATFORM_USER_STATUSES`)
 *   - `@/features/auth/hooks/platform/use-users` (`useUsers`)
 *   - `@/lib/constants/routes` (`setOverlayTarget`)
 *   - `@/i18n/routing` (`routing` — validation locales)
 *   - `@/lib/utils` (`getErrorMessage`, `isOneOf`, `roleLabel`)
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/users`
 *   - Navigation depuis `/admin` (module index), sidebar admin,
 *     command menu
 *
 * Migrations d'origine :
 *   - `0002_identity` (users)
 *   - `0019_channels_security` (locale FK)
 *   - `0021_rls_supabase_hardening` (RLS sur users — accès admin
 *     via `platform.manage_users`)
 */

import * as React from 'react';
import { Suspense } from 'react';
import { RefreshCw } from 'lucide-react';
import { Shield01Icon } from '@hugeicons/core-free-icons';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import type { PlatformUsersControllerListQuery } from '@workspace/contracts';
import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { useRouter } from '@/i18n/navigation';
import { getLocalePresentation } from '@/components/tables/factory';
import { PlatformUsersTable } from '@/features/auth/users/table/table';
import type {
  PlatformUser,
  PlatformUserColumnConfig,
  PlatformUserColumnId,
} from '@/features/auth/users/table/types';
import { PLATFORM_USER_STATUSES, USER_ROLE_SCOPE_FILTERS } from '@/features/auth/users/table/types';
import { useUsers } from '@/features/auth/hooks/platform/use-users';
import { routing } from '@/i18n/routing';
import { adminPaths, setOverlayTarget, type AdminUserScopedResource } from '@/lib/constants/routes';
import { getErrorMessage, isOneOf } from '@/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Colonnes actives de la table admin — configuration "wide" avec la
 * majorité des métadonnées visibles. Les colonnes audit-only ou
 * redondantes (`id`, `email`, `updatedAt`, `anonymizedAt`) restent
 * disponibles via le column selector de la table (cf.
 * `HIDDEN_USER_COLUMNS`).
 */
const USER_COLUMN_CONFIG: PlatformUserColumnConfig = {
  showId: true,
  showFullName: true,
  showEmail: true,
  showEmailVerifiedAt: true,
  showPhoneE164: true,
  showPhoneVerifiedAt: true,
  showStatus: true,
  showRoles: true,
  showLocale: true,
  showLastLoginAt: true,
  showCreatedAt: true,
  showUpdatedAt: true,
  showAnonymizedAt: true,
  showActions: true,
};

/**
 * Colonnes masquées par défaut — l'admin peut les réactiver via le
 * column selector de `<PlatformUsersTable>`. Choix UX : `id` et
 * `email` sont redondants avec `fullName` + le détail user (drawer),
 * `updatedAt` / `anonymizedAt` sont audit-only (rarement consultés en
 * liste).
 */
const HIDDEN_USER_COLUMNS: PlatformUserColumnId[] = ['id', 'email', 'updatedAt', 'anonymizedAt'];

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Parse les `searchParams` URL en `PlatformUsersControllerListQuery`
 * validé. Toute valeur invalide est silencieusement ignorée.
 *
 * ⚠️ **Pure function** — aucun side-effect, aucun `window`, aucun
 *    hook. Testable avec un `URLSearchParams` mock.
 *
 * ⚠️ **Validation stricte** — cf. JSDoc de fichier pour la liste
 *    exacte des contraintes (`status ∈ PLATFORM_USER_STATUSES`,
 *    `limit ∈ [1, 200]`, etc.).
 *
 * @param sp — `URLSearchParams` de l'URL courante, ou `null` si non
 *             encore disponible (Suspense boundary en cours).
 * @returns Query object validé (vide si aucun filtre appliqué).
 */
function parseQueryFromURL(sp: URLSearchParams | null): PlatformUsersControllerListQuery {
  if (!sp) return {};

  const query: PlatformUsersControllerListQuery = {};

  const search = sp.get('search') || undefined;
  const cursor = sp.get('cursor') || undefined;
  const limitValue = Number(sp.get('limit'));
  const status = sp.get('status') || undefined;
  const roleScopeKind = sp.get('roleScopeKind') || undefined;
  const locale = sp.get('locale') || undefined;
  const hasEmail = sp.get('hasEmail') || undefined;
  const hasPhone = sp.get('hasPhone') || undefined;
  const emailVerified = sp.get('emailVerified') || undefined;
  const phoneVerified = sp.get('phoneVerified') || undefined;
  const createdAfter = sp.get('createdAfter') || undefined;
  const createdBefore = sp.get('createdBefore') || undefined;

  if (search) query.search = search;
  if (cursor) query.cursor = cursor;
  if (Number.isInteger(limitValue) && limitValue >= 1 && limitValue <= 200) {
    query.limit = limitValue;
  }
  if (isOneOf(status, PLATFORM_USER_STATUSES)) query.status = status;
  if (isOneOf(roleScopeKind, USER_ROLE_SCOPE_FILTERS)) {
    query.roleScopeKind = roleScopeKind;
  }
  if (isOneOf(locale, routing.locales)) query.locale = locale;
  if (hasEmail === 'true' || hasEmail === 'false') {
    query.hasEmail = hasEmail === 'true';
  }
  if (hasPhone === 'true' || hasPhone === 'false') {
    query.hasPhone = hasPhone === 'true';
  }
  if (emailVerified === 'true' || emailVerified === 'false') {
    query.emailVerified = emailVerified === 'true';
  }
  if (phoneVerified === 'true' || phoneVerified === 'false') {
    query.phoneVerified = phoneVerified === 'true';
  }
  if (createdAfter) query.createdAfter = createdAfter;
  if (createdBefore) query.createdBefore = createdBefore;

  return query;
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE — export default (Suspense boundary)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Page admin `/admin/users`. Entrée Suspense-wrapped pour
 * `useSearchParams()`.
 */
export default function UsersPage() {
  return (
    <Suspense fallback={null}>
      <UsersPageInner />
    </Suspense>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// INNER — lecture des params + parsing
// ════════════════════════════════════════════════════════════════════════════

/**
 * Composant interne — sépare la lecture de `useSearchParams()` (qui
 * doit être dans `<Suspense>`) du rendu principal.
 */
function UsersPageInner() {
  const searchParams = useSearchParams();

  const initialQuery = React.useMemo(() => parseQueryFromURL(searchParams), [searchParams]);

  // `key` structurel : remount propre quand les filtres URL changent
  const queryKey = React.useMemo(() => JSON.stringify(initialQuery), [initialQuery]);

  return <UsersManagementView key={queryKey} initialQuery={initialQuery} />;
}

// ════════════════════════════════════════════════════════════════════════════
// VIEW — composant principal
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props de `<UsersManagementView>`.
 */
interface UsersManagementViewProps {
  /** Filtres initiaux parsés depuis l'URL (via `parseQueryFromURL`). */
  initialQuery: PlatformUsersControllerListQuery;
}

/**
 * Vue principale — orchestre les filtres, la table et l’overlay.
 *
 * @param props — filtres initiaux depuis l'URL.
 * @returns La page complète avec header, table et drawer d'action.
 */
function UsersManagementView({ initialQuery }: UsersManagementViewProps) {
  const t = useTranslations('auth.platformUsers.table');
  const statusT = useTranslations('statuses');
  const interfaceLocale = useLocale();
  const router = useRouter();
  const [query, setQuery] = React.useState<PlatformUsersControllerListQuery>(() => ({
    limit: 50,
    ...initialQuery,
  }));

  const usersQuery = useUsers(query);

  const rowActions = React.useMemo(
    () => ({
      onViewDetails: (user: PlatformUser) => setOverlayTarget({ mode: 'view', id: user.id }),
      onViewScopedResource: (user: PlatformUser, resource: AdminUserScopedResource) =>
        router.push(adminPaths.userResourceForUser(user.id, resource)),
      onEdit: (user: PlatformUser) =>
        setOverlayTarget({ mode: 'edit', id: user.id, formView: 'profile' }),
      onChangeStatus: (user: PlatformUser) =>
        setOverlayTarget({ mode: 'edit', id: user.id, formView: 'status' }),
      onAnonymize: (user: PlatformUser) =>
        setOverlayTarget({ mode: 'edit', id: user.id, formView: 'anonymize' }),
    }),
    [router],
  );

  const handleRefresh = React.useCallback(() => {
    void usersQuery.refetch();
  }, [usersQuery]);

  // ── Badges header ────────────────────────────────────────────────
  const loadedCount = usersQuery.data?.items?.length ?? 0;

  const headerBadges = [
    ...(usersQuery.data && !usersQuery.isError
      ? [{ label: t('page.currentPageCount', { count: loadedCount }) }]
      : []),
    ...(query.roleScopeKind
      ? [{ label: t('page.roleScopeFilter', { scope: t(`roleScopes.${query.roleScopeKind}`) }) }]
      : []),
    ...(query.status ? [{ label: t('page.statusFilter', { status: statusT(query.status) }) }] : []),
    ...(query.hasEmail !== undefined
      ? [
          {
            label: `${t('filters.hasEmail')}: ${query.hasEmail ? t('values.yes') : t('values.no')}`,
          },
        ]
      : []),
    ...(query.hasPhone !== undefined
      ? [
          {
            label: `${t('filters.hasPhone')}: ${query.hasPhone ? t('values.yes') : t('values.no')}`,
          },
        ]
      : []),
    ...(query.emailVerified !== undefined
      ? [
          {
            label: `${t('filters.emailVerified')}: ${
              query.emailVerified ? t('values.verified') : t('values.notVerified')
            }`,
          },
        ]
      : []),
    ...(query.phoneVerified !== undefined
      ? [
          {
            label: `${t('filters.phoneVerified')}: ${
              query.phoneVerified ? t('values.verified') : t('values.notVerified')
            }`,
          },
        ]
      : []),
    ...(query.locale
      ? [
          {
            label: `${t('filters.locale')}: ${
              getLocalePresentation(query.locale, interfaceLocale).label
            }`,
          },
        ]
      : []),
  ];

  // ── Rendu ────────────────────────────────────────────────────────
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={Shield01Icon}
        title={t('page.title')}
        description={t('page.description')}
        badges={headerBadges}
        className="mb-6"
        actions={
          <Button
            type="button"
            variant="outline"
            className="h-10 w-fit shrink-0 gap-2 rounded-lg px-4"
            onClick={handleRefresh}
            disabled={usersQuery.isFetching}
          >
            <RefreshCw
              className={usersQuery.isFetching ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden="true"
            />
            {usersQuery.isFetching ? t('page.refreshing') : t('page.refresh')}
          </Button>
        }
      />

      {/* ── Erreur de chargement ────────────────────────────────── */}
      {usersQuery.isError && (
        <ErrorState
          error={usersQuery.error}
          title={t('page.loadErrorTitle')}
          description={getErrorMessage(usersQuery.error, t('page.loadErrorDescription'))}
          onRetry={() => void usersQuery.refetch()}
          isPending={usersQuery.isFetching}
          retryLabel={t('page.retry')}
          variant="inline"
          className="mb-5"
        />
      )}

      {/* ── Table ────────────────────────────────────────────────── */}
      {!usersQuery.isError && (
        <>
          <PlatformUsersTable
            data={usersQuery.data?.items ?? []}
            query={query}
            nextCursor={usersQuery.data?.nextCursor}
            isLoading={usersQuery.isFetching}
            onQueryChange={setQuery}
            actions={rowActions}
            variant="simple"
            columnConfig={USER_COLUMN_CONFIG}
            hiddenColumns={HIDDEN_USER_COLUMNS}
            onRowClick={(user) => setOverlayTarget({ mode: 'view', id: user.id })}
            className="rounded-xl"
            emptyTitle={t('page.emptyTitle')}
            emptyDescription={t('page.emptyDescription')}
            emptyMessage={t('page.emptyMessage')}
            skeletonRows={8}
          />
        </>
      )}
    </PageContainer>
  );
}
