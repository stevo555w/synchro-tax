import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';

import type { PermissionCode } from '@/lib/constants/permissions';
import { ErrorState } from '@/components/common/error-state';
import { Link } from '@/i18n/navigation';
import { requireSession } from '@/lib/auth/session';
import { adminPaths } from '@/lib/constants/routes';

export async function PlatformPermissionLayout({
  children,
  params,
  permission,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
  permission: PermissionCode | readonly PermissionCode[];
}) {
  const { locale } = await params;
  const session = await requireSession(locale);
  const required: readonly PermissionCode[] =
    typeof permission === 'string' ? [permission] : permission;
  const hasPermission = required.every((code) => session.platformPermissions.has(code));
  if (!hasPermission) {
    const t = await getTranslations('apiErrors');
    return (
      <main className="mx-auto flex min-h-[50vh] max-w-3xl flex-col justify-center px-4 py-10">
        <ErrorState
          error={{
            title: t('forbidden'),
            description: t('platformForbiddenDescription'),
          }}
          retryable={false}
          action={
            <Link
              className="bg-primary text-primary-foreground rounded-md px-4 py-2 text-sm"
              href={adminPaths.home}
            >
              {t('backToAdmin')}
            </Link>
          }
        />
      </main>
    );
  }
  return <>{children}</>;
}
