'use client';

/**
 * @module admin/users/[id]/permissions/page
 * @description **Vue détaillée des rôles et permissions effectifs d'un
 * compte** — page affichée sur `/admin/users/{userId}/permissions`.
 *
 * **Page mono-fichier auto-suffisante** — orchestre :
 *
 *   1. **Lecture des paramètres** — `userId` extrait via
 *      `React.use(params)` (params asynchrones Next.js 15+), validé
 *      comme UUID canonique avant toute requête.
 *   2. **Chargement des données** — deux queries parallèles :
 *        - `usePlatformUser(userId)` — profil (nom, email, avatar) ;
 *        - `usePlatformUserPermissions(userId)` — attributions
 *          (plateforme + organisations) avec permissions effectives
 *          résolues et descriptions incluses.
 *   3. **Agrégation des permissions** — un Map déduplique les
 *      permissions identiques (une même permission peut être héritée
 *      de plusieurs rôles) et conserve **toutes** les sources
 *      d'attribution pour traçabilité (audit).
 *   4. **UI pro** — Header + summary stats (3 cards) + 2 sections :
 *      attributions (cards grid, référence vers overlay grant) et
 *      permissions effectives (table avec sources cliquables).
 *
 * **Reference links — overlay navigation** :
 *
 *   Toutes les valeurs qui pointent vers une ressource avec un
 *   overlay ouvert (défini dans `features/access/overlay/registry.tsx`)
 *   sont **cliquables** via `<ReferenceLink>`. Chaque clic ouvre
 *   l'overlay correspondant dans le contexte courant (pas de perte
 *   de la page) :
 *
 *   - **`grantedBy`** → user detail overlay
 *     (`adminPaths.users` + `mode: 'view'`).
 *   - **Titre de rôle** (card assignment) → grant detail overlay
 *     (`adminPaths.accessControl.platformRoleAssignments` +
 *     `mode: 'view'`). Le grant affiche le rôle, le user, l'org
 *     et l'audit trail complet.
 *   - **"View assignment →"** (footer card) → grant detail overlay
 *     (même destination que le titre, affordance explicite).
 *   - **Badge source** (permission list) → grant detail overlay
 *     (chaque badge = un grant spécifique, cliquable).
 *
 * **Design pro — polish appliqué** :
 *
 *   - **Summary stats** — 3 cards au-dessus des sections :
 *     rôle(s) plateforme, rôle(s) d'organisation, permissions
 *     uniques. Chaque card a icône accentuée + compteur
 *     tabulaire.
 *   - **Assignment cards** — `bg-card/50 hover:bg-card/90`,
 *     transition `border-primary/20` au survol, accent scope
 *     (platform = primary, org = violet), chip roleCode.
 *   - **Permission table** — header sticky uppercase, chip
 *     permission code, description `leading-relaxed`, badges
 *     source cliquables.
 *   - **Empty states** — cercle icon + titre + description,
 *     `border-dashed`, centré.
 *
 * ⚠️ **`React.use(params)` — pattern Next.js 15+** — les `params`
 *    sont une Promise dans les Client Components. `use()` débloque
 *    la valeur de manière synchrone (React Suspense géré auto par
 *    Next.js). Alternative incorrecte : `await params` (interdit
 *    dans un composant synchrone).
 *
 * ⚠️ **`isUserId` — validation UUID stricte** — `notFound()` est
 *    appelé AVANT toute requête si l'ID n'est pas un UUID canonique.
 *    Évite un appel inutile `/v1/platform/users/garbage` côté API
 *    (qui retournerait 404 de toute façon, mais avec une latence
 *    réseau + logs serveur inutiles).
 *
 * ⚠️ **Agrégation — Map par `permissionCode`** — une même permission
 *    (`organization.read` par exemple) peut être héritée de plusieurs
 *    rôles (plateforme admin + org owner). Le Map déduplique la
 *    permission mais conserve la liste complète des sources
 *    (roleLabel + orgName + grantId) pour audit. Le tri est
 *    alphabétique sur `code` pour stabilité de l'affichage.
 *
 * ⚠️ **`adminPaths.accessControl.platformRoleAssignments` — path de
 *    l'overlay grant** — si ton `adminPaths` expose un chemin
 *    différent (ex. `adminPaths.grants`,
 *    `adminPaths.platformRoleAssignments`), adapte la constante
 *    `GRANT_OVERLAY_BASE` en tête de fichier. Le reste du composant
 *    est agnostique.
 *
 * ⚠️ **`ReferenceLink` — composant partagé** — rend un `<a>` stylé
 *    (soulignement au hover, offset propre). Il accepte `href`,
 *    `children`, `className`. Ne remplace PAS un `<button>` —
 *    uniquement pour les liens de navigation. Les mutations
 *    (delete/revoke) utilisent `<Button variant="destructive">`.
 *
 * ⚠️ **i18n — `auth.userAdministration.permissions.*`** — clés
 *    utilisées :
 *      - `eyebrow`, `title`, `description` ;
 *      - `roleCount`, `permissionCount` ;
 *      - `stats.platformRoles`, `stats.orgRoles`,
 *        `stats.uniquePermissions` ; ← **nouvelles clés**
 *      - `sections.{assignments,assignmentsDescription,permissions,
 *        permissionsDescription}` ;
 *      - `empty.{noRolesTitle,noRolesDescription,noPermissionsTitle,
 *        noPermissionsDescription}` ;
 *      - `scopes.{platform,organization}` ;
 *      - `metadata.{grantedBy,grantedAt,organization,membershipId,
 *        period,validUntil,reason,unbounded}` ;
 *      - `columns.{permission,roles}` ;
 *      - `permissionSource.{platform,organization}` ;
 *      - `actions.viewGrant` ; ← **nouvelle clé**
 *      - `metadata.unbounded`.
 *
 *    ⚠️ **3 nouvelles clés à ajouter** côté `messages/{locale}.json` :
 *      - `stats.platformRoles` — "Rôles plateforme" ;
 *      - `stats.orgRoles` — "Rôles d'organisation" ;
 *      - `stats.uniquePermissions` — "Permissions uniques" ;
 *      - `actions.viewGrant` — "Voir l'attribution".
 *
 * Dépend de :
 *   - `react` (`use`)
 *   - `next/navigation` (`notFound`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@hugeicons/core-free-icons` (`ArrowRight01Icon`,
 *     `Building03Icon`, `Key01Icon`, `Shield01Icon`,
 *     `UserKeyFreeIcons`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/components/badge` (`Badge`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/common/date-display` (`DateDisplay`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/layout/page-container` (`PageContainer`)
 *   - `@/components/layout/page-header` (`PageHeader`,
 *     `PageHeaderValue`)
 *   - `@/components/layout/route-loading-state`
 *     (`LoadingState`)
 *   - `@/components/tables/factory` (`ReferenceLink`)
 *   - `@/features/auth/hooks/platform/use-users`
 *     (`usePlatformUser`, `usePlatformUserPermissions`)
 *   - `@/features/auth/users/user-picker` (`UserPicker`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/lib/constants/routes` (`adminPaths`, `overlayPath`)
 *
 * Contrats backend :
 *   - `GET /v1/platform/users/{id}` pour le profil ;
 *   - `GET /v1/platform/users/{id}/permissions` pour les attributions
 *     et permissions effectives.
 *   La route backend applique `platform.manage_users` et les policies
 *   RLS.
 *
 * Utilisé par :
 *   - Route `/[locale]/(app)/admin/users/{userId}/permissions`
 *   - Navigation depuis `/admin/users` (menu contextuel de chaque
 *     ligne)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users, user_sessions)
 *   - `0003_organizations_access` (roles, role_permissions,
 *     platform_role_assignments)
 *   - `0011_row_level_security` (RLS)
 *   - `0021_rls_supabase_hardening` (RLS Supabase)
 */

