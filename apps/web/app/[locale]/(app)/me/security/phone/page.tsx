/**
 * Rôle : Page self-service de changement du numéro de téléphone.
 * Le nouveau numéro n'est actif qu'après sa vérification.
 */
import { ChangeContactFlow } from '@/features/auth/flows/change-contact-flow';
import { requireSession } from '@/lib/auth/session';

export default async function ChangePhonePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const session = await requireSession(locale);

  return (
    <div className="mx-auto w-full max-w-2xl p-4 md:p-6 lg:p-8">
      <ChangeContactFlow channel="phone" currentValue={session.user.phoneE164} requiresPassword />
    </div>
  );
}
