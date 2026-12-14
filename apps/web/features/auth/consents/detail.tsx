'use client';

/**
 * Détail en lecture seule d’un type de consentement.
 *
 * Le consentement appartient toujours à un compte plateforme. Le composant
 * reçoit l’identifiant parent de l’overlay, recharge les consentements via
 * le endpoint OpenAPI scoppé, puis sélectionne le type demandé. Aucun accès
 * direct ou global à la table des consentements n’est effectué.
 *
 * Le détail présente l’état calculé par l’API, la version requise et les
 * acceptations enregistrées. L’historique est rendu comme une liste de
 * cartes, pas comme une table de colonnes.
 *
 * Dépend de :
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `@/components/common/status-badge` (`StatusBadge`)
 *   - `@hugeicons/core-free-icons` (`File02Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@/components/common/date-display` (`DateDisplay`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/layout/route-loading-state` (`LoadingState`)
 *   - `@/components/layout/resource-overlay` (`ResourceDetailsProps`)
 *   - `@/features/auth/hooks/platform/use-users` (`useAdminUserConsents`)
 *   - `@workspace/contracts` (`PlatformUsersControllerListUserConsentsResponse`)
 *
 * Contrat backend : `GET /v1/platform/users/{id}/consents`.
 * Utilisé par le registre central `features/auth/overlay/registry.tsx`.
 */

import { File02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useLocale, useTranslations } from 'next-intl';
import type { ConsentStatusItemDto } from '@workspace/contracts';

import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { EmptyState } from '@/components/common/empty-state';
import { ErrorState } from '@/components/common/error-state';
import { StatusBadge } from '@/components/common/status-badge';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { useAdminUserConsents } from '@/features/auth/hooks/platform/use-users';
import type { Locale } from '@/i18n/routing';

/** Élément de consentement conforme à la réponse backend OpenAPI. */
type ConsentItem = ConsentStatusItemDto;

/**
 * Charge et rend le détail du consentement demandé dans son contexte parent.
 *
 * @param props Identifiant du type de consentement et du compte propriétaire.
 * @returns État de chargement, erreur récupérable ou détail en lecture seule.
 */
export function UserConsentDetails({ id, parentId }: ResourceDetailsProps) {
  const t = useTranslations('auth.userAdministration.consents');
  const locale = useLocale() as Locale;
  const query = useAdminUserConsents(parentId ?? '');

  if (!parentId) {
    return <ErrorState error={t('detail.loadError')} retryable={false} />;
  }

  if (query.isPending) {
    return (
      <LoadingState
        variant="centered"
        label={t('detail.loading')}
        description={t('detail.loadingDescription')}
      />
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('detail.loadError')}
        title={t('detail.notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
      />
    );
  }

  const item: ConsentItem | undefined = query.data.items.find((consent) => consent.consent === id);
  if (!item) {
    return <ErrorState error={t('detail.notFound')} retryable={false} />;
  }

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      <header className="flex min-w-0 flex-col items-center gap-4 rounded-xl border p-4">
        <span className="bg-primary/10 flex size-12 shrink-0 items-center justify-center rounded-xl">
          <HugeiconsIcon icon={File02Icon} className="text-primary size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="wrap-break-word text-lg font-semibold">{t(`types.${item.consent}`)}</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            {t('currentVersion', { version: item.currentVersion })}
          </p>
        </div>
        <StatusBadge status={item.status} entity="user_consent" className="shrink-0" />
      </header>

      <DetailFieldSet title={t('detail.metadataTitle')}>
        <dl className="space-y-4">
          <DetailField label={t('currentVersion')}>
            <code className="bg-muted inline-flex rounded-md px-2 py-1 font-mono text-xs">
              {item.currentVersion}
            </code>
          </DetailField>
          <DetailField label={t('latestAcceptedVersion')}>
            {item.latestAcceptedVersion ? (
              <code className="bg-muted inline-flex rounded-md px-2 py-1 font-mono text-xs">
                {item.latestAcceptedVersion}
              </code>
            ) : (
              <span className="text-muted-foreground">{t('neverAccepted')}</span>
            )}
          </DetailField>
          <DetailField label={t('latestAcceptedAt')}>
            {item.latestAcceptedAt ? (
              <DateDisplay
                value={item.latestAcceptedAt}
                variant="datetime"
                locale={locale}
                className="text-sm"
              />
            ) : (
              <span className="text-muted-foreground">{t('neverAccepted')}</span>
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('history.title')}>
        {item.history.length === 0 ? (
          <EmptyState
            variant="compact"
            icon={File02Icon}
            title={t('neverAccepted')}
            className="w-full max-w-none rounded-lg"
          />
        ) : (
          <ol className="space-y-3">
            {item.history.map((entry) => (
              <li
                key={`${entry.documentVersion}-${entry.acceptedAt}`}
                className="bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground text-xs">{t('history.version')}</span>
                  <code className="bg-muted rounded-md px-2 py-1 font-mono text-xs">
                    {entry.documentVersion}
                  </code>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground text-xs">{t('history.acceptedAt')}</span>
                  <DateDisplay
                    value={entry.acceptedAt}
                    variant="datetime"
                    locale={locale}
                    className="text-sm"
                  />
                </div>
              </li>
            ))}
          </ol>
        )}
      </DetailFieldSet>
    </div>
  );
}