import { use } from 'react';
import { notFound } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import {
  ArrowRight01Icon,
  Building03Icon,
  Key01Icon,
  Shield01Icon,
  User,
  UserKeyFreeIcons,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { UserRolePermissionAssignmentResponse } from '@workspace/contracts';

import { Badge } from '@workspace/ui/components/badge';
import { cn } from '@workspace/ui/lib/utils';

import { DateDisplay } from '@/components/common/date-display';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { MetadataItem } from '@/components/common/metadata-item';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import {
  usePlatformUser,
  usePlatformUserPermissions,
} from '@/features/auth/hooks/platform/use-users';
import { UserPicker } from '@/features/auth/users/user-picker';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Base path pour les overlays de détail d'attribution de rôle.
 *
 * ⚠️ **Si ton `adminPaths` expose un chemin différent** (ex.
 *    `adminPaths.grants`, `adminPaths.platformRoleAssignments`,
 *    `adminPaths.accessControlRoleAssignments`), adapte cette
 *    constante — le reste du composant reste inchangé.
 *
 * Doit correspondre à la base path qui déclenche l'overlay
 * `GrantsDetails` (voir `features/access/overlay/registry.tsx`).
 */
const GRANT_OVERLAY_BASE = adminPaths.grants;

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Paramètres asynchrones transmis à la route dynamique par Next.js.
 */
interface PageProps {
  /** UUID du compte utilisateur contenu dans le segment `[id]`. */
  params: Promise<{ id: string }>;
}

/**
 * Identifiant du compte dont les droits sont consultés.
 */
interface UserPermissionsViewProps {
  /** UUID du compte plateforme courant. */
  userId: string;
}

/**
 * Source agrégée d'une permission — représente UN grant spécifique qui
 * octroie la permission au user.
 *
 * ⚠️ **Une permission peut avoir plusieurs sources** — par exemple
 *    `organization.read` peut venir du rôle `platform_admin` (source
 *    platform) ET du rôle `org_owner` d'une organisation
 *    (source organization). Le badge affiche chaque source
 *    indépendamment pour que l'auditeur voie la traçabilité complète.
 */
interface PermissionSource {
  /** UUID du grant (assignmentId) — permet d'ouvrir le détail. */
  id: string;
  /** Source : `platform` (rôle global) ou `organization` (rôle org). */
  source: 'platform' | 'organization';
  /** Libellé du rôle porteur. */
  roleLabel: string;
  /** Nom de l'organisation (null si source platform). */
  organizationName: string | null;
}

/**
 * Permission dédupliquée avec toutes ses sources d'attribution.
 */
interface AggregatedPermission {
  /** Code unique de la permission (`organization.read`). */
  code: string;
  /** Description localisée (résolue côté backend). */
  description: string;
  /** Sources multiples — chaque grant qui octroie cette permission. */
  assignments: PermissionSource[];
}

/**
 * Attribution de rôle telle que renvoyée par l'API des permissions.
 */
type UserRolePermissionAssignment = UserRolePermissionAssignmentResponse;

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Vérifie le format de l'identifiant avant toute requête vers l'API.
 *
 * ⚠️ **Appelé AVANT le mount des hooks de query** — si l'id est
 *    invalide, `notFound()` est invoqué et la page rend un 404 sans
 *    avoir émis une requête HTTP inutile vers
 *    `/v1/platform/users/{garbage}`.
 *
 * @param id — segment utilisateur reçu dans l'URL.
 * @returns `true` si l'identifiant est un UUID canonique (v1-8,
 *          variante RFC).
 */
