'use client';

/**
 * Fiche détaillée d'un compte utilisateur plateforme — overlay admin.
 *
 * **Structure (v2)** :
 *   1. **En-tête** — avatar + nom + email + badge de statut.
 *   2. **Coordonnées** — email, téléphone et leurs vérifications
 *      (remontés en haut : ce sont les informations les plus
 *      consultées pour l'audit et le support).
 *   3. **Identité** — nom complet, locale.
 *   4. **Ressources** — chaque ressource subordonnée devient un
 *      `<DetailFieldSet>` autonome avec :
 *        - un titre et une description (i18n) ;
 *        - un **effectif** (données réelles disponibles) ;
 *        - un lien **« Voir plus »** vers la page dédiée
 *          (`/admin/users/:id/<resource>`).
 *      Le terme « ressource du compte » est retiré — chaque
 *      fieldset est autonome. Les 6 ressources :
 *        `permissions`, `sessions`, `devices`, `consents`,
 *        `mfa-factors`, `oauth-identities`.
 *   5. **Activité** — createdAt, updatedAt, lastLoginAt,
 *      anonymizedAt.
 *   6. **Barre d'actions** — statut, anonymisation, édition
 *      (masquée si anonymisé).
 *
 * **Accès plateforme** — la fiche et ses sous-ressources ne sont chargées
 *    qu'avec `platform.manage_users`; un accès refusé n'émet aucune requête
 *    utilisateur.
 *
 * **Données plateforme** — les résumés utilisent les hooks
 *    `/v1/platform/users/:id/*` déjà disponibles pour les sessions,
 *    appareils, consentements, facteurs MFA et identités OAuth.
 *    Les informations sont chargées en parallèle avec la fiche du compte.
 *
 * ⚠️ **`permissions` — effectif complet** — La ressource
 *    `permissions` affiche l'ENSEMBLE des rôles plateforme + org
 *    (`user.platformRoles` + `user.organizationRoles`). C'est
 *    l'« effectif » le plus fiable disponible sans hook dédié.
 *
 * ⚠️ **`sessions` — effectif partiel** — Affiche
 *    `user.lastLoginAt` comme résumé. La liste complète des
 *    sessions actives nécessite `usePlatformUserSessions(userId)`.
 *
 * ⚠️ **`devices` / `consents` / `mfa-factors` / `oauth-identities`**
 *    — Actuellement sans résumé (pas de données disponibles).
 *    Seul le lien « Voir plus » est affiché. Le fieldset reste
 *    structuré pour recevoir les données dès que les hooks
 *    plateforme seront créés.
 *
 * Dépend de :
 *   - `react` (`ReactNode`)
 *   - `next-intl` (`useTranslations`, `useLocale`)
 *   - `@hugeicons/core-free-icons` (icônes sections + actions)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@workspace/ui/components/{avatar,badge,button}`
 *   - `@/components/common/date-display`
 *   - `@/components/common/detail-action-bar`
 *   - `@/components/common/detail-fieldset`
 *   - `@/components/common/error-state`
 *   - `@/components/common/status-badge`
 *   - `@/components/common/unavailable-value`
 *   - `@/components/layout/route-loading-state`
 *   - `@/components/layout/resource-overlay` (`ResourceDetailsProps`)
 *   - `@/components/tables/factory` (`getLocalePresentation`)
 *   - `@/features/auth/hooks/platform/use-users` (`usePlatformUser`)
 *   - `@/i18n/routing` (`Locale`)
 *   - `@/i18n/navigation` (`Link`)
 *   - `@/lib/constants/routes` (`adminPaths`,
 *     `AdminUserScopedResource`)
 *
 * Utilisé par :
 *   - `features/auth/overlay/registry.tsx`
 *
 * ════════════════════════════════════════════════════════════════════════
 * Clés i18n à ajouter (namespace `auth.platformUsers.table`)
 * ════════════════════════════════════════════════════════════════════════
 *
 * **Sections** (titres de fieldsets) :
 *   `detail.sections.contact`          → "Coordonnées"
 *   `detail.sections.identity`         → "Identité"
 *   `detail.sections.permissions`      → "Permissions & rôles"
 *   `detail.sections.sessions`         → "Sessions"
 *   `detail.sections.devices`          → "Appareils"
 *   `detail.sections.consents`         → "Consentements"
 *   `detail.sections.mfaFactors`       → "Facteurs MFA"
 *   `detail.sections.oauthIdentities`  → "Identités OAuth"
 *   `detail.sections.activity`         → "Activité"
 *
 * **Descriptions** (sous-titres de fieldsets de ressources) :
 *   `detail.descriptions.permissions`  → "Rôles plateforme et organisation attribués à ce compte."
 *   `detail.descriptions.sessions`     → "Sessions actives et historique de connexion."
 *   `detail.descriptions.devices`      → "Appareils enregistrés et leur dernière activité."
 *   `detail.descriptions.consents`     → "Consentements RGPD et préférences de traitement."
 *   `detail.descriptions.mfaFactors`   → "Facteurs d'authentification à deux facteurs."
 *   `detail.descriptions.oauth`        → "Fournisseurs OAuth liés (Google, GitHub, etc.)."
 *
 * **Résumés effectifs** :
 *   `detail.summaries.permissions`
 *     → `"{count, plural, =0 {Aucun rôle attribué} one {1 rôle attribué} other {# rôles attribués}}"`
 *   `detail.summaries.sessions.lastLogin` → `"Dernière connexion : {date}"`
 *   `detail.summaries.sessions.never`     → `"Jamais connecté"`
 *
 * **Actions** :
 *   `detail.actions.seeMore` → `"Voir plus"`
 *
 * **Réutilisées (existantes)** :
 *   `columns.email`, `columns.emailVerifiedAt`, `columns.phoneE164`,
 *   `columns.phoneVerifiedAt`, `columns.fullName`, `columns.locale`,
 *   `columns.createdAt`, `columns.updatedAt`, `columns.lastLoginAt`,
 *   `columns.anonymizedAt`, `roles.none`, `roles.organization`,
 *   `roles.{platform_admin,rules_validator,...}`,
 *   `values.notAvailable`, `actions.{edit,changeStatus,anonymize}`,
 *   `detail.{loading,loadingDescription,loadError,notFound,permissionDenied}`,
 *   `page.retry`
 */

