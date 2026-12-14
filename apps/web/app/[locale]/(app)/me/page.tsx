import {
  Bell,
  Fingerprint,
  KeyRound,
  MonitorSmartphone,
  Settings2,
  ShieldCheck,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { hasLocale } from 'next-intl';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { requireSession } from '@/lib/auth/session';
import { mePaths } from '@/lib/constants/routes';
import { cn } from '@workspace/ui/lib/utils';

const ACCOUNT_CARDS = [
  {
    title: 'profile',
    description: 'profileDescription',
    href: mePaths.profile,
    icon: UserRound,
  },
  {
    title: 'security',
    description: 'securityDescription',
    href: mePaths.mfaFactors,
    icon: ShieldCheck,
  },
  {
    title: 'preferences',
    description: 'preferencesDescription',
    href: mePaths.preferences,
    icon: Settings2,
  },
  {
    title: 'sessions',
    description: 'sessionsDescription',
    href: mePaths.sessions,
    icon: MonitorSmartphone,
  },
  {
    title: 'devices',
    description: 'devicesDescription',
    href: mePaths.devices,
    icon: Fingerprint,
  },
  {
    title: 'notifications',
    description: 'notificationsDescription',
    href: mePaths.notifications,
    icon: Bell,
  },
  {
    title: 'consents',
    description: 'privacyDescription',
    href: mePaths.userConsents,
    icon: KeyRound,
  },
  {
    title: 'connectedAccounts',
    description: 'accountsDescription',
    href: mePaths.oauthIdentities,
    icon: UsersRound,
  },
] as const;

export default async function MePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  const [session, t] = await Promise.all([
    requireSession(locale),
    getTranslations('navigation.sidebar'),
  ]);
  const user = session.user;
  const displayName = user.fullName ?? user.email ?? user.phoneE164 ?? t('profile');

  return (
    <PageContainer size="default" className="py-6 sm:py-8">
      <PageHeader
        eyebrow={t('account')}
        title={t('personalSpace')}
        description={t('personalSpaceDescription')}
      />

      <section
        aria-label={t('account')}
        className="bg-card mt-6 flex flex-col gap-3 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6"
      >
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
            {t('account')}
          </p>
          <h2 className="mt-1 truncate text-lg font-semibold">{displayName}</h2>
        </div>
        <div className="text-muted-foreground flex min-w-0 flex-col gap-1 text-sm sm:items-end">
          {user.email && <span className="truncate">{user.email}</span>}
          {user.phoneE164 && <span>{user.phoneE164}</span>}
        </div>
      </section>

      <section aria-label={t('personalSpace')} className="mt-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {ACCOUNT_CARDS.map(({ title, description, href, icon: Icon }) => (
            <Link
              key={title}
              href={href}
              className={cn(
                'bg-card group flex min-h-36 flex-col rounded-2xl border p-5 transition-colors',
                'hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-2',
              )}
            >
              <span className="bg-primary/10 text-primary mb-4 flex size-10 items-center justify-center rounded-xl">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="font-semibold">{t(title)}</span>
              <span className="text-muted-foreground mt-1 text-sm leading-relaxed">
                {t(description)}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </PageContainer>
  );
}