function isUserId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

// ════════════════════════════════════════════════════════════════════════════
// PAGE — export default (route entry)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Rend la page scoppée des permissions d'un compte plateforme.
 *
 * @param props — voir `PageProps`.
 * @returns Page des rôles et permissions, ou 404 si l'identifiant est
 *          invalide.
 */
export default function UserPermissionsPage({ params }: PageProps) {
  const { id } = use(params);
  if (!isUserId(id)) notFound();

  return <UserPermissionsView userId={id} />;
}

// ════════════════════════════════════════════════════════════════════════════
// VIEW — composant principal
// ════════════════════════════════════════════════════════════════════════════

/**
 * Charge le profil et les droits effectifs, puis regroupe les
 * permissions identiques en conservant toutes leurs sources
 * d'attribution.
 *
 * @param props — voir `UserPermissionsViewProps`.
 * @returns États de chargement/erreur, summary stats, attributions
 *          (cards) et permissions effectives (table).
 */
function UserPermissionsView({ userId }: UserPermissionsViewProps) {
  const t = useTranslations('auth.userAdministration.permissions');
  const tLoading = useTranslations('auth.userAdministration.loading.permissions');
  const locale = useLocale() as Locale;
  const user = usePlatformUser(userId);
  const access = usePlatformUserPermissions(userId);
  const assignments = access.data?.items ?? [];

  // ── Agrégation des permissions ─────────────────────────────────────
  const permissionMap = new Map<
    string,
    {
      description: string;
      assignments: PermissionSource[];
    }
  >();

  assignments.forEach((assignment) => {
    assignment.permissions.forEach((permission) => {
      const current = permissionMap.get(permission.code) ?? {
        description: permission.description,
        assignments: [],
      };
      current.assignments.push({
        id: assignment.assignmentId,
        source: assignment.source,
        roleLabel: assignment.roleLabel,
        organizationName: assignment.organizationName,
      });
      permissionMap.set(permission.code, current);
    });
  });

  const permissions: AggregatedPermission[] = [...permissionMap]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([code, details]) => ({
      code,
      description: details.description,
      assignments: details.assignments,
    }));

  // ── Dérivés ────────────────────────────────────────────────────────
  const error = user.error ?? access.error;
  const isPending = user.isPending || access.isPending;
  const platformRolesCount = assignments.filter((a) => a.source === 'platform').length;
  const orgRolesCount = assignments.filter((a) => a.source === 'organization').length;

  // ── Overlay link helpers ───────────────────────────────────────────
  const userOverlayHref = (targetUserId: string) =>
    overlayPath(adminPaths.users, { mode: 'view', id: targetUserId });
  const grantOverlayHref = (grantId: string) =>
    overlayPath(GRANT_OVERLAY_BASE, { mode: 'view', id: grantId });

  // ── États d'erreur & chargement ────────────────────────────────────
  if (error) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={error}
          onRetry={() => {
            void user.refetch();
            void access.refetch();
          }}
          isPending={user.isFetching || access.isFetching}
          variant="inline"
        />
      </PageContainer>
    );
  }

  if (isPending || !user.data || !access.data) {
    return (
      <PageContainer as="main" size="wide">
        <LoadingState
          variant="centered"
          label={tLoading('title')}
          description={tLoading('description')}
        />
      </PageContainer>
    );
  }

  // ── Rendu ──────────────────────────────────────────────────────────
  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('eyebrow')}
        eyebrowIcon={Key01Icon}
        title={t.rich('title', {
          name: user.data.fullName,
          userName: (chunks) => <PageHeaderValue>{chunks}</PageHeaderValue>,
        })}
        description={t('description')}
        badges={[
          { label: t('roleCount', { count: assignments.length }), icon: User },
          { label: t('permissionCount', { count: permissions.length }), icon: Key01Icon },
        ]}
        actions={<UserPicker userId={userId} mode="permissions" compact />}
        className="mb-6"
      />

      {/* ── Summary stats ─────────────────────────────────────────── */}
      <div className="mb-8 grid gap-3 sm:grid-cols-3">
        <StatCard
          icon={Shield01Icon}
          label={t('stats.platformRoles')}
          value={platformRolesCount}
          accent="primary"
        />
        <StatCard
          icon={Building03Icon}
          label={t('stats.orgRoles')}
          value={orgRolesCount}
          accent="violet"
        />
        <StatCard
          icon={Key01Icon}
          label={t('stats.uniquePermissions')}
          value={permissions.length}
          accent="emerald"
        />
      </div>

      {/* ── Attributions ──────────────────────────────────────────── */}
      <DetailFieldSet
        title={t('sections.assignments')}
        description={t('sections.assignmentsDescription')}
        className="mb-10"
      >
        {assignments.length === 0 ? (
          <EmptyState
            variant="compact"
            icon={UserKeyFreeIcons}
            title={t('empty.noRolesTitle')}
            description={t('empty.noRolesDescription')}
            className="min-h-44 max-w-none rounded-lg border border-dashed"
          />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {assignments.map((assignment) => (
              <AssignmentCard
                key={assignment.assignmentId}
                assignment={assignment}
                locale={locale}
                userOverlayHref={userOverlayHref}
                grantOverlayHref={grantOverlayHref}
                t={t}
              />
            ))}
          </div>
        )}
      </DetailFieldSet>

      {/* ── Permissions effectives ────────────────────────────────── */}
      <DetailFieldSet
        title={t('sections.permissions')}
        description={t('sections.permissionsDescription')}
      >
        {permissions.length === 0 ? (
          <EmptyState
            variant="compact"
            icon={Key01Icon}
            title={t('empty.noPermissionsTitle')}
            description={
              assignments.length === 0
                ? t('empty.noRolesDescription')
                : t('empty.noPermissionsDescription')
            }
            className="min-h-44 max-w-none rounded-lg border border-dashed"
          />
        ) : (
          <PermissionsTable permissions={permissions} grantOverlayHref={grantOverlayHref} t={t} />
        )}
      </DetailFieldSet>
    </PageContainer>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// SUBCOMPONENTS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Card statistique pour le summary bar.
 */
