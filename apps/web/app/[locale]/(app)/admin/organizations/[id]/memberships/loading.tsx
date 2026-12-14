'use client';

import { useTranslations } from 'next-intl';

import { PageContainer } from '@/components/layout/page-container';
import { LoadingState } from '@/components/layout/loading-state';

export default function OrganizationMembershipsLoading() {
  const t = useTranslations('admin.organizationAudits.memberships');

  return (
    <PageContainer as="main" size="wide">
      <LoadingState variant="centered" label={t('loading')} description={t('loadingDescription')} />
    </PageContainer>
  );
}
