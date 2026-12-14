/**
 * Rôle : **Listing + sélecteur des organisations accessibles** —
 * groupé par rôle d'accès en timeline (style `StepForm`).
 *
 * **Structure** :
 *
 *   ```
 *   ● Staff (3)                [badge count]
 *   ┃
 *   ┃  [grid ou table de 3 cards]
 *   ┃
 *   ○ Customer (2)
 *   ┃
 *   ┃  [grid ou table de 2 cards]
 *   ┃
 *   ○ Supplier (1)
 *   ┃
 *   ┃  [grid ou table de 1 card]
 *   ```
 *
 * Le groupement suit l'ordre `staff → customer → supplier`. Les
 * groupes vides sont omis. Chaque groupe porte un badge de count
 * dans le header.
 *
 * **Vues** :
 *   - **`grid`** — cartes compactes avec couverture et logo réels,
 *     statut de vérification superposé au logo, nom, visibilité
 *     Marketplace, localisation, progression et rôle en pied de carte.
 *   - **`table`** — lignes responsives avec logo, nom, localisation,
 *     visibilité Marketplace, indicateurs, progression et rôle en bas
 *     à droite; le statut de vérification reste attaché au logo.
 *   - **`isRefreshing`** — remplace les données par des squelettes de
 *     cartes ou de lignes, selon la présentation sélectionnée.
 *
 * **Fallback logo** — si `organization.logoUrl` est `null`, affiche
 * `<Building03Icon />` centré dans un carré `bg-muted/70 text-primary`.
 * **Aucune image fictive** — la couverture n'est affichée que si le DTO
 * en fournit une; le logo absent utilise une icône de remplacement.
 *
 * **Sélection** :
 *   1. `userSessionsApi.setCurrentOrganization({ organizationId })`
 *   2. Mise à jour de la session locale (context)
 *   3. `router.push(organizationPath(org))`
 *
 *   Pendant l'appel, un overlay de progression en étapes couvre la liste.
 *   Les cards sont désactivées jusqu'à la fin de la mutation; si celle-ci
 *   échoue, l'overlay disparaît et une notification explicite est affichée.
 *
 * ⚠️ **Animations Framer Motion** — chaque card a
 *    `initial={{ opacity: 0, y: 8 }}` + `animate={{ opacity: 1, y: 0 }}`
 *    avec un delay échelonné (`Math.min(index * 0.035, 0.2)`) pour
 *    un stagger subtil. Le delay est cappé à 200ms — au-delà, la
 *    dernière card "traîne" visuellement.
 *
 * ⚠️ **Données réelles uniquement** — le composant n'invente RIEN.
 *    Si `organization.details` est `null` (permissions insuffisantes
 *    ou org non publiée), les champs détaillés ne sont pas rendus
 *    (conditionnels explicites dans le JSX). Pareil pour
 *    `organization.overview.*` (chaque champ peut être absent).
 *
 * ⚠️ **`countryName`** — dérivé via `Intl.DisplayNames([locale],
 *    { type: 'region' }).of(code)`. Fallback : `countryCode` brut si
 *    la locale n'a pas la traduction (rare).
 *
 * ⚠️ **Card wrapper** — `<button>` (pas `<a>`) : on doit faire
 *    le `PATCH /v1/me/sessions/current/organization` avant la
 *    navigation. Un `<a href>` naviguerait sans mise à jour de session.
 *
 * ⚠️ **A11y** — `aria-label` sur chaque card = `"{open} {displayName}"`
 *    (contexte lecteur d'écran). `aria-busy` sur la card en cours
 *    de sélection. `aria-labelledby` sur chaque `<section>`.
 *
 * Dépend de :
 *   - `react` (`useState`, `useTransition`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `framer-motion` (`motion`)
 *   - `@hugeicons/core-free-icons` (`ArrowRight01Icon`,
 *     `Building03Icon`, `Calendar03Icon`, `Clock01Icon`,
 *     `Coins01Icon`, `Globe02Icon`, `Location01Icon`,
 *     `Mail01Icon`, `Call02Icon`, `UserGroupIcon`,
 *     `UserMultiple02Icon`, `Loading03Icon`, `Store01Icon`,
 *     `Notification01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`, `IconSvgElement`)
 *   - `@/i18n/navigation` (`useRouter`)
 *   - `@/lib/api/errors` (`getErrorMessage`, `toApiError`)
 *   - `@/lib/utils/organization-path` (`organizationPath`)
 *   - `@/providers/auth-provider` (`useAuth`)
 *   - `@/features/auth/sessions/api` (`userSessionsApi`)
 *   - `@/features/auth/api/api` (`MyOrganization`)
 *   - `@workspace/ui/components/toast` (`toast`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/me/organizations/organization-dashboard.tsx`
 */

