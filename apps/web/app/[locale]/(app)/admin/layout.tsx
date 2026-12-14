import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';

import { ErrorState } from '@/components/common/error-state';
import { Link } from '@/i18n/navigation';
import { requireSession } from '@/lib/auth/session';
import { dashboardPaths } from '@/lib/constants/routes';

/** Layout serveur de l'administration ; l'API vérifie le rôle plateforme actif. */
export default async function AdminLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await requireSession(locale);
  if (session.platformPermissions.size === 0) {
    const t = await getTranslations('apiErrors');
    return (
      <main className="mx-auto flex min-h-[50vh] max-w-3xl flex-col justify-center px-4 py-10">
        <ErrorState
          error={{
            title: t('forbidden'),
            description: t('platformRoleRequiredDescription'),
          }}
          retryable={false}
          action={
            <Link
              className="bg-primary text-primary-foreground rounded-md px-4 py-2 text-sm"
              href={dashboardPaths.home}
            >
              {t('backToWorkspace')}
            </Link>
          }
        />
      </main>
    );
  }

  return <>{children}</>;
}
