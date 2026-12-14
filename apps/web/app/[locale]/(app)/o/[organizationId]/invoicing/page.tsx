import { getTranslations } from 'next-intl/server';

import { ModuleIndex } from '@/components/layout/module-index';
import { orgPaths } from '@/lib/constants/routes';

export default async function InvoicingPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = await params;
  const org = orgPaths(organizationId);
  const t = await getTranslations('navigation.sidebar');

  return (
    <ModuleIndex
      title={t('invoicing')}
      links={[
        { label: t('invoices'), href: org.invoices },
        { label: t('invoices'), href: `${org.invoicing}/invoice-lines` },
        { label: t('payments'), href: `${org.invoicing}/invoice-payments` },
        { label: t('invoicing'), href: `${org.invoicing}/customer-advances` },
      ]}
    />
  );
}