import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';

import {
  ArrowRight01Icon,
  CheckmarkCircle02Icon,
  Key01Icon,
  LaptopIcon,
  PencilEdit01Icon,
  Shield01Icon,
  UserMultiple02Icon,
  UserRemove01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { Avatar, AvatarFallback, AvatarImage } from '@workspace/ui/components/avatar';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { ImageLightbox } from '@/components/common/image-lightbox';
import { Spinner } from '@/components/common/loading';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { getLocalePresentation } from '@/components/tables/factory';
import { getAccessRolePresentation } from '@/features/organizations/roles/role-presentation';
import {
  useAdminUserConsents,
  usePlatformUser,
  usePlatformUserPermissions,
  useUserDevices,
  useUserMfaFactors,
  useUserOAuthIdentities,
  useUserSessions,
} from '@/features/auth/hooks/platform/use-users';
import { Link } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';
import { adminPaths, type AdminUserScopedResource } from '@/lib/constants/routes';
import { PERMISSION } from '@/lib/constants/permissions';
import { useAuth } from '@/providers/auth-provider';

// ════════════════════════════════════════════════════════════════════════════
// TYPES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Champs minimaux nécessaires pour calculer le résumé d'une ressource
 * à partir de `usePlatformUser(id)`.
 */
interface PlatformUserSummarySource {
  platformRoles: string[];
  organizationRoles: Array<{
    organizationId: string;
    organizationName: string;
    roleCode: string;
    roleLabel: string;
  }>;
  lastLoginAt: string | null;
}

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Ressources subordonnées du compte — chaque entrée devient un
 * `<DetailFieldSet>` autonome (titre + description + résumé +
 * « Voir plus »).
 */
const USER_RESOURCE_FIELDSETS = [
  {
    resource: 'permissions',
    titleKey: 'detail.sections.permissions',
    descriptionKey: 'detail.descriptions.permissions',
    icon: Key01Icon,
  },
  {
    resource: 'sessions',
    titleKey: 'detail.sections.sessions',
    descriptionKey: 'detail.descriptions.sessions',
    icon: LaptopIcon,
  },
  {
    resource: 'devices',
    titleKey: 'detail.sections.devices',
    descriptionKey: 'detail.descriptions.devices',
    icon: LaptopIcon,
  },
  {
    resource: 'consents',
    titleKey: 'detail.sections.consents',
    descriptionKey: 'detail.descriptions.consents',
    icon: CheckmarkCircle02Icon,
  },
  {
    resource: 'mfa-factors',
    titleKey: 'detail.sections.mfaFactors',
    descriptionKey: 'detail.descriptions.mfaFactors',
    icon: Shield01Icon,
  },
  {
    resource: 'oauth-identities',
    titleKey: 'detail.sections.oauthIdentities',
    descriptionKey: 'detail.descriptions.oauth',
    icon: UserMultiple02Icon,
  },
] as const satisfies ReadonlyArray<{
  resource: AdminUserScopedResource;
  titleKey: string;
  descriptionKey: string;
  icon: IconSvgElement;
}>;

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fiche détaillée d'un compte plateforme.
 *
 * @param props Identifiant, fermeture et bascule optionnelle vers
 *              l'édition.
 * @returns État de chargement, erreur récupérable, ou détail complet.
 */
export function UsersDetails({ id, onClose, onEdit }: ResourceDetailsProps) {
  const { session } = useAuth();
  const t = useTranslations('auth.platformUsers.table');

  if (!session?.platformPermissions.has(PERMISSION.PLATFORM_MANAGE_USERS)) {
    const message = t('detail.permissionDenied');
    return <ErrorState error={message} title={message} retryable={false} />;
  }

  return <AuthorizedUsersDetails id={id} onClose={onClose} onEdit={onEdit} />;
}

function AuthorizedUsersDetails({ id, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('auth.platformUsers.table');
  const locale = useLocale() as Locale;
  const query = usePlatformUser(id);
  const permissions = usePlatformUserPermissions(id);
  const sessions = useUserSessions(id);
  const devices = useUserDevices(id);
  const consents = useAdminUserConsents(id);
  const mfaFactors = useUserMfaFactors(id);
  const oauthIdentities = useUserOAuthIdentities(id);

  // ── Loading ────────────────────────────────────────────────────────
  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  // ── Error ──────────────────────────────────────────────────────────
  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('detail.loadError')}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('page.retry')}
      />
    );
  }

  const user = query.data;
  const language = getLocalePresentation(user.locale, locale);
  const isAnonymized = user.status === 'anonymized';

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {/* ═══ En-tête ═══════════════════════════════════════════════════ */}
      <header className="flex min-w-0 items-center gap-4 p-4">
        <ImageLightbox
          src={user.avatarUrl}
          alt={user.fullName}
          className="size-16 shrink-0 rounded-full"
        >
          <Avatar className="size-16 shrink-0 rounded-full">
            <AvatarImage
              src={user.avatarUrl ?? undefined}
              alt={user.fullName}
              className="rounded-full object-cover"
            />
            <AvatarFallback className="rounded-full text-base font-semibold">
              {getInitials(user.fullName)}
            </AvatarFallback>
          </Avatar>
        </ImageLightbox>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{user.fullName}</h2>
          <code className="text-muted-foreground mt-1 block break-all font-mono text-xs">
            {user.email}
          </code>
          <div className="mt-2">
            <StatusBadge status={user.status} />
          </div>
        </div>
      </header>

      {/* ═══ Identité ═════════════════════════════════════════════════ */}
      <DetailSection title={t('detail.sections.identity')}>
        <DetailItem label={t('columns.fullName')} value={user.fullName} />
        <DetailItem
          label={t('columns.locale')}
          value={
            <span className="inline-flex items-center gap-2">
              {language.flag && <span aria-hidden="true">{language.flag}</span>}
              <span>{language.label}</span>
              <code className="text-muted-foreground font-mono text-xs">{user.locale}</code>
            </span>
          }
        />
      </DetailSection>

      {/* ═══ Coordonnées ══════════════════════════ */}
      <DetailSection title={t('detail.sections.contact')}>
        <DetailItem
          label={t('columns.email')}
          value={
            user.email ? (
              <a
                className="break-all underline-offset-4 hover:underline"
                href={`mailto:${user.email}`}
              >
                {user.email}
              </a>
            ) : (
              <UnavailableValue label={t('values.notAvailable')} />
            )
          }
        />
        <DetailItem
          label={t('columns.emailVerifiedAt')}
          value={
            user.email ? (
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={user.emailVerifiedAt ? 'verified' : 'unverified'} />
                {user.emailVerifiedAt && (
                  <DateDisplay
                    value={user.emailVerifiedAt}
                    variant="datetime"
                    locale={locale}
                    className="text-sm"
                  />
                )}
              </div>
            ) : (
              <UnavailableValue label={t('values.notAvailable')} />
            )
          }
        />
        <DetailItem
          label={t('columns.phoneE164')}
          value={
            user.phoneE164 ? (
              <a
                className="font-mono underline-offset-4 hover:underline"
                href={`tel:${user.phoneE164}`}
              >
                {user.phoneE164}
              </a>
            ) : (
              <UnavailableValue label={t('values.notAvailable')} />
            )
          }
        />
        <DetailItem
          label={t('columns.phoneVerifiedAt')}
          value={
            user.phoneE164 ? (
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={user.phoneVerifiedAt ? 'verified' : 'unverified'} />
                {user.phoneVerifiedAt && (
                  <DateDisplay
                    value={user.phoneVerifiedAt}
                    variant="datetime"
                    locale={locale}
                    className="text-sm"
                  />
                )}
              </div>
            ) : (
              <UnavailableValue label={t('values.notAvailable')} />
            )
          }
        />
      </DetailSection>

      {/* ═══ Ressources — un fieldset par ressource ═══════════════════ */}
      {USER_RESOURCE_FIELDSETS.map(({ resource, titleKey, descriptionKey, icon }) => (
        <ResourceFieldSet
          key={resource}
          userId={user.id}
          resource={resource}
          title={t(titleKey)}
          description={t(descriptionKey)}
          icon={icon}
          summary={renderResourceSummary(resource, user, t, locale, {
            permissions,
            sessions,
            devices,
            consents,
            mfaFactors,
            oauthIdentities,
          })}
          seeMoreLabel={t('detail.actions.seeMore')}
        />
      ))}

      {/* ═══ Activité ═════════════════════════════════════════════════ */}
      <DetailSection title={t('detail.sections.activity')}>
        <DetailItem
          label={t('columns.createdAt')}
          value={<DateDisplay value={user.createdAt} variant="datetime" locale={locale} />}
        />
        <DetailItem
          label={t('columns.updatedAt')}
          value={<DateDisplay value={user.updatedAt} variant="datetime" locale={locale} />}
        />
        <DetailItem
          label={t('columns.lastLoginAt')}
          value={
            user.lastLoginAt ? (
              <DateDisplay value={user.lastLoginAt} variant="datetime" locale={locale} />
            ) : (
              <UnavailableValue label={t('values.notAvailable')} />
            )
          }
        />
        <DetailItem
          label={t('columns.anonymizedAt')}
          value={
            user.anonymizedAt ? (
              <DateDisplay value={user.anonymizedAt} variant="datetime" locale={locale} />
            ) : (
              <UnavailableValue label={t('values.notAvailable')} />
            )
          }
        />
      </DetailSection>

      {/* ═══ Actions ══════════════════════════════════════════════════ */}
      {onEdit && !isAnonymized && (
        <DetailActionBar>
          <Button
            type="button"
            variant="outline"
            onClick={() => onEdit('status')}
            className="h-10 min-w-28 gap-2"
          >
            <HugeiconsIcon icon={Shield01Icon} className="size-4" aria-hidden />
            {t('actions.changeStatus')}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onEdit('anonymize')}
            className="h-10 min-w-28 gap-2"
          >
            <HugeiconsIcon icon={UserRemove01Icon} className="size-4" aria-hidden />
            {t('actions.anonymize')}
          </Button>
          <Button type="button" onClick={() => onEdit('profile')} className="h-10 min-w-28 gap-2">
            <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
            {t('actions.edit')}
          </Button>
        </DetailActionBar>
      )}
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// SOUS-COMPOSANTS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Fieldset dédié à une ressource subordonnée du compte — titre +
 * description + résumé effectif (optionnel) + lien « Voir plus ».
 *
 * Structure interne :
 *   - Icône colorée (badge primary) à gauche.
 *   - Description (i18n) + résumé (données réelles) au centre.
 *   - Lien « Voir plus » à droite.
 */
