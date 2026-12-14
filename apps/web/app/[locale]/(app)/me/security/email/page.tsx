/**
 * Rôle : Page self-service de changement d'adresse e-mail.
 * La nouvelle adresse n'est active qu'après sa vérification.
 */
import { ChangeContactFlow } from '@/features/auth/flows/change-contact-flow';
import { requireSession } from '@/lib/auth/session';

export default async function ChangeEmailPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const session = await requireSession(locale);

  return (
    <div className="mx-auto w-full max-w-2xl p-4 md:p-6 lg:p-8">
      <ChangeContactFlow channel="email" currentValue={session.user.email} requiresPassword />
    </div>
  );
}
