import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';

import { ErrorState } from '@/components/common/error-state';
import { Link } from '@/i18n/navigation';
import { requireOrganization } from '@/lib/auth/session';
import type { PermissionCode } from '@/lib/constants/permissions';

export async function OrganizationPermissionLayout({
  children,
  params,
  permission,
}: {
  children: ReactNode;
  params: Promise<{ locale: string; organizationId: string }>;
  permission: PermissionCode | readonly PermissionCode[];
}) {
  const { locale, organizationId } = await params;
  const { session } = await requireOrganization(organizationId, locale);
  const t = await getTranslations('apiErrors');
  const grantedPermissions = session.organizationPermissions[organizationId] ?? [];
  const requiredPermissions = typeof permission === 'string' ? [permission] : permission;
  if (!requiredPermissions.every((required) => grantedPermissions.includes(required))) {
    return (
      <main className="mx-auto flex min-h-[50vh] max-w-3xl flex-col justify-center px-4 py-10">
        <ErrorState
          error={{
            title: t('forbidden'),
            description: t('forbiddenDescription'),
          }}
          retryable={false}
          action={
            <Link
              className="bg-primary text-primary-foreground rounded-md px-4 py-2 text-sm"
              href={`/o/${organizationId}/dashboard`}
            >
              {t('backToOrganization')}
            </Link>
          }
        />
      </main>
    );
  }
  return <>{children}</>;
}