function ResourceFieldSet({
  userId,
  resource,
  title,
  description,
  icon,
  summary,
  seeMoreLabel,
}: {
  userId: string;
  resource: AdminUserScopedResource;
  title: string;
  description: string;
  icon: IconSvgElement;
  summary: ReactNode | null;
  seeMoreLabel: string;
}) {
  return (
    <DetailFieldSet title={title}>
      <div className="flex flex-col gap-3 md:flex-row md:items-start">
        <div className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
          <HugeiconsIcon icon={icon} className="size-4" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-sm">{description}</p>
          {summary && <div className="mt-2 min-w-0">{summary}</div>}
        </div>
        <Link
          href={adminPaths.userResourceForUser(userId, resource)}
          className="text-primary inline-flex shrink-0 items-center gap-1 text-xs font-medium underline-offset-4 hover:underline md:self-start"
        >
          {seeMoreLabel}
          <HugeiconsIcon icon={ArrowRight01Icon} className="size-3" aria-hidden />
        </Link>
      </div>
    </DetailFieldSet>
  );
}

/**
 * Regroupe les champs dans la même grille responsive sur toutes les sections.
 */
function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <DetailFieldSet title={title}>
      <dl className="space-y-4">{children}</dl>
    </DetailFieldSet>
  );
}