function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: IconSvgElement;
  label: string;
  value: number;
  accent: 'primary' | 'violet' | 'emerald';
}) {
  const accentClass =
    accent === 'violet'
      ? 'bg-violet-500/10 text-violet-600 dark:text-violet-400'
      : accent === 'emerald'
        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
        : 'bg-primary/10 text-primary';

  return (
    <div className="border-border bg-card/50 flex items-center gap-3 rounded-lg border px-4 py-3 shadow-sm">
      <span
        className={cn('flex size-10 shrink-0 items-center justify-center rounded-lg', accentClass)}
        aria-hidden
      >
        <HugeiconsIcon icon={icon} className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-muted-foreground truncate text-xs font-medium">{label}</p>
        <p className="text-foreground mt-0.5 text-2xl font-semibold tabular-nums">{value}</p>
      </div>
    </div>
  );
}

/**
 * Card d'attribution — affiche le rôle, sa portée (platform/org),
 * les métadonnées d'audit et un lien vers le détail du grant.
 */
function AssignmentCard({
  assignment,
  locale,
  userOverlayHref,
  grantOverlayHref,
  t,
}: {
  assignment: UserRolePermissionAssignment;
  locale: Locale;
  userOverlayHref: (userId: string) => string;
  grantOverlayHref: (grantId: string) => string;
  t: ReturnType<typeof useTranslations<'auth.userAdministration.permissions'>>;
}) {
  const isPlatform = assignment.source === 'platform';
  const ScopeIcon = isPlatform ? Shield01Icon : Building03Icon;
  const scopeAccent = isPlatform
    ? 'bg-primary/10 text-primary ring-primary/15'
    : 'bg-violet-500/10 text-violet-600 ring-violet-500/15 dark:text-violet-400';

  return (
    <article className="border-border bg-card/50 hover:border-primary/20 hover:bg-card/90 group flex flex-col gap-4 rounded-lg border p-5 shadow-sm transition-all">
      {/* ── Header : icône scope + rôle + badge portée ──────────── */}
      <header className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={cn(
              'flex size-11 shrink-0 items-center justify-center rounded-lg ring-1',
              scopeAccent,
            )}
            aria-hidden
          >
            <HugeiconsIcon icon={ScopeIcon} className="size-5" />
          </span>
          <div className="min-w-0">
            <ReferenceLink
              href={grantOverlayHref(assignment.assignmentId)}
              className="block text-base font-semibold tracking-tight underline-offset-4 hover:underline"
            >
              {assignment.roleLabel}
            </ReferenceLink>
            <code className="bg-muted text-muted-foreground mt-1 inline-block rounded px-1.5 py-0.5 font-mono text-[11px]">
              {assignment.roleCode}
            </code>
          </div>
        </div>
        <Badge variant={isPlatform ? 'default' : 'outline'} className="shrink-0">
          {isPlatform ? t('scopes.platform') : t('scopes.organization')}
        </Badge>
      </header>

      {/* ── Metadata grid ──────────────────────────────────────── */}
      <dl className="border-border grid gap-y-4 border-t pt-4">
        <MetadataItem label={t('metadata.grantedBy')}>
          <ReferenceLink
            href={userOverlayHref(assignment.grantedBy)}
            className="font-medium underline-offset-4 hover:underline"
          >
            {assignment.grantedByFullName}
          </ReferenceLink>
          <code className="text-muted-foreground block break-all font-mono text-[11px]">
            {assignment.grantedBy}
          </code>
        </MetadataItem>

        <MetadataItem label={t('metadata.grantedAt')}>
          <DateDisplay value={assignment.grantedAt} variant="datetime" locale={locale} />
        </MetadataItem>

        {assignment.source === 'organization' && (
          <>
            <MetadataItem label={t('metadata.organization')}>
              <span className="font-medium">{assignment.organizationName}</span>
            </MetadataItem>
            {assignment.membershipId && (
              <MetadataItem label={t('metadata.membershipId')}>
                <code className="break-all font-mono text-xs">{assignment.membershipId}</code>
              </MetadataItem>
            )}
            {(assignment.periodFrom || assignment.periodTo) && (
              <MetadataItem label={t('metadata.period')}>
                <span>
                  {assignment.periodFrom ?? t('metadata.unbounded')} –{' '}
                  {assignment.periodTo ?? t('metadata.unbounded')}
                </span>
              </MetadataItem>
            )}
            {assignment.validUntil && (
              <MetadataItem label={t('metadata.validUntil')}>
                <DateDisplay value={assignment.validUntil} variant="datetime" locale={locale} />
              </MetadataItem>
            )}
          </>
        )}

        {assignment.reason && (
          <MetadataItem label={t('metadata.reason')} className="sm:col-span-2">
            <p className="text-foreground whitespace-pre-wrap text-sm">{assignment.reason}</p>
          </MetadataItem>
        )}
      </dl>

      {/* ── Footer : lien "voir l'attribution" ──────────────────── */}
      <ReferenceLink
        href={grantOverlayHref(assignment.assignmentId)}
        className="text-primary inline-flex items-center gap-1.5 self-start text-sm font-medium underline-offset-4 hover:underline"
      >
        {t('actions.viewGrant')}
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          className="size-3.5 transition-transform group-hover:translate-x-0.5"
          aria-hidden
        />
      </ReferenceLink>
    </article>
  );
}

