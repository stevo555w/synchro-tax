'use client';

/**
 * Page de création d’une déclaration historique de régime.
 *
 * @returns Formulaire protégé visuellement par `organization.update`; le
 *   contrôle d’autorisation final appartient au contrôleur API.
 */
import { ArrowLeft01Icon, Calendar03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { Button } from '@workspace/ui/components/button';

import { ErrorState } from '@/components/common/error-state';
import { PermissionGate } from '@/components/common/permission-gate';
import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { TaxRegimeAssignmentForm } from '@/features/tax/regime-assignments/form';
import { useAuth } from '@/providers/auth-provider';
import { useRouter } from '@/i18n/navigation';
import { PERMISSION } from '@/lib/constants/permissions';
import { orgPaths } from '@/lib/constants/routes';

/** Présente le formulaire avec une sortie vers l’historique du tenant. */
export default function NewOrganizationRegimeAssignmentPage() {
  const { organizationId } = useParams<{ organizationId: string }>();
  const t = useTranslations('tax.regimeAssignments');
  const router = useRouter();
  const { session } = useAuth();

  return (
    <PageContainer as="main" size="narrow">
      <PageHeader
        title={t('form.title')}
        eyebrow={t('page.eyebrow')}
        eyebrowIcon={Calendar03Icon}
        description={t('form.description')}
        actions={
          <Button
            type="button"
            variant="outline"
            className="h-10 gap-2"
            onClick={() => router.push(orgPaths(organizationId).taxRegimeAssignments)}
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" aria-hidden />
            {t('actions.backToHistory')}
          </Button>
        }
      />
      <PermissionGate
        session={session}
        permission={PERMISSION.ORGANIZATION_UPDATE}
        fallback={
          <ErrorState error={t('form.permissionDenied')} retryable={false} variant="inline" />
        }
      >
        <TaxRegimeAssignmentForm organizationId={organizationId} />
      </PermissionGate>
    </PageContainer>
  );
}