'use client';

import Image from 'next/image';
import { useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { motion } from 'framer-motion';

import {
  ArrowRight01Icon,
  Alert02Icon,
  Building03Icon,
  CheckmarkBadge01Icon,
  CheckmarkCircle02Icon,
  Globe02Icon,
  Loading03Icon,
  LockIcon,
  Location01Icon,
  Mail01Icon,
  Notification01Icon,
  Shield01Icon,
  Store01Icon,
  UserGroupIcon,
  UserMultiple02Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';

import { useRouter } from '@/i18n/navigation';
import { getErrorMessage, toApiError } from '@/lib/api/errors';
import { organizationPath } from '@/lib/utils/organization-path';
import {
  getAccessRoleLabelKey,
  getAccessRolePresentation,
} from '@/features/organizations/roles/role-presentation';
import { useAuth } from '@/providers/auth-provider';
import { toast } from '@workspace/ui/components/toast';
import { cn } from '@workspace/ui/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@workspace/ui/components/tooltip';
import { StatusBadge } from '@/components/common/status-badge';
import { Skeleton } from '@/components/common/skeleton';

import type { MyOrganization } from '@/features/auth/api/api';
import { userSessionsApi } from '@/features/auth/sessions/api';
import {
  OrganizationSwitchProgress,
  type OrganizationSwitchStage,
} from './organization-switch-progress';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

type ViewMode = 'grid' | 'table';
type OrganizationKind = MyOrganization['kind'];

/** Données nécessaires pour afficher et sélectionner des organisations. */
interface OrganizationSelectionListProps {
  /** Organisations filtrées (recherche éventuelle côté parent). */
  organizations: MyOrganization[];
  /** Vue : cards (grid) ou rows (table). */
  viewMode: ViewMode;
  /** Remplace temporairement les organisations par des squelettes de chargement. */
  isRefreshing: boolean;
}

interface OrganizationCardLabels {
  open: string;
  activeMembers: string;
  invitations: string;
  notifications: string;
  verificationProgress: {
    title: string;
    completed: string;
    missing: string;
    fields: Record<VerificationField, string>;
  };
  readyForVerification: string;
  certifiedOrganization: string;
  unverifiedOrganization: string;
  marketplacePublic: string;
  marketplacePrivate: string;
  organizationKinds: Record<'individual' | 'legal_entity', string>;
}

type VerificationField = 'sector' | 'location' | 'address' | 'contact' | 'logo';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

const ROLE_ORDER: OrganizationKind[] = ['staff', 'customer', 'supplier'];

const ROLE_ICONS: Record<OrganizationKind, IconSvgElement> = {
  staff: Building03Icon,
  customer: UserGroupIcon,
  supplier: Store01Icon,
};

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Affiche les organisations accessibles et permet de changer de contexte.
 *
 * @param props Organisations, présentation et état d'actualisation.
 * @returns La liste groupée des organisations avec leur action de sélection.
 */
export function OrganizationSelectionList({
  organizations,
  viewMode,
  isRefreshing,
}: OrganizationSelectionListProps) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations('organizations');
  const tDash = useTranslations('organizations.dashboard');
  const tCard = useTranslations('organizations.dashboard.card');
  const tStatuses = useTranslations('statuses');
  const { session, setSession } = useAuth();
  const [isPending, startTransition] = useTransition();
  const [isSaving, setIsSaving] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedOrganizationName, setSelectedOrganizationName] = useState<string | null>(null);
  const [switchStage, setSwitchStage] = useState<OrganizationSwitchStage>('preparing');

  const groups = groupByRole(organizations);
  const busy = isPending || isSaving;
  const getAccessRoleLabel = (roleCode: string | null | undefined): string | null => {
    if (!roleCode) return null;
    const labelKey = getAccessRoleLabelKey(roleCode);
    return labelKey
      ? t(labelKey)
      : roleCode
          .split('_')
          .filter(Boolean)
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(' ');
  };

  async function selectOrganization(organization: MyOrganization) {
    const key = `${organization.id}-${organization.kind}`;
    setSelectedKey(key);
    setSelectedOrganizationName(organization.displayName);
    setIsSaving(true);
    try {
      setSwitchStage('session');
      const updated = await userSessionsApi.setCurrentOrganization({
        organizationId: organization.id,
      });
      setSwitchStage('opening');
      startTransition(() => {
        if (session) {
          setSession({
            ...session,
            currentOrganizationId: updated.organizationId,
          });
        }
        router.push(organizationPath(organization));
      });
    } catch (error) {
      setSelectedKey(null);
      setSelectedOrganizationName(null);
      setIsSaving(false);
      toast.add({
        type: 'error',
        description: getErrorMessage(toApiError(error)),
      });
    }
  }

  // ── Labels communs (résolus une seule fois) ─────────────────────
  const cardLabels: OrganizationCardLabels = {
    open: tDash('openOrganization'),
    activeMembers: tCard('activeMembers'),
    invitations: tCard('invitations'),
    notifications: tCard('notifications'),
    verificationProgress: {
      title: tCard('verificationProgress.title'),
      completed: tCard('verificationProgress.completed'),
      missing: tCard('verificationProgress.missing'),
      fields: {
        sector: tCard('verificationProgress.fields.sector'),
        location: tCard('verificationProgress.fields.location'),
        address: tCard('verificationProgress.fields.address'),
        contact: tCard('verificationProgress.fields.contact'),
        logo: tCard('verificationProgress.fields.logo'),
      },
    },
    readyForVerification: tCard('readyForVerification'),
    certifiedOrganization: tCard('certifiedOrganization'),
    unverifiedOrganization: tStatuses('unverified'),
    marketplacePublic: tCard('marketplacePublic'),
    marketplacePrivate: tCard('marketplacePrivate'),
    organizationKinds: {
      individual: t('organizationKinds.individual'),
      legal_entity: t('organizationKinds.legal_entity'),
    },
  };

  return (
    <>
      {isSaving && (
        <OrganizationSwitchProgress
          stage={switchStage}
          overlay
          organizationName={selectedOrganizationName ?? undefined}
        />
      )}
      <div aria-busy={busy || isRefreshing}>
        {isRefreshing && (
          <OrganizationSelectionSkeleton
            count={Math.min(Math.max(organizations.length, 3), 6)}
            viewMode={viewMode}
            label={tDash('refreshing')}
          />
        )}
        <ol className={cn('relative', isRefreshing && 'hidden')} aria-hidden={isRefreshing}>
          {groups.map((group, groupIndex) => {
            const RoleIcon = ROLE_ICONS[group.kind];
            const isLast = groupIndex === groups.length - 1;

            return (
              <li
                key={group.kind}
                className={cn('relative flex min-w-0 sm:gap-5', !isLast && 'pb-6 sm:pb-8')}
              >
                {/* ── Timeline marker + ligne ─────────────────────── */}
                <div className="hidden shrink-0 flex-col items-center sm:flex">
                  <span
                    className="bg-primary/10 text-primary ring-background flex size-9 shrink-0 items-center justify-center rounded-full ring-4 sm:size-10"
                    aria-hidden="true"
                  >
                    <HugeiconsIcon icon={RoleIcon} className="size-4 sm:size-5" />
                  </span>
                  <span className="bg-border mt-2 w-px flex-1" aria-hidden="true" />
                </div>

                {/* ── Contenu du groupe ───────────────────────────── */}
                <div className="min-w-0 flex-1">
                  <div className="mb-3">
                    <div className="flex items-center gap-2.5">
                      <h2
                        id={`organization-group-${group.kind}`}
                        className="text-sm font-semibold tracking-tight"
                      >
                        {t(`roles.${group.kind}`)}
                      </h2>
                      <span className="text-muted-foreground bg-muted/70 rounded-full px-2 py-0.5 text-[10px] tabular-nums">
                        {group.organizations.length}
                      </span>
                    </div>
                    <p className="text-muted-foreground mt-1 hidden text-xs leading-relaxed sm:block">
                      {t(`dashboard.groupDescriptions.${group.kind}`)}
                    </p>
                  </div>

                  <div
                    className={cn(
                      viewMode === 'grid'
                        ? 'grid w-full min-w-0 grid-cols-1 items-stretch gap-2.5 sm:auto-rows-fr sm:grid-cols-2 sm:gap-3 xl:grid-cols-3'
                        : 'divide-border/40 w-full min-w-0 divide-y',
                    )}
                  >
                    {group.organizations.map((organization, index) => {
                      const key = `${organization.id}-${organization.kind}`;
                      return (
                        <motion.div
                          key={key}
                          className="h-full min-w-0"
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.22,
                            delay: Math.min(index * 0.035, 0.2),
                            ease: 'easeOut',
                          }}
                        >
                          <OrganizationCard
                            organization={organization}
                            locale={locale}
                            viewMode={viewMode}
                            isBusy={busy}
                            isSelected={selectedKey === key}
                            onSelect={() => void selectOrganization(organization)}
                            roleCode={organization.roleCode}
                            accessRoleLabel={getAccessRoleLabel(organization.roleCode)}
                            loadingLabel={t('loadingOrganization', {
                              organization: organization.displayName,
                            })}
                            labels={cardLabels}
                          />
                        </motion.div>
                      );
                    })}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}

OrganizationSelectionList.displayName = 'OrganizationSelectionList';

// ════════════════════════════════════════════════════════════════════════════
// SUBCOMPONENTS
// ════════════════════════════════════════════════════════════════════════════

function OrganizationSelectionSkeleton({
  count,
  viewMode,
  label,
}: {
  count: number;
  viewMode: ViewMode;
  label: string;
}) {
  return (
    <div role="status" aria-label={label} className="min-w-0">
      <span className="sr-only">{label}</span>
      {viewMode === 'grid' ? (
        <div
          aria-hidden="true"
          className="grid w-full min-w-0 grid-cols-1 items-stretch gap-2.5 sm:auto-rows-fr sm:grid-cols-2 sm:gap-3 xl:grid-cols-3"
        >
          {Array.from({ length: count }, (_, index) => (
            <div
              key={index}
              className="border-border/45 bg-background flex h-full min-w-0 flex-col overflow-hidden rounded-lg border shadow-sm"
            >
              <Skeleton className="h-16 w-full rounded-none" />
              <div className="flex min-w-0 flex-1 flex-col px-3 pb-3 sm:px-4 sm:pb-4">
                <Skeleton className="-mt-5 size-11 rounded-full" />
                <Skeleton className="mt-3 h-5 w-3/4" />
                <Skeleton className="mt-3 h-3 w-2/5" />
                <div className="mt-auto flex items-center justify-between gap-2 pt-5">
                  <Skeleton className="h-4 w-2/5" />
                  <Skeleton className="h-6 w-1/4 rounded-full" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div aria-hidden="true" className="divide-border/40 w-full min-w-0 divide-y">
          {Array.from({ length: count }, (_, index) => (
            <div
              key={index}
              className="flex min-w-0 items-start gap-3 px-2 py-3 sm:items-center sm:gap-4 sm:px-3"
            >
              <Skeleton className="size-9 shrink-0 rounded-full" />
              <div className="min-w-0 flex-1">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="mt-2 h-3 w-2/5" />
                <div className="mt-2 flex items-center justify-between gap-2 sm:mt-1">
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-5 w-1/4 rounded-full" />
                </div>
              </div>
              <Skeleton className="mt-1 size-4 shrink-0 sm:mt-0" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function OrganizationCard({
  organization,
  locale,
  viewMode,
  isBusy,
  isSelected,
  onSelect,
  roleCode,
  accessRoleLabel,
  loadingLabel,
  labels,
}: {
  organization: MyOrganization;
  locale: string;
  viewMode: ViewMode;
  isBusy: boolean;
  isSelected: boolean;
  onSelect: () => void;
  roleCode: string | null | undefined;
  accessRoleLabel: string | null;
  loadingLabel: string;
  labels: OrganizationCardLabels;
}) {
  const details = organization.details;
  const verificationReady =
    details?.verificationStatus === 'to_complete' &&
    (details.verificationProgress?.percentage ?? 0) >= 100;
  const countryName =
    new Intl.DisplayNames([locale], { type: 'region' }).of(organization.countryCode) ??
    organization.countryCode;

  const buttonProps = {
    type: 'button' as const,
    disabled: isBusy,
    onClick: onSelect,
    'aria-label':
      isBusy && isSelected ? loadingLabel : `${labels.open} ${organization.displayName}`,
    'aria-busy': isBusy && isSelected,
  };
  const location = [details?.city, details?.region].filter(Boolean).join(', ') || countryName;

  if (viewMode === 'grid') {
    return (
      <button
        {...buttonProps}
        className={cn(
          'focus-visible:ring-ring bg-background border-border/45 hover:bg-muted/20 group relative flex h-full w-full min-w-0 flex-col overflow-hidden rounded-sm border text-left shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2',
          isBusy && 'cursor-wait opacity-60',
        )}
      >
        <div className="bg-muted relative h-20 overflow-hidden">
          {organization.coverUrl && (
            <Image
              src={organization.coverUrl}
              alt=""
              aria-hidden="true"
              fill
              sizes="(max-width: 640px) 100vw, 40vw"
              className="object-cover"
              unoptimized
            />
          )}
          <div className="from-background/35 bg-linear-to-t absolute inset-0 to-transparent" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col px-3 pb-3 sm:px-4 sm:pb-4">
          <div className="-mt-5 flex min-w-0 items-end gap-2">
            <OrganizationMark
              organization={organization}
              compact={false}
              verificationStatus={details?.verificationStatus}
              verifiedLabel={labels.certifiedOrganization}
              unverifiedLabel={labels.unverifiedOrganization}
            />
          </div>

          <h3 className="text-md mt-3 min-w-0 truncate font-semibold">
            {organization.displayName}
          </h3>
          <span className="text-muted-foreground bg-muted mt-1 w-fit rounded-full px-2 py-0.5 text-[10px]">
            {labels.organizationKinds[organization.organizationKind]}
          </span>
          <p className="text-muted-foreground mt-2 flex min-w-0 items-center gap-1.5 text-xs">
            <HugeiconsIcon icon={Location01Icon} className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{location}</span>
          </p>
          {verificationReady && (
            <div className="mt-2">
              <VerificationReadyBadge label={labels.readyForVerification} />
            </div>
          )}
          {details && (
            <div className="mt-2">
              <MarketplaceVisibilityBadge
                isPublic={details.isMarketplacePublic}
                publicLabel={labels.marketplacePublic}
                privateLabel={labels.marketplacePrivate}
              />
            </div>
          )}
          {details?.shortDescription && (
            <p className="text-muted-foreground mt-2 line-clamp-2 text-xs leading-relaxed">
              {details.shortDescription}
            </p>
          )}
          {details?.verificationStatus === 'to_complete' &&
            details.verificationProgress &&
            details.verificationProgress.percentage < 100 && (
              <div className="mt-2">
                <VerificationProgressIndicator
                  percentage={details.verificationProgress.percentage}
                  completedCount={details.verificationProgress.completedCount}
                  totalCount={details.verificationProgress.totalCount}
                  missingFields={details.verificationProgress.missingFields}
                  labels={labels.verificationProgress}
                  compact
                />
              </div>
            )}
          <div className="mt-auto flex min-w-0 items-center justify-between gap-2 pt-3">
            <OrganizationMetrics organization={organization} labels={labels} />
            {roleCode && accessRoleLabel && (
              <OrganizationAccessRoleBadge roleCode={roleCode} label={accessRoleLabel} />
            )}
          </div>
        </div>
      </button>
    );
  }

  return (
    <button
      {...buttonProps}
      className={cn(
        'focus-visible:ring-ring hover:bg-muted/20 group flex w-full min-w-0 items-start gap-3 rounded-sm px-2 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 sm:items-center sm:gap-4 sm:px-3',
        isBusy && 'cursor-wait opacity-60',
      )}
    >
      <OrganizationMark
        organization={organization}
        compact
        verificationStatus={details?.verificationStatus}
        verifiedLabel={labels.certifiedOrganization}
        unverifiedLabel={labels.unverifiedOrganization}
      />
      <span className="min-w-0 flex-1 pr-1 sm:pr-0">
        <span className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {organization.displayName}
          </span>
          <span className="text-muted-foreground bg-muted shrink-0 rounded-full px-2 py-0.5 text-[10px]">
            {labels.organizationKinds[organization.organizationKind]}
          </span>
        </span>
        <span className="text-muted-foreground mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
          <HugeiconsIcon icon={Location01Icon} className="size-3 shrink-0" aria-hidden />
          <span className="max-w-full truncate">{location}</span>
          {details && (
            <MarketplaceVisibilityBadge
              isPublic={details.isMarketplacePublic}
              publicLabel={labels.marketplacePublic}
              privateLabel={labels.marketplacePrivate}
            />
          )}
          {details?.shortDescription && (
            <span className="line-clamp-1 basis-full text-left leading-relaxed sm:hidden">
              {details.shortDescription}
            </span>
          )}
          {verificationReady && (
            <span className="mt-1 basis-full">
              <VerificationReadyBadge label={labels.readyForVerification} />
            </span>
          )}
        </span>
        <span className="mt-2 flex min-w-0 items-center justify-between gap-2 sm:mt-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <OrganizationMetrics organization={organization} labels={labels} />
            {details?.verificationStatus === 'to_complete' &&
              details.verificationProgress &&
              details.verificationProgress.percentage < 100 && (
                <VerificationProgressIndicator
                  percentage={details.verificationProgress.percentage}
                  completedCount={details.verificationProgress.completedCount}
                  totalCount={details.verificationProgress.totalCount}
                  missingFields={details.verificationProgress.missingFields}
                  labels={labels.verificationProgress}
                  compact
                />
              )}
          </span>
          {roleCode && accessRoleLabel && (
            <OrganizationAccessRoleBadge roleCode={roleCode} label={accessRoleLabel} />
          )}
        </span>
      </span>
      <span className="mt-1 shrink-0 sm:mt-0">
        {isBusy && isSelected ? (
          <HugeiconsIcon
            icon={Loading03Icon}
            className="text-primary size-4 animate-spin"
            aria-hidden
          />
        ) : (
          <HugeiconsIcon
            icon={ArrowRight01Icon}
            className="text-muted-foreground size-4 transition-transform group-hover:translate-x-0.5"
            aria-hidden
          />
        )}
      </span>
    </button>
  );
}

function OrganizationAccessRoleBadge({ roleCode, label }: { roleCode: string; label: string }) {
  const presentation = getAccessRolePresentation(roleCode);

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              title={label}
              aria-label={label}
              className={cn(
                'inline-flex max-w-48 shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-[10px] font-medium',
                presentation.toneClassName,
              )}
            >
              <HugeiconsIcon icon={presentation.icon} className="size-3.5" aria-hidden />
              <span className="min-w-0 truncate">{label}</span>
            </span>
          }
        />
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function VerificationReadyBadge({ label }: { label: string }) {
  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[10px] font-semibold text-amber-800 dark:text-amber-200"
    >
      <HugeiconsIcon icon={Shield01Icon} className="size-3.5" aria-hidden />
      <span>{label}</span>
    </span>
  );
}

function MarketplaceVisibilityBadge({
  isPublic,
  publicLabel,
  privateLabel,
}: {
  isPublic: boolean;
  publicLabel: string;
  privateLabel: string;
}) {
  const label = isPublic ? publicLabel : privateLabel;

  return (
    <span
      title={label}
      aria-label={label}
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium leading-none',
        isPublic
          ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          : 'bg-muted/40 text-muted-foreground border-transparent',
      )}
    >
      <HugeiconsIcon icon={isPublic ? Globe02Icon : LockIcon} className="size-3" aria-hidden />
      <span>{label}</span>
    </span>
  );
}

function OrganizationMetrics({
  organization,
  labels,
}: {
  organization: MyOrganization;
  labels: OrganizationCardLabels;
}) {
  const overview = organization.overview;

  return (
    <>
      {overview.pendingInvitations && (
        <OrganizationMetric
          icon={Mail01Icon}
          label={labels.invitations}
          value={overview.pendingInvitations.total}
        />
      )}
      {overview.members && (
        <OrganizationMetric
          icon={UserMultiple02Icon}
          label={labels.activeMembers}
          value={overview.members.active}
        />
      )}
      <OrganizationMetric
        icon={Notification01Icon}
        label={labels.notifications}
        value={overview.alerts.unreadNotificationsCount}
      />
    </>
  );
}

/**
 * Affiche le logo d'une organisation ou une icône de remplacement.
 *
 * @param props Organisation et variante compacte ou standard du repère.
 * @returns Un logo dimensionné pour la carte ou la ligne de tableau.
 */
function OrganizationMark({
  organization,
  compact,
  verificationStatus,
  verifiedLabel,
  unverifiedLabel,
}: {
  organization: MyOrganization;
  compact: boolean;
  verificationStatus: string | null | undefined;
  verifiedLabel: string;
  unverifiedLabel: string;
}) {
  const imageSize = compact ? 44 : 44;
  const verified = verificationStatus === 'verified';
  const verificationLabel = verified ? verifiedLabel : unverifiedLabel;

  return (
    <span
      className={cn(
        'bg-muted/70 text-primary relative isolate flex shrink-0 items-center justify-center overflow-visible rounded-full',
        'size-20',
      )}
    >
      <span className="bg-muted/70 flex size-full items-center justify-center overflow-hidden rounded-full">
        {organization.logoUrl ? (
          <Image
            src={organization.logoUrl}
            alt=""
            width={imageSize}
            height={imageSize}
            sizes={`${imageSize}px`}
            className="size-full object-cover"
            loading="lazy"
            unoptimized
          />
        ) : (
          <HugeiconsIcon
            icon={Building03Icon}
            className={compact ? 'size-4' : 'size-5'}
            aria-hidden
          />
        )}
      </span>
      {verificationStatus && (
        <span
          role="img"
          aria-label={verificationLabel}
          title={verificationLabel}
          className="bg-background absolute -bottom-1 -right-1 z-10 flex size-5 items-center justify-center rounded-full shadow-sm"
        >
          <StatusBadge
            status={verified ? 'verified' : 'unverified'}
            showIcon={false}
            className="gap-0! p-0! size-5 justify-center [&>span]:sr-only"
          />
          <HugeiconsIcon
            icon={verified ? CheckmarkBadge01Icon : Alert02Icon}
            className={cn(
              'pointer-events-none absolute size-3.5',
              verified
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-amber-700 dark:text-amber-300',
            )}
            aria-hidden
          />
        </span>
      )}
    </span>
  );
}

function OrganizationMetric({
  icon,
  label,
  value,
}: {
  icon: IconSvgElement;
  label: string;
  value: number;
}) {
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              title={label}
              aria-label={`${label}: ${value}`}
              className="text-muted-foreground bg-muted/60 inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-full px-1.5 text-[10px] tabular-nums sm:px-2"
            >
              <HugeiconsIcon icon={icon} className="size-3.5 shrink-0" aria-hidden />
              <span>{value}</span>
            </span>
          }
        />
        <TooltipContent>
          {label}: {value}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function VerificationProgressIndicator({
  percentage,
  completedCount,
  totalCount,
  missingFields,
  labels,
  compact = false,
}: {
  percentage: number;
  completedCount: number;
  totalCount: number;
  missingFields: string[];
  labels: OrganizationCardLabels['verificationProgress'];
  compact?: boolean;
}) {
  const missingLabels = missingFields
    .filter(isVerificationField)
    .map((field) => labels.fields[field]);
  const progress = Math.max(0, Math.min(100, percentage));
  const circumference = 2 * Math.PI * 15;
  const tone =
    percentage >= 80
      ? 'text-emerald-600 dark:text-emerald-400'
      : percentage >= 40
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-destructive';

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          render={
            <span
              title={`${labels.title}: ${percentage}%`}
              aria-label={`${labels.title}: ${percentage}%. ${labels.completed}: ${completedCount}/${totalCount}. ${missingLabels.join(', ')}`}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-valuetext={`${percentage}%`}
              className={cn(
                'relative inline-flex shrink-0 items-center justify-center',
                compact ? 'size-8' : 'size-10',
              )}
            >
              <svg className="absolute inset-0 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                <circle
                  className="text-muted"
                  cx="18"
                  cy="18"
                  r="15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                />
                <circle
                  className={tone}
                  cx="18"
                  cy="18"
                  r="15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - progress / 100)}
                  strokeLinecap="round"
                />
              </svg>
              {progress === 100 ? (
                <HugeiconsIcon
                  icon={CheckmarkCircle02Icon}
                  className={cn('size-4', tone)}
                  aria-hidden
                />
              ) : (
                <span className="text-[10px] font-semibold tabular-nums">{percentage}%</span>
              )}
            </span>
          }
        />
        <TooltipContent className="max-w-64 flex-col items-start">
          <p className="font-medium">{labels.title}</p>
          <p className="mt-1">
            {labels.completed}: {completedCount}/{totalCount}
          </p>
          {missingLabels.length > 0 && (
            <div className="mt-1">
              <p>{labels.missing}:</p>
              <ul className="list-inside list-disc">
                {missingLabels.map((label) => (
                  <li key={label} className="text-pretty">
                    {label}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function isVerificationField(field: string): field is VerificationField {
  return ['sector', 'location', 'address', 'contact', 'logo'].includes(field);
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

function groupByRole(organizations: MyOrganization[]) {
  return ROLE_ORDER.map((kind) => ({
    kind,
    organizations: organizations.filter((organization) => organization.kind === kind),
  })).filter((group) => group.organizations.length > 0);
}
