'use client';

/**
 * @module admin/users/[id]/devices/page
 * @description Vue administrative en lecture seule des appareils d'un compte.
 * Les secrets de push et les identifiants internes ne sont jamais affichés.
 */

import { use, useState } from 'react';
import { notFound } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { BrowserIcon, CheckmarkCircle02Icon, Shield01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { EmptyState } from '@/components/common/empty-state';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader, PageHeaderValue } from '@/components/layout/page-header';
import { LoadingState } from '@/components/layout/loading-state';
import { UserDeviceDetails } from '@/features/auth/devices/details';
import { UserDevicesTable } from '@/features/auth/devices/table/table';
import { usePlatformUser, useUserDevices } from '@/features/auth/hooks/platform/use-users';
import { BrowserDeviceMark } from '@/features/auth/sessions/browser-device-visual';
import { summarizeUserAgent } from '@/features/auth/sessions/user-agent';
import { UserPicker } from '@/features/auth/users/user-picker';

interface PageProps {
  /** Paramètres dynamiques asynchrones fournis par Next.js. */
  params: Promise<{ id: string }>;
}

/**
 * Valide l'identifiant utilisateur avant toute requête administrative.
 *
 * @param id Segment utilisateur de la route.
 * @returns `true` si l'identifiant respecte le format UUID canonique.
 */
function isUserId(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}

/**
 * Rend la page scoppée des appareils d'un compte.
 *
 * @param props Paramètres asynchrones de la route.
 * @returns La vue des appareils ou une 404 si l'identifiant est invalide.
 */
export default function UserDevicesPage({ params }: PageProps) {
  const { id } = use(params);
  if (!isUserId(id)) notFound();

  return <DevicesView userId={id} />;
}

/**
 * Charge les appareils et présente leurs métadonnées non sensibles.
 *
 * @param props Identifiant propriétaire de la liste.
 * @returns États de chargement, erreur, liste ou état vide.
 */
function DevicesView({ userId }: { userId: string }) {
  const t = useTranslations('auth.userAdministration.devices');
  const tLoading = useTranslations('auth.userAdministration.loading.devices');
  const tActions = useTranslations('auth.userAdministration.actions');
  const tStatus = useTranslations('auth.userAdministration.status');
  const tSessions = useTranslations('auth.userAdministration.sessions');
  const [includeRevoked, setIncludeRevoked] = useState(false);

  const user = usePlatformUser(userId);
  const devices = useUserDevices(userId, { includeRevoked: String(includeRevoked) });

  if (user.isError || devices.isError) {
    return (
      <PageContainer as="main" size="wide">
        <ErrorState
          error={user.error ?? devices.error}
          onRetry={() => {
            void user.refetch();
            void devices.refetch();
          }}
          isPending={user.isFetching || devices.isFetching}
          variant="inline"
        />
      </PageContainer>
    );
  }

  if (user.isPending || devices.isPending) {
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

  const rows = devices.data ?? [];
  const platformLabels = {
    web: t('platforms.web'),
    android: t('platforms.android'),
    ios: t('platforms.ios'),
    desktop: t('platforms.desktop'),
  };

  return (
    <PageContainer as="main" size="wide">
      <PageHeader
        eyebrow={t('eyebrow')}
        eyebrowIcon={BrowserIcon}
        title={t.rich('title', {
          name: user.data.fullName,
          userName: (chunks) => <PageHeaderValue>{chunks}</PageHeaderValue>,
        })}
        description={t('description')}
        badges={[{ label: t('count', { count: rows.length }) }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <UserPicker userId={userId} mode="devices" compact />
            <Button
              type="button"
              variant={includeRevoked ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setIncludeRevoked((value) => !value)}
            >
              {includeRevoked ? tActions('hideHistory') : tActions('showHistory')}
            </Button>
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState
          icon={BrowserIcon}
          title={t('empty.title')}
          description={t('empty.description')}
          className="min-h-56 w-full max-w-none rounded-xl border border-dashed"
        />
      ) : (
        <>
          <div className="md:hidden">
            <UserDevicesTable data={rows} />
          </div>
          <div className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-3">
            {rows.map((device) => {
              const summary = summarizeUserAgent(device.userAgent);
              const deviceClass =
                summary.device !== 'unknown'
                  ? summary.device
                  : device.platform === 'android' || device.platform === 'ios'
                    ? 'mobile'
                    : device.platform === 'desktop'
                      ? 'desktop'
                      : 'unknown';
              const browserName = device.userAgent
                ? tSessions(`browser.${summary.browser}`)
                : platformLabels[device.platform];
              const deviceName = device.label?.trim() || browserName;

              return (
                <article
                  key={device.id}
                  className="bg-background flex min-w-0 flex-col gap-5 rounded-xl border p-5 shadow-sm"
                >
                  <header className="flex min-w-0 items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="bg-primary/10 text-primary flex size-12 shrink-0 items-center justify-center rounded-lg">
                        <BrowserDeviceMark
                          browser={summary.browser}
                          device={deviceClass}
                          size={summary.browser === 'unknown' ? 38 : 30}
                        />
                      </span>
                      <div className="min-w-0">
                        <h2 className="truncate font-semibold">{deviceName}</h2>
                        <p className="text-muted-foreground mt-1 text-sm">
                          {device.userAgent
                            ? `${tSessions(`operatingSystem.${summary.operatingSystem}`)} · ${tSessions(`device.${deviceClass}`)} · ${platformLabels[device.platform]}`
                            : platformLabels[device.platform]}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <Badge
                        variant={device.revokedAt ? 'outline' : 'secondary'}
                        className="gap-1.5"
                      >
                        <HugeiconsIcon
                          icon={device.revokedAt ? Shield01Icon : CheckmarkCircle02Icon}
                          className="size-3"
                          aria-hidden
                        />
                        {device.revokedAt ? tStatus('revoked') : tStatus('active')}
                      </Badge>
                      {device.isCurrent && (
                        <Badge variant="outline">{t('values.currentDevice')}</Badge>
                      )}
                      <Badge
                        variant={device.pushEnabled ? 'secondary' : 'outline'}
                        className="gap-1.5"
                      >
                        <HugeiconsIcon
                          icon={device.pushEnabled ? CheckmarkCircle02Icon : Shield01Icon}
                          className="size-3"
                          aria-hidden
                        />
                        {device.pushEnabled ? t('values.pushEnabled') : t('values.pushDisabled')}
                      </Badge>
                    </div>
                  </header>
                  <UserDeviceDetails device={device} />
                </article>
              );
            })}
          </div>
        </>
      )}
    </PageContainer>
  );
}
