'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';

import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { OrganizationGrantForm } from '@/features/organizations/grants/form';
import { useRouter } from '@/i18n/navigation';

export default function NewOrganizationAccessGrantPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = React.use(params);
  const router = useRouter();
  const t = useTranslations('admin.organizationAudits.grants.form');
  const listHref = `/o/${organizationId}/settings/access-grants`;

  return (
    <PageContainer as="main" size="default">
      <PageHeader
        title={t('createTitle')}
        description={t('createDescription')}
        actions={
          <button
            type="button"
            className="inline-flex h-10 items-center rounded-md border px-4 text-sm"
            onClick={() => router.push(listHref)}
          >
            {t('cancel')}
          </button>
        }
      />
      <OrganizationGrantForm
        mode="create"
        parentId={organizationId}
        onSuccess={() => router.push(listHref)}
        onCancel={() => router.push(listHref)}
      />
    </PageContainer>
  );
}
