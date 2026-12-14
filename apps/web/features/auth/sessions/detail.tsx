'use client';

/**
 * Détail en lecture seule d’une session utilisateur dans l’overlay.
 *
 * La session est relue par identifiant dans le périmètre du compte parent.
 * Le composant consomme directement le contrat généré
 * `PlatformUsersControllerGetUserSessionResponse` : aucun DTO local n’est
 * redéfini. Il présente chaque propriété métier retournée par l’API, sans
 * jeton, empreinte ou autre secret d’authentification.
 *
 * Les dates sont rendues par `DateDisplay`, l’état par un badge, et les
 * identifiants ainsi que l’User-Agent par des valeurs de code à retour à la
 * ligne. L’appareil associé est résolu indépendamment des caractéristiques du
 * navigateur de la session; les groupes sont rendus dans des fieldsets titrés.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`PlatformUsersControllerGetUserSessionResponse`)
 *   - `next-intl` (`useLocale`, `useTranslations`)
 *   - `react` (`useEffect`, `useState`)
 *   - `@/components/common/status-badge` (`StatusBadge`)
 *   - `@/components/common/date-display` (`DateDisplay`)
 *   - `@/components/common/detail-fieldset` (`DetailFieldSet`)
 *   - `@/components/common/error-state` (`ErrorState`)
 *   - `@/components/layout/route-loading-state` (`LoadingState`)
 *   - `@/components/layout/resource-overlay` (`ResourceDetailsProps`)
 *   - `@/features/auth/hooks/platform/use-users` (`useUserSession`, `useUserDevices`)
 *   - `@/features/auth/sessions/table/columns`
 *     (`getAdminUserSessionStatus`)
 *   - `@/features/auth/sessions/browser-device-visual` (`BrowserDeviceMark`)
 *   - `@/features/auth/sessions/user-agent` (`summarizeUserAgent`)
 *   - `@/i18n/routing` (`Locale`)
 *
 * Contrat backend :
 *   - `GET /v1/platform/users/{id}/sessions/{sessionId}`
 *   - l’API vérifie l’appartenance de la session au compte indiqué.
 *
 * Utilisé par le registre central `features/auth/overlay/registry.tsx`.
 */

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import type { PlatformUsersControllerGetUserSessionResponse } from '@workspace/contracts';

import { DateDisplay } from '@/components/common/date-display';
import { DetailField } from '@/components/common/detail-field';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { ErrorState } from '@/components/common/error-state';
import { StatusBadge } from '@/components/common/status-badge';
import { UnavailableValue } from '@/components/common/unavailable-value';
import type { ResourceDetailsProps } from '@/components/layout/resource-overlay';
import { LoadingState } from '@/components/layout/loading-state';
import { useUserDevices, useUserSession } from '@/features/auth/hooks/platform/use-users';
import { BrowserDeviceMark } from '@/features/auth/sessions/browser-device-visual';
import { getAdminUserSessionStatus } from '@/features/auth/sessions/table/columns';
import { summarizeUserAgent } from '@/features/auth/sessions/user-agent';
import type { Locale } from '@/i18n/routing';

/**
 * Charge et présente une session dans le contexte de son compte propriétaire.
 *
 * @param props Identifiants de session et du compte; callbacks de l’overlay
 *   conservés par le contrat partagé.
 * @returns État de chargement, erreur récupérable ou fiche complète en lecture seule.
 */
