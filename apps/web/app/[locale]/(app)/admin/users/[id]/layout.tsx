import type { ReactNode } from 'react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { getTranslations } from 'next-intl/server';

import { PageContainer } from '@/components/layout/page-container';
import { UserScopeNavigation } from '@/features/auth/users/user-scope-navigation';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';

/**
 * Affiche les scopes disponibles au-dessus des ressources d'un compte.
 *
 * @param props Enfants de la route et paramètres dynamiques de Next.js.
 * @returns La navigation du compte puis la page scoppée courante.
 */
export default async function UserResourceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations('auth.userAdministration.sidebar');

  return (
    <>
      <PageContainer as="div" size="wide" paddingY="sm" className="pb-0">
        <div className="mb-3 flex items-center">
          <Link
            href={adminPaths.users}
            className="text-muted-foreground hover:text-foreground inline-flex h-9 items-center gap-2 rounded-md text-sm font-medium"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
            {t('backToUsers')}
          </Link>
        </div>
        <UserScopeNavigation userId={id} />
      </PageContainer>
      {children}
    </>
  );
}
