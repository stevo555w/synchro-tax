'use client';

/**
 * @description **Fiche de détail d’une attribution de rôle plateforme**
 * dans l’overlay Access.
 *
 * **Lecture et enrichissement** — charge l’attribution par UUID puis
 * résout séparément l’utilisateur et le rôle. Les UUID restent visibles
 * comme valeurs de référence si l’un des objets liés ne peut pas être
 * résolu. Les dates sont formatées dans la locale courante.
 *
 * **État et action** — distingue les attributions actives des attributions
 * révoquées. Seule une attribution active expose l’action de révocation,
 * qui bascule vers le formulaire `formView="revoke"` et exige un motif.
 * La révocation est sémantique; l’historique n’est jamais supprimé.
 *
 * **Gestion des erreurs** — la lecture principale dispose d’un état de
 * chargement et d’une reprise. Les erreurs utilisateur et rôle sont
 * affichées indépendamment; elles ne masquent ni l’attribution ni les
 * informations d’audit.
 *
 * **Traductions** — `admin.accessControl.resources.grants.detail` et
 * `admin.accessControl.tables.grants.values`.
 *
 * **Dépend de** : React, `next-intl`, Hugeicons, `Badge`, `Button`,
 * `DateDisplay`, `ErrorState`, `LoadingState`, `ResourceDetailsProps`,
 * les hooks Grants, Users et Roles, `Locale` et `isApiError`.
 *
 * **Utilisé par** : `features/access/overlay/registry.tsx` en mode `view`.
 */

import { HugeiconsIcon } from '@hugeicons/react';
import { Key01Icon, UserRemove01Icon } from '@hugeicons/core-free-icons';
import { useLocale, useTranslations } from 'next-intl';
import { Badge } from '@workspace/ui/components/badge';

import { Button } from '@workspace/ui/components/button';

import { BooleanBadge } from '@/components/common/boolean-badge';
import { DateDisplay } from '@/components/common/date-display';
import { DetailActionBar } from '@/components/common/detail-action-bar';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { ReferenceLink } from '@/components/tables/factory';
import { CountryLogo } from '@/components/tables/factory/country-display';
import { usePlatformUser } from '@/features/auth/hooks/platform/use-users';
import { useGrant, useRole } from '@/features/access/hooks';
import { useCountry } from '@/features/reference/hooks';
import type { Locale } from '@/i18n/routing';
import { adminPaths, overlayPath } from '@/lib/constants/routes';
import { isApiError } from '@/lib/api/errors';
import { getLocalizedCountryName } from '@/lib/utils/country';

/**
 * Charge et affiche l’identité, l’état et l’historique d’audit d’une
 * attribution précise.
 *
 * @param props UUID de l’attribution et callback facultatif vers le
 *   formulaire de révocation.
 * @returns État de lecture explicite ou fiche d’audit avec l’action
 *   appropriée à l’état courant.
 */