export function UserSessionDetails({ id, parentId }: ResourceDetailsProps) {
  const t = useTranslations('auth.userAdministration.sessionDetail');
  const tSessions = useTranslations('auth.userAdministration.sessions');
  const tDevices = useTranslations('auth.userAdministration.devices');
  const tMetadata = useTranslations('auth.userAdministration.metadata');
  const locale = useLocale() as Locale;
  const [now, setNow] = useState<number | null>(null);
  const query = useUserSession(parentId ?? '', id);
  const devicesQuery = useUserDevices(query.data?.deviceId ? (parentId ?? '') : '', {
    includeRevoked: 'true',
  });

  useEffect(() => {
    const updateTime = () => setNow(Date.now());
    updateTime();
    const intervalId = window.setInterval(updateTime, 60_000);
    return () => window.clearInterval(intervalId);
  }, []);

  if (!parentId) {
    return <ErrorState error={t('loadError')} retryable={false} />;
  }

  if (query.isPending) {
    return (
      <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
    );
  }

  if (query.isError || !query.data) {
    return (
      <ErrorState
        error={query.error ?? t('loadError')}
        title={t('notFound')}
        onRetry={() => void query.refetch()}
        isPending={query.isFetching}
      />
    );
  }

  const session: PlatformUsersControllerGetUserSessionResponse = query.data;
  const associatedDevice = devicesQuery.data?.find((device) => device.id === session.deviceId);
  const sessionSummary = summarizeUserAgent(session.userAgent);
  const deviceSummary = summarizeUserAgent(associatedDevice?.userAgent);
  const visualSummary = session.userAgent ? sessionSummary : deviceSummary;
  const deviceClass =
    deviceSummary.device !== 'unknown'
      ? deviceSummary.device
      : sessionSummary.device !== 'unknown'
        ? sessionSummary.device
        : associatedDevice?.platform === 'android' || associatedDevice?.platform === 'ios'
          ? 'mobile'
          : associatedDevice?.platform === 'desktop'
            ? 'desktop'
            : 'unknown';
  const platformLabels = {
    web: tDevices('platforms.web'),
    android: tDevices('platforms.android'),
    ios: tDevices('platforms.ios'),
    desktop: tDevices('platforms.desktop'),
  };
  const browserName = associatedDevice?.userAgent
    ? tSessions(`browser.${deviceSummary.browser}`)
    : associatedDevice
      ? platformLabels[associatedDevice.platform]
      : t('notAvailable');
  const deviceStatusLabel = !session.deviceId
    ? t('values.deviceNotLinked')
    : devicesQuery.isPending
      ? t('values.deviceLoading')
      : devicesQuery.isError
        ? t('notAvailable')
        : t('values.deviceNotFound');
  const deviceName =
    associatedDevice?.label?.trim() || (associatedDevice ? browserName : deviceStatusLabel);
  const status = now === null ? null : getAdminUserSessionStatus(session, now);
  const reason = session.revocationReason?.trim();
  const revocationReasonLabels: Record<string, string> = {
    contact_changed: t('revocationReasons.contact_changed'),
    logout_other_devices: t('revocationReasons.logout_other_devices'),
    password_changed: t('revocationReasons.password_changed'),
    password_reset: t('revocationReasons.password_reset'),
    // Alias shown by the backend DTO example; persisted default is logout_other_devices.
    user_logout_other_devices: t('revocationReasons.logout_other_devices'),
    user_logout: t('revocationReasons.user_logout'),
    user_revocation: t('revocationReasons.user_revocation'),
  };

  return (
    <div className="flex min-h-full min-w-0 flex-col gap-6">
      <header className="flex min-w-0 items-center gap-3 p-4">
        <span className="bg-primary/10 flex size-12 shrink-0 items-center justify-center rounded-full">
          <BrowserDeviceMark
            browser={visualSummary.browser}
            device={session.userAgent ? sessionSummary.device : deviceClass}
            size={30}
          />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{deviceName}</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            {associatedDevice?.userAgent
              ? `${tSessions(`operatingSystem.${deviceSummary.operatingSystem}`)} · ${tSessions(`device.${deviceClass}`)}${associatedDevice ? ` · ${platformLabels[associatedDevice.platform]}` : ''}`
              : associatedDevice
                ? platformLabels[associatedDevice.platform]
                : deviceStatusLabel}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          {status && <StatusBadge status={status} entity="user_session" />}
        </div>
      </header>

      <DetailFieldSet title={t('sections.activity')}>
        <dl className="grid gap-y-4">
          <DetailField label={t('fields.createdAt')}>
            <DateDisplay value={session.createdAt} variant="datetime" locale={locale} />
          </DetailField>
          <DetailField label={t('fields.lastSeenAt')}>
            <DateDisplay value={session.lastSeenAt} variant="datetime" locale={locale} />
          </DetailField>
          <DetailField label={t('fields.expiresAt')}>
            <DateDisplay value={session.expiresAt} variant="datetime" locale={locale} />
          </DetailField>
          <DetailField label={t('fields.isCurrent')}>
            <StatusBadge
              status={session.isCurrent ? 'active' : 'inactive'}
              entity="user_session_current"
            />
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('sections.associatedDevice')}>
        <header className="flex min-w-0 items-center gap-3">
          <span className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-full">
            <BrowserDeviceMark browser={deviceSummary.browser} device={deviceClass} size={30} />
          </span>
          <div className="min-w-0">
            <h3 className="truncate font-semibold">{deviceName}</h3>
            <p className="text-muted-foreground mt-1 text-sm">
              {associatedDevice?.userAgent
                ? `${tSessions(`operatingSystem.${deviceSummary.operatingSystem}`)} · ${tSessions(`device.${deviceClass}`)}${associatedDevice ? ` · ${platformLabels[associatedDevice.platform]}` : ''}`
                : associatedDevice
                  ? platformLabels[associatedDevice.platform]
                  : deviceStatusLabel}
            </p>
          </div>
        </header>
        <dl className="grid gap-y-4">
          {session.deviceId && (
            <DetailField label={t('fields.deviceId')}>
              <CodeValue value={session.deviceId} unavailable={t('values.deviceNotLinked')} />
            </DetailField>
          )}
          {associatedDevice && (
            <>
              <DetailField label={tMetadata('platform')}>
                {platformLabels[associatedDevice.platform]}
              </DetailField>
              <DetailField label={tMetadata('userAgent')}>
                <CodeValue value={associatedDevice.userAgent} unavailable={t('notAvailable')} />
              </DetailField>
            </>
          )}
          {associatedDevice?.appVersion && (
            <DetailField label={tMetadata('appVersion')}>{associatedDevice.appVersion}</DetailField>
          )}
          {associatedDevice && (
            <>
              <DetailField label={tMetadata('createdAt')}>
                <DateDisplay
                  value={associatedDevice.createdAt}
                  variant="datetime"
                  locale={locale}
                />
              </DetailField>
              <DetailField label={tMetadata('lastSeenAt')}>
                <DateDisplay
                  value={associatedDevice.lastSeenAt}
                  variant="datetime"
                  locale={locale}
                />
              </DetailField>
              <DetailField label={tMetadata('activeSessionsCount')}>
                {associatedDevice.activeSessionsCount}
              </DetailField>
              <DetailField label={tMetadata('pushStatus')}>
                {associatedDevice.pushEnabled
                  ? tDevices('values.pushEnabled')
                  : tDevices('values.pushDisabled')}
              </DetailField>
              {associatedDevice.revokedAt && (
                <DetailField label={tMetadata('revokedAt')}>
                  <DateDisplay
                    value={associatedDevice.revokedAt}
                    variant="datetime"
                    locale={locale}
                  />
                </DetailField>
              )}
            </>
          )}
        </dl>
        {session.deviceId && devicesQuery.isPending && (
          <p className="text-muted-foreground text-sm">{t('values.deviceLoading')}</p>
        )}
        {session.deviceId && devicesQuery.isError && (
          <ErrorState
            variant="compact"
            error={devicesQuery.error}
            onRetry={() => void devicesQuery.refetch()}
            isPending={devicesQuery.isFetching}
          />
        )}
        {session.deviceId &&
          !devicesQuery.isPending &&
          !devicesQuery.isError &&
          !associatedDevice && (
            <p className="text-muted-foreground text-sm">{t('values.deviceNotFound')}</p>
          )}
      </DetailFieldSet>

      <DetailFieldSet title={t('sections.connection')}>
        <dl className="grid gap-y-4">
          <DetailField label={t('fields.ipAddress')}>
            <CodeValue value={session.ipAddress} unavailable={t('notAvailable')} />
          </DetailField>
          <DetailField label={t('fields.userAgent')}>
            <CodeValue value={session.userAgent} unavailable={t('notAvailable')} />
          </DetailField>
          <DetailField label={t('fields.organizationId')}>
            <CodeValue value={session.organizationId} unavailable={t('notAvailable')} />
          </DetailField>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('sections.revocation')}>
        <dl className="grid gap-y-4">
          <DetailField label={t('fields.revokedAt')}>
            {session.revokedAt ? (
              <DateDisplay value={session.revokedAt} variant="datetime" locale={locale} />
            ) : (
              <UnavailableValue label={t('notAvailable')} />
            )}
          </DetailField>
          <DetailField label={t('fields.revocationReason')}>
            {reason ? (
              <span className="wrap-break-word" dir="auto">
                {formatRevocationReason(reason, revocationReasonLabels, locale)}
              </span>
            ) : (
              <UnavailableValue label={t('notAvailable')} />
            )}
          </DetailField>
        </dl>
      </DetailFieldSet>
    </div>
  );
}

