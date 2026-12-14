'use client';

/**
 * Détails réutilisables d'un appareil, partagés entre les cartes admin et
 * le dialogue de consultation du tableau responsive.
 */

import { useLocale, useTranslations } from 'next-intl';

import { DateDisplay } from '@/components/common/date-display';
import { DetailFieldSet } from '@/components/common/detail-fieldset';
import { MetadataItem } from '@/components/common/metadata-item';
import type { Locale } from '@/i18n/routing';
import type { DeviceResponseDto } from '@workspace/contracts/resources';

/**
 * Affiche toutes les métadonnées non sensibles connues pour un appareil.
 *
 * @param props Appareil retourné par l'API.
 * @returns Groupes accessibles d'informations sur l'appareil et son activité.
 */
export function UserDeviceDetails({ device }: { device: DeviceResponseDto }) {
  const locale = useLocale() as Locale;
  const t = useTranslations('auth.userAdministration.devices');
  const tMetadata = useTranslations('auth.userAdministration.metadata');
  const tStatus = useTranslations('auth.userAdministration.status');
  const platformLabels = {
    web: t('platforms.web'),
    android: t('platforms.android'),
    ios: t('platforms.ios'),
    desktop: t('platforms.desktop'),
  };

  return (
    <div className="space-y-4">
      <DetailFieldSet title={t('sections.device')}>
        <dl className="grid gap-y-3 text-sm">
          <MetadataItem label={tMetadata('id')}>
            <code className="font-mono text-xs">{device.id}</code>
          </MetadataItem>
          <MetadataItem label={tMetadata('label')}>
            {device.label?.trim() || t('values.unnamed')}
          </MetadataItem>
          <MetadataItem label={tMetadata('platform')}>
            {platformLabels[device.platform]}
          </MetadataItem>
          <MetadataItem label={tMetadata('pushStatus')}>
            {device.pushEnabled ? t('values.pushEnabled') : t('values.pushDisabled')}
          </MetadataItem>
          <MetadataItem label={t('sections.status')}>
            {device.revokedAt ? tStatus('revoked') : tStatus('active')}
          </MetadataItem>
          <MetadataItem label={tMetadata('userAgent')}>
            {device.userAgent ? (
              <code
                className="bg-muted block max-h-24 overflow-auto break-all rounded p-2 text-xs font-normal"
                title={device.userAgent}
              >
                {device.userAgent}
              </code>
            ) : (
              tMetadata('notAvailable')
            )}
          </MetadataItem>
        </dl>
      </DetailFieldSet>

      <DetailFieldSet title={t('sections.activity')}>
        <dl className="grid gap-y-3 text-sm">
          <MetadataItem label={tMetadata('createdAt')}>
            <DateDisplay value={device.createdAt} variant="datetime" locale={locale} />
          </MetadataItem>
          <MetadataItem label={tMetadata('lastSeenAt')}>
            <DateDisplay value={device.lastSeenAt} variant="datetime" locale={locale} />
          </MetadataItem>
          <MetadataItem label={tMetadata('ageInDays')}>{device.ageInDays}</MetadataItem>
          <MetadataItem label={tMetadata('activeSessionsCount')}>
            {device.activeSessionsCount}
          </MetadataItem>
          {device.appVersion && (
            <MetadataItem label={tMetadata('appVersion')}>{device.appVersion}</MetadataItem>
          )}
          {device.revokedAt && (
            <MetadataItem label={tMetadata('revokedAt')}>
              <DateDisplay value={device.revokedAt} variant="datetime" locale={locale} />
            </MetadataItem>
          )}
        </dl>
      </DetailFieldSet>
    </div>
  );
}
