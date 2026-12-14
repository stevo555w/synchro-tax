import type { ReactNode } from 'react';
import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { getTranslations } from 'next-intl/server';

import { PageContainer } from '@/components/layout/page-container';
import { Link } from '@/i18n/navigation';
import { adminPaths } from '@/lib/constants/routes';

/**
 * Ajoute la navigation de retour au catalogue au-dessus des comptes d'un plan.
 *
 * @param props Enfants de la route des comptes filtrés par plan.
 * @returns Le lien de retour, suivi de la liste des comptes du plan.
 */
export default async function PlanLedgerAccountsLayout({
  children,
}: {
  children: ReactNode;
}): Promise<React.JSX.Element> {
  const t = await getTranslations('admin.reference.accountPlans');

  return (
    <>
      <PageContainer as="div" size="wide" paddingY="sm" className="pb-0">
        <div className="mb-3 flex items-center">
          <Link
            href={adminPaths.accountPlans}
            className="text-muted-foreground hover:text-foreground inline-flex h-9 items-center gap-2 rounded-md text-sm font-medium"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
            {t('actions.backToPlans')}
          </Link>
        </div>
      </PageContainer>
      {children}
    </>
  );
}
