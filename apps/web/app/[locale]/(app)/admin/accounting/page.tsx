import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { PlatformPermissionLayout } from '@/components/layout/platform-permission-layout';
import { PERMISSION } from '@/lib/constants/permissions';

export default async function AdminAccountingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const isEnglish = locale === 'en';

  return (
    <PlatformPermissionLayout permission={PERMISSION.PLATFORM_READ_AUDIT} params={params}>
      <PageContainer as="main" size="wide">
        <PageHeader
          eyebrow={isEnglish ? 'Administration' : 'Administration'}
          title={isEnglish ? 'Accounting' : 'Comptabilité'}
          description={
            isEnglish
              ? 'Platform-wide accounting reports are not exposed by the backend.'
              : 'Le backend n’expose pas de rapports comptables à l’échelle de la plateforme.'
          }
        />
        <p
          role="status"
          className="text-muted-foreground mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm"
        >
          {isEnglish
            ? 'Organization accounting remains available in each organization workspace. No platform totals are fabricated here.'
            : 'La comptabilité reste consultable dans chaque espace organisation. Aucun total plateforme n’est simulé ici.'}
        </p>
      </PageContainer>
    </PlatformPermissionLayout>
  );
}
