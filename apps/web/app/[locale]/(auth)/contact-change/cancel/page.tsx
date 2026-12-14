/**
 * Page publique de confirmation d'annulation d'un changement de
 * contact. Elle ne modifie rien au chargement ; l'utilisateur doit
 * confirmer explicitement, afin d'éviter les annulations par les
 * scanners de liens email.
 */

import type { Metadata } from 'next';

import { AuthSplitLayout } from '@/components/auth/auth-split-layout';
import { CancelContactChangeFlow } from '@/features/auth/flows/cancel-contact-change-flow';

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

interface PageProps {
  searchParams: Promise<{ token?: string | string[] }>;
}

export default async function CancelContactChangePage({ searchParams }: PageProps) {
  const { token } = await searchParams;

  return (
    <AuthSplitLayout variant="verify" backHref="/login">
      <CancelContactChangeFlow token={typeof token === 'string' ? token : ''} />
    </AuthSplitLayout>
  );
}
