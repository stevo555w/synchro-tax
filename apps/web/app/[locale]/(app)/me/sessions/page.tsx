import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { AccountSessionsPanel } from '@/features/auth/components/account-security-panels';
import { requireSession } from '@/lib/auth/session';

export default async function SessionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireSession(locale);
  return (
    <PageContainer size="default">
      <PageHeader
        eyebrow="Sécurité"
        title="Mes sessions actives"
        description="Toutes les sessions ouvertes sur votre compte."
      />
      <AccountSessionsPanel />
    </PageContainer>
  );
}