/**
 * Affiche une valeur avec un libellé discret, en conservant la largeur
 * disponible.
 */
function DetailItem({ label, value }: { label: string; value: ReactNode }) {
  return <DetailField label={label}>{value}</DetailField>;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Calcule le **résumé effectif** d'une ressource à partir des données
 * exposées par `usePlatformUser(id)`.
 *
 * Les résumés utilisent les hooks plateforme existants :
 * `usePlatformUserPermissions`, `useUserSessions`, `useUserDevices`,
 * `useAdminUserConsents`, `useUserMfaFactors` et
 * `useUserOAuthIdentities`. Les compteurs sont filtrés côté client
 * uniquement sur les champs déjà non sensibles retournés par l'API.
 *
 * @param resource Ressource ciblée.
 * @param user     Données du user (issues de `usePlatformUser`).
 * @param t        Fonction de traduction (namespace
 *                 `auth.platformUsers.table`).
 * @param locale   Locale courante (pour formatage des dates).
 * @returns Résumé ReactNode ou `null` si aucune donnée disponible.
 */
function renderResourceSummary(
  resource: AdminUserScopedResource,
  user: PlatformUserSummarySource,
  t: ReturnType<typeof useTranslations<'auth.platformUsers.table'>>,
  locale: Locale,
  resources: {
    permissions: ReturnType<typeof usePlatformUserPermissions>;
    sessions: ReturnType<typeof useUserSessions>;
    devices: ReturnType<typeof useUserDevices>;
    consents: ReturnType<typeof useAdminUserConsents>;
    mfaFactors: ReturnType<typeof useUserMfaFactors>;
    oauthIdentities: ReturnType<typeof useUserOAuthIdentities>;
  },
): ReactNode | null {
  switch (resource) {
    // ── Permissions — effectif complet via les rôles exposés ───────
    case 'permissions': {
      const totalRoles = user.platformRoles.length + user.organizationRoles.length;

      if (totalRoles === 0) {
        return (
          <Badge variant="outline" className="bg-transparent">
            {t('roles.none')}
          </Badge>
        );
      }

      return (
        <div className="flex flex-wrap gap-1.5">
          {user.platformRoles.map((role) => (
            <Badge key={role} variant="outline" className="gap-1.5 bg-transparent">
              <HugeiconsIcon icon={Shield01Icon} className="size-3" aria-hidden />
              {role === 'platform_admin'
                ? t('roles.platform_admin')
                : role === 'rules_validator'
                  ? t('roles.rules_validator')
                  : t('roles.support_agent')}
            </Badge>
          ))}
          {user.organizationRoles.map((role) => {
            const presentation = getAccessRolePresentation(role.roleCode);
            return (
              <Badge
                key={`${role.organizationId}:${role.roleCode}`}
                variant="outline"
                className={`gap-1.5 border-transparent ${presentation.toneClassName}`}
              >
                <HugeiconsIcon icon={presentation.icon} className="size-3" aria-hidden />
                {t('roles.organization', {
                  role: role.roleLabel,
                  organization: role.organizationName,
                })}
              </Badge>
            );
          })}
        </div>
      );
    }

    // ── Sessions — dernière connexion + sessions actives ─────────
    case 'sessions': {
      if (resources.sessions.isPending) {
        return <LoadingSummary label={t('detail.summaries.loading')} />;
      }
      if (resources.sessions.isError) {
        return (
          <span className="text-muted-foreground text-sm">{t('detail.summaries.unavailable')}</span>
        );
      }
      const activeSessions = (resources.sessions.data ?? []).filter(
        (session) => session.revokedAt === null,
      ).length;
      if (!user.lastLoginAt) {
        return (
          <span className="text-muted-foreground text-sm">
            {activeSessions > 0
              ? t('detail.summaries.sessions.activeCount', { count: activeSessions })
              : t('detail.summaries.sessions.never')}
          </span>
        );
      }
      return (
        <span className="text-muted-foreground text-sm">
          {t('detail.summaries.sessions.summary', {
            date: new Date(user.lastLoginAt).toLocaleString(locale),
            count: activeSessions,
          })}
        </span>
      );
    }

    case 'devices': {
      if (resources.devices.isPending)
        return <LoadingSummary label={t('detail.summaries.loading')} />;
      if (resources.devices.isError)
        return (
          <span className="text-muted-foreground text-sm">{t('detail.summaries.unavailable')}</span>
        );
      const rows = resources.devices.data ?? [];
      const active = rows.filter((device) => device.revokedAt === null).length;
      return (
        <span className="text-muted-foreground text-sm">
          {t('detail.summaries.devices', { count: active })}
        </span>
      );
    }

    case 'consents': {
      if (resources.consents.isPending)
        return <LoadingSummary label={t('detail.summaries.loading')} />;
      if (resources.consents.isError)
        return (
          <span className="text-muted-foreground text-sm">{t('detail.summaries.unavailable')}</span>
        );
      const count = resources.consents.data?.items.length ?? 0;
      return (
        <span className="text-muted-foreground text-sm">
          {t('detail.summaries.consents', { count })}
        </span>
      );
    }

    case 'mfa-factors': {
      if (resources.mfaFactors.isPending)
        return <LoadingSummary label={t('detail.summaries.loading')} />;
      if (resources.mfaFactors.isError)
        return (
          <span className="text-muted-foreground text-sm">{t('detail.summaries.unavailable')}</span>
        );
      const rows = resources.mfaFactors.data ?? [];
      const active = rows.filter((factor) => factor.revokedAt === null).length;
      return (
        <span className="text-muted-foreground text-sm">
          {t('detail.summaries.mfaFactors', { count: active })}
        </span>
      );
    }

    case 'oauth-identities': {
      if (resources.oauthIdentities.isPending)
        return <LoadingSummary label={t('detail.summaries.loading')} />;
      if (resources.oauthIdentities.isError)
        return (
          <span className="text-muted-foreground text-sm">{t('detail.summaries.unavailable')}</span>
        );
      const count = resources.oauthIdentities.data?.items.length ?? 0;
      return (
        <span className="text-muted-foreground text-sm">
          {t('detail.summaries.oauthIdentities', { count })}
        </span>
      );
    }

    default:
      return null;
  }
}

function LoadingSummary({ label }: { label: string }): React.JSX.Element {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-2 text-sm">
      <Spinner size="sm" ariaLabel={label} />
      {label}
    </span>
  );
}

/**
 * Calcule des initiales simples et stables pour l'avatar.
 */
function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase();
}