/**
 * Table des permissions effectives — chaque code + description +
 * badges de sources (chaque badge cliquable vers le grant
 * correspondant).
 */
function PermissionsTable({
  permissions,
  grantOverlayHref,
  t,
}: {
  permissions: AggregatedPermission[];
  grantOverlayHref: (grantId: string) => string;
  t: ReturnType<typeof useTranslations<'auth.userAdministration.permissions'>>;
}) {
  return (
    <div className="border-border bg-card/50 overflow-hidden rounded-lg border shadow-sm">
      {/* ── Header sticky ──────────────────────────────────────── */}
      <div className="text-muted-foreground bg-muted/40 hidden grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] gap-4 px-5 py-3 text-xs font-semibold uppercase tracking-wider md:grid">
        <span>{t('columns.permission')}</span>
        <span>{t('columns.roles')}</span>
      </div>

      {/* ── Rows ───────────────────────────────────────────────── */}
      <ul className="divide-border divide-y">
        {permissions.map((permission) => (
          <li
            key={permission.code}
            className="hover:bg-muted/30 grid gap-3 px-5 py-4 transition-colors md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:items-center md:gap-5"
          >
            <div className="min-w-0">
              <code className="bg-muted text-foreground inline-block max-w-full break-all rounded px-2 py-1 font-mono text-xs font-semibold">
                {permission.code}
              </code>
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                {permission.description}
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {permission.assignments.map((source) => {
                const SourceIcon = source.source === 'platform' ? Shield01Icon : Building03Icon;
                const label =
                  source.source === 'organization' && source.organizationName
                    ? t('permissionSource.organization', {
                        role: source.roleLabel,
                        organization: source.organizationName,
                      })
                    : t('permissionSource.platform', {
                        role: source.roleLabel,
                      });

                return (
                  <ReferenceLink
                    key={source.id}
                    href={grantOverlayHref(source.id)}
                    className="inline-block"
                  >
                    <Badge
                      variant="outline"
                      className="hover:border-primary/30 hover:bg-muted gap-1.5 transition-colors"
                    >
                      <HugeiconsIcon icon={SourceIcon} className="size-3.5" aria-hidden />
                      {label}
                    </Badge>
                  </ReferenceLink>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
