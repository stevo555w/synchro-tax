/**
 * Page publique de validation d'un changement de contact depuis le
 * lien reçu au nouveau contact. Aucune session n'est requise : le
 * token HMAC est la preuve d'identité.
 */

import type { Metadata } from 'next';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { VerifyContactChangeFlow } from '@/features/auth/flows/verify-contact-change-flow';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

export default async function VerifyContactChangePage({ searchParams }: PageProps) {
  const { token } = await searchParams;

  return (
    <AuthSplitLayout variant="verify" backHref="/login">
      <VerifyContactChangeFlow token={typeof token === 'string' ? token : ''} />
    </AuthSplitLayout>
  );
}
