import { PageContainer } from '@/components/layout/page-container';
import { PageHeader } from '@/components/layout/page-header';
import { AccountMfaPanel } from '@/features/auth/components/account-security-panels';
import { requireSession } from '@/lib/auth/session';

export default async function MfaFactorsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  await requireSession(locale);

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Sécurité du compte"
        title="Facteurs d’authentification"
        description="Gérez les facteurs de vérification liés à votre compte."
      />
      <AccountMfaPanel />
    </PageContainer>
  );
}
