import type { DevicesControllerListResponse } from '@workspace/contracts';
import { Laptop, Smartphone } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { requireSession } from '@/lib/auth/session';
import { serverHttp } from '@/lib/api/server';
import type { Locale } from '@/i18n/routing';
import { revokeMyDevice } from './actions';

export default async function DevicesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireSession(locale);
  const t = await getTranslations('navigation.sidebar');
  const devices = await serverHttp.get<DevicesControllerListResponse>('/v1/me/devices', {
    locale: locale as Locale,
    query: { includeRevoked: true },
  });

  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow={t('account')}
        title={t('devices')}
        description={t('devicesDescription')}
      />
      <section className="space-y-3" aria-label={t('devices')}>
        {devices.length === 0 ? (
          <p className="text-muted-foreground rounded-xl border p-5 text-sm">
            Aucun appareil enregistré.
          </p>
        ) : (
          devices.map((device) => {
            const active = !device.revokedAt;
            return (
              <article
                key={device.id}
                className="bg-card flex flex-wrap items-center gap-4 rounded-xl border p-5"
              >
                <span className="bg-muted text-muted-foreground grid size-10 place-items-center rounded-lg">
                  {device.platform === 'ios' || device.platform === 'android' ? (
                    <Smartphone className="size-5" aria-hidden="true" />
                  ) : (
                    <Laptop className="size-5" aria-hidden="true" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="font-medium">{device.label || device.platform}</h2>
                  <p className="text-muted-foreground mt-1 break-all text-xs">
                    {device.userAgent || 'Navigateur non renseigné'}
                  </p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    Dernière activité : {new Date(device.lastSeenAt).toLocaleString(locale)} ·{' '}
                    {device.activeSessionsCount} session(s) active(s)
                  </p>
                </div>
                <span
                  className={
                    active
                      ? 'text-sm text-emerald-700 dark:text-emerald-400'
                      : 'text-muted-foreground text-sm'
                  }
                >
                  {active ? 'Actif' : 'Révoqué'}
                </span>
                {active && !device.isCurrent && (
                  <form action={revokeMyDevice}>
                    <input type="hidden" name="deviceId" value={device.id} />
                    <input type="hidden" name="locale" value={locale} />
                    <button
                      className="hover:bg-muted rounded-md border px-3 py-2 text-sm"
                      type="submit"
                    >
                      Révoquer
                    </button>
                  </form>
                )}
              </article>
            );
          })
        )}
      </section>
    </PageContainer>
  );
}