/**
 * Traduit les motifs émis par l’API et rend les codes futurs lisibles sans
 * exposer tels quels les séparateurs techniques. Les motifs libres restent
 * inchangés afin de préserver l’explication saisie par l’utilisateur.
 *
 * @param reason Motif enregistré par l’API.
 * @param labels Libellés traduits des motifs codés connus.
 * @param locale Langue utilisée pour la casse du motif humanisé.
 * @returns Libellé traduit, motif libre ou code humanisé.
 */
function formatRevocationReason(
  reason: string,
  labels: Record<string, string>,
  locale: string,
): string {
  const normalizedReason = reason.trim();
  const translatedReason = labels[normalizedReason.toLowerCase()];
  if (translatedReason) return translatedReason;

  if (/^[\p{L}\p{N}]+(?:[_.:/-][\p{L}\p{N}]+)*$/u.test(normalizedReason)) {
    const humanizedReason = normalizedReason.replace(/[_.:/-]+/gu, ' ').toLocaleLowerCase(locale);
    return humanizedReason.replace(/^\p{L}/u, (letter) => letter.toLocaleUpperCase(locale));
  }

  return normalizedReason;
}

/**
 * Rend une chaîne technique sous forme de code ou un état non renseigné.
 *
 * @param props Valeur optionnelle et libellé de remplacement localisé.
 * @returns Valeur lisible et résistante aux chaînes longues.
 */
function CodeValue({
  value,
  unavailable,
}: {
  value: string | null | undefined;
  unavailable: string;
}) {
  if (!value) return <UnavailableValue label={unavailable} />;

  return (
    <code className="bg-muted block max-w-full overflow-x-auto rounded px-2 py-1 font-mono text-xs">
      {value}
    </code>
  );
}