export function GrantsDetails({ id, onEdit }: ResourceDetailsProps) {
  const t = useTranslations('admin.accessControl.resources.grants.detail');
  const tValues = useTranslations('admin.accessControl.tables.grants.values');
  const tCommon = useTranslations('common');
  const locale = useLocale() as Locale;
  const query = useGrant(id);
  const user = usePlatformUser(query.data?.userId ?? '');
  const role = useRole(query.data?.roleId ?? '', { enabled: Boolean(query.data?.roleId) });
  const taxScopeCountryCode = query.data?.taxScopeCountryCode ?? null;
  const taxScopeCountry = useCountry(taxScopeCountryCode ?? '', {
    enabled: Boolean(taxScopeCountryCode),
    staleTime: 5 * 60 * 1000,
  });
  const grantedBy = usePlatformUser(query.data?.grantedBy ?? '');
  const revokedBy = usePlatformUser(query.data?.revokedBy ?? '');

  if (query.isPending) {
    return (
      <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
    );
  }

  if (query.isError || !query.data) {
    const isUnavailable =
      query.isError &&
      isApiError(query.error) &&
      (query.error.status === 403 || query.error.status === 404);

    return (
      <ErrorState
        error={query.error ?? new Error(t('loadError'))}
        title={isUnavailable ? t('notFound') : t('loadError')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
        retryLabel={t('retry')}
      />
    );
  }

  const assignment = query.data;
  const isActive = !assignment.revokedAt;

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      {user.isError && (
        <ErrorState
          error={user.error}
          variant="compact"
          onRetry={() => void user.refetch()}
          isPending={user.isFetching}
          retryLabel={t('retry')}
        />
      )}
      {role.isError && (
        <ErrorState
          error={role.error}
          variant="compact"
          onRetry={() => void role.refetch()}
          isPending={role.isFetching}
          retryLabel={t('retry')}
        />
      )}
      {grantedBy.isError && (
        <ErrorState
          error={grantedBy.error}
          variant="compact"
          onRetry={() => void grantedBy.refetch()}
          isPending={grantedBy.isFetching}
          retryLabel={t('retry')}
        />
      )}
      {revokedBy.isError && (
        <ErrorState
          error={revokedBy.error}
          variant="compact"
          onRetry={() => void revokedBy.refetch()}
          isPending={revokedBy.isFetching}
          retryLabel={t('retry')}
        />
      )}

      <header className="flex min-w-0 flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-2">
          <h2 className="wrap-break-word text-lg font-semibold">
            {user.data?.fullName ?? tCommon('backendUnavailable.referenceUnavailable')}
          </h2>
          <BooleanBadge
            enabled={isActive}
            enabledLabel={tValues('active')}
            disabledLabel={tValues('revoked')}
          />
        </div>
      </header>

      <DetailFieldSet title={t('identity')}>
        <dl className="space-y-4">
          <DetailField
            label={t('user')}
            value={
              <ReferenceLink
                href={overlayPath(adminPaths.users, { mode: 'view', id: assignment.userId })}
              >
                {user.data?.fullName ?? tCommon('backendUnavailable.referenceUnavailable')}
              </ReferenceLink>
            }
          />
          {user.data?.email && (
            <DetailField
              label={t('email')}
              value={
                <a
                  href={`mailto:${user.data.email}`}
                  className="break-all underline-offset-4 hover:underline"
                >
                  {user.data.email}
                </a>
              }
            />
          )}
          <DetailField
            label={t('role')}
            value={
              <ReferenceLink
                href={overlayPath(adminPaths.roles, { mode: 'view', id: assignment.roleId })}
              >
                {role.data?.label ?? tCommon('backendUnavailable.referenceUnavailable')}
              </ReferenceLink>
            }
          />
          {role.data && (
            <DetailField
              label={t('roleCode')}
              value={
                <span className="inline-flex min-w-0 items-center gap-2">
                  <HugeiconsIcon icon={Key01Icon} className="size-4 shrink-0" aria-hidden />
                  <code className="break-all">{role.data.code}</code>
                </span>
              }
            />
          )}
          {role.data?.code === 'rules_validator' && (
            <DetailField
              label={t('taxScope')}
              value={
                assignment.taxScopeCountryCode ? (
                  <Badge variant="outline">
                    <span className="inline-flex items-center gap-1.5">
                      <CountryLogo
                        countryCode={assignment.taxScopeCountryCode}
                        logoUrl={taxScopeCountry.data?.logoUrl}
                        className="size-4"
                      />
                      {getLocalizedCountryName(
                        assignment.taxScopeCountryCode,
                        locale,
                        taxScopeCountry.data
                          ? locale.startsWith('fr')
                            ? taxScopeCountry.data.nameFr
                            : taxScopeCountry.data.nameEn
                          : assignment.taxScopeCountryCode,
                      )}
                    </span>
                  </Badge>
                ) : (
                  <Badge variant="secondary">{tValues('taxScopeGlobal')}</Badge>
                )
              }
            />
          )}
          <DetailField label={t('reason')} value={assignment.reason} />
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('audit')}>
        <dl className="space-y-4">
          <DetailField
            label={t('grantedBy')}
            value={
              <ReferenceLink
                href={overlayPath(adminPaths.users, { mode: 'view', id: assignment.grantedBy })}
              >
                {grantedBy.data?.fullName ?? tCommon('backendUnavailable.referenceUnavailable')}
              </ReferenceLink>
            }
          />
          <DetailField
            label={t('grantedAt')}
            value={
              <DateDisplay
                value={assignment.grantedAt}
                locale={locale}
                variant="datetime"
                className="text-sm"
              />
            }
          />
          <DetailField
            label={t('revokedAt')}
            value={
              assignment.revokedAt ? (
                <DateDisplay
                  value={assignment.revokedAt}
                  locale={locale}
                  variant="datetime"
                  className="text-sm"
                />
              ) : (
                t('notRevoked')
              )
            }
          />
          <DetailField
            label={t('revokedBy')}
            value={
              assignment.revokedBy ? (
                <ReferenceLink
                  href={overlayPath(adminPaths.users, {
                    mode: 'view',
                    id: assignment.revokedBy,
                  })}
                >
                  {revokedBy.data?.fullName ?? tCommon('backendUnavailable.referenceUnavailable')}
                </ReferenceLink>
              ) : (
                t('notRevoked')
              )
            }
          />
        </dl>
        {assignment.revokedAt && (
          <p className="text-muted-foreground text-sm">{t('revocationReasonAudit')}</p>
        )}
      </DetailFieldSet>

      {isActive && onEdit && (
        <DetailActionBar>
          <Button
            type="button"
            variant="destructive"
            onClick={() => onEdit('revoke')}
            className="h-10 gap-2"
          >
            <HugeiconsIcon icon={UserRemove01Icon} className="size-4" aria-hidden />
            {t('revoke')}
          </Button>
        </DetailActionBar>
      )}
    </div>
  );
}
