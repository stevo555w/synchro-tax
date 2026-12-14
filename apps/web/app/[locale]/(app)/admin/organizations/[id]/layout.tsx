import type { ReactNode } from 'react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { getTranslations } from 'next-intl/server';

import { PageContainer } from '@/components/layout/page-container';
import { OrganizationScopeNavigation } from '@/features/organizations/components/scope-navigation';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';

/**
 * Affiche la navigation des ressources d'une organisation au-dessus de
 * chaque page scoppée à son identifiant.
 *
 * @param props Enfants de la route et paramètres dynamiques asynchrones.
 * @returns Navigation de scope suivie de la ressource sélectionnée.
 */
export default async function OrganizationResourceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const t = await getTranslations('admin.organizationAudits');

  return (
    <>
      <PageContainer as="div" size="wide" paddingY="sm" className="pb-0">
        <div className="mb-2 flex items-center">
          <Link
            href={adminPaths.organizations}
            className="text-muted-foreground hover:text-foreground inline-flex h-9 items-center gap-2 rounded-md text-sm font-medium"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
            {t('backToOrganizations')}
          </Link>
        </div>
        <OrganizationScopeNavigation organizationId={id} />
      </PageContainer>
      {children}
    </>
  );
}
